-- =====================================================================
-- PortalMPC — 0033: módulo Contábil
--
-- A planilha CHECK_LIST_MATRIZ do setor Contábil vira um conjunto de abas
-- configuráveis, todas penduradas num cadastro-matriz de empresas
-- (`contabil_empresas`), que se liga à Legalização pelo CNPJ.
--
--   contabil_abas      páginas da planilha (matriz, por empresa, lista, referência)
--   contabil_colunas   colunas de cada aba — a estrutura muda sem deploy
--   contabil_empresas  a matriz: uma linha por empresa (aba FECHAMENTO)
--   contabil_linhas    linhas das demais abas (por empresa ou lista livre)
--   contabil_acessos   o que cada pessoa do Contábil vê e altera
--
-- Segurança: quem não é administrador (geral ou do Contábil) NÃO lê as
-- tabelas diretamente. Leitura e escrita passam por funções que aplicam as
-- regras de acesso (abas, colunas ocultas, colunas só leitura, empresas
-- visíveis, senhas) — esconder na tela é só conforto.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Permissão: administrador do Contábil (não é administrador geral)
-- ---------------------------------------------------------------------
insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem, ativo)
values ('dados.contabil.admin', 'Administrador do Contábil',
        'Define o que cada pessoa do Contábil vê e altera (abas, colunas, empresas) e ajusta a estrutura da planilha do Contábil. Não dá acesso às outras áreas.',
        'dados', '/contabil', false, 66, true)
on conflict (chave) do update set rotulo = excluded.rotulo, descricao = excluded.descricao, ativo = true;

create or replace function public.contabil_sou_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_admin() or (public.tem_permissao('tela.contabil') and public.tem_permissao('dados.contabil.admin'));
$$;

-- ---------------------------------------------------------------------
-- Estrutura
-- ---------------------------------------------------------------------
create table if not exists public.contabil_abas (
  id          text primary key,
  nome        text not null,
  descricao   text,
  ordem       integer not null default 0,
  -- matriz = cadastro principal · empresas = uma linha por empresa da matriz
  -- lista = linhas livres (podem citar uma empresa) · referencia = texto de apoio
  tipo        text not null default 'empresas',
  -- Aba restrita (ex.: senhas): só aparece para quem a recebeu explicitamente.
  restrita    boolean not null default false,
  conteudo    jsonb not null default '[]'::jsonb,
  ativa       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint contabil_abas_id check (id ~ '^[a-z0-9_]{2,40}$'),
  constraint contabil_abas_tipo check (tipo in ('matriz', 'empresas', 'lista', 'referencia'))
);

create unique index if not exists contabil_abas_uma_matriz on public.contabil_abas ((true)) where tipo = 'matriz';

create table if not exists public.contabil_colunas (
  id            uuid primary key default gen_random_uuid(),
  aba_id        text not null references public.contabil_abas (id) on delete cascade,
  chave         text not null,
  rotulo        text not null,
  -- texto · longo · numero · moeda · data · mes · lista · status · segredo
  -- soma (fórmula: soma de colunas) · prazo (calculado por regra) · referencia (vem da matriz)
  tipo          text not null default 'texto',
  grupo         text,
  descricao     text,
  opcoes        text[] not null default '{}',
  largura       integer not null default 140,
  ordem         integer not null default 0,
  fixa          boolean not null default false,
  -- Coluna ligada a um campo do cadastro da matriz (codigo, razao_social, cnpj, responsavel, categoria).
  campo_empresa text,
  -- Para tipo 'referencia': chave da coluna da matriz cujo valor é exibido aqui.
  referencia    text,
  -- soma: {"colunas": [...]} · prazo: {"regra": "...", "data": "...", "tributacao": "..."}
  formula       jsonb,
  visivel_padrao boolean not null default true,
  oculta        boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (aba_id, chave),
  constraint contabil_colunas_chave check (chave ~ '^[a-z0-9_]{1,60}$'),
  constraint contabil_colunas_tipo check (tipo in ('texto', 'longo', 'numero', 'moeda', 'data', 'mes', 'lista', 'status', 'segredo', 'soma', 'prazo', 'referencia')),
  constraint contabil_colunas_campo check (campo_empresa is null or campo_empresa in ('codigo', 'razao_social', 'cnpj', 'responsavel', 'categoria'))
);

create index if not exists contabil_colunas_aba_idx on public.contabil_colunas (aba_id, ordem);

-- ---------------------------------------------------------------------
-- Dados
-- ---------------------------------------------------------------------
create table if not exists public.contabil_empresas (
  id            uuid primary key default gen_random_uuid(),
  -- Ligação com a Legalização (cadastro único). Nula quando a empresa só existe no Contábil.
  empresa_id    uuid references public.legalizacao_empresas (id) on delete set null,
  codigo        text,
  razao_social  text not null,
  cnpj          text,
  -- As cores da aba LEGENDAS: situação da empresa na carteira do Contábil.
  categoria     text not null default 'ativa',
  responsavel   text,
  dados         jsonb not null default '{}'::jsonb,
  notas         jsonb not null default '{}'::jsonb,
  cor           text,
  ordem         double precision not null default 0,
  created_by    uuid references public.profiles (id) on delete set null,
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint contabil_empresas_categoria check (categoria in ('ativa', 'demandas_mensais', 'suspensa', 'baixada', 'mei', 'nao_fazemos', 'transferida')),
  constraint contabil_empresas_dados check (jsonb_typeof(dados) = 'object'),
  constraint contabil_empresas_cnpj check (cnpj is null or cnpj ~ '^[0-9A-Z]{14}$')
);

