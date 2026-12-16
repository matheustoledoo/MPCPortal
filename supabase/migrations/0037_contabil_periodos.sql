-- =====================================================================
-- PortalMPC — 0037: Contábil por mês, responsável ligado ao usuário,
-- substituição de funções e obrigações editáveis.
--
-- 1. Cada coluna tem um ESCOPO:
--      cadastro   → acompanha a empresa (CNPJ, tributação, responsável…);
--      mensal     → um valor por mês: cada mês começa em branco e os
--                   meses anteriores ficam guardados (conciliações,
--                   posição do fechamento, faturamento, distribuição…);
--      trimestral → um valor por trimestre (EFD-Reinf);
--      anual      → um valor por ano (ECD, ECF, livros, lucros);
--      legado     → colunas antigas "um mês por coluna" (fech_2026_01…),
--                   mantidas só para a tela anterior e como histórico.
--    Os valores por período ficam em `contabil_valores`. Nada é apagado:
--    os dados antigos continuam nas colunas legado e numa cópia de
--    segurança (`contabil_backup_0037`).
-- 2. Abas de lista (transferidas, baixadas, patrimônios) têm o mês de
--    registro de cada linha (`competencia`).
-- 3. Meses podem ser travados pelo administrador do Contábil.
-- 4. Responsável da empresa = usuário (`responsavel_id`), com transferência
--    total ou distribuída da carteira ("Substituir funções").
-- 5. Obrigações e prazos próprios do Contábil (`contabil_obrigacoes`),
--    ligados à célula de origem, à agenda central e às Tarefas.
-- Pode rodar mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Estrutura
-- ---------------------------------------------------------------------
alter table public.contabil_colunas add column if not exists escopo text not null default 'cadastro';
alter table public.contabil_colunas drop constraint if exists contabil_colunas_escopo;
alter table public.contabil_colunas add constraint contabil_colunas_escopo
  check (escopo in ('cadastro', 'anual', 'trimestral', 'mensal', 'legado'));
alter table public.contabil_colunas drop constraint if exists contabil_colunas_tipo;
alter table public.contabil_colunas add constraint contabil_colunas_tipo
  check (tipo in ('texto', 'longo', 'numero', 'moeda', 'data', 'mes', 'lista', 'status', 'segredo', 'soma', 'prazo', 'referencia', 'acumulado'));

alter table public.contabil_abas add column if not exists lista_modo text not null default 'acumulado';
alter table public.contabil_abas drop constraint if exists contabil_abas_lista_modo;
alter table public.contabil_abas add constraint contabil_abas_lista_modo check (lista_modo in ('mes', 'acumulado'));
alter table public.contabil_abas add column if not exists config jsonb not null default '{}'::jsonb;

alter table public.contabil_linhas add column if not exists competencia text;
alter table public.contabil_linhas drop constraint if exists contabil_linhas_competencia;
alter table public.contabil_linhas add constraint contabil_linhas_competencia
  check (competencia is null or competencia ~ '^\d{4}-(0[1-9]|1[0-2])$');
create index if not exists contabil_linhas_competencia_idx on public.contabil_linhas (aba_id, competencia);

alter table public.contabil_empresas add column if not exists responsavel_id uuid references public.profiles (id) on delete set null;
create index if not exists contabil_empresas_responsavel_id_idx on public.contabil_empresas (responsavel_id);

create table if not exists public.contabil_valores (
  id                  uuid primary key default gen_random_uuid(),
  aba_id              text not null references public.contabil_abas (id) on delete cascade,
  contabil_empresa_id uuid not null references public.contabil_empresas (id) on delete cascade,
  -- AAAA-MM (mensal) · AAAA-T1..T4 (trimestral) · AAAA (anual)
  periodo             text not null,
  dados               jsonb not null default '{}'::jsonb,
  notas               jsonb not null default '{}'::jsonb,
  created_by          uuid references public.profiles (id) on delete set null,
  updated_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (aba_id, contabil_empresa_id, periodo),
  constraint contabil_valores_periodo check (periodo ~ '^\d{4}(-(0[1-9]|1[0-2])|-T[1-4])?$'),
  constraint contabil_valores_dados check (jsonb_typeof(dados) = 'object')
);
create index if not exists contabil_valores_periodo_idx on public.contabil_valores (aba_id, periodo);

create table if not exists public.contabil_competencias (
  competencia text primary key,
  travada     boolean not null default false,
  travada_por uuid references public.profiles (id) on delete set null,
  travada_em  timestamptz,
  observacao  text,
  updated_at  timestamptz not null default now(),
  constraint contabil_competencias_formato check (competencia ~ '^\d{4}-(0[1-9]|1[0-2])$')
);

-- Carimbo de quem criou/alterou também nas tabelas novas.
create or replace function public.contabil_carimbo()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_table_name in ('contabil_empresas', 'contabil_linhas', 'contabil_valores', 'contabil_obrigacoes') then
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

create or replace trigger trg_contabil_valores_carimbo before insert or update on public.contabil_valores
  for each row execute function public.contabil_carimbo();
create or replace trigger trg_audit_contabil_valores after insert or update or delete on public.contabil_valores
  for each row execute function public.registrar_auditoria();
create or replace trigger trg_audit_contabil_competencias after insert or update or delete on public.contabil_competencias
  for each row execute function public.registrar_auditoria();

alter table public.contabil_valores enable row level security;
alter table public.contabil_competencias enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'contabil_valores' and policyname = 'contabil_valores_admin') then
    create policy contabil_valores_admin on public.contabil_valores for all to authenticated
      using (public.contabil_sou_admin()) with check (public.contabil_sou_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'contabil_competencias' and policyname = 'contabil_competencias_select') then
    create policy contabil_competencias_select on public.contabil_competencias for select to authenticated
      using (public.tem_permissao('tela.contabil'));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Ajudantes de período e de valor
-- ---------------------------------------------------------------------
create or replace function public.contabil_competencia_atual()
returns text language sql stable set search_path = ''
as $$ select to_char(public.hoje_brasil(), 'YYYY-MM') $$;

create or replace function public.contabil_periodo(p_escopo text, p_competencia text)
returns text language sql immutable set search_path = ''
as $$
  select case p_escopo
    when 'mensal' then p_competencia
    when 'trimestral' then left(p_competencia, 4) || '-T' || ((substr(p_competencia, 6, 2)::int + 2) / 3)
    when 'anual' then left(p_competencia, 4)
  end;
$$;

/** Célula com fórmula: {"f": "=...", "v": resultado}. Devolve só o resultado. */
create or replace function public.contabil_v(p jsonb)
returns jsonb language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(p) = 'object' and p ? 'f' then p -> 'v' else p end $$;

create or replace function public.contabil_competencia_ok(p text)
returns text language plpgsql immutable set search_path = ''
as $$
begin
  if p is null or p !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Mês inválido (use AAAA-MM).' using errcode = '22023';
  end if;
  return p;
end;
$$;

create or replace function public.contabil_mes_travado(p_competencia text)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select travada from public.contabil_competencias where competencia = p_competencia), false) $$;

/**
 * Dados visíveis de uma aba para quem pediu, só das colunas dos escopos
 * pedidos, com fórmulas resolvidas para o resultado e senhas mascaradas.
 */
