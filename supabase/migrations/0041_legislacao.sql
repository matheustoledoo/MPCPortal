-- =====================================================================
-- PortalMPC — 0041 — Legislação e ajuda (menu Apoio)
-- ---------------------------------------------------------------------
-- Central de consulta da equipe: leis, decretos, instruções normativas,
-- soluções de consulta, manuais, orientações internas… Cada item pode ter
-- o texto (colado ou digitado), o link oficial e anexos de qualquer tipo
-- aceito pelo portal (PDF, Word, Excel, imagens/prints, vídeo).
--
-- Nada aqui interpreta a norma: o conteúdo é o que a equipe cadastrar.
-- O campo "situação" (vigente, alterada, revogada…) é informado por quem
-- cadastra e deve ser conferido na fonte oficial.
--
-- Acesso (mesmo padrão da Central de conhecimento):
--   tela.legislacao             ver a central
--   dados.legislacao.editar     cadastrar, alterar e enviar arquivos
--   dados.legislacao.excluir    mandar para a lixeira e restaurar
-- Excluir é lógico (excluida_em): nada é apagado de vez pela tela.
-- Arquivos ficam no bucket privado "arquivos", em legislacao/<item>/…
-- =====================================================================

create table if not exists public.legislacao_normas (
  id                  uuid primary key default gen_random_uuid(),
  titulo              text not null,
  tipo                text not null default 'lei',
  numero              text,
  data_publicacao     date,
  vigencia_inicio     date,
  esfera              text not null default 'federal',
  uf                  text,
  municipio           text,
  orgao               text,
  situacao            text not null default 'vigente',
  ementa              text not null default '',
  conteudo            text not null default '',
  nota_interna        text not null default '',
  link_oficial        text,
  assuntos            text[] not null default '{}',
  areas               text[] not null default '{}',
  -- [{ caminho, nome, tipo, tamanho }]
  anexos              jsonb not null default '[]'::jsonb,
  fixada              boolean not null default false,
  visualizacoes       integer not null default 0,
  texto_busca         text not null default '',
  criado_por          uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome     text,
  atualizado_por      uuid references public.profiles (id) on delete set null,
  atualizado_por_nome text,
  excluida_em         timestamptz,
  excluida_por        uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint legislacao_titulo check (length(btrim(titulo)) between 1 and 200),
  constraint legislacao_tipo check (tipo in (
    'constituicao', 'emenda_constitucional', 'lei_complementar', 'lei', 'medida_provisoria', 'decreto',
    'instrucao_normativa', 'resolucao', 'portaria', 'ato_declaratorio', 'solucao_consulta', 'parecer',
    'convenio', 'ajuste_sinief', 'deliberacao', 'norma_contabil', 'jurisprudencia',
    'manual', 'orientacao_interna', 'modelo', 'outro')),
  constraint legislacao_esfera check (esfera in ('federal', 'estadual', 'municipal', 'interna', 'outra')),
  constraint legislacao_uf check (uf is null or uf ~ '^[A-Z]{2}$'),
  constraint legislacao_situacao check (situacao in ('vigente', 'alterada', 'revogada', 'suspensa', 'em_consulta', 'nao_informada')),
  constraint legislacao_numero check (numero is null or length(numero) <= 60),
  constraint legislacao_orgao check (orgao is null or length(orgao) <= 120),
  constraint legislacao_municipio check (municipio is null or length(municipio) <= 120),
  constraint legislacao_ementa check (length(ementa) <= 4000),
  constraint legislacao_conteudo check (length(conteudo) <= 400000),
  constraint legislacao_nota check (length(nota_interna) <= 20000),
  constraint legislacao_link check (link_oficial is null or (link_oficial ~* '^https?://' and length(link_oficial) <= 1000)),
  constraint legislacao_anexos check (jsonb_typeof(anexos) = 'array' and jsonb_array_length(anexos) <= 40),
  constraint legislacao_listas check (cardinality(assuntos) <= 30 and cardinality(areas) <= 10)
);

comment on table public.legislacao_normas is
  'Legislação e ajuda (Apoio): normas, manuais e orientações com texto, link oficial e anexos. Conteúdo cadastrado pela equipe — conferir sempre na fonte oficial.';

create index if not exists legislacao_normas_atualizado_idx on public.legislacao_normas (updated_at desc) where excluida_em is null;
create index if not exists legislacao_normas_publicacao_idx on public.legislacao_normas (data_publicacao desc) where excluida_em is null;