create unique index if not exists contabil_empresas_cnpj_uk on public.contabil_empresas (cnpj) where cnpj is not null;
create unique index if not exists contabil_empresas_legalizacao_uk on public.contabil_empresas (empresa_id) where empresa_id is not null;
create index if not exists contabil_empresas_responsavel_idx on public.contabil_empresas (upper(responsavel));

create table if not exists public.contabil_linhas (
  id                  uuid primary key default gen_random_uuid(),
  aba_id              text not null references public.contabil_abas (id) on delete cascade,
  contabil_empresa_id uuid references public.contabil_empresas (id) on delete cascade,
  dados               jsonb not null default '{}'::jsonb,
  notas               jsonb not null default '{}'::jsonb,
  cor                 text,
  ordem               double precision not null default 0,
  created_by          uuid references public.profiles (id) on delete set null,
  updated_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint contabil_linhas_dados check (jsonb_typeof(dados) = 'object')
);

create unique index if not exists contabil_linhas_empresa_uk on public.contabil_linhas (aba_id, contabil_empresa_id) where contabil_empresa_id is not null;
create index if not exists contabil_linhas_aba_idx on public.contabil_linhas (aba_id, ordem);

-- ---------------------------------------------------------------------
-- Acessos (definidos pelo administrador do Contábil)
-- ---------------------------------------------------------------------
create table if not exists public.contabil_acessos (
  id                    uuid primary key default gen_random_uuid(),
  usuario_id            uuid not null unique references public.profiles (id) on delete cascade,
  -- null = todas as abas não restritas
  abas                  text[],
  -- {"aba": ["chave", ...]}
  colunas_ocultas       jsonb not null default '{}'::jsonb,
  colunas_leitura       jsonb not null default '{}'::jsonb,
  -- todas · responsavel (linhas cujo responsável está na lista) · selecionadas
  linhas_modo           text not null default 'todas',
  linhas_responsaveis   text[] not null default '{}',
  linhas_empresas       uuid[] not null default '{}',
  pode_editar           boolean not null default true,
  pode_criar            boolean not null default false,
  pode_excluir          boolean not null default false,
  pode_exportar         boolean not null default true,
  ver_segredos          boolean not null default false,
  atualizado_por        uuid references public.profiles (id) on delete set null,
  updated_at            timestamptz not null default now(),
  constraint contabil_acessos_modo check (linhas_modo in ('todas', 'responsavel', 'selecionadas'))
);

-- ---------------------------------------------------------------------
-- Carimbos e auditoria
-- ---------------------------------------------------------------------
create or replace function public.contabil_carimbo()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_table_name in ('contabil_empresas', 'contabil_linhas') then
    if tg_op = 'INSERT' then
      new.created_by := coalesce((select auth.uid()), new.created_by);
    else
      new.created_by := old.created_by;
      new.created_at := old.created_at;
    end if;
    new.updated_by := coalesce((select auth.uid()), new.updated_by);
  end if;
  return new;
end;
$$;

revoke all on function public.contabil_carimbo() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['contabil_abas', 'contabil_colunas', 'contabil_empresas', 'contabil_linhas', 'contabil_acessos'] loop
    execute format('create or replace trigger trg_%1$s_carimbo before insert or update on public.%1$I for each row execute function public.contabil_carimbo()', t);
    execute format('create or replace trigger trg_audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- RLS: estrutura legível pelo Contábil; dados só pelo administrador
-- (os demais usam as funções abaixo).
-- ---------------------------------------------------------------------
alter table public.contabil_abas     enable row level security;
alter table public.contabil_colunas  enable row level security;
alter table public.contabil_empresas enable row level security;
alter table public.contabil_linhas   enable row level security;
alter table public.contabil_acessos  enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'contabil_abas' and policyname = 'contabil_abas_select') then
    create policy contabil_abas_select on public.contabil_abas for select to authenticated using (public.tem_permissao('tela.contabil'));
    create policy contabil_abas_escrita on public.contabil_abas for all to authenticated using (public.contabil_sou_admin()) with check (public.contabil_sou_admin());
    create policy contabil_colunas_select on public.contabil_colunas for select to authenticated using (public.tem_permissao('tela.contabil'));
    create policy contabil_colunas_escrita on public.contabil_colunas for all to authenticated using (public.contabil_sou_admin()) with check (public.contabil_sou_admin());
    create policy contabil_empresas_admin on public.contabil_empresas for all to authenticated using (public.contabil_sou_admin()) with check (public.contabil_sou_admin());
    create policy contabil_linhas_admin on public.contabil_linhas for all to authenticated using (public.contabil_sou_admin()) with check (public.contabil_sou_admin());
    create policy contabil_acessos_select on public.contabil_acessos for select to authenticated using (usuario_id = (select auth.uid()) or public.contabil_sou_admin());
    create policy contabil_acessos_escrita on public.contabil_acessos for all to authenticated using (public.contabil_sou_admin()) with check (public.contabil_sou_admin());
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Acesso efetivo de quem está logado
-- ---------------------------------------------------------------------
create or replace function public.contabil_acesso_efetivo()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  a public.contabil_acessos;
begin
  if not public.tem_permissao('tela.contabil') then
    return jsonb_build_object('ativo', false);
  end if;
  if public.contabil_sou_admin() then
    return jsonb_build_object('ativo', true, 'admin', true, 'abas', null, 'colunas_ocultas', '{}'::jsonb, 'colunas_leitura', '{}'::jsonb,
      'linhas_modo', 'todas', 'linhas_responsaveis', '[]'::jsonb, 'linhas_empresas', '[]'::jsonb,
      'pode_editar', true, 'pode_criar', true, 'pode_excluir', true, 'pode_exportar', true, 'ver_segredos', true);
  end if;
  select * into a from public.contabil_acessos where usuario_id = (select auth.uid());
  if not found then
    -- Padrão de quem recebeu a tela: vê e edita tudo, menos senhas; não cria nem exclui.
    return jsonb_build_object('ativo', true, 'admin', false, 'abas', null, 'colunas_ocultas', '{}'::jsonb, 'colunas_leitura', '{}'::jsonb,
      'linhas_modo', 'todas', 'linhas_responsaveis', '[]'::jsonb, 'linhas_empresas', '[]'::jsonb,
      'pode_editar', true, 'pode_criar', false, 'pode_excluir', false, 'pode_exportar', true, 'ver_segredos', false);
  end if;
  return jsonb_build_object('ativo', true, 'admin', false, 'abas', to_jsonb(a.abas), 'colunas_ocultas', a.colunas_ocultas,
    'colunas_leitura', a.colunas_leitura, 'linhas_modo', a.linhas_modo, 'linhas_responsaveis', to_jsonb(a.linhas_responsaveis),
    'linhas_empresas', to_jsonb(a.linhas_empresas), 'pode_editar', a.pode_editar, 'pode_criar', a.pode_criar,
    'pode_excluir', a.pode_excluir, 'pode_exportar', a.pode_exportar, 'ver_segredos', a.ver_segredos);