create or replace function public.contabil_dados_visiveis(p_dados jsonb, p_aba text, p_acesso jsonb, p_escopos text[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(d.key,
           case when c.tipo = 'segredo' and not coalesce((p_acesso ->> 'ver_segredos')::boolean, false)
                     and nullif(btrim(d.value #>> '{}'), '') is not null
                then to_jsonb('••••••'::text) else public.contabil_v(d.value) end), '{}'::jsonb)
  from jsonb_each(coalesce(p_dados, '{}'::jsonb)) d
  join public.contabil_colunas_visiveis(p_aba, p_acesso) c on c.chave = d.key and c.escopo = any (p_escopos);
$$;

/** Fórmulas ({chave: "=..."}) das colunas visíveis. */
create or replace function public.contabil_formulas_visiveis(p_dados jsonb, p_aba text, p_acesso jsonb, p_escopos text[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(d.key, d.value ->> 'f'), '{}'::jsonb)
  from jsonb_each(coalesce(p_dados, '{}'::jsonb)) d
  join public.contabil_colunas_visiveis(p_aba, p_acesso) c on c.chave = d.key and c.escopo = any (p_escopos)
  where jsonb_typeof(d.value) = 'object' and d.value ? 'f' and c.tipo <> 'segredo';
$$;

/** Notas só das colunas visíveis dos escopos pedidos. */
create or replace function public.contabil_notas_visiveis(p_notas jsonb, p_aba text, p_acesso jsonb, p_escopos text[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb)
  from jsonb_each(coalesce(p_notas, '{}'::jsonb)) d
  join public.contabil_colunas_visiveis(p_aba, p_acesso) c on c.chave = d.key and c.escopo = any (p_escopos);
$$;

/** Dados de período de uma empresa numa aba, já mesclados (mensal + trimestral + anual). */
create or replace function public.contabil_dados_periodo(p_aba text, p_empresa uuid, p_competencia text, p_campo text default 'dados')
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb)
  from public.contabil_valores v
  cross join lateral jsonb_each(case when p_campo = 'notas' then v.notas else v.dados end) k
  where v.aba_id = p_aba and v.contabil_empresa_id = p_empresa
    and v.periodo in (p_competencia, public.contabil_periodo('trimestral', p_competencia), left(p_competencia, 4));
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'contabil_competencia_atual()', 'contabil_periodo(text, text)', 'contabil_v(jsonb)', 'contabil_competencia_ok(text)',
    'contabil_mes_travado(text)', 'contabil_dados_visiveis(jsonb, text, jsonb, text[])',
    'contabil_formulas_visiveis(jsonb, text, jsonb, text[])', 'contabil_notas_visiveis(jsonb, text, jsonb, text[])',
    'contabil_dados_periodo(text, uuid, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
  end loop;
end $$;
grant execute on function public.contabil_competencia_atual() to authenticated;

-- ---------------------------------------------------------------------
-- 3. Migração dos dados (uma vez): colunas "um mês por coluna" viram
--    colunas por período. Os valores antigos continuam onde estavam.
-- ---------------------------------------------------------------------
do $$
declare
  v_ja boolean := exists (select 1 from public.contabil_colunas where aba_id = 'fechamento' and chave = 'fechamento');
  m int;
  t int;
  k text;
begin
  if v_ja or not exists (select 1 from public.contabil_abas where id = 'fechamento') then
    return;
  end if;

  -- Cópia de segurança de tudo como estava.
  create table if not exists public.contabil_backup_0037 (
    tabela text, id uuid, aba_id text, dados jsonb, notas jsonb, copiado_em timestamptz default now());
  alter table public.contabil_backup_0037 enable row level security;
  insert into public.contabil_backup_0037 (tabela, id, aba_id, dados, notas)
    select 'contabil_empresas', id, null, dados, notas from public.contabil_empresas;
  insert into public.contabil_backup_0037 (tabela, id, aba_id, dados, notas)
    select 'contabil_linhas', id, aba_id, dados, notas from public.contabil_linhas;
  insert into public.contabil_backup_0037 (tabela, id, aba_id, dados, notas)
    select 'contabil_colunas', id, aba_id, to_jsonb(c), null from public.contabil_colunas c;

  -- Matriz ---------------------------------------------------------------
  -- Escopos: conciliações, RBT12 e movimento eram do mês 09/2026 (o próprio
  -- rótulo dizia "RBT 12 (09/2026)" e "Movimento 09/2026"); ECD, ECF,
  -- livros e declaração de responsabilidade são anuais (grupo "Anuais").
  update public.contabil_colunas set escopo = 'mensal' where aba_id = 'fechamento' and (chave like 'conc\_%' or chave in ('rbt12', 'movimento'));
  update public.contabil_colunas set rotulo = 'RBT 12' where aba_id = 'fechamento' and chave = 'rbt12' and rotulo = 'RBT 12 (09/2026)';
  update public.contabil_colunas set rotulo = 'Movimento' where aba_id = 'fechamento' and chave = 'movimento' and rotulo = 'Movimento 09/2026';
  update public.contabil_colunas set escopo = 'anual' where aba_id = 'fechamento' and chave in ('ecd', 'ecf', 'livros_diario_razao', 'declaracao_responsabilidade');
  update public.contabil_colunas set escopo = 'legado' where aba_id = 'fechamento' and chave ~ '^fech_\d{4}_\d{2}$';
  insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, escopo)
  values ('fechamento', 'fechamento', 'Posição do fechamento', 'status', 'Fechamento do mês',
          'Situação do fechamento contábil da empresa no mês selecionado.',
          array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado'],
          140, 315, 'mensal');

  for m in 1..12 loop
    k := 'fech_2026_' || lpad(m::text, 2, '0');
    insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados, notas)
    select 'fechamento', e.id, '2026-' || lpad(m::text, 2, '0'),
           jsonb_build_object('fechamento', e.dados -> k),
           case when e.notas ? k then jsonb_build_object('fechamento', e.notas -> k) else '{}'::jsonb end
    from public.contabil_empresas e where e.dados ? k
    on conflict (aba_id, contabil_empresa_id, periodo) do update
      set dados = public.contabil_valores.dados || excluded.dados, notas = public.contabil_valores.notas || excluded.notas;
  end loop;

  insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados, notas)
  select 'fechamento', e.id, '2026-09',
         (select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb) from jsonb_each(e.dados) d where d.key like 'conc\_%' or d.key in ('rbt12', 'movimento')),
         (select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb) from jsonb_each(e.notas) d where d.key like 'conc\_%' or d.key in ('rbt12', 'movimento'))
  from public.contabil_empresas e
  where exists (select 1 from jsonb_object_keys(e.dados) x where x like 'conc\_%' or x in ('rbt12', 'movimento'))
  on conflict (aba_id, contabil_empresa_id, periodo) do update
    set dados = public.contabil_valores.dados || excluded.dados, notas = public.contabil_valores.notas || excluded.notas;

  insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados, notas)
  select 'fechamento', e.id, '2026',
         (select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb) from jsonb_each(e.dados) d where d.key in ('ecd', 'ecf', 'livros_diario_razao', 'declaracao_responsabilidade')),
         (select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb) from jsonb_each(e.notas) d where d.key in ('ecd', 'ecf', 'livros_diario_razao', 'declaracao_responsabilidade'))
  from public.contabil_empresas e
  where e.dados ?| array['ecd', 'ecf', 'livros_diario_razao', 'declaracao_responsabilidade']
  on conflict (aba_id, contabil_empresa_id, periodo) do update
    set dados = public.contabil_valores.dados || excluded.dados, notas = public.contabil_valores.notas || excluded.notas;

  -- Faturamento ----------------------------------------------------------
  if exists (select 1 from public.contabil_abas where id = 'faturamento') then
    update public.contabil_colunas set escopo = 'legado' where aba_id = 'faturamento' and (chave ~ '^fat_\d{4}_\d{2}$' or chave ~ '^total_\d{4}$');
    insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, largura, ordem, escopo, formula)
    values ('faturamento', 'faturamento', 'Faturamento do mês', 'moeda', 'Faturamento', 'Faturamento lançado no mês selecionado.', 140, 65, 'mensal', null),
           ('faturamento', 'acumulado_ano', 'Acumulado no ano', 'acumulado', 'Faturamento',
            'Soma do faturamento de janeiro até o mês selecionado (calculado).', 150, 66, 'cadastro', '{"coluna": "faturamento"}'::jsonb);
    for m in 1..12 loop
      k := 'fat_2026_' || lpad(m::text, 2, '0');
      insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados, notas)
      select 'faturamento', li.contabil_empresa_id, '2026-' || lpad(m::text, 2, '0'),
             jsonb_build_object('faturamento', li.dados -> k),
             case when li.notas ? k then jsonb_build_object('faturamento', li.notas -> k) else '{}'::jsonb end
      from public.contabil_linhas li
      where li.aba_id = 'faturamento' and li.contabil_empresa_id is not null and li.dados ? k
      on conflict (aba_id, contabil_empresa_id, periodo) do update
        set dados = public.contabil_valores.dados || excluded.dados, notas = public.contabil_valores.notas || excluded.notas;
    end loop;
  end if;

  -- Lucros e Reinf ---------------------------------------------------------
  if exists (select 1 from public.contabil_abas where id = 'lucros_reinf') then
    update public.contabil_colunas set escopo = 'legado'
     where aba_id = 'lucros_reinf' and (chave ~ '^dist_\d{4}_\d{2}$' or chave ~ '_[1-4]tri$');
    update public.contabil_colunas set escopo = 'anual'
     where aba_id = 'lucros_reinf' and chave in ('lucro_acumulado_anteriores', 'resultado_exercicio', 'total_distribuido_ano', 'lucro_acum_proximo');
    insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, escopo)
    values ('lucros_reinf', 'distribuicao', 'Distribuição de lucros no mês', 'moeda', 'Mês', null, '{}', 150, 125, 'mensal'),
           ('lucros_reinf', 'fat_trimestre', 'Faturamento do trimestre', 'moeda', 'Trimestre (EFD-Reinf)', null, '{}', 150, 126, 'trimestral'),
           ('lucros_reinf', 'reinf', 'EFD-Reinf do trimestre', 'status', 'Trimestre (EFD-Reinf)', null, array['SIM', 'NÃO', 'VERIFICAR', 'FAZER'], 120, 127, 'trimestral'),
           ('lucros_reinf', 'pendencia_fiscal', 'Pendência fiscal', 'status', 'Trimestre (EFD-Reinf)', null, array['SIM', 'NÃO', 'TRANSFERIDA', 'SUSPENSA', 'BAIXADA'], 130, 128, 'trimestral'),
           ('lucros_reinf', 'validacao_ecac', 'Validação e-CAC (EFD-Reinf)', 'status', 'Trimestre (EFD-Reinf)', null, array['SIM', 'NÃO', 'N/A', 'RETIFICAR', 'NA MATRIZ'], 150, 129, 'trimestral'),
           ('lucros_reinf', 'processado_dp_tri', 'Processado no DP', 'texto', 'Trimestre (EFD-Reinf)', null, '{}', 150, 130, 'trimestral');

    for m in 1..12 loop
      k := 'dist_2026_' || lpad(m::text, 2, '0');
      insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados, notas)
      select 'lucros_reinf', li.contabil_empresa_id, '2026-' || lpad(m::text, 2, '0'),
             jsonb_build_object('distribuicao', li.dados -> k),
             case when li.notas ? k then jsonb_build_object('distribuicao', li.notas -> k) else '{}'::jsonb end
      from public.contabil_linhas li
      where li.aba_id = 'lucros_reinf' and li.contabil_empresa_id is not null and li.dados ? k
      on conflict (aba_id, contabil_empresa_id, periodo) do update
        set dados = public.contabil_valores.dados || excluded.dados, notas = public.contabil_valores.notas || excluded.notas;
    end loop;

    for t in 1..4 loop
      insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados, notas)
      select 'lucros_reinf', li.contabil_empresa_id, '2026-T' || t,
             jsonb_strip_nulls(jsonb_build_object(
               'fat_trimestre', li.dados -> ('fat_' || t || 'tri'),
               'reinf', li.dados -> ('reinf_' || t || 'tri'),
               'pendencia_fiscal', li.dados -> ('pendencia_fiscal_' || t || 'tri'),
               'validacao_ecac', li.dados -> ('validacao_ecac_' || t || 'tri'),
               'processado_dp_tri', li.dados -> ('processado_dp_' || t || 'tri'))),
             jsonb_strip_nulls(jsonb_build_object(
               'fat_trimestre', li.notas -> ('fat_' || t || 'tri'),
               'reinf', li.notas -> ('reinf_' || t || 'tri'),
               'pendencia_fiscal', li.notas -> ('pendencia_fiscal_' || t || 'tri'),
               'validacao_ecac', li.notas -> ('validacao_ecac_' || t || 'tri'),
               'processado_dp_tri', li.notas -> ('processado_dp_' || t || 'tri')))
      from public.contabil_linhas li
      where li.aba_id = 'lucros_reinf' and li.contabil_empresa_id is not null
        and li.dados ?| array['fat_' || t || 'tri', 'reinf_' || t || 'tri', 'pendencia_fiscal_' || t || 'tri', 'validacao_ecac_' || t || 'tri', 'processado_dp_' || t || 'tri']
      on conflict (aba_id, contabil_empresa_id, periodo) do update
        set dados = public.contabil_valores.dados || excluded.dados, notas = public.contabil_valores.notas || excluded.notas;
    end loop;

    insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados, notas)
    select 'lucros_reinf', li.contabil_empresa_id, '2026',
           (select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb) from jsonb_each(li.dados) d
             where d.key in ('lucro_acumulado_anteriores', 'resultado_exercicio', 'total_distribuido_ano', 'lucro_acum_proximo')),
           (select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb) from jsonb_each(li.notas) d
             where d.key in ('lucro_acumulado_anteriores', 'resultado_exercicio', 'total_distribuido_ano', 'lucro_acum_proximo'))
    from public.contabil_linhas li
    where li.aba_id = 'lucros_reinf' and li.contabil_empresa_id is not null
      and li.dados ?| array['lucro_acumulado_anteriores', 'resultado_exercicio', 'total_distribuido_ano', 'lucro_acum_proximo']
    on conflict (aba_id, contabil_empresa_id, periodo) do update
      set dados = public.contabil_valores.dados || excluded.dados, notas = public.contabil_valores.notas || excluded.notas;

    -- Prazos da EFD-Reinf por trimestre, como estavam nos títulos da planilha.
    update public.contabil_abas
       set config = config || jsonb_build_object('prazos_trimestre', jsonb_build_object(
             '2026-T1', '2026-05-15', '2026-T2', '2026-08-15', '2026-T3', '2026-11-16', '2026-T4', '2027-02-15'))
     where id = 'lucros_reinf';
  end if;

  -- Listas: mês de registro pela data do próprio evento, quando houver.
  update public.contabil_linhas set competencia = left(dados ->> 'data_baixa', 7)
   where aba_id = 'baixadas' and competencia is null and dados ->> 'data_baixa' ~ '^\d{4}-\d{2}-\d{2}$';
  update public.contabil_linhas set competencia = left(dados ->> 'data_transferencia', 7)
   where aba_id = 'transferidas' and competencia is null and dados ->> 'data_transferencia' ~ '^\d{4}-\d{2}-\d{2}$';
end $$;

-- Valores vazios gerados pela migração não precisam existir.
delete from public.contabil_valores where dados = '{}'::jsonb and notas = '{}'::jsonb;

-- ---------------------------------------------------------------------
-- 4. Responsável = usuário
-- ---------------------------------------------------------------------
/** Pessoas que podem ter carteira no Contábil: time Contábil ou quem tem a tela do Contábil. */
create or replace function public.contabil_pode_ser_responsavel(p uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles pr where pr.id = p and pr.ativo
                 and (pr.area = 'contabil' or exists (select 1 from public.usuario_permissoes u where u.usuario_id = pr.id and u.chave = 'tela.contabil')));
$$;
revoke all on function public.contabil_pode_ser_responsavel(uuid) from public, anon;

/** Mantém `responsavel` (nome exibido) e `responsavel_id` (usuário) sempre juntos. */
create or replace function public.contabil_resolver_responsavel()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome text;
  v_id uuid;
begin
  if tg_op = 'UPDATE' and new.responsavel_id is distinct from old.responsavel_id then
    if new.responsavel_id is null then
      new.responsavel := null;
    else
      select nome into v_nome from public.profiles where id = new.responsavel_id;
      new.responsavel := v_nome;
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' and new.responsavel_id is not null then
    select nome into new.responsavel from public.profiles where id = new.responsavel_id;
    return new;
  end if;
  if tg_op = 'INSERT' or new.responsavel is distinct from old.responsavel
     or (new.responsavel_id is null and nullif(btrim(new.responsavel), '') is not null) then
    if nullif(btrim(new.responsavel), '') is null then
      new.responsavel := null;
      new.responsavel_id := null;
      return new;
    end if;
    -- Nome completo igual; senão, primeiro nome igual e único entre as pessoas do Contábil.
    select pr.id, pr.nome into v_id, v_nome from public.profiles pr
     where pr.ativo and public.texto_normalizado(pr.nome) = public.texto_normalizado(btrim(new.responsavel))
     limit 1;
    if v_id is null then
      select (array_agg(pr.id))[1], (array_agg(pr.nome))[1] into v_id, v_nome
      from public.profiles pr
      where pr.ativo and public.contabil_pode_ser_responsavel(pr.id)
        and split_part(public.texto_normalizado(pr.nome), ' ', 1) = split_part(public.texto_normalizado(btrim(new.responsavel)), ' ', 1)
      having count(*) = 1;
    end if;
    new.responsavel_id := v_id;
    if v_id is not null then new.responsavel := v_nome; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.contabil_resolver_responsavel() from public, anon, authenticated;

create or replace trigger trg_contabil_empresas_responsavel
  before insert or update of responsavel, responsavel_id on public.contabil_empresas
  for each row execute function public.contabil_resolver_responsavel();

-- Liga as carteiras existentes (SABRINA → Sabrina Cristina, LUZIA → Luzia Borges,
-- DANIELA → Daniela Amaral, ANA CAROLINA → a única Ana do Contábil). "N/A" fica sem usuário.
update public.contabil_empresas set responsavel = responsavel
 where responsavel_id is null and nullif(btrim(responsavel), '') is not null and upper(btrim(responsavel)) <> 'N/A';