create table if not exists public.legislacao_favoritos (
  usuario_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  norma_id   uuid not null references public.legislacao_normas (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (usuario_id, norma_id)
);

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('tela.legislacao',          'Legislação e ajuda',            'Consultar leis, normas, manuais e orientações cadastradas pela equipe.', 'telas', '/legislacao', false, 10),
  ('dados.legislacao.editar',  'Cadastrar legislação e ajuda',  'Incluir e alterar normas e conteúdos de ajuda, com texto, link e arquivos.', 'dados', null, false, 67),
  ('dados.legislacao.excluir', 'Excluir legislação e ajuda',    'Mandar itens da Legislação e ajuda para a lixeira (e restaurar).', 'dados', null, false, 68)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem, ativo = true;

-- Quem já consulta a Central de conhecimento passa a ver a Legislação; quem
-- escreve/exclui lá recebe o mesmo aqui. O administrador ajusta depois em
-- Usuários e permissões (administradores já têm tudo).
insert into public.usuario_permissoes (usuario_id, chave)
select up.usuario_id, m.nova
from public.usuario_permissoes up
join public.profiles p on p.id = up.usuario_id and p.ativo
join (values ('tela.conhecimento', 'tela.legislacao'),
             ('dados.conhecimento.editar', 'dados.legislacao.editar'),
             ('dados.conhecimento.excluir', 'dados.legislacao.excluir')) as m(antiga, nova)
  on m.antiga = up.chave
on conflict do nothing;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.legislacao_normas    enable row level security;
alter table public.legislacao_favoritos enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'legislacao_normas' and policyname = 'legislacao_normas_select') then
    -- Na lixeira, só quem pode excluir enxerga (para restaurar).
    create policy legislacao_normas_select on public.legislacao_normas for select to authenticated
      using (public.tem_permissao('tela.legislacao')
             and (excluida_em is null or public.tem_permissao('dados.legislacao.excluir')));
    create policy legislacao_normas_insert on public.legislacao_normas for insert to authenticated
      with check (public.tem_permissao('dados.legislacao.editar') and excluida_em is null);
    create policy legislacao_normas_update on public.legislacao_normas for update to authenticated
      using (public.tem_permissao('dados.legislacao.editar') or public.tem_permissao('dados.legislacao.excluir'))
      with check (public.tem_permissao('dados.legislacao.editar') or public.tem_permissao('dados.legislacao.excluir'));
    -- Sem política de DELETE: pela tela, nada é apagado de vez.

    create policy legislacao_favoritos_proprios on public.legislacao_favoritos for all to authenticated
      using (usuario_id = (select auth.uid()))
      with check (usuario_id = (select auth.uid()) and public.tem_permissao('tela.legislacao'));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Carimbos, busca e regras de edição
-- ---------------------------------------------------------------------
create or replace function public.legislacao_carimbo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nome text := (select nome from public.profiles where id = (select auth.uid()));
  v_pode_editar boolean := v_uid is null or public.tem_permissao('dados.legislacao.editar');
  v_pode_excluir boolean := v_uid is null or public.tem_permissao('dados.legislacao.excluir');
begin
  new.titulo := btrim(new.titulo);
  new.numero := nullif(btrim(coalesce(new.numero, '')), '');
  new.orgao := nullif(btrim(coalesce(new.orgao, '')), '');
  new.municipio := nullif(btrim(coalesce(new.municipio, '')), '');
  new.uf := nullif(upper(btrim(coalesce(new.uf, ''))), '');
  new.link_oficial := nullif(btrim(coalesce(new.link_oficial, '')), '');
  new.assuntos := coalesce(array(select distinct lower(btrim(x)) from unnest(new.assuntos) x where btrim(x) <> ''), '{}');
  new.areas := coalesce(array(select distinct btrim(x) from unnest(new.areas) x where btrim(x) <> ''), '{}');

  if tg_op = 'INSERT' then
    if v_uid is not null then new.criado_por := v_uid; end if;
    new.criado_por_nome := coalesce((select nome from public.profiles where id = new.criado_por), new.criado_por_nome);
    new.atualizado_por := new.criado_por;
    new.atualizado_por_nome := new.criado_por_nome;
    new.visualizacoes := 0;
    new.excluida_em := null;
    new.excluida_por := null;
    new.created_at := now();
    new.updated_at := now();
  else
    new.criado_por := old.criado_por;
    new.criado_por_nome := old.criado_por_nome;
    new.created_at := old.created_at;

    -- Lixeira: só quem tem a permissão de excluir manda ou tira de lá.
    if new.excluida_em is distinct from old.excluida_em then
      if not v_pode_excluir then
        raise exception 'Você não tem permissão para excluir itens da Legislação e ajuda.' using errcode = '42501';
      end if;
      new.excluida_em := case when new.excluida_em is null then null else now() end;
      new.excluida_por := case when new.excluida_em is null then null else v_uid end;
    else
      new.excluida_por := old.excluida_por;
    end if;

    -- Conteúdo: só quem cadastra altera (quem só exclui mexe apenas na lixeira).
    if (new.titulo, new.tipo, new.numero, new.data_publicacao, new.vigencia_inicio, new.esfera, new.uf, new.municipio,
        new.orgao, new.situacao, new.ementa, new.conteudo, new.nota_interna, new.link_oficial, new.assuntos,
        new.areas, new.anexos, new.fixada)
       is distinct from
       (old.titulo, old.tipo, old.numero, old.data_publicacao, old.vigencia_inicio, old.esfera, old.uf, old.municipio,
        old.orgao, old.situacao, old.ementa, old.conteudo, old.nota_interna, old.link_oficial, old.assuntos,
        old.areas, old.anexos, old.fixada) then
      if not v_pode_editar then
        raise exception 'Você não tem permissão para alterar a Legislação e ajuda.' using errcode = '42501';
      end if;
      if old.excluida_em is not null and new.excluida_em is not null then
        raise exception 'Restaure o item da lixeira antes de alterá-lo.' using errcode = '22023';
      end if;
      new.updated_at := now();
      new.atualizado_por := coalesce(v_uid, old.atualizado_por);
      new.atualizado_por_nome := coalesce(v_nome, old.atualizado_por_nome);
    else
      -- Leitura e lixeira não contam como atualização.
      new.updated_at := old.updated_at;
      new.atualizado_por := old.atualizado_por;
      new.atualizado_por_nome := old.atualizado_por_nome;
    end if;
  end if;

  new.texto_busca := public.texto_normalizado(concat_ws(' ', new.titulo, new.numero, new.orgao, new.municipio, new.uf,
    new.ementa, new.nota_interna, array_to_string(new.assuntos, ' '), array_to_string(new.areas, ' '),
    replace(new.tipo, '_', ' '),
    (select string_agg(a ->> 'nome', ' ') from jsonb_array_elements(new.anexos) a),
    left(new.conteudo, 200000)));
  return new;