end;
$$;

create or replace function public.contabil_aba_visivel(p_aba public.contabil_abas, p_acesso jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce((p_acesso ->> 'ativo')::boolean, false) and p_aba.ativa and (
    coalesce((p_acesso ->> 'admin')::boolean, false)
    or (p_acesso -> 'abas' = 'null'::jsonb and not p_aba.restrita)
    or (jsonb_typeof(p_acesso -> 'abas') = 'array' and (p_acesso -> 'abas') ? p_aba.id)
  );
$$;

create or replace function public.contabil_empresa_visivel(p_responsavel text, p_id uuid, p_acesso jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce((p_acesso ->> 'ativo')::boolean, false) and (
    coalesce((p_acesso ->> 'admin')::boolean, false)
    or p_acesso ->> 'linhas_modo' = 'todas'
    or (p_acesso ->> 'linhas_modo' = 'responsavel' and exists (
          select 1 from jsonb_array_elements_text(p_acesso -> 'linhas_responsaveis') r
          where upper(btrim(r)) = upper(btrim(coalesce(p_responsavel, '')))))
    or (p_acesso ->> 'linhas_modo' = 'selecionadas' and p_id is not null and (p_acesso -> 'linhas_empresas') ? p_id::text)
  );
$$;

-- Colunas que a pessoa vê numa aba (sem as ocultas para o time e para ela).
create or replace function public.contabil_colunas_visiveis(p_aba text, p_acesso jsonb)
returns setof public.contabil_colunas
language sql stable security definer set search_path = ''
as $$
  select c.* from public.contabil_colunas c
  where c.aba_id = p_aba and not c.oculta
    and not coalesce((p_acesso -> 'colunas_ocultas' -> p_aba) ? c.chave, false)
  order by c.ordem, c.rotulo;
$$;

-- Tira as chaves ocultas e mascara segredos.
create or replace function public.contabil_filtrar_dados(p_dados jsonb, p_aba text, p_acesso jsonb)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(d.key,
           case when c.tipo = 'segredo' and not coalesce((p_acesso ->> 'ver_segredos')::boolean, false)
                     and nullif(btrim(d.value #>> '{}'), '') is not null
                then to_jsonb('••••••'::text) else d.value end), '{}'::jsonb)
  from jsonb_each(coalesce(p_dados, '{}'::jsonb)) d
  join public.contabil_colunas_visiveis(p_aba, p_acesso) c on c.chave = d.key;
$$;

revoke all on function public.contabil_aba_visivel(public.contabil_abas, jsonb) from public, anon;
revoke all on function public.contabil_empresa_visivel(text, uuid, jsonb) from public, anon;
revoke all on function public.contabil_colunas_visiveis(text, jsonb) from public, anon;
revoke all on function public.contabil_filtrar_dados(jsonb, text, jsonb) from public, anon;

-- ---------------------------------------------------------------------
-- Leitura de uma aba, já filtrada para quem pediu
-- ---------------------------------------------------------------------
create or replace function public.contabil_planilha(p_aba text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  v_matriz text := (select id from public.contabil_abas where tipo = 'matriz' limit 1);
  v_colunas jsonb;
  v_linhas jsonb;
  v_campos text[];
  v_refs jsonb;
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then
    raise exception 'Você não tem acesso ao Contábil.' using errcode = '42501';
  end if;
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) then
    raise exception 'Aba não encontrada ou sem acesso.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(to_jsonb(c) - 'created_at' - 'updated_at' || jsonb_build_object(
           'somente_leitura', not coalesce((v_acesso ->> 'pode_editar')::boolean, false)
                              or coalesce((v_acesso -> 'colunas_leitura' -> p_aba) ? c.chave, false)
                              or c.tipo in ('soma', 'prazo', 'referencia'))
         order by c.ordem, c.rotulo), '[]'::jsonb),
         coalesce(array_agg(c.campo_empresa) filter (where c.campo_empresa is not null), '{}'),
         coalesce(jsonb_object_agg(c.chave, c.referencia) filter (where c.tipo = 'referencia' and c.referencia is not null), '{}'::jsonb)
    into v_colunas, v_campos, v_refs
  from public.contabil_colunas_visiveis(p_aba, v_acesso) c;

  if v_aba.tipo = 'matriz' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', e.id, 'empresa_id', e.id, 'legalizacao_id', e.empresa_id,
             'codigo', case when 'codigo' = any (v_campos) then e.codigo end,
             'razao_social', e.razao_social,
             'cnpj', case when 'cnpj' = any (v_campos) then e.cnpj end,
             'responsavel', case when 'responsavel' = any (v_campos) then e.responsavel end,
             'categoria', e.categoria, 'cor', e.cor,
             'dados', public.contabil_filtrar_dados(e.dados, p_aba, v_acesso),
             'notas', e.notas, 'updated_at', e.updated_at,
             'legalizacao', case when l.id is not null then jsonb_build_object('situacao', l.situacao, 'razao_social', l.razao_social, 'tributacao', l.tributacao, 'status', l.status) end)
           order by e.ordem, e.razao_social), '[]'::jsonb)
      into v_linhas
    from public.contabil_empresas e
    left join public.legalizacao_empresas l on l.id = e.empresa_id
    where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);

  elsif v_aba.tipo = 'empresas' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', coalesce(li.id, e.id), 'linha_id', li.id, 'empresa_id', e.id, 'legalizacao_id', e.empresa_id,
             'codigo', e.codigo, 'razao_social', e.razao_social, 'cnpj', e.cnpj, 'responsavel', e.responsavel,
             'categoria', e.categoria, 'cor', li.cor,
             'dados', public.contabil_filtrar_dados(coalesce(li.dados, '{}'::jsonb), p_aba, v_acesso)
                      || coalesce((select jsonb_object_agg(r.key, e.dados -> (r.value #>> '{}'))
                                   from jsonb_each(v_refs) r where e.dados ? (r.value #>> '{}')), '{}'::jsonb),
             'notas', coalesce(li.notas, '{}'::jsonb), 'updated_at', coalesce(li.updated_at, e.updated_at))
           order by e.ordem, e.razao_social), '[]'::jsonb)
      into v_linhas
    from public.contabil_empresas e
    left join public.contabil_linhas li on li.aba_id = p_aba and li.contabil_empresa_id = e.id
    where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);

  elsif v_aba.tipo = 'lista' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', li.id, 'linha_id', li.id, 'empresa_id', li.contabil_empresa_id, 'legalizacao_id', e.empresa_id,
             'categoria', e.categoria, 'cor', li.cor,
             'dados', public.contabil_filtrar_dados(li.dados, p_aba, v_acesso),
             'notas', li.notas, 'updated_at', li.updated_at)
           order by li.ordem, li.created_at), '[]'::jsonb)
      into v_linhas
    from public.contabil_linhas li
    left join public.contabil_empresas e on e.id = li.contabil_empresa_id
    where li.aba_id = p_aba
      and (case when e.id is not null then public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
                else coalesce((v_acesso ->> 'admin')::boolean, false) or v_acesso ->> 'linhas_modo' = 'todas' end);
  else
    v_linhas := '[]'::jsonb;
  end if;

  return jsonb_build_object('aba', to_jsonb(v_aba) - 'created_at' - 'updated_at', 'colunas', v_colunas, 'linhas', v_linhas, 'acesso', v_acesso);