-- Opções da coluna Responsável = pessoas do Contábil (+ N/A, usado nos MEIs).
update public.contabil_colunas c
   set opcoes = coalesce((select array_agg(pr.nome order by pr.nome) from public.profiles pr where public.contabil_pode_ser_responsavel(pr.id)), '{}') || array['N/A']
 where c.campo_empresa = 'responsavel';

-- Se o nome de alguém mudar no cadastro de usuários, a planilha acompanha.
create or replace function public.contabil_nome_responsavel()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.nome is distinct from old.nome then
    update public.contabil_empresas set responsavel = new.nome where responsavel_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.contabil_nome_responsavel() from public, anon, authenticated;
create or replace trigger trg_profiles_contabil_nome after update of nome on public.profiles
  for each row execute function public.contabil_nome_responsavel();

/** Pessoas do Contábil com a carteira de cada uma (para filtros, painel e substituição). */
create or replace function public.contabil_pessoas()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', pr.id, 'nome', pr.nome, 'area', pr.area, 'ativo', pr.ativo,
           'admin_contabil', pr.role = 'admin' or exists (select 1 from public.usuario_permissoes x where x.usuario_id = pr.id and x.chave = 'dados.contabil.admin'),
           'empresas', (select count(*) from public.contabil_empresas e where e.responsavel_id = pr.id),
           'carteira', (select count(*) from public.contabil_empresas e where e.responsavel_id = pr.id and e.categoria in ('ativa', 'demandas_mensais', 'mei')))
         order by pr.ativo desc, pr.nome), '[]'::jsonb)
  from public.profiles pr
  where public.tem_permissao('tela.contabil')
    and ((pr.ativo and (pr.area = 'contabil' or exists (select 1 from public.usuario_permissoes u where u.usuario_id = pr.id and u.chave = 'tela.contabil')))
         or exists (select 1 from public.contabil_empresas e where e.responsavel_id = pr.id));
$$;
revoke all on function public.contabil_pessoas() from public, anon;
grant execute on function public.contabil_pessoas() to authenticated;

/**
 * Substituir funções: passa a carteira de uma pessoa para outra (total) ou
 * divide entre várias (p_mapa = {empresa_id: novo_responsavel_id}). Só o
 * administrador do Contábil. Também passa as obrigações abertas e ajusta os
 * acessos por responsável.
 */
create or replace function public.contabil_transferir_carteira(p_de uuid, p_mapa jsonb, p_obrigacoes boolean default true)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  v_qtd int := 0;
  v_destinos uuid[] := '{}';
  v_nome_de text;
  d uuid;
  v_obr int := 0;