end;
$$;

revoke all on function public.legislacao_carimbo() from public, anon, authenticated;

create or replace trigger trg_legislacao_carimbo
  before insert or update on public.legislacao_normas
  for each row execute function public.legislacao_carimbo();
create or replace trigger trg_audit_legislacao_normas
  after insert or delete on public.legislacao_normas
  for each row execute function public.registrar_auditoria();

/**
 * Lixeira e restauração entram na auditoria (audit_logs). Só os campos que
 * dizem o que aconteceu — o texto da norma pode ser longo e não é copiado.
 */
create or replace function public.legislacao_auditar_lixeira()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if new.excluida_em is distinct from old.excluida_em then
    insert into public.audit_logs (usuario_id, usuario_email, usuario_nome, acao, tabela, registro_id,
                                   dados_anteriores, dados_novos, campos_alterados, contexto)
    select v_uid, p.email, p.nome, 'UPDATE'::public.audit_acao, 'legislacao_normas', new.id::text,
           jsonb_build_object('titulo', old.titulo, 'excluida_em', old.excluida_em),
           jsonb_build_object('titulo', new.titulo, 'excluida_em', new.excluida_em),
           array['excluida_em'],
           jsonb_build_object('origem', 'trigger', 'evento', case when new.excluida_em is null then 'restaurar' else 'lixeira' end)
    from (select 1) x left join public.profiles p on p.id = v_uid;
  end if;
  return null;
end;
$$;
revoke all on function public.legislacao_auditar_lixeira() from public, anon, authenticated;

create or replace trigger trg_legislacao_auditar_lixeira
  after update on public.legislacao_normas
  for each row execute function public.legislacao_auditar_lixeira();

/** Conta a leitura (uma chamada por abertura). */
create or replace function public.legislacao_registrar_leitura(p_norma uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.legislacao_normas set visualizacoes = visualizacoes + 1
  where id = p_norma and excluida_em is null and public.tem_permissao('tela.legislacao');
$$;
revoke all on function public.legislacao_registrar_leitura(uuid) from public, anon;
grant execute on function public.legislacao_registrar_leitura(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Arquivos: a pasta legislacao/<item>/… entra no controle por caminho
-- (as demais pastas ficam exatamente como na 0031).
-- ---------------------------------------------------------------------
create or replace function public.arquivo_acesso(p_nome text, p_gravar boolean)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_partes text[] := string_to_array(p_nome, '/');
  v_id uuid;
begin
  if not public.is_active() or coalesce(array_length(v_partes, 1), 0) < 3 then
    return false;
  end if;
  begin
    v_id := v_partes[2]::uuid;
  exception when others then
    return false;
  end;
  return case v_partes[1]
    when 'chat' then public.chat_participa(v_id) and (not p_gravar or public.tem_permissao('tela.chat'))
    when 'tarefas' then public.tarefa_pode_ver(v_id)
    when 'conhecimento' then case when p_gravar then public.tem_permissao('dados.conhecimento.editar')
                                  else public.tem_permissao('tela.conhecimento') end
    when 'empresas' then case when p_gravar then public.can_write_legalizacao() else public.can_read_legalizacao() end
    when 'legislacao' then case when p_gravar then public.tem_permissao('dados.legislacao.editar')
                                else public.tem_permissao('tela.legislacao') end
    else false
  end;
end;
$$;
revoke all on function public.arquivo_acesso(text, boolean) from public, anon;
grant execute on function public.arquivo_acesso(text, boolean) to authenticated;