end;
$$;

-- Abas que a pessoa pode abrir (para montar as guias).
create or replace function public.contabil_minhas_abas()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'tipo', a.tipo, 'restrita', a.restrita, 'descricao', a.descricao) order by a.ordem), '[]'::jsonb)
  from public.contabil_abas a
  where public.contabil_aba_visivel(a, public.contabil_acesso_efetivo());
$$;

-- ---------------------------------------------------------------------
-- Gravar uma célula
-- p_alvo: 'empresa' (linha da matriz) ou 'linha' (outras abas).
-- Para abas por empresa ainda sem linha, p_id é o id da empresa da matriz.
-- ---------------------------------------------------------------------
create or replace function public.contabil_salvar(p_aba text, p_alvo text, p_id uuid, p_coluna text, p_valor jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  c public.contabil_colunas;
  e public.contabil_empresas;
  li public.contabil_linhas;
  v_texto text := nullif(btrim(coalesce(p_valor #>> '{}', '')), '');
  v_valor jsonb := case when p_valor is null or jsonb_typeof(p_valor) = 'null' or v_texto is null then null else p_valor end;
begin
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) then
    raise exception 'Aba não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  select * into c from public.contabil_colunas_visiveis(p_aba, v_acesso) x where x.chave = p_coluna;
  if not found then
    raise exception 'Coluna não encontrada ou oculta para você.' using errcode = '42501';
  end if;
  if not coalesce((v_acesso ->> 'pode_editar')::boolean, false)
     or coalesce((v_acesso -> 'colunas_leitura' -> p_aba) ? p_coluna, false)
     or c.tipo in ('soma', 'prazo', 'referencia') then
    raise exception 'Você não pode alterar a coluna "%".', c.rotulo using errcode = '42501';
  end if;
  if c.tipo = 'segredo' and not coalesce((v_acesso ->> 'ver_segredos')::boolean, false) then
    raise exception 'Você não pode alterar senhas.' using errcode = '42501';
  end if;
  if length(coalesce(v_texto, '')) > 5000 then
    raise exception 'Texto muito longo (máximo de 5.000 caracteres).' using errcode = '22023';
  end if;

  if p_alvo = 'empresa' then
    if v_aba.tipo <> 'matriz' then raise exception 'Alvo inválido.' using errcode = '22023'; end if;
    select * into e from public.contabil_empresas where id = p_id;
    if not found or not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
      raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501';
    end if;
    if c.campo_empresa is not null then
      if c.campo_empresa = 'razao_social' and v_texto is null then
        raise exception 'A razão social é obrigatória.' using errcode = '22023';
      end if;
      if c.campo_empresa = 'cnpj' and v_texto is not null and regexp_replace(upper(v_texto), '[^0-9A-Z]', '', 'g') !~ '^[0-9A-Z]{14}$' then
        raise exception 'CNPJ inválido: informe os 14 caracteres.' using errcode = '22023';
      end if;
      execute format('update public.contabil_empresas set %I = $1 where id = $2', c.campo_empresa)
        using case c.campo_empresa when 'cnpj' then nullif(regexp_replace(upper(coalesce(v_texto, '')), '[^0-9A-Z]', '', 'g'), '')
                                   when 'categoria' then coalesce(v_texto, 'ativa')
                                   else v_texto end, e.id;
    else
      update public.contabil_empresas
         set dados = case when v_valor is null then dados - p_coluna else jsonb_set(dados, array[p_coluna], v_valor) end
       where id = e.id;
    end if;
    return jsonb_build_object('ok', true, 'id', e.id);
  end if;

  if p_alvo <> 'linha' or v_aba.tipo not in ('empresas', 'lista') then
    raise exception 'Alvo inválido.' using errcode = '22023';
  end if;
  select * into li from public.contabil_linhas where id = p_id and aba_id = p_aba;
  if not found and v_aba.tipo = 'empresas' then
    -- Primeira anotação desta empresa nesta aba: cria a linha.
    select * into e from public.contabil_empresas where id = p_id;
    if not found or not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
      raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501';
    end if;
    insert into public.contabil_linhas (aba_id, contabil_empresa_id, dados, ordem)
    values (p_aba, e.id, '{}'::jsonb, e.ordem)
    on conflict (aba_id, contabil_empresa_id) where contabil_empresa_id is not null do update set updated_at = now()
    returning * into li;
  elsif not found then
    raise exception 'Linha não encontrada.' using errcode = '22023';
  end if;
  if li.contabil_empresa_id is not null then
    select * into e from public.contabil_empresas where id = li.contabil_empresa_id;
    if not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
      raise exception 'Sem acesso a esta empresa.' using errcode = '42501';
    end if;
  elsif not (coalesce((v_acesso ->> 'admin')::boolean, false) or v_acesso ->> 'linhas_modo' = 'todas') then
    raise exception 'Sem acesso a esta linha.' using errcode = '42501';
  end if;
  update public.contabil_linhas
     set dados = case when v_valor is null then dados - p_coluna else jsonb_set(dados, array[p_coluna], v_valor) end
   where id = li.id;
  return jsonb_build_object('ok', true, 'id', li.id);
end;
$$;

-- Nota de célula (o comentário do Excel) e cor de destaque da linha.
create or replace function public.contabil_anotar(p_aba text, p_alvo text, p_id uuid, p_coluna text, p_nota text, p_cor text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) or not coalesce((v_acesso ->> 'pode_editar')::boolean, false) then
    raise exception 'Sem permissão para anotar.' using errcode = '42501';
  end if;
  if p_cor is not null and p_cor !~ '^#[0-9a-fA-F]{6}$' and p_cor <> '' then
    raise exception 'Cor inválida.' using errcode = '22023';
  end if;
  if p_alvo = 'empresa' then
    update public.contabil_empresas
       set notas = case when p_coluna is null then notas when v_nota is null then notas - p_coluna else jsonb_set(notas, array[p_coluna], to_jsonb(left(v_nota, 2000))) end,
           cor = case when p_cor is null then cor else nullif(p_cor, '') end
     where id = p_id and public.contabil_empresa_visivel(responsavel, id, v_acesso);
  else
    update public.contabil_linhas li
       set notas = case when p_coluna is null then li.notas when v_nota is null then li.notas - p_coluna else jsonb_set(li.notas, array[p_coluna], to_jsonb(left(v_nota, 2000))) end,
           cor = case when p_cor is null then li.cor else nullif(p_cor, '') end
     where li.id = p_id and li.aba_id = p_aba
       and (li.contabil_empresa_id is null or exists (select 1 from public.contabil_empresas e where e.id = li.contabil_empresa_id and public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)));
  end if;
  if not found then
    raise exception 'Linha não encontrada ou sem acesso.' using errcode = '42501';
  end if;
end;
$$;

-- Revela uma senha (registrado na auditoria).
create or replace function public.contabil_revelar(p_aba text, p_id uuid, p_coluna text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  v_valor text;
begin
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) or not coalesce((v_acesso ->> 'ver_segredos')::boolean, false) then
    raise exception 'Você não tem permissão para ver senhas.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.contabil_colunas_visiveis(p_aba, v_acesso) c where c.chave = p_coluna and c.tipo = 'segredo') then
    raise exception 'Coluna inválida.' using errcode = '22023';
  end if;
  select li.dados ->> p_coluna into v_valor
  from public.contabil_linhas li
  left join public.contabil_empresas e on e.id = li.contabil_empresa_id
  where li.id = p_id and li.aba_id = p_aba
    and (e.id is null or public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso));
  perform public.registrar_evento_auditoria('ADMIN_READ', 'contabil_linhas', p_id::text,
    jsonb_build_object('acao', 'revelou_senha', 'aba', p_aba, 'coluna', p_coluna), null);
  return v_valor;
end;
$$;

-- ---------------------------------------------------------------------
-- Cadastro de empresas e linhas
-- ---------------------------------------------------------------------
create or replace function public.contabil_tributacao_de(p text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when p is null then null
    when upper(p) like '%SIMPLES%' then 'SN'
    when upper(p) like '%PRESUMIDO%' then 'LP'
    when upper(p) like '%REAL%' then 'LR'
    when upper(p) like '%MEI%' then 'MEI'
    when upper(p) like '%IMUNE%' or upper(p) like '%ISENT%' then 'IMUNE/ISENTA'
    when upper(p) like '%H_BRIDO%' then 'HÍBRIDO'
    else upper(p) end;
$$;

/**
 * Inclui uma empresa na matriz. Com `p_legalizacao`, puxa razão social, CNPJ,
 * cidade e tributação da Legalização (e liga os dois cadastros).
 */
create or replace function public.contabil_incluir_empresa(p_dados jsonb, p_legalizacao uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  l public.legalizacao_empresas;
  v_id uuid;
  v_cnpj text;
  v_razao text;
  v_extra jsonb := coalesce(p_dados -> 'dados', '{}'::jsonb);
begin
  if not (coalesce((v_acesso ->> 'admin')::boolean, false) or coalesce((v_acesso ->> 'pode_criar')::boolean, false)) then
    raise exception 'Você não tem permissão para incluir empresas no Contábil.' using errcode = '42501';
  end if;
  if jsonb_typeof(v_extra) <> 'object' then v_extra := '{}'::jsonb; end if;
  if p_legalizacao is not null then
    select * into l from public.legalizacao_empresas where id = p_legalizacao;
    if not found then raise exception 'Empresa da Legalização não encontrada.' using errcode = '22023'; end if;
    if exists (select 1 from public.contabil_empresas where empresa_id = l.id or (l.cnpj is not null and cnpj = l.cnpj)) then
      raise exception 'Esta empresa já está no Contábil.' using errcode = '23505';
    end if;
    v_extra := jsonb_strip_nulls(jsonb_build_object(
                 'tributacao', public.contabil_tributacao_de(l.tributacao),
                 'municipio', l.cidade,
                 'inicio', to_char(l.data_inicio, 'YYYY-MM'))) || v_extra;
  end if;
  v_razao := coalesce(nullif(btrim(p_dados ->> 'razao_social'), ''), l.razao_social);
  v_cnpj := nullif(regexp_replace(upper(coalesce(nullif(p_dados ->> 'cnpj', ''), l.cnpj, '')), '[^0-9A-Z]', '', 'g'), '');
  if v_razao is null then raise exception 'Informe a razão social.' using errcode = '22023'; end if;
  if v_cnpj is not null and v_cnpj !~ '^[0-9A-Z]{14}$' then raise exception 'CNPJ inválido.' using errcode = '22023'; end if;
  if v_cnpj is not null and exists (select 1 from public.contabil_empresas where cnpj = v_cnpj) then
    raise exception 'Já existe uma empresa com este CNPJ no Contábil.' using errcode = '23505';
  end if;

  insert into public.contabil_empresas (empresa_id, codigo, razao_social, cnpj, categoria, responsavel, dados, ordem)
  values (coalesce(l.id, (select id from public.legalizacao_empresas where cnpj = v_cnpj limit 1)),
          nullif(btrim(p_dados ->> 'codigo'), ''), upper(v_razao), v_cnpj,
          coalesce(nullif(p_dados ->> 'categoria', ''), 'ativa'),
          nullif(upper(btrim(p_dados ->> 'responsavel')), ''),
          (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(v_extra) as x(k, v) where jsonb_typeof(v) <> 'null' and btrim(v #>> '{}') <> ''),
          coalesce((select max(ordem) from public.contabil_empresas), 0) + 1)
  returning id into v_id;

  -- A pendência avisada aos administradores do Contábil foi resolvida.
  if l.id is not null then
    update public.notificacoes set concluida_em = coalesce(concluida_em, now())
     where chave = 'contabil_pendencia:' || l.id::text;
  end if;
  return v_id;
end;
$$;

create or replace function public.contabil_incluir_linha(p_aba text, p_dados jsonb, p_empresa uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  v_id uuid;
begin
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or v_aba.tipo <> 'lista' or not public.contabil_aba_visivel(v_aba, v_acesso)
     or not (coalesce((v_acesso ->> 'admin')::boolean, false) or coalesce((v_acesso ->> 'pode_criar')::boolean, false)) then
    raise exception 'Você não pode incluir linhas nesta aba.' using errcode = '42501';
  end if;
  insert into public.contabil_linhas (aba_id, contabil_empresa_id, dados, ordem)
  values (p_aba, p_empresa,
          (select coalesce(jsonb_object_agg(c.chave, p_dados -> c.chave), '{}'::jsonb) from public.contabil_colunas c
           where c.aba_id = p_aba and p_dados ? c.chave and c.tipo not in ('soma', 'prazo', 'referencia', 'segredo')
             and btrim(coalesce(p_dados ->> c.chave, '')) <> ''),
          coalesce((select max(ordem) from public.contabil_linhas where aba_id = p_aba), 0) + 1)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.contabil_excluir(p_aba text, p_alvo text, p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
begin
  if not (coalesce((v_acesso ->> 'admin')::boolean, false) or coalesce((v_acesso ->> 'pode_excluir')::boolean, false)) then
    raise exception 'Você não tem permissão para excluir.' using errcode = '42501';
  end if;
  if p_alvo = 'empresa' then
    -- Tirar uma empresa da matriz é decisão do administrador do Contábil;
    -- os demais mudam a situação (transferida, baixada…).
    if not coalesce((v_acesso ->> 'admin')::boolean, false) then
      raise exception 'Só o administrador do Contábil exclui empresas da matriz. Mude a situação para Transferida ou Baixada.' using errcode = '42501';
    end if;
    delete from public.contabil_empresas where id = p_id;
  else
    delete from public.contabil_linhas li
     where li.id = p_id and li.aba_id = p_aba
       and (li.contabil_empresa_id is null and (coalesce((v_acesso ->> 'admin')::boolean, false) or v_acesso ->> 'linhas_modo' = 'todas')
            or exists (select 1 from public.contabil_empresas e where e.id = li.contabil_empresa_id and public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)));
  end if;
  if not found then raise exception 'Registro não encontrado ou sem acesso.' using errcode = '42501'; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Integração com a Legalização
-- ---------------------------------------------------------------------

/** Empresas ativas da Legalização que ainda não estão no Contábil. */
create or replace function public.contabil_pendencias()
returns table (id uuid, razao_social text, cnpj text, cidade text, tributacao text, data_inicio date, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.razao_social, l.cnpj, l.cidade, l.tributacao, l.data_inicio, l.created_at
  from public.legalizacao_empresas l
  where public.tem_permissao('tela.contabil')
    and coalesce(l.situacao, 'ativa') = 'ativa'
    and not exists (select 1 from public.contabil_empresas c where c.empresa_id = l.id or (l.cnpj is not null and c.cnpj = l.cnpj))
  order by l.created_at desc, l.razao_social;
$$;

/** Empresas da matriz para outras telas (busca da calculadora), respeitando o acesso. */
create or replace function public.contabil_buscar_empresas(p_termo text default null)
returns table (id uuid, codigo text, razao_social text, cnpj text, tributacao text, categoria text, prioridade text)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.codigo, e.razao_social, e.cnpj, e.dados ->> 'tributacao', e.categoria, e.dados ->> 'prioridade'
  from public.contabil_empresas e
  where public.contabil_empresa_visivel(e.responsavel, e.id, public.contabil_acesso_efetivo())
    and (p_termo is null or btrim(p_termo) = ''
         or e.codigo = btrim(p_termo)
         or e.cnpj = regexp_replace(upper(p_termo), '[^0-9A-Z]', '', 'g')
         or public.texto_normalizado(e.razao_social) like '%' || public.texto_normalizado(btrim(p_termo)) || '%')
  order by e.razao_social
  limit 50;
$$;

/** Nova empresa na Legalização: avisa quem administra o Contábil. */
create or replace function public.contabil_avisar_nova_empresa()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  u record;
begin
  begin
    if exists (select 1 from public.contabil_empresas c where c.empresa_id = new.id or (new.cnpj is not null and c.cnpj = new.cnpj)) then
      return null;
    end if;
    for u in
      select distinct p.id from public.profiles p
      join public.usuario_permissoes up on up.usuario_id = p.id and up.chave = 'dados.contabil.admin'
      where p.ativo and p.id is distinct from (select auth.uid())
    loop
      perform public.notificar(u.id, 'sistema', 'contabil_pendencia', 'Empresa nova sem cadastro no Contábil',
        new.razao_social || ' foi cadastrada na Legalização e ainda não está na planilha do Contábil.',
        '/contabil?pendencias=1', 'normal', (select auth.uid()), 'legalizacao_empresas', new.id::text, null,
        'contabil_pendencia:' || new.id::text, jsonb_build_object('empresa_id', new.id), false);
    end loop;
  exception when others then
    -- Um aviso que falha nunca pode impedir o cadastro na Legalização.
    raise warning 'contabil_avisar_nova_empresa: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.contabil_avisar_nova_empresa() from public, anon, authenticated;

create or replace trigger trg_contabil_avisar_nova_empresa
  after insert on public.legalizacao_empresas
  for each row execute function public.contabil_avisar_nova_empresa();

-- ---------------------------------------------------------------------
-- Gestão de acessos (administrador do Contábil)
-- ---------------------------------------------------------------------
create or replace function public.contabil_membros()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'nome', p.nome, 'email', p.email, 'area', p.area, 'role', p.role,
           'admin_contabil', p.role = 'admin' or exists (select 1 from public.usuario_permissoes x where x.usuario_id = p.id and x.chave = 'dados.contabil.admin'),
           'acesso', (select to_jsonb(a) - 'id' from public.contabil_acessos a where a.usuario_id = p.id))
         order by p.nome), '[]'::jsonb)
  from public.profiles p
  where public.contabil_sou_admin() and p.ativo
    and (p.role = 'admin' or exists (select 1 from public.usuario_permissoes up where up.usuario_id = p.id and up.chave = 'tela.contabil'));
$$;

create or replace function public.contabil_definir_acesso(p_usuario uuid, p_config jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_modo text := coalesce(p_config ->> 'linhas_modo', 'todas');
begin
  if not public.contabil_sou_admin() then
    raise exception 'Só o administrador do Contábil define acessos.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.usuario_permissoes where usuario_id = p_usuario and chave = 'tela.contabil') then
    raise exception 'Esta pessoa não tem acesso à tela do Contábil. Peça ao administrador geral para liberar.' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles where id = p_usuario and role = 'admin')
     or (exists (select 1 from public.usuario_permissoes where usuario_id = p_usuario and chave = 'dados.contabil.admin') and not public.is_admin()) then
    raise exception 'Administradores veem tudo; não há o que restringir.' using errcode = '22023';
  end if;
  insert into public.contabil_acessos (usuario_id, abas, colunas_ocultas, colunas_leitura, linhas_modo, linhas_responsaveis, linhas_empresas,
                                       pode_editar, pode_criar, pode_excluir, pode_exportar, ver_segredos, atualizado_por)
  values (p_usuario,
          case when jsonb_typeof(p_config -> 'abas') = 'array' then array(select jsonb_array_elements_text(p_config -> 'abas')) end,
          case when jsonb_typeof(p_config -> 'colunas_ocultas') = 'object' then p_config -> 'colunas_ocultas' else '{}'::jsonb end,
          case when jsonb_typeof(p_config -> 'colunas_leitura') = 'object' then p_config -> 'colunas_leitura' else '{}'::jsonb end,
          v_modo,
          coalesce(array(select upper(btrim(x)) from jsonb_array_elements_text(coalesce(p_config -> 'linhas_responsaveis', '[]'::jsonb)) x where btrim(x) <> ''), '{}'),
          coalesce(array(select x::uuid from jsonb_array_elements_text(coalesce(p_config -> 'linhas_empresas', '[]'::jsonb)) x), '{}'),
          coalesce((p_config ->> 'pode_editar')::boolean, true), coalesce((p_config ->> 'pode_criar')::boolean, false),
          coalesce((p_config ->> 'pode_excluir')::boolean, false), coalesce((p_config ->> 'pode_exportar')::boolean, true),
          coalesce((p_config ->> 'ver_segredos')::boolean, false), (select auth.uid()))
  on conflict (usuario_id) do update set
    abas = excluded.abas, colunas_ocultas = excluded.colunas_ocultas, colunas_leitura = excluded.colunas_leitura,
    linhas_modo = excluded.linhas_modo, linhas_responsaveis = excluded.linhas_responsaveis, linhas_empresas = excluded.linhas_empresas,
    pode_editar = excluded.pode_editar, pode_criar = excluded.pode_criar, pode_excluir = excluded.pode_excluir,
    pode_exportar = excluded.pode_exportar, ver_segredos = excluded.ver_segredos, atualizado_por = excluded.atualizado_por;
end;
$$;

/** Responsáveis existentes na matriz (para a regra "só as minhas empresas"). */
create or replace function public.contabil_responsaveis()
returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(distinct upper(btrim(responsavel)) order by upper(btrim(responsavel))), '{}')
  from public.contabil_empresas
  where public.tem_permissao('tela.contabil') and nullif(btrim(responsavel), '') is not null;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'contabil_sou_admin()', 'contabil_acesso_efetivo()', 'contabil_planilha(text)', 'contabil_minhas_abas()',
    'contabil_salvar(text, text, uuid, text, jsonb)', 'contabil_anotar(text, text, uuid, text, text, text)',
    'contabil_revelar(text, uuid, text)', 'contabil_incluir_empresa(jsonb, uuid)', 'contabil_incluir_linha(text, jsonb, uuid)',
    'contabil_excluir(text, text, uuid)', 'contabil_pendencias()', 'contabil_buscar_empresas(text)',
    'contabil_membros()', 'contabil_definir_acesso(uuid, jsonb)', 'contabil_responsaveis()', 'contabil_tributacao_de(text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

/** Liga as empresas da matriz às da Legalização pelo CNPJ (usado após a carga inicial). */
create or replace function public.contabil_ligar_legalizacao()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v integer;
begin
  if not public.contabil_sou_admin() and (select auth.uid()) is not null then
    raise exception 'Só o administrador do Contábil.' using errcode = '42501';
  end if;
  update public.contabil_empresas c
     set empresa_id = l.id
    from public.legalizacao_empresas l
   where c.empresa_id is null and c.cnpj is not null and l.cnpj = c.cnpj
     and not exists (select 1 from public.contabil_empresas x where x.empresa_id = l.id);
  get diagnostics v = row_count;
  return v;
end;
$$;
revoke all on function public.contabil_ligar_legalizacao() from public, anon;
grant execute on function public.contabil_ligar_legalizacao() to authenticated;

/** Muda a situação da empresa na carteira (a cor da legenda). Quem edita a matriz pode mudar. */
create or replace function public.contabil_definir_categoria(p_id uuid, p_categoria text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  e public.contabil_empresas;
begin
  if not coalesce((v_acesso ->> 'pode_editar')::boolean, false)
     or not exists (select 1 from public.contabil_abas a where a.tipo = 'matriz' and public.contabil_aba_visivel(a, v_acesso)) then
    raise exception 'Você não pode mudar a situação da empresa.' using errcode = '42501';
  end if;
  if p_categoria not in ('ativa', 'demandas_mensais', 'suspensa', 'baixada', 'mei', 'nao_fazemos', 'transferida') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  select * into e from public.contabil_empresas where id = p_id;
  if not found or not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
    raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  update public.contabil_empresas set categoria = p_categoria where id = p_id;
end;
$$;
revoke all on function public.contabil_definir_categoria(uuid, text) from public, anon;
grant execute on function public.contabil_definir_categoria(uuid, text) to authenticated;