begin
  if not public.contabil_sou_admin() then
    raise exception 'Só o administrador do Contábil pode substituir funções.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_mapa) <> 'object' then
    raise exception 'Distribuição inválida.' using errcode = '22023';
  end if;
  select nome into v_nome_de from public.profiles where id = p_de;

  for r in select key::uuid as empresa, value #>> '{}' as para from jsonb_each(p_mapa) loop
    if r.para is null or not public.contabil_pode_ser_responsavel(r.para::uuid) then
      raise exception 'Destino inválido: a pessoa precisa estar ativa e ter acesso ao Contábil.' using errcode = '22023';
    end if;
    update public.contabil_empresas set responsavel_id = r.para::uuid
     where id = r.empresa and responsavel_id is not distinct from p_de;
    if found then
      v_qtd := v_qtd + 1;
      if not (r.para::uuid = any (v_destinos)) then v_destinos := v_destinos || r.para::uuid; end if;
    end if;
  end loop;

  -- Obrigações abertas da pessoa vão para quem ficou com a empresa (ou para o primeiro destino).
  if p_obrigacoes and cardinality(v_destinos) > 0 then
    update public.contabil_obrigacoes o
       set responsavel_id = coalesce((select e.responsavel_id from public.contabil_empresas e where e.id = o.contabil_empresa_id and e.responsavel_id <> p_de), v_destinos[1])
     where o.responsavel_id = p_de and o.status = 'pendente';
    get diagnostics v_obr = row_count;
  end if;

  -- Acessos "só as empresas do responsável X": quem via a carteira de quem saiu passa a ver a de quem entrou.
  if v_nome_de is not null then
    foreach d in array v_destinos loop
      update public.contabil_acessos a
         set linhas_responsaveis = array(select distinct x from unnest(a.linhas_responsaveis || (select nome from public.profiles where id = d)) x)
       where exists (select 1 from unnest(a.linhas_responsaveis) x where upper(btrim(x)) = upper(btrim(v_nome_de)));
    end loop;
  end if;

  return jsonb_build_object('empresas', v_qtd, 'obrigacoes', v_obr, 'destinos', to_jsonb(v_destinos));
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Obrigações e prazos do Contábil
-- ---------------------------------------------------------------------
create table if not exists public.contabil_obrigacoes (
  id                  uuid primary key default gen_random_uuid(),
  titulo              text not null,
  descricao           text not null default '',
  categoria           text not null default 'Federal',
  contabil_empresa_id uuid references public.contabil_empresas (id) on delete cascade,
  competencia         text,
  vencimento          date not null,
  responsavel_id      uuid references public.profiles (id) on delete set null,
  status              text not null default 'pendente',
  concluido_em        timestamptz,
  concluido_por       uuid references public.profiles (id) on delete set null,
  -- De onde vem: a célula da planilha que esta obrigação acompanha.
  origem_aba          text references public.contabil_abas (id) on delete set null,
  origem_coluna       text,
  origem_linha_id     uuid references public.contabil_linhas (id) on delete set null,
  -- Valor gravado na célula de origem quando a obrigação é concluída (ex.: ENTREGUE).
  valor_ao_concluir   text,
  recorrencia         text not null default 'nenhuma',
  anterior_id         uuid references public.contabil_obrigacoes (id) on delete set null,
  tarefa_id           uuid references public.tarefas (id) on delete set null,
  created_by          uuid references public.profiles (id) on delete set null,
  updated_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint contabil_obrigacoes_titulo check (length(btrim(titulo)) between 1 and 160),
  constraint contabil_obrigacoes_categoria check (categoria in ('Federal', 'Estadual', 'Municipal', 'Trabalhista', 'Interna', 'Outro')),
  constraint contabil_obrigacoes_status check (status in ('pendente', 'concluido', 'cancelado')),
  constraint contabil_obrigacoes_recorrencia check (recorrencia in ('nenhuma', 'mensal', 'trimestral', 'anual')),
  constraint contabil_obrigacoes_competencia check (competencia is null or competencia ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
create index if not exists contabil_obrigacoes_venc_idx on public.contabil_obrigacoes (status, vencimento);
create index if not exists contabil_obrigacoes_empresa_idx on public.contabil_obrigacoes (contabil_empresa_id);
create index if not exists contabil_obrigacoes_tarefa_idx on public.contabil_obrigacoes (tarefa_id);

create or replace trigger trg_contabil_obrigacoes_carimbo before insert or update on public.contabil_obrigacoes
  for each row execute function public.contabil_carimbo();
create or replace trigger trg_audit_contabil_obrigacoes after insert or update or delete on public.contabil_obrigacoes
  for each row execute function public.registrar_auditoria();

alter table public.contabil_obrigacoes enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'contabil_obrigacoes' and policyname = 'contabil_obrigacoes_select') then
    create policy contabil_obrigacoes_select on public.contabil_obrigacoes for select to authenticated
      using (public.tem_permissao('tela.contabil') and (
        contabil_empresa_id is null
        or exists (select 1 from public.contabil_empresas e where e.id = contabil_empresa_id
                   and public.contabil_empresa_visivel(e.responsavel, e.id, public.contabil_acesso_efetivo()))));
    create policy contabil_obrigacoes_admin on public.contabil_obrigacoes for all to authenticated
      using (public.contabil_sou_admin()) with check (public.contabil_sou_admin());
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 6. Leitura da planilha por mês
-- ---------------------------------------------------------------------
drop function if exists public.contabil_planilha(text);

/**
 * Uma aba para quem pediu. Com p_competencia (AAAA-MM), a planilha do mês:
 * colunas de cadastro + valores daquele mês/trimestre/ano (um mês novo
 * começa em branco). Sem p_competencia, o formato anterior (tela antiga).
 */
create or replace function public.contabil_planilha(p_aba text, p_competencia text default null)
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
  v_acum jsonb;
  v_comp text;
  v_travada boolean;
  v_novas text[] := array['fechamento', 'faturamento', 'acumulado_ano', 'distribuicao', 'fat_trimestre', 'reinf', 'pendencia_fiscal', 'validacao_ecac', 'processado_dp_tri'];
  v_per text[] := array['mensal', 'trimestral', 'anual'];
  v_tudo text[] := array['cadastro', 'mensal', 'trimestral', 'anual'];
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then
    raise exception 'Você não tem acesso ao Contábil.' using errcode = '42501';
  end if;
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) then
    raise exception 'Aba não encontrada ou sem acesso.' using errcode = '42501';
  end if;

  -- Formato anterior (sem mês): como a tela antiga esperava.
  if p_competencia is null then
    select coalesce(jsonb_agg(to_jsonb(c) - 'created_at' - 'updated_at' || jsonb_build_object(
             'somente_leitura', not coalesce((v_acesso ->> 'pode_editar')::boolean, false)
                                or coalesce((v_acesso -> 'colunas_leitura' -> p_aba) ? c.chave, false)
                                or c.tipo in ('soma', 'prazo', 'referencia', 'acumulado'))
           order by c.ordem, c.rotulo), '[]'::jsonb),
           coalesce(array_agg(c.campo_empresa) filter (where c.campo_empresa is not null), '{}'),
           coalesce(jsonb_object_agg(c.chave, c.referencia) filter (where c.tipo = 'referencia' and c.referencia is not null), '{}'::jsonb)
      into v_colunas, v_campos, v_refs
    from public.contabil_colunas_visiveis(p_aba, v_acesso) c
    where not (c.chave = any (v_novas)) and c.tipo <> 'acumulado';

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
  end if;

  -- Planilha do mês ------------------------------------------------------
  v_comp := public.contabil_competencia_ok(p_competencia);
  v_travada := public.contabil_mes_travado(v_comp);

  select coalesce(jsonb_agg(to_jsonb(c) - 'created_at' - 'updated_at' || jsonb_build_object(
           'periodo', public.contabil_periodo(c.escopo, v_comp),
           'somente_leitura', not coalesce((v_acesso ->> 'pode_editar')::boolean, false)
                              or coalesce((v_acesso -> 'colunas_leitura' -> p_aba) ? c.chave, false)
                              or c.tipo in ('soma', 'prazo', 'referencia', 'acumulado')
                              or (v_travada and (c.escopo <> 'cadastro' or v_aba.tipo = 'lista')))
         order by c.ordem, c.rotulo), '[]'::jsonb),
         coalesce(array_agg(c.campo_empresa) filter (where c.campo_empresa is not null), '{}'),
         coalesce(jsonb_object_agg(c.chave, c.referencia) filter (where c.tipo = 'referencia' and c.referencia is not null), '{}'::jsonb),
         coalesce(jsonb_object_agg(c.chave, c.formula ->> 'coluna') filter (where c.tipo = 'acumulado' and c.formula ? 'coluna'), '{}'::jsonb)
    into v_colunas, v_campos, v_refs, v_acum
  from public.contabil_colunas_visiveis(p_aba, v_acesso) c
  where c.escopo <> 'legado';

  if v_aba.tipo = 'matriz' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', e.id, 'empresa_id', e.id, 'legalizacao_id', e.empresa_id,
             'codigo', case when 'codigo' = any (v_campos) then e.codigo end,
             'razao_social', e.razao_social,
             'cnpj', case when 'cnpj' = any (v_campos) then e.cnpj end,
             'responsavel', case when 'responsavel' = any (v_campos) then e.responsavel end,
             'responsavel_id', case when 'responsavel' = any (v_campos) then e.responsavel_id end,
             'categoria', e.categoria, 'cor', e.cor,
             'dados', public.contabil_dados_visiveis(e.dados, p_aba, v_acesso, array['cadastro'])
                      || public.contabil_dados_visiveis(per.dados, p_aba, v_acesso, v_per),
             'formulas', public.contabil_formulas_visiveis(e.dados, p_aba, v_acesso, array['cadastro'])
                      || public.contabil_formulas_visiveis(per.dados, p_aba, v_acesso, v_per),
             'notas', public.contabil_notas_visiveis(e.notas, p_aba, v_acesso, array['cadastro'])
                      || public.contabil_notas_visiveis(per.notas, p_aba, v_acesso, v_per),
             'updated_at', e.updated_at,
             'legalizacao', case when l.id is not null then jsonb_build_object('situacao', l.situacao, 'razao_social', l.razao_social, 'tributacao', l.tributacao, 'status', l.status) end)
           order by e.ordem, e.razao_social), '[]'::jsonb)
      into v_linhas
    from public.contabil_empresas e
    left join public.legalizacao_empresas l on l.id = e.empresa_id
    cross join lateral (select public.contabil_dados_periodo(p_aba, e.id, v_comp) as dados,
                               public.contabil_dados_periodo(p_aba, e.id, v_comp, 'notas') as notas) per
    where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);

  elsif v_aba.tipo = 'empresas' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', coalesce(li.id, e.id), 'linha_id', li.id, 'empresa_id', e.id, 'legalizacao_id', e.empresa_id,
             'codigo', e.codigo, 'razao_social', e.razao_social, 'cnpj', e.cnpj,
             'responsavel', e.responsavel, 'responsavel_id', e.responsavel_id,
             'categoria', e.categoria, 'cor', li.cor,
             'dados', public.contabil_dados_visiveis(coalesce(li.dados, '{}'::jsonb), p_aba, v_acesso, array['cadastro'])
                      || public.contabil_dados_visiveis(per.dados, p_aba, v_acesso, v_per)
                      -- Colunas que repetem a matriz (no mês escolhido, quando a coluna da matriz é por período).
                      || coalesce((select jsonb_object_agg(r.key, public.contabil_v(mz.dados -> (r.value #>> '{}')))
                                   from jsonb_each(v_refs) r where mz.dados ? (r.value #>> '{}')), '{}'::jsonb)
                      -- Acumulado no ano (janeiro até o mês escolhido).
                      || coalesce((select jsonb_object_agg(a.key, (
                                     select to_jsonb(round(sum((public.contabil_v(v.dados -> (a.value #>> '{}')) #>> '{}')::numeric), 2))
                                     from public.contabil_valores v
                                     where v.aba_id = p_aba and v.contabil_empresa_id = e.id
                                       and v.periodo between left(v_comp, 4) || '-01' and v_comp and v.periodo ~ '^\d{4}-\d{2}$'
                                       and jsonb_typeof(public.contabil_v(v.dados -> (a.value #>> '{}'))) = 'number'))
                                   from jsonb_each(v_acum) a), '{}'::jsonb),
             'formulas', public.contabil_formulas_visiveis(coalesce(li.dados, '{}'::jsonb), p_aba, v_acesso, array['cadastro'])
                      || public.contabil_formulas_visiveis(per.dados, p_aba, v_acesso, v_per),
             'notas', public.contabil_notas_visiveis(coalesce(li.notas, '{}'::jsonb), p_aba, v_acesso, array['cadastro'])
                      || public.contabil_notas_visiveis(per.notas, p_aba, v_acesso, v_per),
             'updated_at', coalesce(li.updated_at, e.updated_at))
           order by e.ordem, e.razao_social), '[]'::jsonb)
      into v_linhas
    from public.contabil_empresas e
    left join public.contabil_linhas li on li.aba_id = p_aba and li.contabil_empresa_id = e.id
    cross join lateral (select public.contabil_dados_periodo(p_aba, e.id, v_comp) as dados,
                               public.contabil_dados_periodo(p_aba, e.id, v_comp, 'notas') as notas) per
    cross join lateral (select e.dados || public.contabil_dados_periodo(v_matriz, e.id, v_comp) as dados) mz
    where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);

  elsif v_aba.tipo = 'lista' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', li.id, 'linha_id', li.id, 'empresa_id', li.contabil_empresa_id, 'legalizacao_id', e.empresa_id,
             'categoria', e.categoria, 'cor', li.cor, 'competencia', li.competencia,
             'dados', public.contabil_dados_visiveis(li.dados, p_aba, v_acesso, v_tudo),
             'formulas', public.contabil_formulas_visiveis(li.dados, p_aba, v_acesso, v_tudo),
             'notas', public.contabil_notas_visiveis(li.notas, p_aba, v_acesso, v_tudo),
             'updated_at', li.updated_at)
           order by li.ordem, li.created_at), '[]'::jsonb)
      into v_linhas
    from public.contabil_linhas li
    left join public.contabil_empresas e on e.id = li.contabil_empresa_id
    where li.aba_id = p_aba
      and (case when v_aba.lista_modo = 'mes' then li.competencia = v_comp
                else li.competencia is null or li.competencia <= v_comp end)
      and (case when e.id is not null then public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
                else coalesce((v_acesso ->> 'admin')::boolean, false) or v_acesso ->> 'linhas_modo' = 'todas' end);
  else
    v_linhas := '[]'::jsonb;
  end if;

  return jsonb_build_object('aba', to_jsonb(v_aba) - 'created_at' - 'updated_at', 'colunas', v_colunas, 'linhas', v_linhas,
                            'acesso', v_acesso, 'competencia', v_comp, 'travada', v_travada);
end;
$$;
revoke all on function public.contabil_planilha(text, text) from public, anon;
grant execute on function public.contabil_planilha(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Gravação por mês (célula, lote e nota)
-- ---------------------------------------------------------------------
drop function if exists public.contabil_salvar(text, text, uuid, text, jsonb);

create or replace function public.contabil_salvar(p_aba text, p_alvo text, p_id uuid, p_coluna text, p_valor jsonb, p_competencia text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  c public.contabil_colunas;
  e public.contabil_empresas;
  li public.contabil_linhas;
  v_formula boolean := jsonb_typeof(p_valor) = 'object' and p_valor ? 'f';
  v_texto text := nullif(btrim(coalesce(case when jsonb_typeof(p_valor) = 'object' and p_valor ? 'f' then p_valor ->> 'f' else p_valor #>> '{}' end, '')), '');
  v_valor jsonb;
  v_comp text := coalesce(p_competencia, public.contabil_competencia_atual());
  v_periodo text;
begin
  if p_competencia is not null then perform public.contabil_competencia_ok(p_competencia); end if;
  if v_formula then
    if v_texto is null or left(v_texto, 1) <> '=' then
      raise exception 'Fórmula inválida: comece com "=".' using errcode = '22023';
    end if;
    if jsonb_typeof(coalesce(p_valor -> 'v', 'null'::jsonb)) not in ('string', 'number', 'boolean', 'null') then
      raise exception 'Resultado de fórmula inválido.' using errcode = '22023';
    end if;
    v_valor := jsonb_build_object('f', v_texto, 'v', coalesce(p_valor -> 'v', 'null'::jsonb));
  else
    v_valor := case when p_valor is null or jsonb_typeof(p_valor) = 'null' or v_texto is null then null else p_valor end;
  end if;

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
     or c.tipo in ('soma', 'prazo', 'referencia', 'acumulado') then
    raise exception 'Você não pode alterar a coluna "%".', c.rotulo using errcode = '42501';
  end if;
  if c.tipo = 'segredo' and (not coalesce((v_acesso ->> 'ver_segredos')::boolean, false) or v_formula) then
    raise exception 'Você não pode alterar senhas.' using errcode = '42501';
  end if;
  if v_formula and c.campo_empresa is not null then
    raise exception 'A coluna "%" não aceita fórmula.', c.rotulo using errcode = '22023';
  end if;
  if length(coalesce(v_texto, '')) > 5000 then
    raise exception 'Texto muito longo (máximo de 5.000 caracteres).' using errcode = '22023';
  end if;
  -- Coluna por período: grava no mês/trimestre/ano da competência.
  if c.escopo in ('mensal', 'trimestral', 'anual') and (p_competencia is not null or c.chave in ('fechamento', 'faturamento', 'distribuicao', 'fat_trimestre', 'reinf', 'pendencia_fiscal', 'validacao_ecac', 'processado_dp_tri')) then
    v_periodo := public.contabil_periodo(c.escopo, v_comp);
    if public.contabil_mes_travado(v_comp) then
      raise exception 'O mês %/% está travado: peça ao administrador do Contábil para destravar.', substr(v_comp, 6, 2), left(v_comp, 4) using errcode = '42501';
    end if;
  end if;

  if p_alvo = 'empresa' then
    if v_aba.tipo <> 'matriz' then raise exception 'Alvo inválido.' using errcode = '22023'; end if;
    select * into e from public.contabil_empresas where id = p_id;
    if not found or not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
      raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501';
    end if;
    if v_periodo is not null then
      insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados)
      values (p_aba, e.id, v_periodo, case when v_valor is null then '{}'::jsonb else jsonb_build_object(p_coluna, v_valor) end)
      on conflict (aba_id, contabil_empresa_id, periodo) do update
        set dados = case when v_valor is null then public.contabil_valores.dados - p_coluna
                         else jsonb_set(public.contabil_valores.dados, array[p_coluna], v_valor) end;
    elsif c.campo_empresa is not null then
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
    select * into e from public.contabil_empresas where id = p_id;
    if not found or not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
      raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501';
    end if;
    if v_periodo is not null then
      insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados)
      values (p_aba, e.id, v_periodo, case when v_valor is null then '{}'::jsonb else jsonb_build_object(p_coluna, v_valor) end)
      on conflict (aba_id, contabil_empresa_id, periodo) do update
        set dados = case when v_valor is null then public.contabil_valores.dados - p_coluna
                         else jsonb_set(public.contabil_valores.dados, array[p_coluna], v_valor) end;
      return jsonb_build_object('ok', true, 'id', null);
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
  if v_aba.tipo = 'lista' and li.competencia is not null and public.contabil_mes_travado(li.competencia) then
    raise exception 'O mês desta linha está travado.' using errcode = '42501';
  end if;
  if v_periodo is not null and v_aba.tipo = 'empresas' then
    insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados)
    values (p_aba, li.contabil_empresa_id, v_periodo, case when v_valor is null then '{}'::jsonb else jsonb_build_object(p_coluna, v_valor) end)
    on conflict (aba_id, contabil_empresa_id, periodo) do update
      set dados = case when v_valor is null then public.contabil_valores.dados - p_coluna
                       else jsonb_set(public.contabil_valores.dados, array[p_coluna], v_valor) end;
    return jsonb_build_object('ok', true, 'id', li.id);
  end if;
  update public.contabil_linhas
     set dados = case when v_valor is null then dados - p_coluna else jsonb_set(dados, array[p_coluna], v_valor) end
   where id = li.id;
  return jsonb_build_object('ok', true, 'id', li.id);
end;
$$;
revoke all on function public.contabil_salvar(text, text, uuid, text, jsonb, text) from public, anon;
grant execute on function public.contabil_salvar(text, text, uuid, text, jsonb, text) to authenticated;

/**
 * Várias células de uma vez (importação de planilha e recálculo de fórmulas).
 * p_itens = [{"alvo": "empresa"|"linha", "id": uuid, "dados": {coluna: valor}}].
 * Cada célula passa pelas mesmas regras de contabil_salvar; o que for recusado
 * volta em "erros" e o resto é gravado.
 */
create or replace function public.contabil_salvar_lote(p_aba text, p_competencia text, p_itens jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  it jsonb;
  k record;
  v_ok int := 0;
  v_erros jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) > 5000 then
    raise exception 'Lote inválido (até 5.000 linhas por vez).' using errcode = '22023';
  end if;
  for it in select * from jsonb_array_elements(p_itens) loop
    for k in select * from jsonb_each(coalesce(it -> 'dados', '{}'::jsonb)) loop
      begin
        perform public.contabil_salvar(p_aba, it ->> 'alvo', (it ->> 'id')::uuid, k.key, k.value, p_competencia);
        v_ok := v_ok + 1;
      exception when others then
        v_erros := v_erros || jsonb_build_object('id', it ->> 'id', 'coluna', k.key, 'erro', sqlerrm);
      end;
    end loop;
  end loop;
  return jsonb_build_object('gravadas', v_ok, 'erros', v_erros);
end;
$$;
revoke all on function public.contabil_salvar_lote(text, text, jsonb) from public, anon;
grant execute on function public.contabil_salvar_lote(text, text, jsonb) to authenticated;

drop function if exists public.contabil_anotar(text, text, uuid, text, text, text);
create or replace function public.contabil_anotar(p_aba text, p_alvo text, p_id uuid, p_coluna text, p_nota text, p_cor text default null, p_competencia text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_esc text;
  v_emp uuid;
begin
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) or not coalesce((v_acesso ->> 'pode_editar')::boolean, false) then
    raise exception 'Sem permissão para anotar nesta aba.' using errcode = '42501';
  end if;
  if length(coalesce(v_nota, '')) > 2000 then
    raise exception 'Nota muito longa (máximo de 2.000 caracteres).' using errcode = '22023';
  end if;
  if p_cor is not null and p_cor <> '' and p_cor !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Cor inválida.' using errcode = '22023';
  end if;
  if p_coluna is not null then
    select escopo into v_esc from public.contabil_colunas_visiveis(p_aba, v_acesso) x where x.chave = p_coluna;
  end if;

  -- Nota de coluna por período: fica no mês/trimestre/ano.
  if p_competencia is not null and v_esc in ('mensal', 'trimestral', 'anual') then
    perform public.contabil_competencia_ok(p_competencia);
    if p_alvo = 'empresa' then
      select id into v_emp from public.contabil_empresas e where e.id = p_id and public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);
    else
      select coalesce(li.contabil_empresa_id, e.id) into v_emp
      from (select p_id as id) x
      left join public.contabil_linhas li on li.id = x.id and li.aba_id = p_aba
      left join public.contabil_empresas e on e.id = x.id
      where coalesce(li.contabil_empresa_id, e.id) is not null;
      if v_emp is not null and not exists (select 1 from public.contabil_empresas e where e.id = v_emp and public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)) then
        v_emp := null;
      end if;
    end if;
    if v_emp is null then raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501'; end if;
    insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, notas)
    values (p_aba, v_emp, public.contabil_periodo(v_esc, p_competencia), case when v_nota is null then '{}'::jsonb else jsonb_build_object(p_coluna, v_nota) end)
    on conflict (aba_id, contabil_empresa_id, periodo) do update
      set notas = case when v_nota is null then public.contabil_valores.notas - p_coluna else jsonb_set(public.contabil_valores.notas, array[p_coluna], to_jsonb(v_nota)) end;
    return;
  end if;

  if p_alvo = 'empresa' then
    update public.contabil_empresas
       set notas = case when p_coluna is null then notas when v_nota is null then notas - p_coluna else jsonb_set(notas, array[p_coluna], to_jsonb(v_nota)) end,
           cor = case when p_cor is null then cor else nullif(p_cor, '') end
     where id = p_id and public.contabil_empresa_visivel(responsavel, id, v_acesso);
  else
    update public.contabil_linhas li
       set notas = case when p_coluna is null then notas when v_nota is null then notas - p_coluna else jsonb_set(notas, array[p_coluna], to_jsonb(v_nota)) end,
           cor = case when p_cor is null then cor else nullif(p_cor, '') end
     where li.id = p_id and li.aba_id = p_aba
       and (li.contabil_empresa_id is null or exists (select 1 from public.contabil_empresas e where e.id = li.contabil_empresa_id and public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)));
  end if;
  if not found then
    raise exception 'Linha não encontrada ou sem acesso.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.contabil_anotar(text, text, uuid, text, text, text, text) from public, anon;
grant execute on function public.contabil_anotar(text, text, uuid, text, text, text, text) to authenticated;

-- Linha nova numa lista: registrada no mês em que se está trabalhando.
drop function if exists public.contabil_incluir_linha(text, jsonb, uuid);
create or replace function public.contabil_incluir_linha(p_aba text, p_dados jsonb, p_empresa uuid default null, p_competencia text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  v_id uuid;
  v_comp text := coalesce(p_competencia, public.contabil_competencia_atual());
begin
  perform public.contabil_competencia_ok(v_comp);
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or v_aba.tipo <> 'lista' or not public.contabil_aba_visivel(v_aba, v_acesso) then
    raise exception 'Aba inválida ou sem acesso.' using errcode = '42501';
  end if;
  if not (coalesce((v_acesso ->> 'admin')::boolean, false) or coalesce((v_acesso ->> 'pode_criar')::boolean, false)) then
    raise exception 'Você não pode incluir linhas.' using errcode = '42501';
  end if;
  if public.contabil_mes_travado(v_comp) then
    raise exception 'O mês está travado.' using errcode = '42501';
  end if;
  insert into public.contabil_linhas (aba_id, contabil_empresa_id, dados, ordem, competencia)
  values (p_aba, p_empresa,
          coalesce((select jsonb_object_agg(d.key, d.value) from jsonb_each(coalesce(p_dados, '{}'::jsonb)) d
                    join public.contabil_colunas_visiveis(p_aba, v_acesso) c on c.chave = d.key
                    where c.tipo not in ('soma', 'prazo', 'referencia', 'acumulado', 'segredo') and nullif(btrim(d.value #>> '{}'), '') is not null), '{}'::jsonb),
          coalesce((select max(ordem) from public.contabil_linhas where aba_id = p_aba), 0) + 1, v_comp)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.contabil_incluir_linha(text, jsonb, uuid, text) from public, anon;
grant execute on function public.contabil_incluir_linha(text, jsonb, uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Meses: travar, informações e série para gráficos
-- ---------------------------------------------------------------------
create or replace function public.contabil_meses(p_ano int)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'competencia', m.c,
           'travada', coalesce(cc.travada, false),
           'travada_por', (select nome from public.profiles where id = cc.travada_por),
           'travada_em', cc.travada_em,
           'valores', (select count(*) from public.contabil_valores v where v.periodo = m.c)) order by m.c), '[]'::jsonb)
  from (select p_ano::text || '-' || lpad(i::text, 2, '0') as c from generate_series(1, 12) i) m
  left join public.contabil_competencias cc on cc.competencia = m.c
  where public.tem_permissao('tela.contabil');
$$;
revoke all on function public.contabil_meses(int) from public, anon;
grant execute on function public.contabil_meses(int) to authenticated;

create or replace function public.contabil_travar_mes(p_competencia text, p_travar boolean, p_observacao text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.contabil_sou_admin() then
    raise exception 'Só o administrador do Contábil trava ou destrava um mês.' using errcode = '42501';
  end if;
  perform public.contabil_competencia_ok(p_competencia);
  insert into public.contabil_competencias (competencia, travada, travada_por, travada_em, observacao)
  values (p_competencia, p_travar, case when p_travar then auth.uid() end, case when p_travar then now() end, nullif(btrim(p_observacao), ''))
  on conflict (competencia) do update
    set travada = excluded.travada, travada_por = excluded.travada_por, travada_em = excluded.travada_em,
        observacao = coalesce(excluded.observacao, public.contabil_competencias.observacao), updated_at = now();
end;
$$;
revoke all on function public.contabil_travar_mes(text, boolean, text) from public, anon;
grant execute on function public.contabil_travar_mes(text, boolean, text) to authenticated;

/** Valores de algumas colunas por período (para os gráficos do ano), só das empresas e colunas visíveis. */
create or replace function public.contabil_serie(p_aba text, p_ano int, p_colunas text[])
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  v_cols text[];
begin
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) then
    raise exception 'Aba não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  select coalesce(array_agg(c.chave), '{}') into v_cols
  from public.contabil_colunas_visiveis(p_aba, v_acesso) c
  where c.chave = any (p_colunas) and c.escopo in ('mensal', 'trimestral', 'anual') and c.tipo <> 'segredo';

  return (select coalesce(jsonb_agg(jsonb_build_object('empresa_id', v.contabil_empresa_id, 'periodo', v.periodo,
                   'dados', (select coalesce(jsonb_object_agg(d.key, public.contabil_v(d.value)), '{}'::jsonb)
                             from jsonb_each(v.dados) d where d.key = any (v_cols)))), '[]'::jsonb)
          from public.contabil_valores v
          join public.contabil_empresas e on e.id = v.contabil_empresa_id
          where v.aba_id = p_aba and left(v.periodo, 4) = p_ano::text
            and v.dados ?| v_cols
            and public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso));
end;
$$;
revoke all on function public.contabil_serie(text, int, text[]) from public, anon;
grant execute on function public.contabil_serie(text, int, text[]) to authenticated;

/** Mês em trabalho: o último mês com alguma posição de fechamento lançada (ou o mês atual). */
create or replace function public.contabil_mes_em_trabalho()
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select max(v.periodo) from public.contabil_valores v
                   where v.aba_id = (select id from public.contabil_abas where tipo = 'matriz' limit 1)
                     and v.periodo ~ '^\d{4}-\d{2}$'
                     and public.contabil_classe_fechamento(public.contabil_v(v.dados -> 'fechamento') #>> '{}') in ('encerrado', 'andamento', 'pendente')
                     and v.periodo <= public.contabil_competencia_atual()),
                  public.contabil_competencia_atual());
$$;
revoke all on function public.contabil_mes_em_trabalho() from public, anon;
grant execute on function public.contabil_mes_em_trabalho() to authenticated;

-- Resumo para o Início, agora a partir da posição do fechamento do mês.
drop function if exists public.contabil_resumo();
create or replace function public.contabil_resumo(p_competencia text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_matriz public.contabil_abas;
  v_comp text;
  v_res jsonb;
  v_ver boolean;
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then
    return null;
  end if;
  select * into v_matriz from public.contabil_abas where tipo = 'matriz' limit 1;
  if not public.contabil_aba_visivel(v_matriz, v_acesso) then
    return jsonb_build_object('carteira', null);
  end if;
  v_comp := coalesce(p_competencia, public.contabil_mes_em_trabalho());
  perform public.contabil_competencia_ok(v_comp);
  v_ver := exists (select 1 from public.contabil_colunas_visiveis(v_matriz.id, v_acesso) c where c.chave = 'fechamento');

  with base as (
    select e.*, case when v_ver then public.contabil_classe_fechamento(public.contabil_v(v.dados -> 'fechamento') #>> '{}') else 'vazio' end as classe
    from public.contabil_empresas e
    left join public.contabil_valores v on v.aba_id = v_matriz.id and v.contabil_empresa_id = e.id and v.periodo = v_comp
    where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
  )
  select jsonb_build_object(
           'carteira', count(*) filter (where categoria in ('ativa', 'demandas_mensais', 'mei')),
           'total', count(*),
           -- 'competencia' no formato antigo (chave da coluna) para a tela anterior; 'mes' = AAAA-MM.
           'competencia', case when v_ver then 'fech_' || replace(v_comp, '-', '_') end,
           'mes', case when v_ver then v_comp end,
           'encerradas', count(*) filter (where classe = 'encerrado'),
           'pendentes', count(*) filter (where classe = 'pendente'),
           'andamento', count(*) filter (where classe = 'andamento'),
           'base', count(*) filter (where classe in ('encerrado', 'pendente', 'andamento')
                     or (classe = 'vazio' and categoria in ('ativa', 'demandas_mensais', 'mei')
                         and coalesce(nullif(left(dados ->> 'inicio', 7), ''), '0000-00') <= v_comp
                         and coalesce(nullif(left(dados ->> 'saida', 7), ''), '9999-99') >= v_comp)))
    into v_res
  from base;

  return v_res || jsonb_build_object(
    'prazos', (select coalesce(jsonb_agg(jsonb_build_object('titulo', ev.titulo, 'data', ev.data) order by ev.data), '[]'::jsonb)
               from (select ev.titulo, ev.data from public.calendario_eventos ev
                     where ev.modulo = 'contabil' and ev.status = 'pendente' and ev.data <= public.hoje_brasil() + 45
                     order by ev.data limit 5) ev));
end;
$$;
revoke all on function public.contabil_resumo(text) from public, anon;
grant execute on function public.contabil_resumo(text) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Ficha 360 com o mês escolhido e a série do ano
-- ---------------------------------------------------------------------
drop function if exists public.contabil_ficha(uuid);
create or replace function public.contabil_ficha(p_id uuid, p_competencia text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  e public.contabil_empresas;
  a public.contabil_abas;
  v_abas jsonb := '[]'::jsonb;
  v_colunas jsonb;
  v_linhas jsonb;
  v_ids text[];
  v_hist jsonb;
  v_rotulos jsonb := '{}'::jsonb;
  v_leg jsonb;
  v_segredos text[];
  v_comp text;
  v_per text[] := array['mensal', 'trimestral', 'anual'];
  -- Sem mês (tela anterior): inclui as colunas antigas "um mês por coluna".
  v_cad text[] := case when p_competencia is null then array['cadastro', 'legado'] else array['cadastro'] end;
  v_serie jsonb;
  v_matriz text := (select id from public.contabil_abas where tipo = 'matriz' limit 1);
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then
    raise exception 'Você não tem acesso ao Contábil.' using errcode = '42501';
  end if;
  select * into e from public.contabil_empresas where id = p_id;
  if not found or not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
    raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  v_comp := coalesce(p_competencia, public.contabil_mes_em_trabalho());
  perform public.contabil_competencia_ok(v_comp);
  v_ids := array[e.id::text];

  for a in select * from public.contabil_abas x where x.tipo <> 'referencia' and public.contabil_aba_visivel(x, v_acesso) order by x.ordem loop
    v_segredos := coalesce(array(select c.chave from public.contabil_colunas c where c.aba_id = a.id and c.tipo = 'segredo'), '{}');
    select coalesce(jsonb_agg(jsonb_build_object('chave', c.chave, 'rotulo', c.rotulo, 'tipo', c.tipo, 'grupo', c.grupo, 'escopo', c.escopo,
                                                 'campo_empresa', c.campo_empresa, 'referencia', c.referencia, 'formula', c.formula)
                              order by c.ordem) filter (where c.tipo <> 'segredo' and c.escopo = any (v_cad || v_per)), '[]'::jsonb),
           v_rotulos || jsonb_build_object(a.id, coalesce(jsonb_object_agg(c.chave, c.rotulo) filter (where c.tipo <> 'segredo'), '{}'::jsonb))
      into v_colunas, v_rotulos
    from public.contabil_colunas_visiveis(a.id, v_acesso) c;

    if a.tipo = 'matriz' then
      v_linhas := jsonb_build_array(jsonb_build_object('id', e.id,
        'dados', (public.contabil_dados_visiveis(e.dados, a.id, v_acesso, v_cad)
                  || public.contabil_dados_visiveis(public.contabil_dados_periodo(a.id, e.id, v_comp), a.id, v_acesso, v_per)) - v_segredos,
        'notas', e.notas, 'updated_at', e.updated_at));
    elsif a.tipo = 'empresas' then
      select coalesce(jsonb_agg(jsonb_build_object('id', coalesce(li.id, e.id),
               'dados', (public.contabil_dados_visiveis(coalesce(li.dados, '{}'::jsonb), a.id, v_acesso, v_cad)
                         || public.contabil_dados_visiveis(public.contabil_dados_periodo(a.id, e.id, v_comp), a.id, v_acesso, v_per)) - v_segredos
                        || coalesce((select jsonb_object_agg(c.chave, public.contabil_v((e.dados || public.contabil_dados_periodo(v_matriz, e.id, v_comp)) -> c.referencia))
                                     from public.contabil_colunas_visiveis(a.id, v_acesso) c
                                     where c.tipo = 'referencia' and c.referencia is not null
                                       and (e.dados || public.contabil_dados_periodo(v_matriz, e.id, v_comp)) ? c.referencia), '{}'::jsonb),
               'notas', coalesce(li.notas, '{}'::jsonb), 'updated_at', coalesce(li.updated_at, e.updated_at))), '[]'::jsonb),
             v_ids || coalesce(array_agg(li.id::text) filter (where li.id is not null), '{}')
        into v_linhas, v_ids
      from (select 1) um
      left join public.contabil_linhas li on li.aba_id = a.id and li.contabil_empresa_id = e.id;
    else
      select coalesce(jsonb_agg(jsonb_build_object('id', li.id, 'competencia', li.competencia,
               'dados', public.contabil_dados_visiveis(li.dados, a.id, v_acesso, array['cadastro', 'mensal', 'trimestral', 'anual']) - v_segredos,
               'notas', li.notas, 'updated_at', li.updated_at) order by li.ordem), '[]'::jsonb),
             v_ids || coalesce(array_agg(li.id::text), '{}')
        into v_linhas, v_ids
      from public.contabil_linhas li
      where li.aba_id = a.id
        and (li.contabil_empresa_id = e.id
             or (li.contabil_empresa_id is null and e.cnpj is not null
                 and regexp_replace(upper(coalesce(li.dados ->> 'cnpj', '')), '[^0-9A-Z]', '', 'g') = e.cnpj));
    end if;
    v_abas := v_abas || jsonb_build_object('aba', jsonb_build_object('id', a.id, 'nome', a.nome, 'tipo', a.tipo),
                                           'colunas', v_colunas, 'linhas', v_linhas);
  end loop;

  -- Série do ano da competência (posição do fechamento, faturamento…), por período.
  select coalesce(jsonb_agg(jsonb_build_object('aba', v.aba_id, 'periodo', v.periodo,
           'dados', (select coalesce(jsonb_object_agg(d.key, public.contabil_v(d.value)), '{}'::jsonb)
                     from jsonb_each(v.dados) d
                     join public.contabil_colunas_visiveis(v.aba_id, v_acesso) c on c.chave = d.key and c.tipo <> 'segredo'))
           order by v.aba_id, v.periodo), '[]'::jsonb)
    into v_serie
  from public.contabil_valores v
  join public.contabil_abas ab on ab.id = v.aba_id
  where v.contabil_empresa_id = e.id and left(v.periodo, 4) = left(v_comp, 4) and public.contabil_aba_visivel(ab, v_acesso);

  select coalesce(array_agg(v.id::text), '{}') || v_ids into v_ids from public.contabil_valores v where v.contabil_empresa_id = e.id;

  select coalesce(jsonb_agg(h order by h ->> 'quando' desc), '[]'::jsonb) into v_hist
  from (
    select jsonb_build_object(
             'quando', l.created_at, 'quem', coalesce(l.usuario_nome, l.usuario_email, 'Importação / sistema'), 'acao', l.acao,
             'aba', case when l.tabela = 'contabil_empresas' then v_matriz else coalesce(l.dados_novos ->> 'aba_id', l.dados_anteriores ->> 'aba_id') end,
             'periodo', coalesce(l.dados_novos ->> 'periodo', l.dados_anteriores ->> 'periodo'),
             'mudancas', (
               select coalesce(jsonb_agg(jsonb_build_object('chave', k.key, 'antes', public.contabil_v(l.dados_anteriores -> 'dados' -> k.key), 'depois', public.contabil_v(l.dados_novos -> 'dados' -> k.key))), '[]'::jsonb)
               from (select key from jsonb_each(coalesce(l.dados_novos -> 'dados', '{}'::jsonb))
                     union select key from jsonb_each(coalesce(l.dados_anteriores -> 'dados', '{}'::jsonb))) k
               where (l.dados_anteriores -> 'dados' -> k.key) is distinct from (l.dados_novos -> 'dados' -> k.key)
             ),
             'campos', to_jsonb(l.campos_alterados)) h
    from public.audit_logs l
    where l.tabela in ('contabil_empresas', 'contabil_linhas', 'contabil_valores') and l.registro_id = any (v_ids)
      and l.acao::text in ('INSERT', 'UPDATE')
    order by l.created_at desc
    limit 80
  ) x;

  select coalesce(jsonb_agg(h || jsonb_build_object('mudancas', (
           select coalesce(jsonb_agg(m || jsonb_build_object('rotulo', v_rotulos -> (h ->> 'aba') ->> (m ->> 'chave'))), '[]'::jsonb)
           from jsonb_array_elements(h -> 'mudancas') m
           where (v_rotulos -> (h ->> 'aba')) ? (m ->> 'chave')))), '[]'::jsonb)
    into v_hist
  from jsonb_array_elements(v_hist) h;

  if e.empresa_id is not null and public.tem_permissao('tela.legalizacao') then
    select jsonb_build_object('id', l.id, 'razao_social', l.razao_social, 'cidade', l.cidade, 'tributacao', l.tributacao,
             'situacao', l.situacao, 'status', l.status, 'data_inicio', l.data_inicio, 'data_saida', l.data_saida,
             'alvara', l.alvara, 'avcb_clcb_validade', l.avcb_clcb_validade, 'vigilancia_sanitaria_validade', l.vigilancia_sanitaria_validade,
             'processos_abertos', l.processos_abertos, 'processo_proximo_prazo', l.processo_proximo_prazo,
             'socio', l.socio, 'seguimento', l.seguimento)
      into v_leg
    from public.legalizacao_empresas l where l.id = e.empresa_id;
  end if;

  return jsonb_build_object(
    'empresa', jsonb_build_object('id', e.id, 'codigo', e.codigo, 'razao_social', e.razao_social, 'cnpj', e.cnpj,
                                  'responsavel', e.responsavel, 'responsavel_id', e.responsavel_id, 'categoria', e.categoria, 'cor', e.cor,
                                  'legalizacao_id', e.empresa_id, 'created_at', e.created_at, 'updated_at', e.updated_at),
    'competencia', v_comp,
    'abas', v_abas, 'serie', v_serie, 'historico', v_hist, 'legalizacao', v_leg, 'acesso', v_acesso,
    'obrigacoes', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'titulo', o.titulo, 'vencimento', o.vencimento, 'status', o.status,
                     'responsavel', (select nome from public.profiles where id = o.responsavel_id)) order by o.vencimento), '[]'::jsonb)
                   from public.contabil_obrigacoes o where o.contabil_empresa_id = e.id and (o.status = 'pendente' or o.vencimento >= public.hoje_brasil() - 60)));
end;
$$;
revoke all on function public.contabil_ficha(uuid, text) from public, anon;
grant execute on function public.contabil_ficha(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 10. Estrutura: escopo de coluna, modo da lista, texto das abas de apoio
-- ---------------------------------------------------------------------
/**
 * Muda o escopo de uma coluna. De cadastro para período, o valor atual de
 * cada empresa vai para o período da competência informada; de período para
 * cadastro, o valor daquele período volta para o cadastro (os outros
 * períodos ficam guardados).
 */
create or replace function public.contabil_mudar_escopo(p_coluna uuid, p_escopo text, p_competencia text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c public.contabil_colunas;
  v_aba public.contabil_abas;
  v_per text;
  v_n int := 0;
begin
  if not public.contabil_sou_admin() then
    raise exception 'Só o administrador do Contábil muda a estrutura.' using errcode = '42501';
  end if;
  perform public.contabil_competencia_ok(p_competencia);
  if p_escopo not in ('cadastro', 'mensal', 'trimestral', 'anual') then
    raise exception 'Escopo inválido.' using errcode = '22023';
  end if;
  select * into c from public.contabil_colunas where id = p_coluna;
  if not found then raise exception 'Coluna não encontrada.' using errcode = '22023'; end if;
  select * into v_aba from public.contabil_abas where id = c.aba_id;
  if v_aba.tipo not in ('matriz', 'empresas') then
    raise exception 'Nas listas, cada linha já pertence a um mês; o escopo vale só para matriz e abas por empresa.' using errcode = '22023';
  end if;
  if c.campo_empresa is not null or c.tipo in ('soma', 'prazo', 'referencia', 'acumulado', 'segredo') then
    raise exception 'Esta coluna não pode ser por período.' using errcode = '22023';
  end if;
  if c.escopo = p_escopo then return jsonb_build_object('movidos', 0); end if;

  if c.escopo in ('cadastro', 'legado') and p_escopo <> 'cadastro' then
    v_per := public.contabil_periodo(p_escopo, p_competencia);
    if v_aba.tipo = 'matriz' then
      insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados)
      select c.aba_id, e.id, v_per, jsonb_build_object(c.chave, e.dados -> c.chave)
      from public.contabil_empresas e where e.dados ? c.chave
      on conflict (aba_id, contabil_empresa_id, periodo) do update
        set dados = jsonb_set(public.contabil_valores.dados, array[c.chave], excluded.dados -> c.chave);
      get diagnostics v_n = row_count;
    else
      insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados)
      select c.aba_id, li.contabil_empresa_id, v_per, jsonb_build_object(c.chave, li.dados -> c.chave)
      from public.contabil_linhas li where li.aba_id = c.aba_id and li.contabil_empresa_id is not null and li.dados ? c.chave
      on conflict (aba_id, contabil_empresa_id, periodo) do update
        set dados = jsonb_set(public.contabil_valores.dados, array[c.chave], excluded.dados -> c.chave);
      get diagnostics v_n = row_count;
    end if;
  elsif p_escopo = 'cadastro' then
    v_per := public.contabil_periodo(c.escopo, p_competencia);
    if v_aba.tipo = 'matriz' then
      update public.contabil_empresas e set dados = jsonb_set(e.dados, array[c.chave], v.dados -> c.chave)
      from public.contabil_valores v
      where v.aba_id = c.aba_id and v.contabil_empresa_id = e.id and v.periodo = v_per and v.dados ? c.chave;
      get diagnostics v_n = row_count;
    else
      insert into public.contabil_linhas (aba_id, contabil_empresa_id, dados, ordem)
      select c.aba_id, v.contabil_empresa_id, jsonb_build_object(c.chave, v.dados -> c.chave), e.ordem
      from public.contabil_valores v join public.contabil_empresas e on e.id = v.contabil_empresa_id
      where v.aba_id = c.aba_id and v.periodo = v_per and v.dados ? c.chave
      on conflict (aba_id, contabil_empresa_id) where contabil_empresa_id is not null do update
        set dados = jsonb_set(public.contabil_linhas.dados, array[c.chave], excluded.dados -> c.chave);
      get diagnostics v_n = row_count;
    end if;
  else
    -- Entre períodos (ex.: mensal → anual): leva o valor do período da competência.
    insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados)
    select c.aba_id, v.contabil_empresa_id, public.contabil_periodo(p_escopo, p_competencia), jsonb_build_object(c.chave, v.dados -> c.chave)
    from public.contabil_valores v
    where v.aba_id = c.aba_id and v.periodo = public.contabil_periodo(c.escopo, p_competencia) and v.dados ? c.chave
    on conflict (aba_id, contabil_empresa_id, periodo) do update
      set dados = jsonb_set(public.contabil_valores.dados, array[c.chave], excluded.dados -> c.chave);
    get diagnostics v_n = row_count;
  end if;

  update public.contabil_colunas set escopo = p_escopo where id = c.id;
  return jsonb_build_object('movidos', v_n);
end;
$$;
revoke all on function public.contabil_mudar_escopo(uuid, text, text) from public, anon;
grant execute on function public.contabil_mudar_escopo(uuid, text, text) to authenticated;

/** Texto das abas de apoio (Legendas, Prazos de entrega): quem pode editar o Contábil altera. */
create or replace function public.contabil_salvar_conteudo(p_aba text, p_conteudo jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
begin
  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or v_aba.tipo <> 'referencia' or not public.contabil_aba_visivel(v_aba, v_acesso) then
    raise exception 'Aba não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  if not (coalesce((v_acesso ->> 'admin')::boolean, false) or coalesce((v_acesso ->> 'pode_editar')::boolean, false)) then
    raise exception 'Você não pode editar esta aba.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_conteudo) <> 'array' or length(p_conteudo::text) > 200000 then
    raise exception 'Conteúdo inválido.' using errcode = '22023';
  end if;
  update public.contabil_abas set conteudo = p_conteudo where id = p_aba;
end;
$$;
revoke all on function public.contabil_salvar_conteudo(text, jsonb) from public, anon;
grant execute on function public.contabil_salvar_conteudo(text, jsonb) to authenticated;

/** Configurações de uma aba (ex.: prazos da EFD-Reinf por trimestre). */
create or replace function public.contabil_salvar_config(p_aba text, p_config jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.contabil_sou_admin() then
    raise exception 'Só o administrador do Contábil altera as configurações.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_config) <> 'object' then raise exception 'Configuração inválida.' using errcode = '22023'; end if;
  update public.contabil_abas set config = config || p_config where id = p_aba;
end;
$$;
revoke all on function public.contabil_salvar_config(text, jsonb) from public, anon;
grant execute on function public.contabil_salvar_config(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 11. Obrigações: gravar, concluir, excluir; agenda e Tarefas
-- ---------------------------------------------------------------------
/** Grava um valor na célula de origem (ação do sistema ao concluir uma obrigação). */
create or replace function public.contabil_gravar_origem(o public.contabil_obrigacoes, p_valor text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  c public.contabil_colunas;
  v_aba public.contabil_abas;
  v_per text;
  v_comp text := coalesce(o.competencia, to_char(o.vencimento, 'YYYY-MM'));
  v_json jsonb := case when nullif(btrim(coalesce(p_valor, '')), '') is null then null else to_jsonb(p_valor) end;
begin
  if o.origem_aba is null or o.origem_coluna is null then return; end if;
  select * into c from public.contabil_colunas where aba_id = o.origem_aba and chave = o.origem_coluna;
  select * into v_aba from public.contabil_abas where id = o.origem_aba;
  if c.id is null or c.tipo in ('soma', 'prazo', 'referencia', 'acumulado', 'segredo') or c.campo_empresa is not null then return; end if;

  if o.origem_linha_id is not null then
    update public.contabil_linhas
       set dados = case when v_json is null then dados - c.chave else jsonb_set(dados, array[c.chave], v_json) end
     where id = o.origem_linha_id;
    return;
  end if;
  if o.contabil_empresa_id is null then return; end if;
  if c.escopo in ('mensal', 'trimestral', 'anual') then
    v_per := public.contabil_periodo(c.escopo, v_comp);
    insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados)
    values (c.aba_id, o.contabil_empresa_id, v_per, case when v_json is null then '{}'::jsonb else jsonb_build_object(c.chave, v_json) end)
    on conflict (aba_id, contabil_empresa_id, periodo) do update
      set dados = case when v_json is null then public.contabil_valores.dados - c.chave else jsonb_set(public.contabil_valores.dados, array[c.chave], v_json) end;
  elsif v_aba.tipo = 'matriz' then
    update public.contabil_empresas
       set dados = case when v_json is null then dados - c.chave else jsonb_set(dados, array[c.chave], v_json) end
     where id = o.contabil_empresa_id;
  elsif v_aba.tipo = 'empresas' then
    insert into public.contabil_linhas (aba_id, contabil_empresa_id, dados)
    values (c.aba_id, o.contabil_empresa_id, case when v_json is null then '{}'::jsonb else jsonb_build_object(c.chave, v_json) end)
    on conflict (aba_id, contabil_empresa_id) where contabil_empresa_id is not null do update
      set dados = case when v_json is null then public.contabil_linhas.dados - c.chave else jsonb_set(public.contabil_linhas.dados, array[c.chave], v_json) end;
  end if;
end;
$$;
revoke all on function public.contabil_gravar_origem(public.contabil_obrigacoes, text) from public, anon, authenticated;

/** Pode mexer nesta obrigação? (editar o Contábil e ver a empresa) */
create or replace function public.contabil_pode_obrigacao(p_empresa uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then return false; end if;
  if not (coalesce((v_acesso ->> 'admin')::boolean, false) or coalesce((v_acesso ->> 'pode_editar')::boolean, false)) then return false; end if;
  if p_empresa is null then return true; end if;
  return exists (select 1 from public.contabil_empresas e where e.id = p_empresa and public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso));
end;
$$;
revoke all on function public.contabil_pode_obrigacao(uuid) from public, anon;

/**
 * Cria ou altera uma obrigação. p = {id?, titulo, descricao, categoria, empresa_id,
 * competencia, vencimento, responsavel_id, origem_aba, origem_coluna, origem_linha_id,
 * valor_ao_concluir, recorrencia, criar_tarefa (bool), tipo_tarefa ('tarefa'|'lembrete')}.
 */
create or replace function public.contabil_salvar_obrigacao(p jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  o public.contabil_obrigacoes;
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_emp uuid := nullif(p ->> 'empresa_id', '')::uuid;
  v_resp uuid := nullif(p ->> 'responsavel_id', '')::uuid;
  v_tarefa uuid;
  e public.contabil_empresas;
begin
  if not public.contabil_pode_obrigacao(v_emp) then
    raise exception 'Você não pode criar ou alterar obrigações desta empresa.' using errcode = '42501';
  end if;
  if v_id is not null then
    select * into o from public.contabil_obrigacoes where id = v_id;
    if not found or not public.contabil_pode_obrigacao(o.contabil_empresa_id) then
      raise exception 'Obrigação não encontrada ou sem acesso.' using errcode = '42501';
    end if;
  end if;
  if v_resp is not null and not public.contabil_pode_ser_responsavel(v_resp) then
    raise exception 'O responsável precisa estar ativo e ter acesso ao Contábil.' using errcode = '22023';
  end if;
  if v_emp is not null then select * into e from public.contabil_empresas where id = v_emp; end if;
  if v_resp is null and v_id is null then v_resp := e.responsavel_id; end if;

  if v_id is null then
    insert into public.contabil_obrigacoes (titulo, descricao, categoria, contabil_empresa_id, competencia, vencimento, responsavel_id,
                                            origem_aba, origem_coluna, origem_linha_id, valor_ao_concluir, recorrencia)
    values (btrim(p ->> 'titulo'), coalesce(p ->> 'descricao', ''), coalesce(nullif(p ->> 'categoria', ''), 'Federal'), v_emp,
            nullif(p ->> 'competencia', ''), (p ->> 'vencimento')::date, v_resp,
            nullif(p ->> 'origem_aba', ''), nullif(p ->> 'origem_coluna', ''), nullif(p ->> 'origem_linha_id', '')::uuid,
            nullif(btrim(coalesce(p ->> 'valor_ao_concluir', '')), ''), coalesce(nullif(p ->> 'recorrencia', ''), 'nenhuma'))
    returning * into o;
  else
    update public.contabil_obrigacoes
       set titulo = btrim(p ->> 'titulo'), descricao = coalesce(p ->> 'descricao', ''), categoria = coalesce(nullif(p ->> 'categoria', ''), 'Federal'),
           contabil_empresa_id = v_emp, competencia = nullif(p ->> 'competencia', ''), vencimento = (p ->> 'vencimento')::date,
           responsavel_id = v_resp, origem_aba = nullif(p ->> 'origem_aba', ''), origem_coluna = nullif(p ->> 'origem_coluna', ''),
           origem_linha_id = nullif(p ->> 'origem_linha_id', '')::uuid,
           valor_ao_concluir = nullif(btrim(coalesce(p ->> 'valor_ao_concluir', '')), ''), recorrencia = coalesce(nullif(p ->> 'recorrencia', ''), 'nenhuma')
     where id = v_id
     returning * into o;
  end if;

  -- Tarefa ligada (aparece em Tarefas e lembretes de quem é responsável).
  if coalesce((p ->> 'criar_tarefa')::boolean, false) and o.tarefa_id is null then
    insert into public.tarefas (titulo, descricao, tipo, status, prioridade, categoria, vencimento, responsaveis, empresa_id, empresa)
    values (left(o.titulo, 160),
            trim(both from o.descricao || E'\n\nObrigação do Contábil: /contabil/obrigacoes?obrigacao=' || o.id),
            case when p ->> 'tipo_tarefa' = 'lembrete' then 'lembrete' else 'tarefa' end,
            'a_fazer', 'normal', 'Contábil', o.vencimento,
            case when o.responsavel_id is null then '{}'::uuid[] else array[o.responsavel_id] end,
            e.empresa_id, e.razao_social)
    returning id into v_tarefa;
    perform set_config('portal.contabil_sync', '1', true);
    update public.contabil_obrigacoes set tarefa_id = v_tarefa where id = o.id;
    perform set_config('portal.contabil_sync', '', true);
  elsif o.tarefa_id is not null then
    perform set_config('portal.contabil_sync', '1', true);
    update public.tarefas set titulo = left(o.titulo, 160), vencimento = o.vencimento,
           responsaveis = case when o.responsavel_id is null then responsaveis else array[o.responsavel_id] end
     where id = o.tarefa_id;
    perform set_config('portal.contabil_sync', '', true);
  end if;
  return o.id;
end;
$$;
revoke all on function public.contabil_salvar_obrigacao(jsonb) from public, anon;
grant execute on function public.contabil_salvar_obrigacao(jsonb) to authenticated;

/** Conclui (ou reabre) uma obrigação. Ao concluir, grava na célula de origem e cria a próxima, se recorrente. */
create or replace function public.contabil_concluir_obrigacao(p_id uuid, p_concluir boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.contabil_obrigacoes;
begin
  select * into o from public.contabil_obrigacoes where id = p_id;
  if not found or not public.contabil_pode_obrigacao(o.contabil_empresa_id) then
    raise exception 'Obrigação não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  update public.contabil_obrigacoes
     set status = case when p_concluir then 'concluido' else 'pendente' end,
         concluido_em = case when p_concluir then now() end,
         concluido_por = case when p_concluir then auth.uid() end
   where id = p_id;
end;
$$;
revoke all on function public.contabil_concluir_obrigacao(uuid, boolean) from public, anon;
grant execute on function public.contabil_concluir_obrigacao(uuid, boolean) to authenticated;

create or replace function public.contabil_excluir_obrigacao(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  o public.contabil_obrigacoes;
  v_acesso jsonb := public.contabil_acesso_efetivo();
begin
  select * into o from public.contabil_obrigacoes where id = p_id;
  if not found or not public.contabil_pode_obrigacao(o.contabil_empresa_id)
     or not (coalesce((v_acesso ->> 'admin')::boolean, false) or coalesce((v_acesso ->> 'pode_excluir')::boolean, false) or o.created_by = auth.uid()) then
    raise exception 'Você não pode excluir esta obrigação.' using errcode = '42501';
  end if;
  delete from public.contabil_obrigacoes where id = p_id;
end;
$$;
revoke all on function public.contabil_excluir_obrigacao(uuid) from public, anon;
grant execute on function public.contabil_excluir_obrigacao(uuid) to authenticated;

/** Lista das obrigações visíveis, com nomes já resolvidos. */
create or replace function public.contabil_obrigacoes_lista(p_de date default null, p_ate date default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(o) || jsonb_build_object(
           'empresa', e.razao_social, 'empresa_codigo', e.codigo,
           'responsavel', pr.nome,
           'origem_aba_nome', ab.nome,
           'origem_coluna_rotulo', (select c.rotulo from public.contabil_colunas c where c.aba_id = o.origem_aba and c.chave = o.origem_coluna),
           'tarefa_status', t.status,
           'pode_editar', public.contabil_pode_obrigacao(o.contabil_empresa_id))
         order by o.vencimento, o.titulo), '[]'::jsonb)
  from public.contabil_obrigacoes o
  left join public.contabil_empresas e on e.id = o.contabil_empresa_id
  left join public.profiles pr on pr.id = o.responsavel_id
  left join public.contabil_abas ab on ab.id = o.origem_aba
  left join public.tarefas t on t.id = o.tarefa_id
  where public.tem_permissao('tela.contabil')
    and (o.contabil_empresa_id is null or public.contabil_empresa_visivel(e.responsavel, e.id, public.contabil_acesso_efetivo()))
    and (p_de is null or o.vencimento >= p_de or o.status = 'pendente')
    and (p_ate is null or o.vencimento <= p_ate);
$$;
revoke all on function public.contabil_obrigacoes_lista(date, date) from public, anon;
grant execute on function public.contabil_obrigacoes_lista(date, date) to authenticated;

/** Agenda, célula de origem, recorrência e Tarefa: tudo acompanha a obrigação. */
create or replace function public.contabil_gatilho_obrigacao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_emp public.contabil_empresas;
  v_prox date;
  v_comp text;
begin
  if tg_op = 'DELETE' then
    perform public.agenda_remover('contabil_obrigacoes', old.id::text, null);
    if old.tarefa_id is not null and old.status = 'pendente' then
      perform set_config('portal.contabil_sync', '1', true);
      update public.tarefas set status = 'cancelado' where id = old.tarefa_id and status not in ('concluido', 'cancelado');
      perform set_config('portal.contabil_sync', '', true);
    end if;
    return old;
  end if;

  if new.contabil_empresa_id is not null then
    select * into v_emp from public.contabil_empresas where id = new.contabil_empresa_id;
  end if;

  -- Célula de origem e próxima ocorrência, na conclusão.
  if new.status = 'concluido' and (tg_op = 'INSERT' or old.status <> 'concluido') then
    perform public.contabil_gravar_origem(new, coalesce(new.valor_ao_concluir, 'ENTREGUE EM ' || to_char(public.hoje_brasil(), 'DD/MM/YYYY')));
    if new.recorrencia <> 'nenhuma' and not exists (select 1 from public.contabil_obrigacoes x where x.anterior_id = new.id) then
      v_prox := (new.vencimento + case new.recorrencia when 'mensal' then interval '1 month' when 'trimestral' then interval '3 months' else interval '1 year' end)::date;
      v_comp := case when new.competencia is null then null
                     else to_char((new.competencia || '-01')::date + case new.recorrencia when 'mensal' then interval '1 month' when 'trimestral' then interval '3 months' else interval '1 year' end, 'YYYY-MM') end;
      insert into public.contabil_obrigacoes (titulo, descricao, categoria, contabil_empresa_id, competencia, vencimento, responsavel_id,
                                              origem_aba, origem_coluna, origem_linha_id, valor_ao_concluir, recorrencia, anterior_id)
      values (new.titulo, new.descricao, new.categoria, new.contabil_empresa_id, v_comp, v_prox, new.responsavel_id,
              new.origem_aba, new.origem_coluna, new.origem_linha_id, new.valor_ao_concluir, new.recorrencia, new.id);
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'concluido' and new.status = 'pendente' then
    -- Reaberta: limpa a anotação feita na conclusão.
    perform public.contabil_gravar_origem(new, null);
  end if;

  -- Tarefa ligada acompanha o status (sem voltar para cá).
  if tg_op = 'UPDATE' and new.tarefa_id is not null and new.status is distinct from old.status
     and coalesce(current_setting('portal.contabil_sync', true), '') <> '1' then
    perform set_config('portal.contabil_sync', '1', true);
    update public.tarefas
       set status = case new.status when 'concluido' then 'concluido' when 'cancelado' then 'cancelado' else 'a_fazer' end
     where id = new.tarefa_id;
    perform set_config('portal.contabil_sync', '', true);
  end if;

  -- Agenda: com tarefa ligada, quem aparece é a tarefa.
  begin
    -- Com tarefa ligada, quem aparece na agenda é a tarefa; cancelada sai da agenda.
    if new.tarefa_id is not null or new.status = 'cancelado' then
      perform public.agenda_remover('contabil_obrigacoes', new.id::text, null);
    else
      perform public.agenda_publicar(
        p_modulo => 'contabil', p_tabela => 'contabil_obrigacoes', p_id => new.id::text, p_chave => '',
        p_titulo => new.titulo || coalesce(' — ' || v_emp.razao_social, ''),
        p_data => new.vencimento,
        p_responsaveis => case when new.responsavel_id is null then '{}'::uuid[] else array[new.responsavel_id] end,
        p_status => case new.status when 'concluido' then 'concluido' else 'pendente' end,
        p_link => '/contabil/obrigacoes?obrigacao=' || new.id,
        p_permissao => 'tela.contabil',
        p_descricao => new.descricao,
        p_departamento => 'Contabilidade', p_categoria => new.categoria,
        p_empresa_id => v_emp.empresa_id, p_empresa => v_emp.razao_social, p_avisar => true, p_status_na_origem => true);
    end if;
  exception when others then
    raise warning 'contabil_gatilho_obrigacao (agenda): %', sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function public.contabil_gatilho_obrigacao() from public, anon, authenticated;
create or replace trigger trg_contabil_obrigacoes_sinc
  after insert or update or delete on public.contabil_obrigacoes
  for each row execute function public.contabil_gatilho_obrigacao();

/** Tarefa ligada a uma obrigação: concluir/reabrir/mudar a data lá muda aqui também. */
create or replace function public.contabil_gatilho_tarefa()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(current_setting('portal.contabil_sync', true), '') = '1' then return new; end if;
  if new.status is distinct from old.status or new.vencimento is distinct from old.vencimento then
    perform set_config('portal.contabil_sync', '1', true);
    update public.contabil_obrigacoes o
       set status = case when new.status = 'concluido' then 'concluido' when new.status = 'cancelado' then 'cancelado' else 'pendente' end,
           concluido_em = case when new.status = 'concluido' then coalesce(o.concluido_em, now()) end,
           concluido_por = case when new.status = 'concluido' then coalesce(o.concluido_por, auth.uid()) end,
           vencimento = coalesce(new.vencimento, o.vencimento)
     where o.tarefa_id = new.id;
    perform set_config('portal.contabil_sync', '', true);
  end if;
  return new;
end;
$$;
revoke all on function public.contabil_gatilho_tarefa() from public, anon, authenticated;
create or replace trigger trg_tarefas_contabil after update of status, vencimento on public.tarefas
  for each row execute function public.contabil_gatilho_tarefa();

-- ---------------------------------------------------------------------
-- 12. Prazos das Baixadas na agenda: responsável pelo usuário ligado
-- ---------------------------------------------------------------------
create or replace function public.contabil_sinc_agenda_baixada(li public.contabil_linhas)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  p record;
  v_razao text := coalesce(nullif(btrim(li.dados ->> 'razao_social'), ''), 'Empresa baixada');
  v_resp uuid[];
  v_feitas text[] := '{}';
begin
  select coalesce(array_agg(e.responsavel_id) filter (where e.responsavel_id is not null), '{}') into v_resp
  from public.contabil_empresas e
  where e.id = li.contabil_empresa_id
     or (li.contabil_empresa_id is null and e.cnpj is not null
         and e.cnpj = regexp_replace(upper(coalesce(li.dados ->> 'cnpj', '')), '[^0-9A-Z]', '', 'g'));

  for p in select * from public.contabil_prazos_baixada(li.dados) loop
    v_feitas := v_feitas || p.chave;
    perform public.agenda_publicar(
      p_modulo => 'contabil', p_tabela => 'contabil_linhas', p_id => li.id::text, p_chave => p.chave,
      p_titulo => p.rotulo || ' — ' || v_razao,
      p_data => p.data,
      p_responsaveis => v_resp,
      p_status => case when p.entregue is not null then 'concluido' else 'pendente' end,
      p_link => '/contabil/obrigacoes',
      p_permissao => 'tela.contabil',
      p_descricao => 'Prazo calculado pela data da baixa (' || to_char((li.dados ->> 'data_baixa')::date, 'DD/MM/YYYY') || ')'
                     || coalesce('. Situação anotada: ' || p.entregue, '') || '. Confira no manual da declaração antes da entrega.',
      p_departamento => 'Contabilidade', p_categoria => 'Federal',
      p_empresa => v_razao, p_avisar => false, p_status_na_origem => true);
  end loop;

  delete from public.calendario_eventos ev
   where ev.origem_tabela = 'contabil_linhas' and ev.origem_id = li.id::text
     and not (ev.origem_chave = any (v_feitas));
end;
$$;
revoke all on function public.contabil_sinc_agenda_baixada(public.contabil_linhas) from public, anon, authenticated;
select public.contabil_sinc_agenda_baixada(li) from public.contabil_linhas li where li.aba_id = 'baixadas';

-- ---------------------------------------------------------------------
-- 13. Transição: o que for editado nas colunas antigas (tela anterior)
--     também vai para o mês correspondente.
-- ---------------------------------------------------------------------
create or replace function public.contabil_espelhar_legado()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  d record;
  v_aba text;
  v_emp uuid;
  v_per text;
  v_chave text;
  v_trab text := public.contabil_mes_em_trabalho();
  m text[];
begin
  if tg_table_name = 'contabil_empresas' then
    v_aba := (select id from public.contabil_abas where tipo = 'matriz' limit 1);
    v_emp := new.id;
  else
    v_aba := new.aba_id;
    v_emp := new.contabil_empresa_id;
    if v_emp is null or v_aba not in ('faturamento', 'lucros_reinf') then return new; end if;
  end if;

  for d in
    select k.key, new.dados -> k.key as valor, new.notas -> k.key as nota
    from (select key from jsonb_each(new.dados) union select key from jsonb_each(old.dados)
          union select key from jsonb_each(new.notas) union select key from jsonb_each(old.notas)) k
    where (new.dados -> k.key) is distinct from (old.dados -> k.key)
       or (new.notas -> k.key) is distinct from (old.notas -> k.key)
  loop
    v_per := null;
    if tg_table_name = 'contabil_empresas' then
      m := regexp_match(d.key, '^fech_(\d{4})_(\d{2})$');
      if m is not null then v_per := m[1] || '-' || m[2]; v_chave := 'fechamento';
      elsif d.key like 'conc\_%' or d.key in ('rbt12', 'movimento') then v_per := v_trab; v_chave := d.key;
      elsif d.key in ('ecd', 'ecf', 'livros_diario_razao', 'declaracao_responsabilidade') then v_per := left(v_trab, 4); v_chave := d.key;
      end if;
    elsif v_aba = 'faturamento' then
      m := regexp_match(d.key, '^fat_(\d{4})_(\d{2})$');
      if m is not null then v_per := m[1] || '-' || m[2]; v_chave := 'faturamento'; end if;
    else
      m := regexp_match(d.key, '^dist_(\d{4})_(\d{2})$');
      if m is not null then v_per := m[1] || '-' || m[2]; v_chave := 'distribuicao';
      else
        m := regexp_match(d.key, '^(fat|reinf|pendencia_fiscal|validacao_ecac|processado_dp)_([1-4])tri$');
        if m is not null then
          v_per := left(v_trab, 4) || '-T' || m[2];
          v_chave := case m[1] when 'fat' then 'fat_trimestre' when 'processado_dp' then 'processado_dp_tri' else m[1] end;
        elsif d.key in ('lucro_acumulado_anteriores', 'resultado_exercicio', 'total_distribuido_ano', 'lucro_acum_proximo') then
          v_per := left(v_trab, 4); v_chave := d.key;
        end if;
      end if;
    end if;
    continue when v_per is null;

    insert into public.contabil_valores (aba_id, contabil_empresa_id, periodo, dados, notas)
    values (v_aba, v_emp, v_per,
            case when d.valor is null then '{}'::jsonb else jsonb_build_object(v_chave, d.valor) end,
            case when d.nota is null then '{}'::jsonb else jsonb_build_object(v_chave, d.nota) end)
    on conflict (aba_id, contabil_empresa_id, periodo) do update
      set dados = case when d.valor is null then public.contabil_valores.dados - v_chave else jsonb_set(public.contabil_valores.dados, array[v_chave], d.valor) end,
          notas = case when d.nota is null then public.contabil_valores.notas - v_chave else jsonb_set(public.contabil_valores.notas, array[v_chave], d.nota) end;
  end loop;
  return new;
end;
$$;
revoke all on function public.contabil_espelhar_legado() from public, anon, authenticated;
create or replace trigger trg_contabil_empresas_legado after update of dados, notas on public.contabil_empresas
  for each row execute function public.contabil_espelhar_legado();
create or replace trigger trg_contabil_linhas_legado after update of dados, notas on public.contabil_linhas
  for each row execute function public.contabil_espelhar_legado();

grant execute on function public.contabil_transferir_carteira(uuid, jsonb, boolean) to authenticated;
revoke all on function public.contabil_transferir_carteira(uuid, jsonb, boolean) from public, anon;

-- ---------------------------------------------------------------------
-- 14. Ajudantes internos: só as funções do próprio Contábil os chamam.
--     (contabil_dados_periodo lê valores sem checar acesso.)
-- ---------------------------------------------------------------------
revoke execute on function public.contabil_dados_periodo(text, uuid, text, text) from authenticated;
revoke execute on function public.contabil_dados_visiveis(jsonb, text, jsonb, text[]) from authenticated;
revoke execute on function public.contabil_formulas_visiveis(jsonb, text, jsonb, text[]) from authenticated;
revoke execute on function public.contabil_notas_visiveis(jsonb, text, jsonb, text[]) from authenticated;
revoke execute on function public.contabil_pode_ser_responsavel(uuid) from authenticated;
