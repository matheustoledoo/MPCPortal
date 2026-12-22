-- =====================================================================
-- PortalMPC — migrations pendentes, prontas para o SQL Editor
-- Gerado em 2026-12-22T17:46:52.354Z
-- Inclui: 0001_core_perfis_e_permissoes.sql, 0002_legalizacao_empresas.sql, 0003_dados_administrativos.sql, 0004_auditoria_e_importacao.sql, 0005_tabelas_referencia.sql, 0006_rls_politicas.sql, 0007_rpc_estatisticas.sql, 0008_restringir_execucao_de_funcoes.sql, 0009_corrigir_tokens_nulos_auth_users.sql, 0010_permissoes_modulares.sql, 0011_atribuicoes.sql, 0012_colunas_por_usuario.sql, 0013_permitir_manutencao_sem_sessao.sql, 0014_revogar_gatilhos_novos.sql, 0015_controle_geral_processos.sql, 0016_planilha_personalizavel.sql, 0017_calendario_e_integracao.sql, 0018_notificacoes.sql, 0019_forum_da_meta.sql, 0020_referencias_brasil.sql, 0021_forum_tempo_real.sql, 0022_integracao_ficha_e_tempo_real.sql, 0023_designacao_somente_futuro.sql, 0024_permissoes_colunas_e_opcoes.sql, 0025_agenda_central.sql, 0026_empresas_situacao_e_movimentacoes.sql, 0027_tarefas.sql, 0028_prospeccao.sql, 0029_chat.sql, 0030_conhecimento.sql, 0031_ferramentas_e_arquivos.sql, 0032_chat_participante_protegido.sql, 0033_contabil.sql, 0034_contabil_estrutura.sql, 0035_ganho_capital.sql, 0036_contabil_modulo.sql, 0037_contabil_periodos.sql, 0038_monitoramento.sql, 0039_contabil_lote.sql, 0040_perfil.sql, 0041_legislacao.sql, 0042_legislacao_busca.sql
--
-- Cole tudo de uma vez no SQL Editor do Supabase e execute.
-- É seguro rodar mais de uma vez.
-- =====================================================================

begin;


-- ---------------------------------------------------------------------
-- 0001_core_perfis_e_permissoes.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0001 — Núcleo: extensões, enums, perfis e helpers de permissão
-- ---------------------------------------------------------------------
-- Todas as verificações de permissão do PortalMPC nascem aqui. As funções
-- helper são SECURITY DEFINER para poderem ler `profiles` sem disparar
-- recursão infinita nas próprias políticas de RLS da tabela.
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------
-- Enums de domínio
-- ---------------------------------------------------------------------
do $$ begin
  create type public.app_area as enum (
    'legalizacao', 'fiscal', 'contabil', 'departamento_pessoal', 'administracao'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.app_role as enum ('admin', 'gestor', 'colaborador');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.origem_registro as enum (
    'planilha_saude', 'planilha_adm', 'ambas', 'manual'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.audit_acao as enum (
    'INSERT', 'UPDATE', 'DELETE', 'IMPORT', 'EXPORT', 'LOGIN', 'ADMIN_READ', 'ADMIN_UPDATE'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- profiles — espelho aplicativo do Supabase Auth
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  nome        text        not null,
  email       text        not null,
  area        public.app_area not null default 'legalizacao',
  role        public.app_role not null default 'colaborador',
  ativo       boolean     not null default true,
  telefone    text,
  ultimo_acesso timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint profiles_email_unico unique (email),
  constraint profiles_nome_nao_vazio check (length(btrim(nome)) > 0)
);

comment on table public.profiles is
  'Perfil de aplicação vinculado ao Supabase Auth. Define área e função (role) do usuário.';

create index if not exists profiles_area_idx on public.profiles (area);
create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_ativo_idx on public.profiles (ativo);

-- ---------------------------------------------------------------------
-- Helpers de permissão (SECURITY DEFINER → ignoram RLS de profiles)
-- ---------------------------------------------------------------------
create or replace function public.current_profile()
returns public.profiles
language sql
stable
security definer
set search_path = ''
as $$
  select p.* from public.profiles p where p.id = (select auth.uid());
$$;

create or replace function public.is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.ativo from public.profiles p where p.id = (select auth.uid())), false);
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.role = 'admin' and p.ativo
    from public.profiles p where p.id = (select auth.uid())
  ), false);
$$;

create or replace function public.user_area()
returns public.app_area
language sql
stable
security definer
set search_path = ''
as $$
  select p.area from public.profiles p where p.id = (select auth.uid());
$$;

create or replace function public.user_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid());
$$;

-- Pode LER a base geral de Legalização
create or replace function public.can_read_legalizacao()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.ativo and (p.role = 'admin' or p.area in ('legalizacao', 'administracao'))
    from public.profiles p where p.id = (select auth.uid())
  ), false);
$$;

-- Pode CRIAR / EDITAR na base geral de Legalização
create or replace function public.can_write_legalizacao()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.ativo and (p.role = 'admin' or p.area = 'legalizacao')
    from public.profiles p where p.id = (select auth.uid())
  ), false);
$$;

-- Pode EXCLUIR registros de Legalização (admin ou gestor da área)
create or replace function public.can_delete_legalizacao()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.ativo and (p.role = 'admin' or (p.area = 'legalizacao' and p.role = 'gestor'))
    from public.profiles p where p.id = (select auth.uid())
  ), false);
$$;

comment on function public.is_admin() is
  'Verdadeiro somente para usuários ativos com role = admin. Base de toda proteção dos dados administrativos.';

-- ---------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Blindagem: usuário comum não altera a própria role/área/ativo
-- ---------------------------------------------------------------------
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.area is distinct from old.area
     or new.ativo is distinct from old.ativo then
    raise exception 'Apenas administradores podem alterar função, área ou status de um usuário.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_privileges on public.profiles;
create trigger trg_profiles_protect_privileges
  before update on public.profiles
  for each row execute function public.protect_profile_privileges();

-- ---------------------------------------------------------------------
-- Criação automática do profile no signup
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, nome, email, area, role, ativo)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1)),
    new.email,
    coalesce((new.raw_user_meta_data ->> 'area')::public.app_area, 'legalizacao'),
    coalesce((new.raw_user_meta_data ->> 'role')::public.app_role, 'colaborador'),
    coalesce((new.raw_user_meta_data ->> 'ativo')::boolean, true)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- ---------------------------------------------------------------------
-- 0002_legalizacao_empresas.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0002 — Base geral de Legalização
-- ---------------------------------------------------------------------
-- Colunas derivadas da análise real dos dois arquivos:
--   * Planilha_Saúde.xlsx  → aba "Bese"          (cabeçalho na linha 3, dados a partir da linha 5)
--   * Adm.xlsx             → aba "Pagadores (4)" (cabeçalho na linha 1, dados a partir da linha 2)
--
-- Campos gerais (visíveis para a área de Legalização) ficam AQUI.
-- Campos financeiros/contratuais confidenciais ficam em
-- `legalizacao_dados_administrativos` (migration 0003), protegidos por RLS.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Validação de CNPJ (dígitos verificadores) — usada em check e relatórios
-- ---------------------------------------------------------------------
create or replace function public.cnpj_digitos(v text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when v is null then null
           when regexp_replace(v, '\D', '', 'g') = '' then null
           else lpad(regexp_replace(v, '\D', '', 'g'), 14, '0')
         end;
$$;

create or replace function public.cnpj_valido(v text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text := public.cnpj_digitos(v);
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  soma int := 0;
  resto int;
  dv1 int;
  dv2 int;
  i int;
begin
  if d is null or length(d) <> 14 then return false; end if;
  if d = repeat(substr(d, 1, 1), 14) then return false; end if;

  for i in 1..12 loop
    soma := soma + (substr(d, i, 1))::int * pesos1[i];
  end loop;
  resto := soma % 11;
  dv1 := case when resto < 2 then 0 else 11 - resto end;
  if dv1 <> (substr(d, 13, 1))::int then return false; end if;

  soma := 0;
  for i in 1..13 loop
    soma := soma + (substr(d, i, 1))::int * pesos2[i];
  end loop;
  resto := soma % 11;
  dv2 := case when resto < 2 then 0 else 11 - resto end;

  return dv2 = (substr(d, 14, 1))::int;
end;
$$;

comment on function public.cnpj_valido(text) is
  'Valida os dígitos verificadores de um CNPJ já normalizado ou formatado.';

-- ---------------------------------------------------------------------
-- Tabela principal
-- ---------------------------------------------------------------------
create table if not exists public.legalizacao_empresas (
  id                       uuid primary key default gen_random_uuid(),

  -- Identificação --------------------------------------------------
  cnpj                     text,                       -- 14 dígitos normalizados
  chave_identificacao      text not null,              -- CNPJ ou hash(razão+cidade) quando não há CNPJ
  cnpj_valido              boolean not null default false,
  razao_social             text not null,
  nome_fantasia            text,
  codigo                   text,                       -- COD (numérico, "MEI", "D"…)
  cidade                   text,
  data_inicio              date,

  -- Planilha Saúde (aba "Bese") ------------------------------------
  socio                    text,
  estabelecido             text,                       -- SIM / NÃO
  seguimento               text,
  inscricao_municipal      text,
  alvara                   text,                       -- SIM / NÃO
  avcb_clcb                text,
  avcb_clcb_validade       date,
  lta                      text,
  cnes                     text,
  cetesb                   text,
  amlurb_tx_lixo           text,
  vigilancia_sanitaria     text,
  vigilancia_sanitaria_validade date,
  extramuros               text,
  responsavel_tecnico      text,
  profissional             text,
  orgao                    text,
  validade                 text,
  validade_data            date,

  -- Adm.xlsx — campos gerais (não confidenciais) --------------------
  tributacao               text,
  tipo                     text,
  status                   text not null default 'ATIVO',

  -- Controle / rastreabilidade -------------------------------------
  origem                   public.origem_registro not null default 'manual',
  numero_origem_saude      integer,
  numero_origem_adm        integer,
  linha_origem_saude       integer,
  linha_origem_adm         integer,
  observacoes              text,
  necessita_revisao        boolean not null default false,
  revisao_motivo           text,
  responsavel_id           uuid references public.profiles (id) on delete set null,

  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  created_by               uuid references public.profiles (id) on delete set null,
  updated_by               uuid references public.profiles (id) on delete set null,

  constraint legalizacao_empresas_chave_unica unique (chave_identificacao),
  constraint legalizacao_empresas_cnpj_unico  unique (cnpj),
  constraint legalizacao_empresas_cnpj_formato check (cnpj is null or cnpj ~ '^\d{14}$'),
  constraint legalizacao_empresas_razao_nao_vazia check (length(btrim(razao_social)) > 0)
);

comment on table public.legalizacao_empresas is
  'Base geral consolidada de Legalização (Planilha Saúde + Adm.xlsx). Não contém dados financeiros confidenciais.';
comment on column public.legalizacao_empresas.chave_identificacao is
  'Chave de deduplicação: CNPJ normalizado quando existir; caso contrário "SEMCNPJ:" + razão social + nome fantasia + município normalizados.';
comment on column public.legalizacao_empresas.origem is
  'Rastreabilidade: planilha_saude, planilha_adm, ambas ou manual.';

create index if not exists legalizacao_empresas_razao_trgm_idx
  on public.legalizacao_empresas using gin (razao_social extensions.gin_trgm_ops);
create index if not exists legalizacao_empresas_cnpj_trgm_idx
  on public.legalizacao_empresas using gin (cnpj extensions.gin_trgm_ops);
create index if not exists legalizacao_empresas_cidade_idx  on public.legalizacao_empresas (cidade);
create index if not exists legalizacao_empresas_status_idx  on public.legalizacao_empresas (status);
create index if not exists legalizacao_empresas_origem_idx  on public.legalizacao_empresas (origem);
create index if not exists legalizacao_empresas_codigo_idx  on public.legalizacao_empresas (codigo);
create index if not exists legalizacao_empresas_revisao_idx on public.legalizacao_empresas (necessita_revisao)
  where necessita_revisao;

drop trigger if exists trg_legalizacao_empresas_updated_at on public.legalizacao_empresas;
create trigger trg_legalizacao_empresas_updated_at
  before update on public.legalizacao_empresas
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Preenche automaticamente cnpj_valido, chave e autoria
-- ---------------------------------------------------------------------
create or replace function public.legalizacao_empresas_normalizar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cnpj := public.cnpj_digitos(new.cnpj);
  new.cnpj_valido := public.cnpj_valido(new.cnpj);

  if new.chave_identificacao is null or btrim(new.chave_identificacao) = '' then
    new.chave_identificacao := coalesce(
      new.cnpj,
      'SEMCNPJ:' || upper(regexp_replace(
        coalesce(new.razao_social, '') || '|' || coalesce(new.nome_fantasia, '') || '|' || coalesce(new.cidade, ''),
        '\s+', ' ', 'g'))
    );
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;
  new.updated_by := coalesce((select auth.uid()), new.updated_by);

  return new;
end;
$$;

drop trigger if exists trg_legalizacao_empresas_normalizar on public.legalizacao_empresas;
create trigger trg_legalizacao_empresas_normalizar
  before insert or update on public.legalizacao_empresas
  for each row execute function public.legalizacao_empresas_normalizar();


-- ---------------------------------------------------------------------
-- 0003_dados_administrativos.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0003 — Dados administrativos confidenciais
-- ---------------------------------------------------------------------
-- Bloco financeiro/contratual do Adm.xlsx. Tabela SEPARADA da base geral,
-- com RLS exclusiva de admin (migration 0006). Um usuário da área de
-- Legalização não recebe estes campos em NENHUMA resposta da API.
--
-- Colunas de origem no Adm.xlsx:
--   G  SAÍDA            → data_saida / saida_raw
--   K  DATA DE VENCIM.  → dia_vencimento / dia_vencimento_raw
--   L  OBS.             → observacoes_honorarios (regras de cobrança)
--   M  jul/26           → valor_honorario + competencia (histórico em jsonb)
-- =====================================================================

create table if not exists public.legalizacao_dados_administrativos (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null references public.legalizacao_empresas (id) on delete cascade,

  data_saida             date,
  saida_raw              text,

  dia_vencimento         smallint,
  dia_vencimento_raw     text,

  observacoes_honorarios text,

  valor_honorario        numeric(12,2),
  competencia_honorario  date,
  competencia_label      text,

  -- Histórico completo por competência: [{"competencia":"2026-07-01","label":"jul/26","valor":350.00}]
  honorarios_historico   jsonb not null default '[]'::jsonb,

  observacoes_internas   text,

  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  created_by             uuid references public.profiles (id) on delete set null,
  updated_by             uuid references public.profiles (id) on delete set null,

  constraint legalizacao_dados_adm_empresa_unica unique (empresa_id),
  constraint legalizacao_dados_adm_dia_vencimento_valido
    check (dia_vencimento is null or (dia_vencimento between 1 and 31)),
  constraint legalizacao_dados_adm_valor_nao_negativo
    check (valor_honorario is null or valor_honorario >= 0)
);

comment on table public.legalizacao_dados_administrativos is
  'CONFIDENCIAL — honorários, vencimento e condições contratuais. Acesso restrito a role = admin via RLS.';
comment on column public.legalizacao_dados_administrativos.honorarios_historico is
  'Histórico de honorários por competência, preservando cada coluna mensal importada do Adm.xlsx.';

create index if not exists legalizacao_dados_adm_empresa_idx
  on public.legalizacao_dados_administrativos (empresa_id);
create index if not exists legalizacao_dados_adm_valor_idx
  on public.legalizacao_dados_administrativos (valor_honorario);
create index if not exists legalizacao_dados_adm_vencimento_idx
  on public.legalizacao_dados_administrativos (dia_vencimento);

drop trigger if exists trg_legalizacao_dados_adm_updated_at on public.legalizacao_dados_administrativos;
create trigger trg_legalizacao_dados_adm_updated_at
  before update on public.legalizacao_dados_administrativos
  for each row execute function public.set_updated_at();

create or replace function public.legalizacao_dados_adm_autoria()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end;
$$;

drop trigger if exists trg_legalizacao_dados_adm_autoria on public.legalizacao_dados_administrativos;
create trigger trg_legalizacao_dados_adm_autoria
  before insert or update on public.legalizacao_dados_administrativos
  for each row execute function public.legalizacao_dados_adm_autoria();


-- ---------------------------------------------------------------------
-- 0004_auditoria_e_importacao.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0004 — Auditoria, logs de importação e divergências
-- =====================================================================

-- ---------------------------------------------------------------------
-- audit_logs
-- ---------------------------------------------------------------------
create table if not exists public.audit_logs (
  id                bigint generated always as identity primary key,
  usuario_id        uuid references auth.users (id) on delete set null,
  usuario_email     text,
  usuario_nome      text,
  acao              public.audit_acao not null,
  tabela            text not null,
  registro_id       text,
  dados_anteriores  jsonb,
  dados_novos       jsonb,
  campos_alterados  text[],
  contexto          jsonb,          -- { ip, user_agent, rota, origem }
  created_at        timestamptz not null default now()
);

comment on table public.audit_logs is
  'Trilha de auditoria: criação, edição, exclusão, importação, exportação e leitura de dados administrativos.';

create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_usuario_idx    on public.audit_logs (usuario_id);
create index if not exists audit_logs_tabela_idx     on public.audit_logs (tabela);
create index if not exists audit_logs_acao_idx       on public.audit_logs (acao);
create index if not exists audit_logs_registro_idx   on public.audit_logs (tabela, registro_id);

-- ---------------------------------------------------------------------
-- Gatilho genérico de auditoria
-- ---------------------------------------------------------------------
create or replace function public.registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := (select auth.uid());
  v_email     text;
  v_nome      text;
  v_antes     jsonb;
  v_depois    jsonb;
  v_registro  text;
  v_campos    text[];
begin
  select p.email, p.nome into v_email, v_nome
  from public.profiles p where p.id = v_uid;

  if tg_op = 'DELETE' then
    v_antes    := to_jsonb(old);
    v_registro := (to_jsonb(old) ->> 'id');
  elsif tg_op = 'INSERT' then
    v_depois   := to_jsonb(new);
    v_registro := (to_jsonb(new) ->> 'id');
  else
    v_antes    := to_jsonb(old);
    v_depois   := to_jsonb(new);
    v_registro := (to_jsonb(new) ->> 'id');

    select coalesce(array_agg(chave order by chave), '{}')
      into v_campos
    from (
      select key as chave
      from jsonb_each(v_depois)
      where key not in ('updated_at', 'updated_by')
        and to_jsonb(new) -> key is distinct from to_jsonb(old) -> key
    ) diff;

    -- Nada de relevante mudou: não polui a auditoria
    if v_campos = '{}' then
      return new;
    end if;
  end if;

  insert into public.audit_logs (
    usuario_id, usuario_email, usuario_nome, acao, tabela,
    registro_id, dados_anteriores, dados_novos, campos_alterados, contexto
  ) values (
    v_uid, v_email, v_nome,
    case
      when tg_op = 'UPDATE' and tg_table_name = 'legalizacao_dados_administrativos' then 'ADMIN_UPDATE'::public.audit_acao
      else tg_op::public.audit_acao
    end,
    tg_table_name,
    v_registro, v_antes, v_depois, v_campos,
    jsonb_build_object('origem', 'trigger', 'schema', tg_table_schema)
  );

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_legalizacao_empresas on public.legalizacao_empresas;
create trigger trg_audit_legalizacao_empresas
  after insert or update or delete on public.legalizacao_empresas
  for each row execute function public.registrar_auditoria();

drop trigger if exists trg_audit_dados_administrativos on public.legalizacao_dados_administrativos;
create trigger trg_audit_dados_administrativos
  after insert or update or delete on public.legalizacao_dados_administrativos
  for each row execute function public.registrar_auditoria();

drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles
  after insert or update or delete on public.profiles
  for each row execute function public.registrar_auditoria();

-- ---------------------------------------------------------------------
-- Registro de auditoria a partir da aplicação (export, leitura admin…)
-- ---------------------------------------------------------------------
create or replace function public.registrar_evento_auditoria(
  p_acao        public.audit_acao,
  p_tabela      text,
  p_registro_id text default null,
  p_contexto    jsonb default '{}'::jsonb,
  p_dados_novos jsonb default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_email text;
  v_nome  text;
  v_id    bigint;
begin
  if v_uid is null then
    raise exception 'Sessão não autenticada.' using errcode = '42501';
  end if;

  select p.email, p.nome into v_email, v_nome
  from public.profiles p where p.id = v_uid;

  insert into public.audit_logs (
    usuario_id, usuario_email, usuario_nome, acao, tabela, registro_id, dados_novos, contexto
  ) values (
    v_uid, v_email, v_nome, p_acao, p_tabela, p_registro_id, p_dados_novos,
    coalesce(p_contexto, '{}'::jsonb) || jsonb_build_object('origem', 'aplicacao')
  )
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.registrar_evento_auditoria(public.audit_acao, text, text, jsonb, jsonb)
  to authenticated;

-- ---------------------------------------------------------------------
-- import_logs — cada execução do ETL
-- ---------------------------------------------------------------------
create table if not exists public.import_logs (
  id                uuid primary key default gen_random_uuid(),
  iniciado_em       timestamptz not null default now(),
  finalizado_em     timestamptz,
  status            text not null default 'em_andamento',   -- em_andamento | concluido | erro
  executado_por     uuid references public.profiles (id) on delete set null,
  executado_por_desc text,
  arquivos          jsonb not null default '[]'::jsonb,
  resumo            jsonb not null default '{}'::jsonb,
  mensagem_erro     text,
  created_at        timestamptz not null default now()
);

comment on table public.import_logs is
  'Log de cada execução do ETL de mesclagem das planilhas, com o relatório completo em `resumo`.';

create index if not exists import_logs_iniciado_idx on public.import_logs (iniciado_em desc);

-- ---------------------------------------------------------------------
-- import_divergencias — conflitos entre as duas fontes
-- ---------------------------------------------------------------------
create table if not exists public.import_divergencias (
  id                 uuid primary key default gen_random_uuid(),
  import_log_id      uuid references public.import_logs (id) on delete cascade,
  empresa_id         uuid references public.legalizacao_empresas (id) on delete cascade,
  chave              text not null,
  razao_social       text,
  campo              text not null,
  valor_planilha_saude text,
  valor_planilha_adm   text,
  valor_aplicado     text,
  fonte_vencedora    text,          -- 'adm' (regra padrão) | 'saude' | 'unico'
  confidencial       boolean not null default false,
  resolvido          boolean not null default false,
  resolvido_por      uuid references public.profiles (id) on delete set null,
  resolvido_em       timestamptz,
  observacao         text,
  created_at         timestamptz not null default now()
);

comment on table public.import_divergencias is
  'Divergências entre Planilha Saúde e Adm.xlsx para a mesma empresa. Nenhum dado é descartado silenciosamente.';

create index if not exists import_divergencias_log_idx     on public.import_divergencias (import_log_id);
create index if not exists import_divergencias_empresa_idx on public.import_divergencias (empresa_id);
create index if not exists import_divergencias_resolvido_idx on public.import_divergencias (resolvido);
create index if not exists import_divergencias_confid_idx  on public.import_divergencias (confidencial);


-- ---------------------------------------------------------------------
-- 0005_tabelas_referencia.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0005 — Tabelas de referência da Legalização
-- ---------------------------------------------------------------------
-- Conteúdo real extraído das abas auxiliares da Planilha_Saúde.xlsx:
--   "Caminhos"          → links das prefeituras por cidade
--   "Docs Necessários"  → checklist de documentos
--   "Base"              → listas de valores (status, ação, profissional, órgão)
--   "Status"/"Conferência" → modelos de diagnóstico por órgão
-- Essas abas eram consultadas manualmente; agora ficam disponíveis no portal.
-- =====================================================================

create table if not exists public.legalizacao_cidades_links (
  id                       uuid primary key default gen_random_uuid(),
  cidade                   text not null,
  cidade_normalizada       text not null,
  url_contribuinte_mobiliario text,
  url_contribuinte_2025    text,
  url_consulta_cfm         text,
  observacao               text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint legalizacao_cidades_links_unica unique (cidade_normalizada, url_contribuinte_mobiliario)
);

comment on table public.legalizacao_cidades_links is
  'Portais de prefeitura por cidade (ISSQN/Alvará e consulta CFM), extraídos da aba "Caminhos".';

create index if not exists legalizacao_cidades_links_cidade_idx
  on public.legalizacao_cidades_links (cidade_normalizada);

create table if not exists public.legalizacao_documentos_necessarios (
  id          uuid primary key default gen_random_uuid(),
  ordem       integer not null,
  descricao   text not null,
  grupo       text,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint legalizacao_documentos_descricao_unica unique (descricao)
);

comment on table public.legalizacao_documentos_necessarios is
  'Documentos necessários para andamento de processos de legalização (aba "Docs Necessários").';

create table if not exists public.legalizacao_opcoes (
  id          uuid primary key default gen_random_uuid(),
  grupo       text not null,   -- status_documentacao | acao | profissional | orgao | sim_nao
  valor       text not null,
  ordem       integer not null default 0,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint legalizacao_opcoes_unica unique (grupo, valor)
);

comment on table public.legalizacao_opcoes is
  'Listas de valores usadas nos selects da planilha (aba "Base"). Alimenta os filtros e editores do portal.';

create index if not exists legalizacao_opcoes_grupo_idx on public.legalizacao_opcoes (grupo, ordem);

create table if not exists public.legalizacao_checklist_referencia (
  id                   uuid primary key default gen_random_uuid(),
  bloco                text not null,   -- "Modelo 1", "Modelo 2", "Conferência"…
  ordem                integer not null default 0,
  item                 text not null,   -- CFM/CCM, VISA, LTA, CNES…
  status               text,
  acao                 text,
  responsavel_tecnico  text,
  observacao           text,
  created_at           timestamptz not null default now()
);

comment on table public.legalizacao_checklist_referencia is
  'Modelos de diagnóstico por órgão (abas "Status" e "Conferência") usados como referência de parecer.';

create index if not exists legalizacao_checklist_bloco_idx
  on public.legalizacao_checklist_referencia (bloco, ordem);

drop trigger if exists trg_cidades_links_updated_at on public.legalizacao_cidades_links;
create trigger trg_cidades_links_updated_at
  before update on public.legalizacao_cidades_links
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------
-- 0006_rls_politicas.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0006 — Row Level Security
-- ---------------------------------------------------------------------
-- Regra de ouro: a permissão vive no BANCO. O frontend apenas reflete.
-- Um usuário da área de Legalização não consegue ler
-- `legalizacao_dados_administrativos` nem por API, nem por SQL, nem
-- por join aninhado do PostgREST.
-- =====================================================================

alter table public.profiles                          enable row level security;
alter table public.legalizacao_empresas              enable row level security;
alter table public.legalizacao_dados_administrativos enable row level security;
alter table public.audit_logs                        enable row level security;
alter table public.import_logs                       enable row level security;
alter table public.import_divergencias               enable row level security;
alter table public.legalizacao_cidades_links         enable row level security;
alter table public.legalizacao_documentos_necessarios enable row level security;
alter table public.legalizacao_opcoes                enable row level security;
alter table public.legalizacao_checklist_referencia  enable row level security;

-- Ninguém, nem admin, escapa da RLS por ser dono da tabela
alter table public.legalizacao_dados_administrativos force row level security;

-- ---------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or public.is_admin()
    or (public.user_role() = 'gestor' and public.is_active() and area = public.user_area())
  );

drop policy if exists profiles_update_proprio on public.profiles;
create policy profiles_update_proprio on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());

drop policy if exists profiles_insert_admin on public.profiles;
create policy profiles_insert_admin on public.profiles
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists profiles_delete_admin on public.profiles;
create policy profiles_delete_admin on public.profiles
  for delete to authenticated
  using (public.is_admin() and id <> (select auth.uid()));

-- ---------------------------------------------------------------------
-- legalizacao_empresas — base geral
-- ---------------------------------------------------------------------
drop policy if exists legalizacao_empresas_select on public.legalizacao_empresas;
create policy legalizacao_empresas_select on public.legalizacao_empresas
  for select to authenticated
  using (public.can_read_legalizacao());

drop policy if exists legalizacao_empresas_insert on public.legalizacao_empresas;
create policy legalizacao_empresas_insert on public.legalizacao_empresas
  for insert to authenticated
  with check (public.can_write_legalizacao());

drop policy if exists legalizacao_empresas_update on public.legalizacao_empresas;
create policy legalizacao_empresas_update on public.legalizacao_empresas
  for update to authenticated
  using (public.can_write_legalizacao())
  with check (public.can_write_legalizacao());

drop policy if exists legalizacao_empresas_delete on public.legalizacao_empresas;
create policy legalizacao_empresas_delete on public.legalizacao_empresas
  for delete to authenticated
  using (public.can_delete_legalizacao());

-- ---------------------------------------------------------------------
-- legalizacao_dados_administrativos — SOMENTE ADMIN
-- ---------------------------------------------------------------------
drop policy if exists dados_administrativos_admin_select on public.legalizacao_dados_administrativos;
create policy dados_administrativos_admin_select on public.legalizacao_dados_administrativos
  for select to authenticated
  using (public.is_admin());

drop policy if exists dados_administrativos_admin_insert on public.legalizacao_dados_administrativos;
create policy dados_administrativos_admin_insert on public.legalizacao_dados_administrativos
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists dados_administrativos_admin_update on public.legalizacao_dados_administrativos;
create policy dados_administrativos_admin_update on public.legalizacao_dados_administrativos
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists dados_administrativos_admin_delete on public.legalizacao_dados_administrativos;
create policy dados_administrativos_admin_delete on public.legalizacao_dados_administrativos
  for delete to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------
-- audit_logs — leitura restrita a admin; escrita só via triggers/RPC
-- ---------------------------------------------------------------------
drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated
  using (public.is_admin());

-- Nenhuma policy de INSERT/UPDATE/DELETE: a trilha é imutável para clientes.
-- As gravações ocorrem por funções SECURITY DEFINER.

-- ---------------------------------------------------------------------
-- import_logs / import_divergencias
-- ---------------------------------------------------------------------
drop policy if exists import_logs_select on public.import_logs;
create policy import_logs_select on public.import_logs
  for select to authenticated
  using (public.can_read_legalizacao());

drop policy if exists import_logs_admin_write on public.import_logs;
create policy import_logs_admin_write on public.import_logs
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists import_divergencias_select on public.import_divergencias;
create policy import_divergencias_select on public.import_divergencias
  for select to authenticated
  using (
    public.is_admin()
    or (public.can_read_legalizacao() and confidencial = false)
  );

drop policy if exists import_divergencias_update on public.import_divergencias;
create policy import_divergencias_update on public.import_divergencias
  for update to authenticated
  using (public.is_admin() or (public.can_write_legalizacao() and confidencial = false))
  with check (public.is_admin() or (public.can_write_legalizacao() and confidencial = false));

drop policy if exists import_divergencias_admin_write on public.import_divergencias;
create policy import_divergencias_admin_write on public.import_divergencias
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists import_divergencias_admin_delete on public.import_divergencias;
create policy import_divergencias_admin_delete on public.import_divergencias
  for delete to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------
-- Tabelas de referência — leitura para usuários ativos, escrita admin
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'legalizacao_cidades_links',
    'legalizacao_documentos_necessarios',
    'legalizacao_opcoes',
    'legalizacao_checklist_referencia'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_active())', t || '_select', t);

    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t || '_admin_write', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Revoga acesso direto do anon
-- ---------------------------------------------------------------------
revoke all on public.legalizacao_dados_administrativos from anon;
revoke all on public.legalizacao_empresas              from anon;
revoke all on public.profiles                          from anon;
revoke all on public.audit_logs                        from anon;
revoke all on public.import_logs                       from anon;
revoke all on public.import_divergencias               from anon;


-- ---------------------------------------------------------------------
-- 0007_rpc_estatisticas.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0007 — RPCs de apoio (dashboard e verificação de acesso)
-- =====================================================================

-- Estatísticas gerais — SECURITY INVOKER: respeita a RLS do chamador.
create or replace function public.legalizacao_estatisticas()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'total_empresas',       (select count(*) from public.legalizacao_empresas),
    'ativas',               (select count(*) from public.legalizacao_empresas where upper(status) = 'ATIVO'),
    'inativas',             (select count(*) from public.legalizacao_empresas where upper(status) <> 'ATIVO'),
    'necessitam_revisao',   (select count(*) from public.legalizacao_empresas where necessita_revisao),
    'cnpj_invalido',        (select count(*) from public.legalizacao_empresas where not cnpj_valido),
    'sem_alvara',           (select count(*) from public.legalizacao_empresas where upper(coalesce(alvara, '')) in ('NÃO', 'NAO')),
    'com_alvara',           (select count(*) from public.legalizacao_empresas where upper(coalesce(alvara, '')) = 'SIM'),
    'por_origem',           (select coalesce(jsonb_object_agg(origem, qtd), '{}'::jsonb)
                             from (select origem::text as origem, count(*) as qtd
                                   from public.legalizacao_empresas group by 1) o),
    'por_cidade',           (select coalesce(jsonb_agg(jsonb_build_object('cidade', cidade, 'total', qtd) order by qtd desc), '[]'::jsonb)
                             from (select coalesce(cidade, 'Não informado') as cidade, count(*) as qtd
                                   from public.legalizacao_empresas group by 1 order by 2 desc limit 10) c),
    'por_tributacao',       (select coalesce(jsonb_agg(jsonb_build_object('tributacao', tributacao, 'total', qtd) order by qtd desc), '[]'::jsonb)
                             from (select coalesce(tributacao, 'Não informado') as tributacao, count(*) as qtd
                                   from public.legalizacao_empresas group by 1) t),
    'por_seguimento',       (select coalesce(jsonb_agg(jsonb_build_object('seguimento', seguimento, 'total', qtd) order by qtd desc), '[]'::jsonb)
                             from (select coalesce(nullif(btrim(seguimento), ''), 'Não informado') as seguimento, count(*) as qtd
                                   from public.legalizacao_empresas group by 1 order by 2 desc limit 12) s),
    'vencimentos_proximos', (select coalesce(jsonb_agg(v order by (v ->> 'validade')), '[]'::jsonb)
                             from (
                               select jsonb_build_object(
                                        'id', id, 'razao_social', razao_social, 'documento', doc,
                                        'validade', validade
                                      ) as v
                               from (
                                 select id, razao_social, 'AVCB/CLCB' as doc, avcb_clcb_validade as validade
                                 from public.legalizacao_empresas where avcb_clcb_validade is not null
                                 union all
                                 select id, razao_social, 'Vigilância Sanitária', vigilancia_sanitaria_validade
                                 from public.legalizacao_empresas where vigilancia_sanitaria_validade is not null
                                 union all
                                 select id, razao_social, 'Responsável Técnico', validade_data
                                 from public.legalizacao_empresas where validade_data is not null
                               ) uni
                               where validade <= (current_date + interval '180 days')
                               order by validade
                               limit 25
                             ) x)
  );
$$;

grant execute on function public.legalizacao_estatisticas() to authenticated;

-- Estatísticas financeiras — exclusivas de admin.
create or replace function public.admin_estatisticas_financeiras()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'Acesso restrito a administradores.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'registros',            count(*),
    'faturamento_mensal',   coalesce(sum(valor_honorario), 0),
    'ticket_medio',         coalesce(round(avg(nullif(valor_honorario, 0)), 2), 0),
    'maior_honorario',      coalesce(max(valor_honorario), 0),
    'sem_honorario',        count(*) filter (where coalesce(valor_honorario, 0) = 0),
    'por_vencimento',       (select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'total', qtd) order by dia), '[]'::jsonb)
                             from (select dia_vencimento as dia, count(*) as qtd
                                   from public.legalizacao_dados_administrativos
                                   where dia_vencimento is not null group by 1) d)
  )
  into v
  from public.legalizacao_dados_administrativos;

  return v;
end;
$$;

grant execute on function public.admin_estatisticas_financeiras() to authenticated;

-- Sonda de segurança: quantos registros administrativos o chamador enxerga.
-- Serve de evidência automatizada de que a RLS está ativa.
create or replace function public.verificar_acesso_administrativo()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'usuario',              (select auth.uid()),
    'is_admin',             public.is_admin(),
    'area',                 public.user_area(),
    'role',                 public.user_role(),
    'empresas_visiveis',    (select count(*) from public.legalizacao_empresas),
    'dados_adm_visiveis',   (select count(*) from public.legalizacao_dados_administrativos),
    'logs_auditoria_visiveis', (select count(*) from public.audit_logs)
  );
$$;

grant execute on function public.verificar_acesso_administrativo() to authenticated;


-- ---------------------------------------------------------------------
-- 0008_restringir_execucao_de_funcoes.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0008 — Superfície de RPC mínima
-- ---------------------------------------------------------------------
-- O PostgreSQL concede EXECUTE a PUBLIC por padrão, e o PostgREST publica
-- toda função do schema `public` como /rest/v1/rpc/<nome>. Nenhuma delas
-- vazava dado (todas checam permissão), mas não há motivo para expor
-- helpers internos e funções de gatilho a quem nem fez login.
--
-- Depois desta migration o linter de segurança do Supabase não aponta mais
-- nenhuma função executável pelo papel `anon`.
-- =====================================================================

-- 1. Funções de GATILHO: ninguém deve chamá-las diretamente.
--    O PostgreSQL não exige EXECUTE do usuário que dispara o DML, então
--    revogar aqui não quebra a auditoria (validado por teste de regressão).
do $$
declare f text;
begin
  foreach f in array array[
    'public.handle_new_user()',
    'public.protect_profile_privileges()',
    'public.registrar_auditoria()',
    'public.set_updated_at()',
    'public.legalizacao_empresas_normalizar()',
    'public.legalizacao_dados_adm_autoria()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- 2. Helpers de permissão: as políticas de RLS os avaliam com os privilégios
--    de quem consulta, então `authenticated` precisa executá-los. `anon` não.
--    Cada um devolve apenas o status do próprio chamador.
do $$
declare f text;
begin
  foreach f in array array[
    'public.current_profile()',
    'public.is_active()',
    'public.is_admin()',
    'public.user_area()',
    'public.user_role()',
    'public.can_read_legalizacao()',
    'public.can_write_legalizacao()',
    'public.can_delete_legalizacao()',
    'public.cnpj_digitos(text)',
    'public.cnpj_valido(text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- 3. RPCs de aplicação: exigem sessão autenticada.
revoke all on function public.legalizacao_estatisticas() from public, anon;
grant execute on function public.legalizacao_estatisticas() to authenticated;

revoke all on function public.admin_estatisticas_financeiras() from public, anon;
grant execute on function public.admin_estatisticas_financeiras() to authenticated;

revoke all on function public.verificar_acesso_administrativo() from public, anon;
grant execute on function public.verificar_acesso_administrativo() to authenticated;

revoke all on function public.registrar_evento_auditoria(public.audit_acao, text, text, jsonb, jsonb)
  from public, anon;
grant execute on function public.registrar_evento_auditoria(public.audit_acao, text, text, jsonb, jsonb)
  to authenticated;

comment on function public.admin_estatisticas_financeiras() is
  'SECURITY DEFINER por precisar agregar a tabela confidencial; a primeira linha do corpo exige is_admin().';


-- ---------------------------------------------------------------------
-- 0009_corrigir_tokens_nulos_auth_users.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0009 — Corrige contas criadas por INSERT direto em auth.users
-- ---------------------------------------------------------------------
-- O GoTrue (Supabase Auth) lê `confirmation_token`, `recovery_token`,
-- `email_change` e afins como `string` do Go, não como ponteiro. Um NULL
-- nessas colunas derruba o login com HTTP 500 "Database error querying
-- schema" ANTES de a senha ser conferida — e o usuário vê apenas a
-- mensagem genérica de falha.
--
-- Isso só acontece com contas criadas por SQL. A Admin API usada em
-- `npm run seed:usuarios` já grava string vazia nessas colunas.
--
-- Esta migration é idempotente e segura de reexecutar.
-- =====================================================================

update auth.users
set confirmation_token          = coalesce(confirmation_token, ''),
    recovery_token              = coalesce(recovery_token, ''),
    email_change                = coalesce(email_change, ''),
    email_change_token_new      = coalesce(email_change_token_new, ''),
    email_change_token_current  = coalesce(email_change_token_current, ''),
    phone_change                = coalesce(phone_change, ''),
    phone_change_token          = coalesce(phone_change_token, ''),
    reauthentication_token      = coalesce(reauthentication_token, ''),
    email_change_confirm_status = coalesce(email_change_confirm_status, 0),
    aud                         = coalesce(nullif(aud, ''), 'authenticated'),
    role                        = coalesce(nullif(role, ''), 'authenticated')
where confirmation_token is null
   or recovery_token is null
   or email_change is null
   or email_change_token_new is null
   or email_change_token_current is null
   or phone_change is null
   or phone_change_token is null
   or reauthentication_token is null
   or aud is null
   or role is null;


-- ---------------------------------------------------------------------
-- 0010_permissoes_modulares.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0010 — Permissões modulares por usuário
-- ---------------------------------------------------------------------
-- Sai do modelo "3 funções fixas" para permissões explícitas, marcadas em
-- checkbox pelo administrador. Cada usuário passa a ter:
--   * um TIME (a área que já existia);
--   * um conjunto de permissões (telas + capacidades sobre os dados);
--   * opcionalmente, a lista de colunas que pode editar.
--
-- Regra inegociável: permissões marcadas como `somente_admin` nunca podem
-- ser concedidas a quem não é admin — garantido por gatilho no banco, não
-- apenas escondendo o checkbox na tela.
-- =====================================================================

create table if not exists public.permissoes_catalogo (
  chave         text primary key,
  rotulo        text not null,
  descricao     text,
  grupo         text not null,          -- telas | dados | administracao
  rota          text,                   -- rota protegida, quando a permissão é de tela
  somente_admin boolean not null default false,
  ordem         integer not null default 0
);

comment on table public.permissoes_catalogo is
  'Catálogo de tudo que pode ser concedido. Alimenta os checkboxes da tela de usuários.';

insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('tela.inicio',         'Início',               'Painel pessoal com suas atribuições e prazos.',   'telas', '/inicio',               false,  1),
  ('tela.legalizacao',    'Planilha Legalização', 'Base geral de empresas.',                         'telas', '/legalizacao',          false,  2),
  ('tela.referencias',    'Consultas por cidade', 'Portais das prefeituras e checklists.',           'telas', '/referencias',          false,  3),
  ('tela.importacoes',    'Importações',          'Relatório da consolidação das planilhas.',        'telas', '/importacoes',          false,  4),
  ('tela.atribuicoes',    'Atribuições',          'Responsabilidades recorrentes da equipe.',        'telas', '/atribuicoes',          false,  5),
  ('tela.fiscal',         'Fiscal',               'Módulo Fiscal.',                                  'telas', '/fiscal',               false,  6),
  ('tela.contabil',       'Contábil',             'Módulo Contábil.',                                'telas', '/contabil',             false,  7),
  ('tela.dp',             'Departamento Pessoal', 'Módulo de Departamento Pessoal.',                 'telas', '/departamento-pessoal', false,  8),
  ('tela.dashboard',      'Dashboard',            'Painel gerencial com indicadores.',               'telas', '/dashboard',            false,  9),
  ('tela.administrativo', 'Planilha ADM',         'Honorários e dados contratuais. CONFIDENCIAL.',   'telas', '/administrativo',       true,  10),
  ('tela.auditoria',      'Auditoria',            'Trilha de todas as alterações.',                  'telas', '/auditoria',            true,  11),
  ('tela.configuracoes',  'Configurações',        'Estrutura do sistema e matriz de permissões.',    'telas', '/configuracoes',        true,  12),

  ('dados.legalizacao.criar',      'Criar empresas',       'Cadastrar novas empresas na base.',              'dados', null, false, 20),
  ('dados.legalizacao.editar',     'Editar empresas',      'Alterar dados da base geral.',                   'dados', null, false, 21),
  ('dados.legalizacao.excluir',    'Excluir empresas',     'Remover registros da base.',                     'dados', null, false, 22),
  ('dados.legalizacao.exportar',   'Exportar Legalização', 'Baixar a base em Excel.',                        'dados', null, false, 23),
  ('dados.administrativo.editar',  'Editar dados ADM',     'Alterar honorários e condições. CONFIDENCIAL.',  'dados', null, true,  24),
  ('dados.administrativo.exportar','Exportar ADM',         'Baixar planilha com honorários. CONFIDENCIAL.',  'dados', null, true,  25),

  ('admin.usuarios.gerenciar',    'Gerenciar usuários',    'Criar usuários, definir time e ativar/desativar.', 'administracao', null, false, 30),
  ('admin.usuarios.permissoes',   'Conceder permissões',   'Marcar o que os outros usuários podem fazer.',     'administracao', null, false, 31),
  ('admin.atribuicoes.gerenciar', 'Gerenciar atribuições', 'Definir de quem é cada responsabilidade.',         'administracao', null, false, 32)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem;

-- ---------------------------------------------------------------------
-- Permissões concedidas
-- ---------------------------------------------------------------------
create table if not exists public.usuario_permissoes (
  usuario_id    uuid not null references public.profiles (id) on delete cascade,
  chave         text not null references public.permissoes_catalogo (chave) on delete cascade,
  concedido_por uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (usuario_id, chave)
);

create index if not exists usuario_permissoes_usuario_idx on public.usuario_permissoes (usuario_id);

-- ---------------------------------------------------------------------
-- Colunas que o usuário pode editar.
-- Nenhuma linha = pode editar todas as colunas liberadas para o time dele.
-- ---------------------------------------------------------------------
create table if not exists public.usuario_colunas (
  usuario_id uuid not null references public.profiles (id) on delete cascade,
  tabela     text not null default 'legalizacao_empresas',
  coluna     text not null,
  created_at timestamptz not null default now(),
  primary key (usuario_id, tabela, coluna)
);

create index if not exists usuario_colunas_usuario_idx on public.usuario_colunas (usuario_id, tabela);

-- ---------------------------------------------------------------------
-- Blindagem: permissão confidencial só existe para admin
-- ---------------------------------------------------------------------
create or replace function public.proteger_permissoes_de_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_somente_admin boolean;
  v_role public.app_role;
begin
  select somente_admin into v_somente_admin
  from public.permissoes_catalogo where chave = new.chave;

  if coalesce(v_somente_admin, false) then
    select role into v_role from public.profiles where id = new.usuario_id;
    if v_role is distinct from 'admin' then
      raise exception 'A permissão "%" é exclusiva de administradores.', new.chave
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_proteger_permissoes_admin on public.usuario_permissoes;
create trigger trg_proteger_permissoes_admin
  before insert or update on public.usuario_permissoes
  for each row execute function public.proteger_permissoes_de_admin();

-- Rebaixar alguém de admin retira automaticamente as permissões confidenciais.
create or replace function public.limpar_permissoes_ao_rebaixar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and new.role is distinct from 'admin' then
    delete from public.usuario_permissoes up
    using public.permissoes_catalogo pc
    where up.chave = pc.chave and pc.somente_admin and up.usuario_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_limpar_permissoes_ao_rebaixar on public.profiles;
create trigger trg_limpar_permissoes_ao_rebaixar
  after update of role on public.profiles
  for each row execute function public.limpar_permissoes_ao_rebaixar();

-- ---------------------------------------------------------------------
-- Consulta de permissão
-- ---------------------------------------------------------------------
create or replace function public.tem_permissao(p_chave text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select p.ativo and (
      p.role = 'admin'
      or exists (
        select 1 from public.usuario_permissoes up
        where up.usuario_id = p.id and up.chave = p_chave
      )
    )
    from public.profiles p
    where p.id = (select auth.uid())
  ), false);
$$;

comment on function public.tem_permissao(text) is
  'Admin tem tudo. Os demais, apenas o que foi concedido explicitamente.';

revoke all on function public.tem_permissao(text) from public, anon;
grant execute on function public.tem_permissao(text) to authenticated;

-- Colunas editáveis pelo usuário atual (array vazio = sem restrição de coluna)
create or replace function public.minhas_colunas_editaveis(p_tabela text default 'legalizacao_empresas')
returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(uc.coluna order by uc.coluna), '{}')
  from public.usuario_colunas uc
  where uc.usuario_id = (select auth.uid()) and uc.tabela = p_tabela;
$$;

revoke all on function public.minhas_colunas_editaveis(text) from public, anon;
grant execute on function public.minhas_colunas_editaveis(text) to authenticated;

-- ---------------------------------------------------------------------
-- As regras de acesso à base passam a considerar as permissões.
-- Mantêm o comportamento anterior para quem já tinha acesso pelo papel.
-- ---------------------------------------------------------------------
create or replace function public.can_read_legalizacao()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select p.ativo and (
      p.role = 'admin'
      or exists (select 1 from public.usuario_permissoes up
                 where up.usuario_id = p.id and up.chave = 'tela.legalizacao')
    )
    from public.profiles p where p.id = (select auth.uid())
  ), false);
$$;

create or replace function public.can_write_legalizacao()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select p.ativo and (
      p.role = 'admin'
      or exists (select 1 from public.usuario_permissoes up
                 where up.usuario_id = p.id
                   and up.chave in ('dados.legalizacao.editar', 'dados.legalizacao.criar'))
    )
    from public.profiles p where p.id = (select auth.uid())
  ), false);
$$;

create or replace function public.can_delete_legalizacao()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select p.ativo and (
      p.role = 'admin'
      or exists (select 1 from public.usuario_permissoes up
                 where up.usuario_id = p.id and up.chave = 'dados.legalizacao.excluir')
    )
    from public.profiles p where p.id = (select auth.uid())
  ), false);
$$;

-- Quem pode administrar usuários (admin ou delegado)
create or replace function public.pode_gerenciar_usuarios()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tem_permissao('admin.usuarios.gerenciar');
$$;

create or replace function public.pode_conceder_permissoes()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tem_permissao('admin.usuarios.permissoes');
$$;

revoke all on function public.pode_gerenciar_usuarios() from public, anon;
grant execute on function public.pode_gerenciar_usuarios() to authenticated;
revoke all on function public.pode_conceder_permissoes() from public, anon;
grant execute on function public.pode_conceder_permissoes() to authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.permissoes_catalogo enable row level security;
alter table public.usuario_permissoes  enable row level security;
alter table public.usuario_colunas     enable row level security;

drop policy if exists permissoes_catalogo_select on public.permissoes_catalogo;
create policy permissoes_catalogo_select on public.permissoes_catalogo
  for select to authenticated using (public.is_active());

drop policy if exists usuario_permissoes_select on public.usuario_permissoes;
create policy usuario_permissoes_select on public.usuario_permissoes
  for select to authenticated
  using (usuario_id = (select auth.uid()) or public.pode_gerenciar_usuarios());

drop policy if exists usuario_permissoes_escrita on public.usuario_permissoes;
create policy usuario_permissoes_escrita on public.usuario_permissoes
  for all to authenticated
  using (public.pode_conceder_permissoes())
  with check (public.pode_conceder_permissoes());

drop policy if exists usuario_colunas_select on public.usuario_colunas;
create policy usuario_colunas_select on public.usuario_colunas
  for select to authenticated
  using (usuario_id = (select auth.uid()) or public.pode_gerenciar_usuarios());

drop policy if exists usuario_colunas_escrita on public.usuario_colunas;
create policy usuario_colunas_escrita on public.usuario_colunas
  for all to authenticated
  using (public.pode_conceder_permissoes())
  with check (public.pode_conceder_permissoes());

-- Qualquer pessoa do portal enxerga o cadastro dos colegas.
--
-- Isto é deliberado: as atribuições dizem "fulano cuida da coluna Alvará", e
-- foi pedido que qualquer um possa ver de quem é a responsabilidade. Sem esta
-- política o nome do responsável viria em branco para todo mundo que não
-- administra usuários. `profiles` guarda apenas dados de crachá — nome,
-- e-mail, time, função. O que é confidencial (honorários) mora em outra
-- tabela, com FORCE ROW LEVEL SECURITY e política exclusiva de admin.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_active());

drop policy if exists profiles_update_proprio on public.profiles;
create policy profiles_update_proprio on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or public.pode_gerenciar_usuarios())
  with check (id = (select auth.uid()) or public.pode_gerenciar_usuarios());

drop policy if exists profiles_insert_admin on public.profiles;
create policy profiles_insert_admin on public.profiles
  for insert to authenticated
  with check (public.pode_gerenciar_usuarios());

-- O gatilho que protege role/area/ativo passa a aceitar o delegado também.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_admin() or public.pode_gerenciar_usuarios() then
    -- Só admin promove alguém a admin.
    if new.role = 'admin' and old.role is distinct from 'admin' and not public.is_admin() then
      raise exception 'Apenas administradores podem promover outro usuário a administrador.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.role is distinct from old.role
     or new.area is distinct from old.area
     or new.ativo is distinct from old.ativo then
    raise exception 'Apenas administradores podem alterar função, área ou status de um usuário.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Semeia as permissões de quem já existe, espelhando o que podia fazer
-- antes desta migration: ninguém ganha nem perde acesso na virada.
-- ---------------------------------------------------------------------
insert into public.usuario_permissoes (usuario_id, chave)
select p.id, c.chave
from public.profiles p
cross join lateral (
  select unnest(
    case
      when p.role = 'admin' then (select array_agg(chave) from public.permissoes_catalogo)
      when p.area = 'legalizacao' then
        array['tela.inicio','tela.legalizacao','tela.referencias','tela.importacoes','tela.atribuicoes',
              'dados.legalizacao.criar','dados.legalizacao.editar','dados.legalizacao.exportar']
        || case when p.role = 'gestor'
                then array['dados.legalizacao.excluir','admin.atribuicoes.gerenciar']
                else '{}'::text[] end
      when p.area = 'fiscal'               then array['tela.inicio','tela.fiscal']
      when p.area = 'contabil'             then array['tela.inicio','tela.contabil']
      when p.area = 'departamento_pessoal' then array['tela.inicio','tela.dp']
      when p.area = 'administracao'        then array['tela.inicio','tela.dashboard','tela.legalizacao',
                                                      'tela.referencias','tela.importacoes','tela.atribuicoes']
      else array['tela.inicio']
    end
  ) as chave
) c
on conflict do nothing;


-- ---------------------------------------------------------------------
-- 0011_atribuicoes.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0011 — Atribuições recorrentes
-- ---------------------------------------------------------------------
-- "Fulano, do time de Legalização, é responsável por manter a coluna
--  ALVARÁ de todos os clientes atualizada todo mês."
--
-- Cada atribuição guarda: responsável, colunas sob sua guarda, com que
-- frequência revisar, o próximo prazo e com quantos dias de antecedência
-- avisar. Ao concluir um ciclo o prazo avança sozinho.
-- =====================================================================

do $$ begin
  create type public.periodicidade as enum (
    'semanal', 'quinzenal', 'mensal', 'bimestral', 'trimestral', 'semestral', 'anual', 'avulsa'
  );
exception when duplicate_object then null; end $$;

create table if not exists public.atribuicoes (
  id                uuid primary key default gen_random_uuid(),
  titulo            text not null,
  descricao         text,
  responsavel_id    uuid not null references public.profiles (id) on delete cascade,
  area              public.app_area not null default 'legalizacao',
  tabela            text not null default 'legalizacao_empresas',
  -- Colunas sob responsabilidade. Vazio = a linha inteira.
  colunas           text[] not null default '{}',
  periodicidade     public.periodicidade not null default 'mensal',
  proximo_prazo     date not null default (current_date + 30),
  alerta_dias_antes integer not null default 5,
  ativa             boolean not null default true,
  criado_por        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint atribuicoes_titulo_nao_vazio check (length(btrim(titulo)) > 0),
  constraint atribuicoes_alerta_valido check (alerta_dias_antes between 0 and 90)
);

comment on table public.atribuicoes is
  'Responsabilidades recorrentes: quem cuida de quais colunas e com que frequência.';

create index if not exists atribuicoes_responsavel_idx on public.atribuicoes (responsavel_id);
create index if not exists atribuicoes_prazo_idx on public.atribuicoes (proximo_prazo) where ativa;
create index if not exists atribuicoes_area_idx on public.atribuicoes (area);

drop trigger if exists trg_atribuicoes_updated_at on public.atribuicoes;
create trigger trg_atribuicoes_updated_at
  before update on public.atribuicoes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Histórico de ciclos concluídos
-- ---------------------------------------------------------------------
create table if not exists public.atribuicao_execucoes (
  id             uuid primary key default gen_random_uuid(),
  atribuicao_id  uuid not null references public.atribuicoes (id) on delete cascade,
  competencia    date not null,               -- o prazo daquele ciclo
  concluida_em   timestamptz not null default now(),
  concluida_por  uuid references public.profiles (id) on delete set null,
  observacao     text,
  constraint atribuicao_execucoes_unica unique (atribuicao_id, competencia)
);

create index if not exists atribuicao_execucoes_atribuicao_idx
  on public.atribuicao_execucoes (atribuicao_id, competencia desc);

-- ---------------------------------------------------------------------
-- Avanço do prazo conforme a periodicidade
-- ---------------------------------------------------------------------
create or replace function public.proximo_prazo_apos(p_base date, p_periodicidade public.periodicidade)
returns date
language sql immutable set search_path = ''
as $$
  select case p_periodicidade
    when 'semanal'    then p_base + interval '7 days'
    when 'quinzenal'  then p_base + interval '15 days'
    when 'mensal'     then p_base + interval '1 month'
    when 'bimestral'  then p_base + interval '2 months'
    when 'trimestral' then p_base + interval '3 months'
    when 'semestral'  then p_base + interval '6 months'
    when 'anual'      then p_base + interval '1 year'
    else p_base
  end::date;
$$;

revoke all on function public.proximo_prazo_apos(date, public.periodicidade) from public, anon;
grant execute on function public.proximo_prazo_apos(date, public.periodicidade) to authenticated;

/**
 * Marca o ciclo atual como concluído e adianta o prazo.
 * Só o responsável, um admin ou quem gerencia atribuições pode chamar.
 */
create or replace function public.concluir_atribuicao(p_atribuicao uuid, p_observacao text default null)
returns public.atribuicoes
language plpgsql security definer set search_path = ''
as $$
declare
  v_atr public.atribuicoes;
  v_uid uuid := (select auth.uid());
begin
  select * into v_atr from public.atribuicoes where id = p_atribuicao;
  if not found then
    raise exception 'Atribuição não encontrada.' using errcode = 'P0002';
  end if;

  if v_atr.responsavel_id <> v_uid
     and not public.is_admin()
     and not public.tem_permissao('admin.atribuicoes.gerenciar') then
    raise exception 'Somente o responsável pode concluir esta atribuição.' using errcode = '42501';
  end if;

  insert into public.atribuicao_execucoes (atribuicao_id, competencia, concluida_por, observacao)
  values (p_atribuicao, v_atr.proximo_prazo, v_uid, p_observacao)
  on conflict (atribuicao_id, competencia) do update
    set concluida_em = now(), concluida_por = excluded.concluida_por, observacao = excluded.observacao;

  -- Atribuição avulsa não se repete: encerra ao ser concluída.
  if v_atr.periodicidade = 'avulsa' then
    update public.atribuicoes set ativa = false where id = p_atribuicao returning * into v_atr;
  else
    update public.atribuicoes
    set proximo_prazo = public.proximo_prazo_apos(
          greatest(v_atr.proximo_prazo, current_date), v_atr.periodicidade)
    where id = p_atribuicao
    returning * into v_atr;
  end if;

  return v_atr;
end;
$$;

revoke all on function public.concluir_atribuicao(uuid, text) from public, anon;
grant execute on function public.concluir_atribuicao(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- Visão do responsável: o que vence, o que atrasou
-- ---------------------------------------------------------------------
create or replace function public.minhas_atribuicoes()
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(linha order by (linha ->> 'proximo_prazo')), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', a.id,
      'titulo', a.titulo,
      'descricao', a.descricao,
      'colunas', a.colunas,
      'periodicidade', a.periodicidade,
      'proximo_prazo', a.proximo_prazo,
      'alerta_dias_antes', a.alerta_dias_antes,
      'dias_restantes', (a.proximo_prazo - current_date),
      'situacao', case
        when a.proximo_prazo < current_date then 'atrasada'
        when a.proximo_prazo - current_date <= a.alerta_dias_antes then 'proxima'
        else 'em_dia'
      end,
      'ultima_conclusao', (
        select max(e.concluida_em) from public.atribuicao_execucoes e where e.atribuicao_id = a.id
      )
    ) as linha
    from public.atribuicoes a
    where a.ativa and a.responsavel_id = (select auth.uid())
  ) x;
$$;

revoke all on function public.minhas_atribuicoes() from public, anon;
grant execute on function public.minhas_atribuicoes() to authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.atribuicoes         enable row level security;
alter table public.atribuicao_execucoes enable row level security;

-- Todo mundo do portal enxerga as atribuições: saber "de quem é isso"
-- foi pedido explicitamente. Editar é que exige permissão.
drop policy if exists atribuicoes_select on public.atribuicoes;
create policy atribuicoes_select on public.atribuicoes
  for select to authenticated using (public.is_active());

drop policy if exists atribuicoes_escrita on public.atribuicoes;
create policy atribuicoes_escrita on public.atribuicoes
  for all to authenticated
  using (public.tem_permissao('admin.atribuicoes.gerenciar'))
  with check (public.tem_permissao('admin.atribuicoes.gerenciar'));

drop policy if exists atribuicao_execucoes_select on public.atribuicao_execucoes;
create policy atribuicao_execucoes_select on public.atribuicao_execucoes
  for select to authenticated using (public.is_active());

-- Gravação apenas via concluir_atribuicao() (SECURITY DEFINER), que confere
-- se quem chamou é o responsável.
drop policy if exists atribuicao_execucoes_gestor on public.atribuicao_execucoes;
create policy atribuicao_execucoes_gestor on public.atribuicao_execucoes
  for all to authenticated
  using (public.tem_permissao('admin.atribuicoes.gerenciar'))
  with check (public.tem_permissao('admin.atribuicoes.gerenciar'));

-- ---------------------------------------------------------------------
-- Auditoria também para as novas tabelas
-- ---------------------------------------------------------------------
drop trigger if exists trg_audit_atribuicoes on public.atribuicoes;
create trigger trg_audit_atribuicoes
  after insert or update or delete on public.atribuicoes
  for each row execute function public.registrar_auditoria();

drop trigger if exists trg_audit_usuario_permissoes on public.usuario_permissoes;
create trigger trg_audit_usuario_permissoes
  after insert or delete on public.usuario_permissoes
  for each row execute function public.registrar_auditoria();


-- ---------------------------------------------------------------------
-- 0012_colunas_por_usuario.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0012 — Restrição de colunas aplicada no banco
-- ---------------------------------------------------------------------
-- A migration 0010 criou `usuario_colunas` e a função de leitura
-- `minhas_colunas_editaveis()`, mas nada impedia a escrita: a restrição
-- vivia só na interface. RLS não sabe distinguir coluna, então a regra
-- precisa de um gatilho.
--
-- Regra: se o usuário tem colunas atribuídas, ele altera SOMENTE essas.
-- Lista vazia continua significando "sem restrição" — assim ninguém fica
-- travado por engano, e o time inteiro segue podendo editar a planilha,
-- como foi pedido.
-- =====================================================================

/**
 * Colunas da base geral que um usuário comum pode alterar.
 * Espelha `COLUNAS_GERAIS.filter(c => c.editavel)` em `src/lib/colunas.ts`.
 * As demais (chave_identificacao, cnpj_valido, origem, updated_by…) são
 * mantidas por gatilho e ficam fora da conferência.
 */
create or replace function public.colunas_editaveis_legalizacao()
returns text[]
language sql immutable set search_path = ''
as $$
  select array[
    'razao_social', 'cnpj', 'codigo', 'cidade', 'data_inicio', 'status',
    'tributacao', 'tipo', 'seguimento', 'socio', 'estabelecido',
    'inscricao_municipal', 'alvara', 'avcb_clcb', 'avcb_clcb_validade',
    'lta', 'cnes', 'cetesb', 'amlurb_tx_lixo', 'vigilancia_sanitaria',
    'vigilancia_sanitaria_validade', 'extramuros', 'responsavel_tecnico',
    'profissional', 'orgao', 'validade', 'validade_data', 'observacoes',
    'necessita_revisao'
  ]::text[];
$$;

revoke all on function public.colunas_editaveis_legalizacao() from public, anon;
grant execute on function public.colunas_editaveis_legalizacao() to authenticated;

create or replace function public.aplicar_colunas_permitidas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_permitidas text[];
  v_antes      jsonb := to_jsonb(old);
  v_depois     jsonb := to_jsonb(new);
  v_campo      text;
  v_bloqueadas text[] := '{}';
begin
  -- Sem sessão (importação via service_role, seeds, manutenção): não restringe.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- Admin altera qualquer coluna, sempre.
  if public.is_admin() then
    return new;
  end if;

  select coalesce(array_agg(uc.coluna), '{}')
    into v_permitidas
  from public.usuario_colunas uc
  where uc.usuario_id = (select auth.uid())
    and uc.tabela = 'legalizacao_empresas';

  -- Sem atribuição de coluna = pode editar tudo o que a RLS já permitiu.
  if coalesce(array_length(v_permitidas, 1), 0) = 0 then
    return new;
  end if;

  foreach v_campo in array public.colunas_editaveis_legalizacao() loop
    if (v_antes -> v_campo) is distinct from (v_depois -> v_campo)
       and not (v_campo = any (v_permitidas)) then
      v_bloqueadas := v_bloqueadas || v_campo;
    end if;
  end loop;

  if coalesce(array_length(v_bloqueadas, 1), 0) > 0 then
    raise exception
      'Você não tem atribuição para alterar: %. Suas colunas são: %.',
      array_to_string(v_bloqueadas, ', '),
      array_to_string(v_permitidas, ', ')
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.aplicar_colunas_permitidas() from public, anon, authenticated;

comment on function public.aplicar_colunas_permitidas() is
  'Gatilho: barra alterações fora das colunas atribuídas ao usuário (usuario_colunas).';

-- O nome começa com "zz" de propósito: gatilhos BEFORE disparam em ordem
-- alfabética, e este precisa ver a linha já normalizada pelos anteriores.
drop trigger if exists trg_zz_colunas_permitidas on public.legalizacao_empresas;
create trigger trg_zz_colunas_permitidas
  before update on public.legalizacao_empresas
  for each row execute function public.aplicar_colunas_permitidas();


-- ---------------------------------------------------------------------
-- 0013_permitir_manutencao_sem_sessao.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0013 — Manutenção de perfil sem sessão de usuário
-- ---------------------------------------------------------------------
-- `protect_profile_privileges` recusava qualquer alteração de role/area/
-- ativo quando `auth.uid()` era nulo. Parecia conservador, mas quebrava o
-- caminho legítimo de criação de usuário:
--
--   1. a rota POST /api/admin/usuarios chama admin.auth.admin.createUser();
--   2. o gatilho handle_new_user já cria a linha em `profiles`;
--   3. a rota faz `upsert` para garantir nome/time/função — e o upsert vira
--      UPDATE, porque a linha existe;
--   4. esse UPDATE roda com a service_role, sem `auth.uid()`, e o gatilho
--      levantava 42501. A rota então apagava o usuário do Auth e devolvia
--      "Falha ao criar o perfil".
--
-- Chegar até aqui exige a service_role, que nunca sai do servidor. Quem
-- tem essa chave já pode alterar qualquer linha de qualquer tabela — o
-- gatilho não estava protegendo nada nesse caminho, apenas atrapalhando.
-- A proteção que importa continua intacta: para QUALQUER sessão de usuário
-- (`auth.uid()` presente) as regras seguem exatamente as mesmas.
-- =====================================================================

create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Sem sessão de usuário: service_role, seed ou manutenção pelo SQL Editor.
  -- A barreira desse caminho é a posse da chave, não este gatilho.
  if (select auth.uid()) is null then
    return new;
  end if;

  if public.is_admin() or public.pode_gerenciar_usuarios() then
    -- Só admin promove alguém a admin.
    if new.role = 'admin' and old.role is distinct from 'admin' and not public.is_admin() then
      raise exception 'Apenas administradores podem promover outro usuário a administrador.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.role is distinct from old.role
     or new.area is distinct from old.area
     or new.ativo is distinct from old.ativo then
    raise exception 'Apenas administradores podem alterar função, área ou status de um usuário.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function public.protect_profile_privileges() is
  'Impede que um usuário mude a própria função/área/situação. Escrita sem sessão (service_role) passa: quem tem a chave já contorna a RLS inteira.';


-- ---------------------------------------------------------------------
-- 0014_revogar_gatilhos_novos.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0014 — Fecha a superfície de RPC das funções novas
-- ---------------------------------------------------------------------
-- A migration 0008 estabeleceu a regra: nenhuma função de gatilho fica
-- executável por `anon` ou `authenticated`, porque o PostgREST publica
-- toda função de `public` como /rest/v1/rpc/<nome>.
--
-- As duas funções de gatilho criadas na 0010 nasceram com o EXECUTE que o
-- PostgreSQL concede a PUBLIC por padrão, e o linter de segurança do
-- Supabase voltou a apontá-las. Chamá-las fora de um gatilho só produziria
-- "trigger functions can only be called as triggers", mas manter a
-- superfície fechada é o padrão do projeto — e um alerta que se aceita
-- hoje é um alerta que se ignora amanhã.
--
-- Revogar EXECUTE aqui não afeta os gatilhos: o PostgreSQL não exige esse
-- privilégio de quem dispara o DML.
-- =====================================================================

revoke all on function public.proteger_permissoes_de_admin()
  from public, anon, authenticated;

revoke all on function public.limpar_permissoes_ao_rebaixar()
  from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 0015_controle_geral_processos.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0015 — CONTROLE_GERAL (processos de legalização)
-- ---------------------------------------------------------------------
-- Traz para o portal a aba CONTROLE_GERAL da PLANILHA LEGALIZACAO.xlsx:
-- o acompanhamento de cada processo aberto num órgão — abertura, alvará,
-- vigilância, baixa — com prazo, protocolo e responsável.
--
-- É uma planilha A MAIS: a base geral (`legalizacao_empresas`) continua
-- sendo o cadastro das empresas. Aqui ficam os processos em andamento,
-- ligados àquela base por `empresa_id`.
--
-- Regras que vieram da formatação condicional do Excel:
--   * prazo < hoje  e status não é Concluído/Arquivado -> ATRASADO
--   * prazo <= hoje+3 nas mesmas condições             -> ATENÇÃO
-- Elas dependem de `current_date`, então não podem ser coluna gerada.
-- Ficam em `processo_situacao()` e são recalculadas a cada leitura.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Opções dos campos — reaproveita `legalizacao_opcoes`
-- ---------------------------------------------------------------------
-- Cada grupo alimenta um combo da tela. O usuário PODE digitar um valor
-- fora da lista (foi pedido explicitamente), e quem tiver permissão pode
-- promover esse valor a opção permanente pela própria interface.
insert into public.legalizacao_opcoes (grupo, valor, ordem) values
  -- STATUS (dropdown original da planilha)
  ('processo_status', 'Pendente documentos cliente', 1),
  ('processo_status', 'Em preparação',               2),
  ('processo_status', 'Em andamento',                3),
  ('processo_status', 'Protocolado',                 4),
  ('processo_status', 'Em exigência',                5),
  ('processo_status', 'Concluído',                   6),
  ('processo_status', 'Arquivado',                   7),
  -- acrescentados por serem situações correntes que a lista não cobria
  ('processo_status', 'Aguardando pagamento de taxa', 8),
  ('processo_status', 'Aguardando terceiro',          9),
  ('processo_status', 'Indeferido',                  10),
  ('processo_status', 'Cancelado',                   11),

  -- TIPO DE SERVIÇO (dropdown original)
  ('processo_tipo_servico', 'Abertura',                 1),
  ('processo_tipo_servico', 'Alteração contratual',     2),
  ('processo_tipo_servico', 'Consolidação',             3),
  ('processo_tipo_servico', 'Baixa',                    4),
  ('processo_tipo_servico', 'Alvará',                   5),
  ('processo_tipo_servico', 'Vigilância',               6),
  ('processo_tipo_servico', 'Bombeiros',                7),
  ('processo_tipo_servico', 'Inscrição municipal',      8),
  ('processo_tipo_servico', 'Certidão uso do solo',     9),
  ('processo_tipo_servico', 'Regularização fiscal',    10),
  ('processo_tipo_servico', 'Registro órgão de classe', 11),
  -- acrescentados
  ('processo_tipo_servico', 'Renovação de alvará',      12),
  ('processo_tipo_servico', 'AVCB / CLCB',              13),
  ('processo_tipo_servico', 'Licença ambiental',        14),
  ('processo_tipo_servico', 'Inscrição estadual',       15),
  ('processo_tipo_servico', 'Transferência de endereço',16),
  ('processo_tipo_servico', 'Alteração de sócios',      17),
  ('processo_tipo_servico', 'Certidão negativa',        18),
  ('processo_tipo_servico', 'Cadastro CNES',            19),
  ('processo_tipo_servico', 'Responsável técnico',      20),

  -- ÓRGÃO (dropdown original)
  ('processo_orgao', 'Junta',                1),
  ('processo_orgao', 'Prefeitura',           2),
  ('processo_orgao', 'Vigilância Sanitária', 3),
  ('processo_orgao', 'Receita Federal',      4),
  ('processo_orgao', 'Bombeiros',            5),
  ('processo_orgao', 'Órgão de classe',      6),
  -- acrescentados
  ('processo_orgao', 'Sefaz / Secretaria da Fazenda', 7),
  ('processo_orgao', 'CETESB',                        8),
  ('processo_orgao', 'AMLURB',                        9),
  ('processo_orgao', 'CRM',                          10),
  ('processo_orgao', 'CRO',                          11),
  ('processo_orgao', 'COREN',                        12),
  ('processo_orgao', 'CRF',                          13),
  ('processo_orgao', 'Cartório',                     14),
  ('processo_orgao', 'ANVISA',                       15),
  ('processo_orgao', 'INSS',                         16),
  ('processo_orgao', 'Caixa Econômica',              17),

  -- PRÓXIMA AÇÃO (não tinha lista na planilha)
  ('processo_proxima_acao', 'Solicitar documentos ao cliente', 1),
  ('processo_proxima_acao', 'Conferir documentação',           2),
  ('processo_proxima_acao', 'Protocolar no órgão',             3),
  ('processo_proxima_acao', 'Acompanhar andamento',            4),
  ('processo_proxima_acao', 'Cumprir exigência',               5),
  ('processo_proxima_acao', 'Emitir e pagar taxa',             6),
  ('processo_proxima_acao', 'Agendar vistoria',                7),
  ('processo_proxima_acao', 'Retirar documento',               8),
  ('processo_proxima_acao', 'Enviar documento ao cliente',     9),
  ('processo_proxima_acao', 'Atualizar cadastro no portal',   10),
  ('processo_proxima_acao', 'Aguardar retorno do órgão',      11),
  ('processo_proxima_acao', 'Encerrar processo',              12),

  -- INDICADOR (não tinha lista; serve para a marcação manual de prioridade)
  ('processo_indicador', 'Normal',              1),
  ('processo_indicador', 'Prioridade alta',     2),
  ('processo_indicador', 'Urgente',             3),
  ('processo_indicador', 'Risco de multa',      4),
  ('processo_indicador', 'Depende do cliente',  5),
  ('processo_indicador', 'Depende do órgão',    6),
  ('processo_indicador', 'Reter faturamento',   7),
  ('processo_indicador', 'Acompanhar de perto', 8)
on conflict (grupo, valor) do nothing;

-- ---------------------------------------------------------------------
-- 2. A tabela
-- ---------------------------------------------------------------------
create table if not exists public.legalizacao_processos (
  id            uuid primary key default gen_random_uuid(),

  -- Vínculo com a base geral. `on delete set null` de propósito: apagar a
  -- empresa não pode apagar o histórico do processo dela.
  empresa_id    uuid references public.legalizacao_empresas (id) on delete set null,
  -- Cópia do nome no momento do lançamento. Permite registrar processo de
  -- empresa que ainda não está na base (prospect, abertura em curso).
  empresa       text not null,
  cnpj          text,

  status        text not null default 'Em preparação',
  tipo_servico  text,
  orgao         text,
  protocolo     text,
  data_entrada  date not null default current_date,
  prazo         date,

  -- Responsável: usuário do portal quando existe, texto livre quando é
  -- alguém de fora (despachante, contador do cliente).
  responsavel_id uuid references public.profiles (id) on delete set null,
  responsavel    text,

  proxima_acao       text,
  observacoes        text,
  indicador          text,

  ultima_atualizacao timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles (id) on delete set null,
  updated_by         uuid references public.profiles (id) on delete set null,

  constraint legalizacao_processos_empresa_nao_vazia check (length(btrim(empresa)) > 0)
);

comment on table public.legalizacao_processos is
  'Aba CONTROLE_GERAL: processos de legalização em andamento nos órgãos.';
comment on column public.legalizacao_processos.empresa_id is
  'Vínculo com legalizacao_empresas. Nulo quando a empresa ainda não está na base.';
comment on column public.legalizacao_processos.indicador is
  'Marcação manual de prioridade. A situação do prazo é calculada, não digitada.';

create index if not exists legalizacao_processos_empresa_idx on public.legalizacao_processos (empresa_id);
create index if not exists legalizacao_processos_status_idx on public.legalizacao_processos (status);
create index if not exists legalizacao_processos_prazo_idx on public.legalizacao_processos (prazo);
create index if not exists legalizacao_processos_orgao_idx on public.legalizacao_processos (orgao);
create index if not exists legalizacao_processos_cnpj_idx on public.legalizacao_processos (cnpj);

-- ---------------------------------------------------------------------
-- 3. Situação do prazo — a formatação condicional do Excel, em SQL
-- ---------------------------------------------------------------------
create or replace function public.processo_encerrado(p_status text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(p_status, '') in ('Concluído', 'Arquivado', 'Cancelado', 'Indeferido');
$$;

create or replace function public.processo_situacao(p_prazo date, p_status text)
returns text
language sql stable set search_path = ''
as $$
  select case
    when public.processo_encerrado(p_status) then 'encerrado'
    when p_prazo is null                     then 'sem_prazo'
    when p_prazo < current_date              then 'atrasado'
    when p_prazo <= current_date + 3         then 'atencao'
    else 'em_dia'
  end;
$$;

revoke all on function public.processo_encerrado(text) from public, anon;
revoke all on function public.processo_situacao(date, text) from public, anon;
grant execute on function public.processo_encerrado(text) to authenticated;
grant execute on function public.processo_situacao(date, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Normalização e carimbos
-- ---------------------------------------------------------------------
create or replace function public.legalizacao_processos_normalizar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cnpj    := nullif(public.cnpj_digitos(new.cnpj), '');
  new.empresa := btrim(new.empresa);

  -- Primeiro resolve o vínculo: sem `empresa_id` explícito, tenta casar
  -- pelo CNPJ. É o que liga esta planilha às outras sem obrigar ninguém a
  -- escolher na mão.
  if new.empresa_id is null and new.cnpj is not null then
    select e.id into new.empresa_id
    from public.legalizacao_empresas e
    where e.cnpj = new.cnpj
    limit 1;
  end if;

  -- Só então copia o cadastro. A ordem importa: se este bloco viesse antes,
  -- a linha casada por CNPJ ficaria com o nome que a pessoa digitou, e a
  -- mesma empresa apareceria escrita de dez formas diferentes na planilha.
  if new.empresa_id is not null then
    select coalesce(nullif(btrim(e.razao_social), ''), new.empresa), coalesce(e.cnpj, new.cnpj)
      into new.empresa, new.cnpj
    from public.legalizacao_empresas e
    where e.id = new.empresa_id;
  end if;

  new.ultima_atualizacao := now();
  new.updated_at         := now();
  new.updated_by         := coalesce((select auth.uid()), new.updated_by);

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;

  return new;
end;
$$;

revoke all on function public.legalizacao_processos_normalizar() from public, anon, authenticated;

drop trigger if exists trg_processos_normalizar on public.legalizacao_processos;
create trigger trg_processos_normalizar
  before insert or update on public.legalizacao_processos
  for each row execute function public.legalizacao_processos_normalizar();

-- ---------------------------------------------------------------------
-- 5. Aviso na planilha principal
-- ---------------------------------------------------------------------
-- "Quando colocar algo nessa nova planilha, ter aviso na planilha
--  principal para saber que está nessa."
--
-- Os dois contadores são independentes de data — `processos_abertos` conta
-- o que não foi encerrado e `processo_proximo_prazo` guarda a data mais
-- próxima. Se guardássemos "atrasados", o número envelheceria sozinho à
-- meia-noite; assim a tela calcula o atraso a partir da data.
alter table public.legalizacao_empresas
  add column if not exists processos_abertos integer not null default 0,
  add column if not exists processo_proximo_prazo date;

comment on column public.legalizacao_empresas.processos_abertos is
  'Processos não encerrados no CONTROLE_GERAL. Mantido por gatilho.';
comment on column public.legalizacao_empresas.processo_proximo_prazo is
  'Menor prazo entre os processos abertos. A tela deriva daqui o alerta de atraso.';

create or replace function public.recalcular_processos_da_empresa(p_empresa uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.legalizacao_empresas e
  set processos_abertos = coalesce(x.abertos, 0),
      processo_proximo_prazo = x.proximo
  from (
    select count(*) filter (where not public.processo_encerrado(p.status)) as abertos,
           min(p.prazo) filter (where not public.processo_encerrado(p.status)) as proximo
    from public.legalizacao_processos p
    where p.empresa_id = p_empresa
  ) x
  where e.id = p_empresa;
$$;

revoke all on function public.recalcular_processos_da_empresa(uuid) from public, anon, authenticated;

create or replace function public.legalizacao_processos_sincronizar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Um UPDATE pode mover o processo de uma empresa para outra: as duas
  -- precisam ser recalculadas.
  if tg_op in ('UPDATE', 'DELETE') and old.empresa_id is not null then
    perform public.recalcular_processos_da_empresa(old.empresa_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.empresa_id is not null then
    perform public.recalcular_processos_da_empresa(new.empresa_id);
  end if;
  return null;
end;
$$;

revoke all on function public.legalizacao_processos_sincronizar() from public, anon, authenticated;

drop trigger if exists trg_processos_sincronizar on public.legalizacao_processos;
create trigger trg_processos_sincronizar
  after insert or update or delete on public.legalizacao_processos
  for each row execute function public.legalizacao_processos_sincronizar();

-- ---------------------------------------------------------------------
-- 6. Permissões
-- ---------------------------------------------------------------------
insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('tela.processos', 'Controle Geral', 'Processos de legalização em andamento nos órgãos.', 'telas', '/controle-geral', false, 6),
  ('dados.processos.criar',    'Abrir processos',    'Lançar novos processos no Controle Geral.', 'dados', null, false, 26),
  ('dados.processos.editar',   'Editar processos',   'Alterar prazo, status e andamento.',        'dados', null, false, 27),
  ('dados.processos.excluir',  'Excluir processos',  'Remover processos do Controle Geral.',      'dados', null, false, 28),
  ('dados.opcoes.gerenciar',   'Editar listas de opções', 'Acrescentar valores aos combos das planilhas.', 'dados', null, false, 29)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem;

-- Abre espaço para o Controle Geral logo depois da planilha de Legalização,
-- que é onde ele faz sentido na lista de telas.
update public.permissoes_catalogo set ordem = ordem + 1
where grupo = 'telas' and ordem >= 6 and chave <> 'tela.processos';

-- Quem já trabalha na base de Legalização recebe o equivalente aqui, para
-- que a tela nova não nasça inacessível para o time que vai usá-la.
insert into public.usuario_permissoes (usuario_id, chave)
select up.usuario_id, novo.chave
from public.usuario_permissoes up
join lateral (values
  ('tela.legalizacao',           'tela.processos'),
  ('dados.legalizacao.criar',    'dados.processos.criar'),
  ('dados.legalizacao.editar',   'dados.processos.editar'),
  ('dados.legalizacao.excluir',  'dados.processos.excluir'),
  ('dados.legalizacao.editar',   'dados.opcoes.gerenciar')
) as novo(origem, chave) on novo.origem = up.chave
on conflict do nothing;

create or replace function public.pode_ler_processos()
returns boolean
language sql stable security definer set search_path = ''
as $$ select public.tem_permissao('tela.processos'); $$;

create or replace function public.pode_escrever_processos()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tem_permissao('dados.processos.criar')
      or public.tem_permissao('dados.processos.editar');
$$;

create or replace function public.pode_excluir_processos()
returns boolean
language sql stable security definer set search_path = ''
as $$ select public.tem_permissao('dados.processos.excluir'); $$;

revoke all on function public.pode_ler_processos() from public, anon;
revoke all on function public.pode_escrever_processos() from public, anon;
revoke all on function public.pode_excluir_processos() from public, anon;
grant execute on function public.pode_ler_processos() to authenticated;
grant execute on function public.pode_escrever_processos() to authenticated;
grant execute on function public.pode_excluir_processos() to authenticated;

-- ---------------------------------------------------------------------
-- 7. RLS
-- ---------------------------------------------------------------------
alter table public.legalizacao_processos enable row level security;

drop policy if exists processos_select on public.legalizacao_processos;
create policy processos_select on public.legalizacao_processos
  for select to authenticated using (public.pode_ler_processos());

drop policy if exists processos_insert on public.legalizacao_processos;
create policy processos_insert on public.legalizacao_processos
  for insert to authenticated with check (public.tem_permissao('dados.processos.criar'));

drop policy if exists processos_update on public.legalizacao_processos;
create policy processos_update on public.legalizacao_processos
  for update to authenticated
  using (public.tem_permissao('dados.processos.editar'))
  with check (public.tem_permissao('dados.processos.editar'));

drop policy if exists processos_delete on public.legalizacao_processos;
create policy processos_delete on public.legalizacao_processos
  for delete to authenticated using (public.pode_excluir_processos());

-- As listas de opções passam a ser editáveis pela interface por quem tem
-- `dados.opcoes.gerenciar` — é assim que um valor digitado "fora da lista"
-- vira opção permanente para o time inteiro.
--
-- A política antiga (`_admin_write`, criada na 0006) sai de cena: duas
-- políticas FOR ALL na mesma tabela são somadas, e ficaria difícil dizer
-- quem pode o quê olhando só uma delas. `tem_permissao` já devolve true
-- para admin, então nada se perde.
drop policy if exists legalizacao_opcoes_admin_write on public.legalizacao_opcoes;
drop policy if exists legalizacao_opcoes_escrita on public.legalizacao_opcoes;
create policy legalizacao_opcoes_escrita on public.legalizacao_opcoes
  for all to authenticated
  using (public.tem_permissao('dados.opcoes.gerenciar'))
  with check (public.tem_permissao('dados.opcoes.gerenciar'));

-- ---------------------------------------------------------------------
-- 8. Auditoria
-- ---------------------------------------------------------------------
drop trigger if exists trg_audit_processos on public.legalizacao_processos;
create trigger trg_audit_processos
  after insert or update or delete on public.legalizacao_processos
  for each row execute function public.registrar_auditoria();

drop trigger if exists trg_processos_updated_at on public.legalizacao_processos;

-- ---------------------------------------------------------------------
-- 9. Painéis — as três abas DASHBOARD do arquivo, em uma chamada
-- ---------------------------------------------------------------------
create or replace function public.processos_estatisticas()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.pode_ler_processos() then '{}'::jsonb else jsonb_build_object(
    'total',      (select count(*) from public.legalizacao_processos),
    'abertos',    (select count(*) from public.legalizacao_processos where not public.processo_encerrado(status)),
    'atrasados',  (select count(*) from public.legalizacao_processos
                    where not public.processo_encerrado(status) and prazo < current_date),
    'atencao',    (select count(*) from public.legalizacao_processos
                    where not public.processo_encerrado(status)
                      and prazo >= current_date and prazo <= current_date + 3),
    'sem_prazo',  (select count(*) from public.legalizacao_processos
                    where not public.processo_encerrado(status) and prazo is null),
    'concluidos_mes', (select count(*) from public.legalizacao_processos
                        where status = 'Concluído'
                          and ultima_atualizacao >= date_trunc('month', current_date)),
    'por_status', (select coalesce(jsonb_agg(jsonb_build_object('valor', status, 'total', n) order by n desc), '[]'::jsonb)
                   from (select status, count(*) n from public.legalizacao_processos group by status) s),
    'por_orgao',  (select coalesce(jsonb_agg(jsonb_build_object('valor', coalesce(orgao, '—'), 'total', n) order by n desc), '[]'::jsonb)
                   from (select orgao, count(*) n from public.legalizacao_processos group by orgao) o),
    'por_tipo',   (select coalesce(jsonb_agg(jsonb_build_object('valor', coalesce(tipo_servico, '—'), 'total', n) order by n desc), '[]'::jsonb)
                   from (select tipo_servico, count(*) n from public.legalizacao_processos group by tipo_servico) t),
    'por_responsavel', (select coalesce(jsonb_agg(jsonb_build_object('valor', quem, 'total', n) order by n desc), '[]'::jsonb)
                   from (select coalesce(p.nome, lp.responsavel, '— sem responsável —') as quem, count(*) n
                         from public.legalizacao_processos lp
                         left join public.profiles p on p.id = lp.responsavel_id
                         where not public.processo_encerrado(lp.status)
                         group by 1) r),
    -- DASHBOARD_EXECUTIVO: vencimentos mês a mês no ano corrente
    'vencimentos_por_mes', (
      select coalesce(
        jsonb_agg(jsonb_build_object('mes', g.mes, 'total', coalesce(v.n, 0)) order by g.mes),
        '[]'::jsonb)
      from generate_series(1, 12) as g(mes)
      left join (
        select extract(month from prazo)::int as mes, count(*) as n
        from public.legalizacao_processos
        where prazo is not null and extract(year from prazo) = extract(year from current_date)
        group by 1
      ) v on v.mes = g.mes
    )
  ) end;
$$;

revoke all on function public.processos_estatisticas() from public, anon;
grant execute on function public.processos_estatisticas() to authenticated;

comment on function public.processos_estatisticas() is
  'Reúne as abas DASHBOARD, DASHBOARD_ORGAO e DASHBOARD_EXECUTIVO da planilha original.';

-- ---------------------------------------------------------------------
-- 10. Busca de empresa para o autocomplete
-- ---------------------------------------------------------------------
-- Casa por nome OU por CNPJ, aceitando o CNPJ digitado com pontuação.
-- Devolve o que a tela precisa para preencher a linha inteira.
--
-- Usa `regexp_replace` em vez de `cnpj_digitos()`: aquela função completa
-- com zeros à esquerda até 14 dígitos, o que está certo para gravar um CNPJ
-- inteiro e errado para procurar por prefixo — "20984" viraria
-- "00000000020984" e não casaria com nada.
create or replace function public.buscar_empresas_para_processo(p_termo text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.can_read_legalizacao() then '[]'::jsonb else (
    select coalesce(jsonb_agg(linha order by (linha ->> 'razao_social')), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'id', e.id,
        'razao_social', e.razao_social,
        'nome_fantasia', e.nome_fantasia,
        'cnpj', e.cnpj,
        'cidade', e.cidade,
        'codigo', e.codigo,
        'status', e.status,
        'processos_abertos', e.processos_abertos,
        'responsavel_id', e.responsavel_id
      ) as linha
      from public.legalizacao_empresas e
      where length(btrim(coalesce(p_termo, ''))) >= 2
        and (
          e.razao_social ilike '%' || btrim(p_termo) || '%'
          or coalesce(e.nome_fantasia, '') ilike '%' || btrim(p_termo) || '%'
          or coalesce(e.codigo, '') ilike btrim(p_termo) || '%'
          or (
            length(regexp_replace(p_termo, '\D', '', 'g')) >= 3
            and coalesce(e.cnpj, '') like regexp_replace(p_termo, '\D', '', 'g') || '%'
          )
        )
      order by
        -- quem começa com o termo aparece antes de quem só o contém
        case when e.razao_social ilike btrim(p_termo) || '%' then 0 else 1 end,
        e.razao_social
      limit 12
    ) x
  ) end;
$$;

revoke all on function public.buscar_empresas_para_processo(text) from public, anon;
grant execute on function public.buscar_empresas_para_processo(text) to authenticated;

-- ---------------------------------------------------------------------
-- 11. Sincroniza os contadores com o estado atual
-- ---------------------------------------------------------------------
-- Só toca nas empresas que realmente têm processo. Um `update` em toda a
-- tabela dispararia os gatilhos de auditoria nas 373 linhas e encheria a
-- trilha de eventos que não representam alteração nenhuma.
select public.recalcular_processos_da_empresa(x.empresa_id)
from (
  select distinct empresa_id from public.legalizacao_processos where empresa_id is not null
) x;


-- ---------------------------------------------------------------------
-- 0016_planilha_personalizavel.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0016 — Planilha personalizável, importação e ajustes
-- ---------------------------------------------------------------------
-- O que muda:
--   1. Colunas criadas pela equipe (inclusive com fórmula), nas três
--      planilhas: Legalização, ADM e Controle Legalização. Os valores ficam
--      em `campos_extras` (jsonb) da própria linha, então a RLS de cada
--      tabela continua valendo sem nenhuma regra nova.
--   2. Preferências por usuário (colunas visíveis, ordem, larguras).
--   3. Importação de planilhas: permissão própria e a possibilidade de
--      "adicionar mesmo assim" uma empresa cujo CNPJ já existe.
--   4. A tela Importações sai do portal; o Controle Geral vira
--      Controle Legalização.
--
-- Escrito sem DROP/DELETE de propósito: tudo aqui é aditivo e pode ser
-- reaplicado.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Utilitário: o "hoje" do escritório, não o do servidor (UTC)
-- ---------------------------------------------------------------------
create or replace function public.hoje_brasil()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date; $$;

revoke all on function public.hoje_brasil() from public, anon;
grant execute on function public.hoje_brasil() to authenticated;

-- ---------------------------------------------------------------------
-- 1. Catálogo de permissões
-- ---------------------------------------------------------------------
alter table public.permissoes_catalogo
  add column if not exists ativo boolean not null default true;

comment on column public.permissoes_catalogo.ativo is
  'Permissão aposentada continua no catálogo (histórico), mas some da tela de usuários.';

update public.permissoes_catalogo
set ativo = false,
    descricao = 'Tela removida em out/2026. O relatório da carga inicial segue em docs/RELATORIO-IMPORTACAO.md.'
where chave = 'tela.importacoes';

update public.permissoes_catalogo
set rotulo = 'Controle Legalização',
    rota = '/controle-legalizacao',
    descricao = 'Processos de legalização em andamento nos órgãos (antigo Controle Geral).'
where chave = 'tela.processos';

insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('dados.legalizacao.importar',   'Importar planilhas',     'Trazer empresas de qualquer planilha Excel ou CSV para a base.', 'dados', null, false, 40),
  ('dados.planilha.colunas',       'Personalizar colunas',   'Criar, remover e ocultar colunas das planilhas, inclusive com fórmula.', 'dados', null, false, 41),
  ('dados.administrativo.importar','Importar dados ADM',     'Importar honorários e condições por planilha. CONFIDENCIAL.', 'dados', null, true, 42)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem;

-- Quem já cadastra empresas passa a poder importar; quem é gestor e edita
-- a base passa a poder mexer nas colunas.
insert into public.usuario_permissoes (usuario_id, chave)
select up.usuario_id, 'dados.legalizacao.importar'
from public.usuario_permissoes up
where up.chave = 'dados.legalizacao.criar'
on conflict do nothing;

insert into public.usuario_permissoes (usuario_id, chave)
select up.usuario_id, 'dados.planilha.colunas'
from public.usuario_permissoes up
join public.profiles p on p.id = up.usuario_id
where up.chave = 'dados.legalizacao.editar' and p.role = 'gestor'
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 2. Valores das colunas criadas pela equipe
-- ---------------------------------------------------------------------
alter table public.legalizacao_empresas
  add column if not exists campos_extras jsonb not null default '{}'::jsonb;
alter table public.legalizacao_dados_administrativos
  add column if not exists campos_extras jsonb not null default '{}'::jsonb;
alter table public.legalizacao_processos
  add column if not exists campos_extras jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'legalizacao_empresas_extras_objeto') then
    alter table public.legalizacao_empresas
      add constraint legalizacao_empresas_extras_objeto check (jsonb_typeof(campos_extras) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'legalizacao_dados_adm_extras_objeto') then
    alter table public.legalizacao_dados_administrativos
      add constraint legalizacao_dados_adm_extras_objeto check (jsonb_typeof(campos_extras) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'legalizacao_processos_extras_objeto') then
    alter table public.legalizacao_processos
      add constraint legalizacao_processos_extras_objeto check (jsonb_typeof(campos_extras) = 'object');
  end if;
end $$;

comment on column public.legalizacao_empresas.campos_extras is
  'Valores das colunas criadas pela equipe (planilha_colunas). Chave = planilha_colunas.campo.';
comment on column public.legalizacao_processos.campos_extras is
  'Campos opcionais do processo: colunas da equipe e pares "rótulo → valor" livres.';

-- ---------------------------------------------------------------------
-- 3. Definição das colunas
-- ---------------------------------------------------------------------
create table if not exists public.planilha_colunas (
  id            uuid primary key default gen_random_uuid(),
  tabela        text not null,
  campo         text not null,
  -- false = ajuste de uma coluna nativa (ocultar para todos, renomear)
  personalizada boolean not null default true,
  rotulo        text not null,
  tipo          text not null default 'texto',
  -- Expressão no estilo do Excel, ex.: =SE(DIAS([Validade AVCB])<30;"Renovar";"OK")
  formula       text,
  -- Como exibir o resultado da fórmula
  formato       text not null default 'texto',
  opcoes        text[] not null default '{}',
  largura       integer not null default 160,
  ordem         integer not null default 0,
  oculta        boolean not null default false,
  descricao     text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by    uuid references public.profiles (id) on delete set null,

  constraint planilha_colunas_unica unique (tabela, campo),
  constraint planilha_colunas_tabela check (
    tabela in ('legalizacao_empresas', 'legalizacao_dados_administrativos', 'legalizacao_processos')),
  constraint planilha_colunas_campo check (campo ~ '^[a-z][a-z0-9_]{0,62}$'),
  constraint planilha_colunas_rotulo check (length(btrim(rotulo)) between 1 and 80),
  constraint planilha_colunas_tipo check (
    tipo in ('texto', 'longo', 'numero', 'moeda', 'data', 'status', 'booleano', 'formula')),
  constraint planilha_colunas_formato check (
    formato in ('texto', 'numero', 'moeda', 'data', 'status', 'booleano')),
  constraint planilha_colunas_largura check (largura between 60 and 640),
  constraint planilha_colunas_formula check (
    tipo <> 'formula' or length(btrim(coalesce(formula, ''))) > 1)
);

comment on table public.planilha_colunas is
  'Colunas criadas pela equipe nas planilhas do portal e ajustes das colunas nativas.';

create index if not exists planilha_colunas_tabela_idx on public.planilha_colunas (tabela, ordem);

create or replace function public.planilha_colunas_carimbo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  new.rotulo := btrim(new.rotulo);
  if new.tipo <> 'formula' then new.formula := null; end if;
  return new;
end;
$$;

revoke all on function public.planilha_colunas_carimbo() from public, anon, authenticated;

create or replace trigger trg_planilha_colunas_carimbo
  before insert or update on public.planilha_colunas
  for each row execute function public.planilha_colunas_carimbo();

create or replace trigger trg_audit_planilha_colunas
  after insert or update or delete on public.planilha_colunas
  for each row execute function public.registrar_auditoria();

alter table public.planilha_colunas enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'planilha_colunas' and policyname = 'planilha_colunas_select') then
    create policy planilha_colunas_select on public.planilha_colunas
      for select to authenticated
      using (public.is_active() and (tabela <> 'legalizacao_dados_administrativos' or public.is_admin()));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'planilha_colunas' and policyname = 'planilha_colunas_escrita') then
    create policy planilha_colunas_escrita on public.planilha_colunas
      for all to authenticated
      using (public.tem_permissao('dados.planilha.colunas')
             and (tabela <> 'legalizacao_dados_administrativos' or public.is_admin()))
      with check (public.tem_permissao('dados.planilha.colunas')
             and (tabela <> 'legalizacao_dados_administrativos' or public.is_admin()));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. A restrição de colunas passa a valer também para as colunas novas
-- ---------------------------------------------------------------------
create or replace function public.aplicar_colunas_permitidas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_permitidas text[];
  v_antes      jsonb := to_jsonb(old);
  v_depois     jsonb := to_jsonb(new);
  v_campo      text;
  v_bloqueadas text[] := '{}';
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if public.is_admin() then
    return new;
  end if;

  select coalesce(array_agg(uc.coluna), '{}')
    into v_permitidas
  from public.usuario_colunas uc
  where uc.usuario_id = (select auth.uid())
    and uc.tabela = 'legalizacao_empresas';

  if coalesce(array_length(v_permitidas, 1), 0) = 0 then
    return new;
  end if;

  foreach v_campo in array public.colunas_editaveis_legalizacao() loop
    if (v_antes -> v_campo) is distinct from (v_depois -> v_campo)
       and not (v_campo = any (v_permitidas)) then
      v_bloqueadas := v_bloqueadas || v_campo;
    end if;
  end loop;

  -- Colunas criadas pela equipe: a chave dentro de campos_extras é o nome
  -- da coluna, e é ela que precisa estar na lista do usuário.
  if (v_antes -> 'campos_extras') is distinct from (v_depois -> 'campos_extras') then
    for v_campo in
      select k from jsonb_object_keys(coalesce(v_antes -> 'campos_extras', '{}'::jsonb)) as k
      union
      select k from jsonb_object_keys(coalesce(v_depois -> 'campos_extras', '{}'::jsonb)) as k
    loop
      if (v_antes -> 'campos_extras' -> v_campo) is distinct from (v_depois -> 'campos_extras' -> v_campo)
         and not (v_campo = any (v_permitidas)) then
        v_bloqueadas := v_bloqueadas || v_campo;
      end if;
    end loop;
  end if;

  if coalesce(array_length(v_bloqueadas, 1), 0) > 0 then
    raise exception
      'Você não tem atribuição para alterar: %. Suas colunas são: %.',
      array_to_string(v_bloqueadas, ', '),
      array_to_string(v_permitidas, ', ')
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.aplicar_colunas_permitidas() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. CNPJ repetido: bloqueado, a não ser que a importação peça
-- ---------------------------------------------------------------------
-- A planilha que a equipe traz pode ter a mesma empresa duas vezes de
-- propósito (filial lançada com o CNPJ da matriz, cadastro antigo). A
-- importação oferece "adicionar mesmo assim"; nesse caso a chave vem como
-- "<cnpj>#<n>" e a linha nasce marcada para revisão. Fora disso, o CNPJ
-- continua único — agora garantido por gatilho, que sabe a diferença.
alter table public.legalizacao_empresas
  drop constraint if exists legalizacao_empresas_cnpj_unico;

create index if not exists legalizacao_empresas_cnpj_idx on public.legalizacao_empresas (cnpj);

create or replace function public.legalizacao_empresas_duplicidade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existente text;
begin
  if new.cnpj is null then
    return new;
  end if;

  -- Duas importações simultâneas com o mesmo CNPJ não passam juntas.
  perform pg_advisory_xact_lock(hashtext('cnpj:' || new.cnpj));

  select e.razao_social into v_existente
  from public.legalizacao_empresas e
  where e.cnpj = new.cnpj and e.id <> new.id
  order by e.created_at
  limit 1;

  if v_existente is null then
    return new;
  end if;

  if new.chave_identificacao like new.cnpj || '#%' then
    new.necessita_revisao := true;
    new.revisao_motivo := coalesce(
      nullif(btrim(new.revisao_motivo), ''),
      'CNPJ repetido: adicionado em duplicidade pela importação (já existia "' || v_existente || '").'
    );
    return new;
  end if;

  raise exception 'Já existe uma empresa cadastrada com este CNPJ (%).', v_existente
    using errcode = '23505';
end;
$$;

revoke all on function public.legalizacao_empresas_duplicidade() from public, anon, authenticated;

-- "w" vem depois de "normalizar": o CNPJ já chega aqui só com dígitos.
create or replace trigger trg_legalizacao_empresas_w_duplicidade
  before insert or update of cnpj, chave_identificacao on public.legalizacao_empresas
  for each row execute function public.legalizacao_empresas_duplicidade();

-- O vínculo automático do processo pelo CNPJ escolhe o cadastro original.
create or replace function public.legalizacao_processos_normalizar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cnpj    := nullif(public.cnpj_digitos(new.cnpj), '');
  new.empresa := btrim(new.empresa);

  if new.empresa_id is null and new.cnpj is not null then
    select e.id into new.empresa_id
    from public.legalizacao_empresas e
    where e.cnpj = new.cnpj
    order by (e.chave_identificacao = e.cnpj) desc, e.created_at
    limit 1;
  end if;

  if new.empresa_id is not null then
    select coalesce(nullif(btrim(e.razao_social), ''), new.empresa), coalesce(e.cnpj, new.cnpj)
      into new.empresa, new.cnpj
    from public.legalizacao_empresas e
    where e.id = new.empresa_id;
  end if;

  new.ultima_atualizacao := now();
  new.updated_at         := now();
  new.updated_by         := coalesce((select auth.uid()), new.updated_by);

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;

  return new;
end;
$$;

revoke all on function public.legalizacao_processos_normalizar() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Preferências por usuário
-- ---------------------------------------------------------------------
create table if not exists public.usuario_preferencias (
  usuario_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  chave      text not null,
  valor      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (usuario_id, chave),
  constraint usuario_preferencias_chave check (length(chave) between 1 and 120)
);

comment on table public.usuario_preferencias is
  'Ajustes pessoais de tela: colunas visíveis, ordem, larguras, filtros salvos.';

alter table public.usuario_preferencias enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'usuario_preferencias' and policyname = 'usuario_preferencias_proprias') then
    create policy usuario_preferencias_proprias on public.usuario_preferencias
      for all to authenticated
      using (usuario_id = (select auth.uid()))
      with check (usuario_id = (select auth.uid()));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Vencimentos por mês de qualquer ano (o gráfico do Controle
--    Legalização passa a navegar entre anos e filtrar a tabela)
-- ---------------------------------------------------------------------
create or replace function public.processos_vencimentos_por_mes(p_ano integer default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.pode_ler_processos() then '[]'::jsonb else (
    select coalesce(
      jsonb_agg(jsonb_build_object(
        'mes', g.mes,
        'total', coalesce(v.total, 0),
        'abertos', coalesce(v.abertos, 0),
        'atrasados', coalesce(v.atrasados, 0)
      ) order by g.mes),
      '[]'::jsonb)
    from generate_series(1, 12) as g(mes)
    left join (
      select extract(month from prazo)::int as mes,
             count(*) as total,
             count(*) filter (where not public.processo_encerrado(status)) as abertos,
             count(*) filter (where not public.processo_encerrado(status) and prazo < public.hoje_brasil()) as atrasados
      from public.legalizacao_processos
      where prazo is not null
        and extract(year from prazo) = coalesce(p_ano, extract(year from public.hoje_brasil())::int)
      group by 1
    ) v on v.mes = g.mes
  ) end;
$$;

revoke all on function public.processos_vencimentos_por_mes(integer) from public, anon;
grant execute on function public.processos_vencimentos_por_mes(integer) to authenticated;


-- ---------------------------------------------------------------------
-- 0017_calendario_e_integracao.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0017 — Calendário de Obrigações e Integração de Clientes
-- ---------------------------------------------------------------------
-- Traz para o portal o "Portal Meta Plano" que rodava no Google Apps
-- Script (Codigo.gs + index.html). As cinco coleções da planilha
-- "Calendário Contábil - Dados" viram tabelas de verdade:
--
--   regras      → calendario_regras       (obrigações fixas)
--   eventos     → calendario_eventos      (compromissos, demandas, reuniões)
--   status      → calendario_conclusoes   (uma linha por item concluído)
--   integracoes → integracoes + integracao_departamentos
--   usuarios    → profiles + permissões do portal (não há mais senha
--                 numérica própria: entra-se com o login do portal)
--
-- As regras de acesso do Codigo.gs (quem_, geral_, pode_, podeInteg_)
-- viraram permissões e RLS:
--   Matriz                       → admin
--   "Acesso geral"               → dados.calendario.todos
--   Responsável do departamento  → dados.calendario.gerenciar (+ tela.integracao)
--   Colaborador                  → tela.calendario
--
-- As datas das obrigações fixas continuam calculadas, nunca gravadas:
-- `calendario_data_regra()` é a tradução de `dataRegra()` do index.html,
-- com feriados nacionais, Páscoa móvel e os feriados cadastrados.
-- =====================================================================

-- O valor novo do enum precisa existir (e estar confirmado) antes de ser
-- usado. Ao aplicar à mão, rode esta linha sozinha primeiro.
alter type public.app_area add value if not exists 'qualidade';

-- ---------------------------------------------------------------------
-- 1. Departamentos
-- ---------------------------------------------------------------------
create or replace function public.departamento_de_area(p_area public.app_area)
returns text
language sql immutable set search_path = ''
as $$
  select case p_area::text
    when 'legalizacao'          then 'Legalização'
    when 'fiscal'               then 'Fiscal'
    when 'contabil'             then 'Contabilidade'
    when 'departamento_pessoal' then 'Departamento Pessoal'
    when 'qualidade'            then 'Qualidade'
    else 'Matriz'
  end;
$$;

create or replace function public.meu_departamento()
returns text
language sql stable security definer set search_path = ''
as $$
  select public.departamento_de_area(p.area)
  from public.profiles p
  where p.id = (select auth.uid());
$$;

revoke all on function public.departamento_de_area(public.app_area) from public, anon;
revoke all on function public.meu_departamento() from public, anon;
grant execute on function public.departamento_de_area(public.app_area) to authenticated;
grant execute on function public.meu_departamento() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Permissões
-- ---------------------------------------------------------------------
insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('tela.calendario',  'Calendário de Obrigações', 'Obrigações, demandas e reuniões do seu departamento; marcar como concluído.', 'telas', '/calendario', false, 3),
  ('tela.integracao',  'Integração de Clientes',   'Roteiro da reunião de integração do cliente novo, por departamento.', 'telas', '/integracao-clientes', false, 4),
  ('dados.calendario.gerenciar', 'Gerenciar o calendário do departamento', 'Criar e editar obrigações fixas, compromissos e demandas do próprio departamento (Responsável do departamento).', 'dados', null, false, 50),
  ('dados.calendario.todos',     'Calendário de todos os departamentos',   'Ver e editar o calendário e as integrações de todos os departamentos (acesso geral).', 'dados', null, false, 51),
  ('dados.integracao.excluir',   'Excluir integrações',                     'Apagar uma integração de cliente inteira.', 'dados', null, false, 52)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem;

create or replace function public.cal_ver_todos()
returns boolean
language sql stable security definer set search_path = ''
as $$ select public.tem_permissao('dados.calendario.todos'); $$;

create or replace function public.cal_pode_ver(p_departamento text, p_visivel_para text[] default '{}')
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tem_permissao('tela.calendario') and (
    public.tem_permissao('dados.calendario.todos')
    or p_departamento = public.meu_departamento()
    or public.meu_departamento() = any (coalesce(p_visivel_para, '{}'))
  );
$$;

create or replace function public.cal_pode_editar(p_departamento text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tem_permissao('tela.calendario') and (
    public.tem_permissao('dados.calendario.todos')
    or (public.tem_permissao('dados.calendario.gerenciar') and p_departamento = public.meu_departamento())
  );
$$;

revoke all on function public.cal_ver_todos() from public, anon;
revoke all on function public.cal_pode_ver(text, text[]) from public, anon;
revoke all on function public.cal_pode_editar(text) from public, anon;
grant execute on function public.cal_ver_todos() to authenticated;
grant execute on function public.cal_pode_ver(text, text[]) to authenticated;
grant execute on function public.cal_pode_editar(text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Tabelas do calendário
-- ---------------------------------------------------------------------
create table if not exists public.calendario_regras (
  id               text primary key default ('r' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  nome             text not null,
  departamento     text not null,
  categoria        text not null default 'Federal',
  regime           text not null default 'Todos',
  tipo             text not null default 'dia',
  dia              smallint not null default 20,
  ajuste           text not null default 'antecipa',
  meses            smallint[] not null default '{}',
  ref              text not null default '',
  descricao        text not null default '',
  ativo            boolean not null default true,
  sabado_util      boolean not null default false,
  responsavel_id   uuid references public.profiles (id) on delete set null,
  responsavel_nome text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by       uuid references public.profiles (id) on delete set null,

  constraint calendario_regras_nome check (length(btrim(nome)) between 1 and 140),
  constraint calendario_regras_departamento check (
    departamento in ('Matriz', 'Fiscal', 'Departamento Pessoal', 'Contabilidade', 'Legalização', 'Qualidade')),
  constraint calendario_regras_categoria check (
    categoria in ('Federal', 'Trabalhista', 'Estadual', 'Municipal', 'Interna', 'Outro', 'Feriado')),
  constraint calendario_regras_tipo check (tipo in ('dia', 'diaUtil', 'ultimoDiaUtil')),
  constraint calendario_regras_dia check (dia between 1 and 31),
  constraint calendario_regras_ajuste check (ajuste in ('antecipa', 'prorroga', 'nenhum')),
  constraint calendario_regras_ref check (ref in ('', 'mes', 'mes2', 'tri', 'ano', 'atual'))
);

comment on table public.calendario_regras is
  'Obrigações fixas (coleção "regras" do Portal Meta Plano). A data de cada mês é calculada.';

create table if not exists public.calendario_eventos (
  id                 text primary key default ('e' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  titulo             text not null,
  data               date not null,
  data_inicio        date,
  hora               time,
  tipo               text not null default '',
  categoria          text not null default 'Outro',
  departamento       text not null,
  visivel_para       text[] not null default '{}',
  responsavel_id     uuid references public.profiles (id) on delete set null,
  responsavel_nome   text,
  designado_por      uuid references public.profiles (id) on delete set null,
  designado_por_nome text,
  recorrencia        text not null default 'nenhuma',
  empresa_id         uuid references public.legalizacao_empresas (id) on delete set null,
  empresa            text,
  cnpj               text,
  contato            text,
  modalidade         text,
  notas              text not null default '',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by         uuid references public.profiles (id) on delete set null,

  constraint calendario_eventos_titulo check (length(btrim(titulo)) between 1 and 140),
  constraint calendario_eventos_departamento check (
    departamento in ('Matriz', 'Fiscal', 'Departamento Pessoal', 'Contabilidade', 'Legalização', 'Qualidade')),
  constraint calendario_eventos_categoria check (
    categoria in ('Federal', 'Trabalhista', 'Estadual', 'Municipal', 'Interna', 'Outro', 'Feriado')),
  constraint calendario_eventos_tipo check (tipo in ('', 'Demanda', 'Reunião Geral', 'Reunião de Integração')),
  constraint calendario_eventos_recorrencia check (recorrencia in ('nenhuma', 'mensal', 'anual')),
  constraint calendario_eventos_inicio check (data_inicio is null or data_inicio <= data),
  constraint calendario_eventos_modalidade check (
    modalidade is null or modalidade in ('', 'Presencial', 'On-line', 'Telefone'))
);

comment on table public.calendario_eventos is
  'Compromissos, demandas (prazo inicial e final) e reuniões (coleção "eventos").';

create index if not exists calendario_eventos_data_idx on public.calendario_eventos (data);
create index if not exists calendario_eventos_responsavel_idx on public.calendario_eventos (responsavel_id);
create index if not exists calendario_eventos_empresa_idx on public.calendario_eventos (empresa_id);
create index if not exists calendario_regras_responsavel_idx on public.calendario_regras (responsavel_id);

create table if not exists public.calendario_conclusoes (
  -- r:<id da regra>:<aaaa-mm-dd> | e:<id do evento>:<aaaa-mm-dd> — o mesmo
  -- formato do Portal Meta Plano, para que o histórico importado continue valendo.
  chave              text primary key,
  mes                text not null,
  concluido_em       timestamptz not null default now(),
  concluido_por      uuid references public.profiles (id) on delete set null default auth.uid(),
  concluido_por_nome text,

  constraint calendario_conclusoes_chave check (chave ~ '^[re]:.+:\d{4}-\d{2}-\d{2}$'),
  constraint calendario_conclusoes_mes check (mes ~ '^\d{4}-\d{2}$')
);

create index if not exists calendario_conclusoes_mes_idx on public.calendario_conclusoes (mes);

-- Carimbos
create or replace function public.calendario_carimbo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  if tg_table_name = 'calendario_eventos' then
    new.cnpj := nullif(regexp_replace(coalesce(new.cnpj, ''), '\D', '', 'g'), '');
    if new.tipo = 'Demanda' then new.recorrencia := 'nenhuma'; else new.data_inicio := null; end if;
    -- Liga a demanda/reunião à empresa da base quando o CNPJ bate.
    if new.empresa_id is null and new.cnpj is not null and length(new.cnpj) = 14 then
      select e.id into new.empresa_id from public.legalizacao_empresas e
      where e.cnpj = new.cnpj order by e.created_at limit 1;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.calendario_carimbo() from public, anon, authenticated;

create or replace trigger trg_calendario_regras_carimbo
  before insert or update on public.calendario_regras
  for each row execute function public.calendario_carimbo();

create or replace trigger trg_calendario_eventos_carimbo
  before insert or update on public.calendario_eventos
  for each row execute function public.calendario_carimbo();

create or replace trigger trg_audit_calendario_regras
  after insert or update or delete on public.calendario_regras
  for each row execute function public.registrar_auditoria();

create or replace trigger trg_audit_calendario_eventos
  after insert or update or delete on public.calendario_eventos
  for each row execute function public.registrar_auditoria();

-- RLS
alter table public.calendario_regras     enable row level security;
alter table public.calendario_eventos    enable row level security;
alter table public.calendario_conclusoes enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'calendario_regras' and policyname = 'calendario_regras_select') then
    create policy calendario_regras_select on public.calendario_regras
      for select to authenticated using (public.cal_pode_ver(departamento));
    create policy calendario_regras_insert on public.calendario_regras
      for insert to authenticated with check (public.cal_pode_editar(departamento));
    create policy calendario_regras_update on public.calendario_regras
      for update to authenticated
      using (public.cal_pode_editar(departamento)) with check (public.cal_pode_editar(departamento));
    create policy calendario_regras_delete on public.calendario_regras
      for delete to authenticated using (public.cal_pode_editar(departamento));
  end if;

  if not exists (select 1 from pg_policies where tablename = 'calendario_eventos' and policyname = 'calendario_eventos_select') then
    create policy calendario_eventos_select on public.calendario_eventos
      for select to authenticated using (public.cal_pode_ver(departamento, visivel_para));
    create policy calendario_eventos_insert on public.calendario_eventos
      for insert to authenticated with check (public.cal_pode_editar(departamento));
    create policy calendario_eventos_update on public.calendario_eventos
      for update to authenticated
      using (public.cal_pode_editar(departamento)) with check (public.cal_pode_editar(departamento));
    create policy calendario_eventos_delete on public.calendario_eventos
      for delete to authenticated using (public.cal_pode_editar(departamento));
  end if;

  -- Concluir é para todo mundo que vê o calendário (era assim no Apps Script).
  if not exists (select 1 from pg_policies where tablename = 'calendario_conclusoes' and policyname = 'calendario_conclusoes_select') then
    create policy calendario_conclusoes_select on public.calendario_conclusoes
      for select to authenticated using (public.tem_permissao('tela.calendario'));
    create policy calendario_conclusoes_insert on public.calendario_conclusoes
      for insert to authenticated
      with check (public.tem_permissao('tela.calendario')
                  and (concluido_por = (select auth.uid()) or public.is_admin()));
    create policy calendario_conclusoes_delete on public.calendario_conclusoes
      for delete to authenticated using (public.tem_permissao('tela.calendario'));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. Feriados e dias úteis — tradução de pascoa(), feriados() e isUtil()
-- ---------------------------------------------------------------------
create or replace function public.calendario_pascoa(p_ano integer)
returns date
language plpgsql immutable set search_path = ''
as $$
declare
  a int := p_ano % 19; b int := p_ano / 100; c int := p_ano % 100;
  d int := b / 4; e int := b % 4; f int := (b + 8) / 25; g int := (b - f + 1) / 3;
  h int := (19 * a + b - d - g + 15) % 30; i int := c / 4; k int := c % 4;
  l int := (32 + 2 * e + 2 * i - h - k) % 7; m int := (a + 11 * h + 22 * l) / 451;
  x int := h + l - 7 * m + 114;
begin
  return make_date(p_ano, x / 31, (x % 31) + 1);
end;
$$;

/**
 * Feriados do ano: nacionais fixos, os móveis da Páscoa e os cadastrados
 * pela equipe como evento de categoria "Feriado" (estaduais e municipais).
 * Roda com a RLS de quem pergunta, como o Apps Script, que só mandava ao
 * navegador os eventos do departamento da pessoa.
 */
create or replace function public.calendario_feriados(p_ano integer)
returns table (data date, nome text)
language sql stable set search_path = ''
as $$
  with pascoa as (select public.calendario_pascoa(p_ano) as p)
  select v.data, v.nome from (
    values
      (make_date(p_ano, 1, 1),   'Confraternização Universal'),
      (make_date(p_ano, 4, 21),  'Tiradentes'),
      (make_date(p_ano, 5, 1),   'Dia do Trabalho'),
      (make_date(p_ano, 9, 7),   'Independência'),
      (make_date(p_ano, 10, 12), 'N. Sra. Aparecida'),
      (make_date(p_ano, 11, 2),  'Finados'),
      (make_date(p_ano, 11, 15), 'Proclamação da República'),
      (make_date(p_ano, 11, 20), 'Consciência Negra'),
      (make_date(p_ano, 12, 25), 'Natal')
  ) as v(data, nome)
  union all select p - 48, 'Carnaval' from pascoa
  union all select p - 47, 'Carnaval' from pascoa
  union all select p - 2,  'Sexta-feira Santa' from pascoa
  union all select p + 60, 'Corpus Christi' from pascoa
  union all
  select case when ev.recorrencia = 'anual'
              then make_date(p_ano, extract(month from ev.data)::int,
                             least(extract(day from ev.data)::int,
                                   extract(day from (make_date(p_ano, extract(month from ev.data)::int, 1) + interval '1 month - 1 day'))::int))
              else ev.data end,
         ev.titulo
  from public.calendario_eventos ev
  where ev.categoria = 'Feriado'
    and (ev.recorrencia = 'anual' or extract(year from ev.data) = p_ano);
$$;

create or replace function public.calendario_eh_util(p_data date, p_feriados date[], p_sabado_util boolean default false)
returns boolean
language sql immutable set search_path = ''
as $$
  select case
    when extract(dow from p_data) = 0 then false
    when extract(dow from p_data) = 6 and not p_sabado_util then false
    else not (p_data = any (coalesce(p_feriados, '{}')))
  end;
$$;

/** dataRegra(r, y, m) do index.html. Devolve null quando a regra não cai no mês. */
create or replace function public.calendario_data_regra(
  p_tipo text, p_dia integer, p_ajuste text, p_sabado_util boolean,
  p_ano integer, p_mes integer, p_feriados date[]
)
returns date
language plpgsql immutable set search_path = ''
as $$
declare
  v_ultimo int := extract(day from (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day'))::int;
  v_data date;
  v_cont int := 0;
  d int;
begin
  if p_tipo = 'diaUtil' then
    for d in 1..v_ultimo loop
      v_data := make_date(p_ano, p_mes, d);
      if public.calendario_eh_util(v_data, p_feriados, coalesce(p_sabado_util, false)) then
        v_cont := v_cont + 1;
        if v_cont = p_dia then return v_data; end if;
      end if;
    end loop;
    return null;
  end if;

  if p_tipo = 'ultimoDiaUtil' then
    for d in reverse v_ultimo..1 loop
      v_data := make_date(p_ano, p_mes, d);
      if public.calendario_eh_util(v_data, p_feriados, false) then return v_data; end if;
    end loop;
    return null;
  end if;

  v_data := make_date(p_ano, p_mes, least(greatest(coalesce(p_dia, 1), 1), v_ultimo));
  if p_ajuste = 'prorroga' then
    while not public.calendario_eh_util(v_data, p_feriados, false) loop v_data := v_data + 1; end loop;
  elsif p_ajuste = 'antecipa' then
    while not public.calendario_eh_util(v_data, p_feriados, false) loop v_data := v_data - 1; end loop;
  end if;
  return v_data;
end;
$$;

/** refLabel(r, y, m): competência a que a obrigação se refere. */
create or replace function public.calendario_ref_label(p_ref text, p_ano integer, p_mes integer)
returns text
language sql immutable set search_path = ''
as $$
  select case p_ref
    when 'mes'   then 'Ref. ' || to_char(make_date(p_ano, p_mes, 1) - interval '1 month', 'MM/YYYY')
    when 'mes2'  then 'Ref. ' || to_char(make_date(p_ano, p_mes, 1) - interval '2 month', 'MM/YYYY')
    when 'atual' then 'Ref. ' || to_char(make_date(p_ano, p_mes, 1), 'MM/YYYY')
    when 'tri'   then 'Ref. ' || (extract(quarter from make_date(p_ano, p_mes, 1) - interval '1 month'))::int
                       || 'º tri/' || to_char(make_date(p_ano, p_mes, 1) - interval '1 month', 'YYYY')
    when 'ano'   then 'Ano-base ' || (p_ano - 1)
    else ''
  end;
$$;

revoke all on function public.calendario_pascoa(integer) from public, anon;
revoke all on function public.calendario_feriados(integer) from public, anon;
revoke all on function public.calendario_eh_util(date, date[], boolean) from public, anon;
revoke all on function public.calendario_data_regra(text, integer, text, boolean, integer, integer, date[]) from public, anon;
revoke all on function public.calendario_ref_label(text, integer, integer) from public, anon;
grant execute on function public.calendario_pascoa(integer) to authenticated;
grant execute on function public.calendario_feriados(integer) to authenticated;
grant execute on function public.calendario_eh_util(date, date[], boolean) to authenticated;
grant execute on function public.calendario_data_regra(text, integer, text, boolean, integer, integer, date[]) to authenticated;
grant execute on function public.calendario_ref_label(text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Ocorrências de um período — ocorrencias(y, m) do index.html
-- ---------------------------------------------------------------------
-- Usada pelas notificações, pelo Início e pelo Dashboard. A tela do
-- calendário faz a mesma conta no navegador (src/lib/calendario.ts), com
-- o mesmo algoritmo — os dois lados foram conferidos dia a dia.
create or replace function public.calendario_ocorrencias(p_inicio date, p_fim date)
returns table (
  chave text, fonte text, item_id text, titulo text, data date, prazo date, inicio boolean,
  departamento text, categoria text, tipo text, responsavel_id uuid, responsavel_nome text,
  empresa_id uuid, empresa text, ref text, concluido boolean, concluido_em timestamptz,
  concluido_por_nome text
)
language plpgsql stable set search_path = ''
as $$
declare
  v_mes date;
  v_ano int;
  v_m int;
  v_feriados date[];
  v_data date;
  r record;
begin
  if p_fim < p_inicio or p_fim - p_inicio > 400 then
    raise exception 'Período inválido (máximo de 400 dias).' using errcode = '22023';
  end if;

  -- Regras: o mês anterior e o seguinte entram porque um vencimento que
  -- "prorroga" ou "antecipa" pode cair no mês vizinho.
  v_mes := date_trunc('month', p_inicio)::date - interval '1 month';
  while v_mes <= (date_trunc('month', p_fim)::date + interval '1 month') loop
    v_ano := extract(year from v_mes)::int;
    v_m := extract(month from v_mes)::int;
    select array_agg(f.data) into v_feriados
    from (
      select x.data from public.calendario_feriados(v_ano) x
      union select y.data from public.calendario_feriados(v_ano + 1) y
      union select z.data from public.calendario_feriados(v_ano - 1) z
    ) f;

    for r in
      select * from public.calendario_regras cr
      where cr.ativo and (cardinality(cr.meses) = 0 or v_m = any (cr.meses))
    loop
      v_data := public.calendario_data_regra(r.tipo, r.dia, r.ajuste, r.sabado_util, v_ano, v_m, v_feriados);
      if v_data is not null and v_data between p_inicio and p_fim then
        chave := 'r:' || r.id || ':' || to_char(v_data, 'YYYY-MM-DD');
        fonte := 'regra'; item_id := r.id; titulo := r.nome; data := v_data; prazo := v_data;
        inicio := false; departamento := r.departamento; categoria := r.categoria; tipo := '';
        responsavel_id := r.responsavel_id;
        responsavel_nome := coalesce((select p.nome from public.profiles p where p.id = r.responsavel_id), r.responsavel_nome);
        empresa_id := null; empresa := null;
        ref := public.calendario_ref_label(r.ref, v_ano, v_m);
        return next;
      end if;
    end loop;
    v_mes := v_mes + interval '1 month';
  end loop;

  -- Eventos
  for r in
    select * from public.calendario_eventos ce where ce.categoria <> 'Feriado'
  loop
    -- início da demanda (prazo inicial)
    if r.tipo = 'Demanda' and r.data_inicio is not null and r.data_inicio < r.data
       and r.data_inicio between p_inicio and p_fim then
      chave := 'e:' || r.id || ':' || to_char(r.data, 'YYYY-MM-DD');
      fonte := 'evento'; item_id := r.id; titulo := '▶ Início: ' || r.titulo; data := r.data_inicio;
      prazo := r.data; inicio := true; departamento := r.departamento; categoria := r.categoria;
      tipo := r.tipo; responsavel_id := r.responsavel_id;
      responsavel_nome := coalesce((select p.nome from public.profiles p where p.id = r.responsavel_id), r.responsavel_nome);
      empresa_id := r.empresa_id; empresa := r.empresa; ref := '';
      return next;
    end if;

    v_mes := date_trunc('month', p_inicio)::date;
    while v_mes <= p_fim loop
      v_ano := extract(year from v_mes)::int;
      v_m := extract(month from v_mes)::int;
      v_data := null;
      if r.recorrencia = 'mensal' then
        v_data := make_date(v_ano, v_m, least(extract(day from r.data)::int,
                    extract(day from (v_mes + interval '1 month - 1 day'))::int));
        if v_data < r.data then v_data := null; end if;
      elsif r.recorrencia = 'anual' then
        if extract(month from r.data)::int = v_m and v_ano >= extract(year from r.data)::int then
          v_data := make_date(v_ano, v_m, least(extract(day from r.data)::int,
                      extract(day from (v_mes + interval '1 month - 1 day'))::int));
        end if;
      elsif date_trunc('month', r.data)::date = v_mes then
        v_data := r.data;
      end if;

      if v_data is not null and v_data between p_inicio and p_fim then
        chave := 'e:' || r.id || ':' || to_char(v_data, 'YYYY-MM-DD');
        fonte := 'evento'; item_id := r.id; titulo := r.titulo; data := v_data; prazo := v_data;
        inicio := false; departamento := r.departamento; categoria := r.categoria; tipo := r.tipo;
        responsavel_id := r.responsavel_id;
        responsavel_nome := coalesce((select p.nome from public.profiles p where p.id = r.responsavel_id), r.responsavel_nome);
        empresa_id := r.empresa_id; empresa := r.empresa; ref := '';
        return next;
      end if;
      v_mes := v_mes + interval '1 month';
    end loop;
  end loop;
end;
$$;

-- Versão com a situação: junta as conclusões. Separada para que a função
-- acima continue simples de conferir contra o JavaScript.
create or replace function public.calendario_agenda(p_inicio date, p_fim date)
returns table (
  chave text, fonte text, item_id text, titulo text, data date, prazo date, inicio boolean,
  departamento text, categoria text, tipo text, responsavel_id uuid, responsavel_nome text,
  empresa_id uuid, empresa text, ref text, concluido boolean, concluido_em timestamptz,
  concluido_por_nome text
)
language sql stable set search_path = ''
as $$
  select o.chave, o.fonte, o.item_id, o.titulo, o.data, o.prazo, o.inicio, o.departamento,
         o.categoria, o.tipo, o.responsavel_id, o.responsavel_nome, o.empresa_id, o.empresa, o.ref,
         (c.chave is not null) as concluido, c.concluido_em,
         coalesce((select p.nome from public.profiles p where p.id = c.concluido_por), c.concluido_por_nome)
  from public.calendario_ocorrencias(p_inicio, p_fim) o
  left join public.calendario_conclusoes c on c.chave = o.chave
  order by o.data, o.titulo;
$$;

revoke all on function public.calendario_ocorrencias(date, date) from public, anon;
revoke all on function public.calendario_agenda(date, date) from public, anon;
grant execute on function public.calendario_ocorrencias(date, date) to authenticated;
grant execute on function public.calendario_agenda(date, date) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Integração de clientes
-- ---------------------------------------------------------------------
create table if not exists public.integracoes (
  id              text primary key default ('i' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  -- Ficha comum a todos os departamentos (FICHA_BASE do index.html)
  ficha           jsonb not null default '{}'::jsonb,
  empresa_id      uuid references public.legalizacao_empresas (id) on delete set null,
  evento_id       text references public.calendario_eventos (id) on delete set null,
  criado_por      uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.profiles (id) on delete set null,

  constraint integracoes_ficha_objeto check (jsonb_typeof(ficha) = 'object')
);

create table if not exists public.integracao_departamentos (
  integracao_id       text not null references public.integracoes (id) on delete cascade,
  departamento        text not null,
  -- itens, campos, prazos, docs, ficha do departamento, combinados, retorno
  dados               jsonb not null default '{}'::jsonb,
  atendido_por        text,
  finalizado          boolean not null default false,
  finalizado_em       timestamptz,
  finalizado_por      uuid references public.profiles (id) on delete set null,
  finalizado_por_nome text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  updated_by          uuid references public.profiles (id) on delete set null,

  primary key (integracao_id, departamento),
  constraint integracao_departamentos_dep check (
    departamento in ('Qualidade', 'Legalização', 'Fiscal', 'Contabilidade', 'Departamento Pessoal')),
  constraint integracao_departamentos_dados_objeto check (jsonb_typeof(dados) = 'object')
);

create index if not exists integracoes_empresa_idx on public.integracoes (empresa_id);

create or replace function public.integracoes_carimbo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  if tg_table_name = 'integracoes' then
    -- Liga a ficha à base pelo CNPJ digitado, quando ainda não há vínculo.
    if new.empresa_id is null
       and length(regexp_replace(coalesce(new.ficha ->> 'cnpj', ''), '\D', '', 'g')) = 14 then
      select e.id into new.empresa_id from public.legalizacao_empresas e
      where e.cnpj = regexp_replace(new.ficha ->> 'cnpj', '\D', '', 'g')
      order by e.created_at limit 1;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.integracoes_carimbo() from public, anon, authenticated;

create or replace trigger trg_integracoes_carimbo
  before insert or update on public.integracoes
  for each row execute function public.integracoes_carimbo();

create or replace trigger trg_integracao_departamentos_carimbo
  before insert or update on public.integracao_departamentos
  for each row execute function public.integracoes_carimbo();

/**
 * Roteiro finalizado fica travado. "Colaborador não reabre nem altera um
 * roteiro já finalizado; o responsável do departamento pode" (Codigo.gs).
 */
create or replace function public.integracao_proteger_finalizado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pode_reabrir boolean :=
    (select auth.uid()) is null
    or public.tem_permissao('dados.calendario.todos')
    or (public.tem_permissao('dados.calendario.gerenciar') and new.departamento = public.meu_departamento());
begin
  if old.finalizado and not v_pode_reabrir then
    raise exception 'Este roteiro já foi finalizado. Só o responsável do departamento pode reabri-lo.'
      using errcode = '42501';
  end if;
  if new.finalizado and not old.finalizado then
    new.finalizado_em := coalesce(new.finalizado_em, now());
    new.finalizado_por := coalesce(new.finalizado_por, (select auth.uid()));
  end if;
  if not new.finalizado then
    new.finalizado_em := null;
    new.finalizado_por := null;
    new.finalizado_por_nome := null;
  end if;
  return new;
end;
$$;

revoke all on function public.integracao_proteger_finalizado() from public, anon, authenticated;

create or replace trigger trg_integracao_proteger_finalizado
  before update on public.integracao_departamentos
  for each row execute function public.integracao_proteger_finalizado();

create or replace trigger trg_audit_integracoes
  after insert or update or delete on public.integracoes
  for each row execute function public.registrar_auditoria();

alter table public.integracoes             enable row level security;
alter table public.integracao_departamentos enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'integracoes' and policyname = 'integracoes_select') then
    create policy integracoes_select on public.integracoes
      for select to authenticated using (public.tem_permissao('tela.integracao'));
    create policy integracoes_insert on public.integracoes
      for insert to authenticated with check (public.tem_permissao('tela.integracao'));
    create policy integracoes_update on public.integracoes
      for update to authenticated
      using (public.tem_permissao('tela.integracao')) with check (public.tem_permissao('tela.integracao'));
    create policy integracoes_delete on public.integracoes
      for delete to authenticated
      using (public.tem_permissao('dados.integracao.excluir') or public.tem_permissao('dados.calendario.todos'));
  end if;

  -- O roteiro de um departamento é dele: os demais veem só a situação,
  -- pela função integracoes_resumo() abaixo.
  if not exists (select 1 from pg_policies where tablename = 'integracao_departamentos' and policyname = 'integracao_departamentos_select') then
    create policy integracao_departamentos_select on public.integracao_departamentos
      for select to authenticated
      using (public.tem_permissao('tela.integracao')
             and (public.tem_permissao('dados.calendario.todos') or departamento = public.meu_departamento()));
    create policy integracao_departamentos_insert on public.integracao_departamentos
      for insert to authenticated
      with check (public.tem_permissao('tela.integracao')
                  and (public.tem_permissao('dados.calendario.todos') or departamento = public.meu_departamento()));
    create policy integracao_departamentos_update on public.integracao_departamentos
      for update to authenticated
      using (public.tem_permissao('tela.integracao')
             and (public.tem_permissao('dados.calendario.todos') or departamento = public.meu_departamento()))
      with check (public.tem_permissao('tela.integracao')
             and (public.tem_permissao('dados.calendario.todos') or departamento = public.meu_departamento()));
    create policy integracao_departamentos_delete on public.integracao_departamentos
      for delete to authenticated
      using (public.tem_permissao('dados.integracao.excluir') or public.tem_permissao('dados.calendario.todos'));
  end if;
end $$;

/** Situação de cada roteiro, para os selos da lista — sem o conteúdo. */
create or replace function public.integracoes_resumo()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.tem_permissao('tela.integracao') then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
      'integracao_id', d.integracao_id,
      'departamento', d.departamento,
      'finalizado', d.finalizado,
      'finalizado_em', d.finalizado_em,
      'finalizado_por', coalesce(p.nome, d.finalizado_por_nome),
      'atendido_por', d.atendido_por
    )), '[]'::jsonb)
    from public.integracao_departamentos d
    left join public.profiles p on p.id = d.finalizado_por
  ) end;
$$;

revoke all on function public.integracoes_resumo() from public, anon;
grant execute on function public.integracoes_resumo() to authenticated;

-- ---------------------------------------------------------------------
-- 7. Obrigações fixas do Portal Meta Plano (SEED + NOVAS_OBRIGACOES +
--    AJUSTES_ECONET do Codigo.gs, já combinados como o próprio arquivo faz)
-- ---------------------------------------------------------------------
insert into public.calendario_regras
  (id, nome, departamento, categoria, regime, tipo, dia, ajuste, meses, ref, descricao, ativo, sabado_util)
values
  ('alvaras', 'Alvarás e licenças municipais – conferir vencimentos', 'Legalização', 'Municipal', 'Todos', 'diaUtil', 1, 'nenhum', '{}'::smallint[], '', 'Funcionamento, vigilância sanitária, bombeiros. Protocolar a renovação com 60 dias de antecedência. Cada renovação entra como Demanda.', true, false),
  ('caged', 'CAGED (via eSocial) – movimentação de empregados', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'dia', 7, 'antecipa', '{}'::smallint[], 'mes', 'Admissões e desligamentos do mês anterior (S-2200 / S-2299).', true, false),
  ('certidoes', 'Certidões negativas – monitoramento (CND, CNDT, FGTS, estadual, municipal)', 'Legalização', 'Interna', 'Todos', 'diaUtil', 1, 'nenhum', '{}'::smallint[], '', 'Emitir nova certidão 10 dias antes do vencimento.', true, false),
  ('conselho-rt', 'Renovação de Conselho de Classe e RT – conferir vencimentos', 'Legalização', 'Outro', 'Todos', 'diaUtil', 1, 'nenhum', '{}'::smallint[], '', 'Conferência mensal. A renovação de cada empresa entra como Demanda.', true, false),
  ('darf-inss-irrf', 'DARF previdenciário (INSS) e IRRF', 'Departamento Pessoal', 'Federal', 'Todos', 'dia', 20, 'antecipa', '{}'::smallint[], 'mes', 'DARF numerado da DCTFWeb e IRRF retido.', true, false),
  ('das-mei', 'DAS MEI', 'Fiscal', 'Federal', 'MEI', 'dia', 20, 'prorroga', '{}'::smallint[], 'mes', '', true, false),
  ('das-simples', 'PGDAS-D e DAS – Simples Nacional', 'Fiscal', 'Federal', 'Simples Nacional', 'dia', 20, 'prorroga', '{}'::smallint[], 'mes', 'Declaração e pagamento do DAS.', true, false),
  ('dasn-simei', 'DASN-SIMEI', 'Fiscal', 'Federal', 'MEI', 'dia', 31, 'antecipa', array[5]::smallint[], 'ano', '', true, false),
  ('dbf', 'Declaração de Beneficiário Final (Receita Federal)', 'Legalização', 'Federal', 'Todos', 'dia', 31, 'antecipa', array[7]::smallint[], 'ano', 'Ou em até 30 dias após alteração societária.', true, false),
  ('dctfweb', 'DCTFWeb – transmissão', 'Departamento Pessoal', 'Federal', 'Todos', 'ultimoDiaUtil', 15, 'antecipa', '{}'::smallint[], 'mes', 'Vence no último dia útil do mês seguinte (conferido no Econet).', true, false),
  ('decimo-1', '13º salário – 1ª parcela', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'dia', 30, 'antecipa', array[11]::smallint[], '', '', true, false),
  ('decimo-2', '13º salário – 2ª parcela', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'dia', 20, 'antecipa', array[12]::smallint[], '', '', true, false),
  ('defis', 'DEFIS', 'Fiscal', 'Federal', 'Simples Nacional', 'dia', 31, 'antecipa', array[3]::smallint[], 'ano', '', true, false),
  ('destda', 'DeSTDA', 'Fiscal', 'Estadual', 'Simples Nacional', 'dia', 28, 'prorroga', '{}'::smallint[], 'mes', 'ST, DIFAL e antecipação do Simples.', true, false),
  ('dipam-b', 'DIPAM-B – Declaração para o Imposto sobre Transmissão de Bens Imóveis (SP)', 'Contabilidade', 'Municipal', 'Todos', 'dia', 31, 'antecipa', array[3]::smallint[], 'ano', 'Para sociedades que possuam imóveis.', true, false),
  ('dirbi', 'DIRBI – Declaração de Incentivos, Renúncias, Benefícios e Imunidades', 'Fiscal', 'Federal', 'Presumido/Real', 'dia', 20, 'antecipa', '{}'::smallint[], 'mes2', 'Para empresas que usam benefícios fiscais.', true, false),
  ('ecd', 'ECD', 'Contabilidade', 'Federal', 'Presumido/Real', 'ultimoDiaUtil', 1, 'nenhum', array[6]::smallint[], 'ano', '', true, false),
  ('ecf', 'ECF', 'Contabilidade', 'Federal', 'Presumido/Real', 'ultimoDiaUtil', 1, 'nenhum', array[7]::smallint[], 'ano', '', true, false),
  ('efd-contrib', 'EFD-Contribuições', 'Fiscal', 'Federal', 'Presumido/Real', 'diaUtil', 10, 'nenhum', '{}'::smallint[], 'mes2', '', true, false),
  ('efd-icms-ipi', 'EFD ICMS/IPI (SPED Fiscal)', 'Fiscal', 'Estadual', 'Presumido/Real', 'dia', 20, 'antecipa', '{}'::smallint[], 'mes', 'SP: dia 20 (conferido no Econet).', true, false),
  ('efd-reinf', 'EFD-Reinf', 'Fiscal', 'Federal', 'Todos', 'dia', 15, 'antecipa', '{}'::smallint[], 'mes', '', true, false),
  ('esocial', 'eSocial – eventos periódicos', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'dia', 15, 'antecipa', '{}'::smallint[], 'mes', 'Folha (S-1200/S-1210) e fechamento S-1299.', true, false),
  ('faturamento-matriz', 'Aba FATURAMENTO na matriz', 'Fiscal', 'Interna', 'Todos', 'diaUtil', 5, 'nenhum', '{}'::smallint[], 'mes', '', true, false),
  ('fgts', 'FGTS Digital', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'dia', 20, 'antecipa', '{}'::smallint[], 'mes', '', true, false),
  ('holerite', 'Holerite / contracheque – entrega aos empregados', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'diaUtil', 5, 'nenhum', '{}'::smallint[], 'mes', 'Guardar comprovante de entrega. Contagem da CLT: o sábado conta como dia útil.', true, true),
  ('icms', 'ICMS – apuração e recolhimento', 'Fiscal', 'Estadual', 'Presumido/Real', 'dia', 20, 'antecipa', '{}'::smallint[], 'mes', 'SP: código 1200 (regra geral) vence no dia 20. Outros códigos de recolhimento vencem em dias diferentes (13, 15, 26) – conferido no Econet.', true, false),
  ('informes', 'Informes de rendimentos', 'Departamento Pessoal', 'Federal', 'Todos', 'ultimoDiaUtil', 1, 'nenhum', array[2]::smallint[], 'ano', '', true, false),
  ('inss-13', 'INSS sobre o 13º salário', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'dia', 20, 'antecipa', array[12]::smallint[], '', 'Recolhimento do INSS da 2ª parcela do 13º.', true, false),
  ('ipi', 'IPI', 'Fiscal', 'Federal', 'Presumido/Real', 'dia', 25, 'antecipa', '{}'::smallint[], 'mes', 'Só para indústrias e equiparadas.', true, false),
  ('irpf', 'IRPF – declaração dos sócios', 'Contabilidade', 'Federal', 'Todos', 'ultimoDiaUtil', 1, 'nenhum', array[5]::smallint[], 'ano', 'Confira o prazo do ano na Receita.', true, false),
  ('irpj-csll-mensal', 'IRPJ/CSLL estimativa mensal', 'Contabilidade', 'Federal', 'Lucro Real', 'ultimoDiaUtil', 1, 'nenhum', '{}'::smallint[], 'mes', '', true, false),
  ('irpj-csll-tri', 'IRPJ/CSLL trimestral', 'Contabilidade', 'Federal', 'Lucro Presumido', 'ultimoDiaUtil', 1, 'nenhum', array[1,4,7,10]::smallint[], 'tri', 'Quota única ou 1ª quota.', true, false),
  ('iss', 'ISS – recolhimento e declaração', 'Fiscal', 'Municipal', 'Todos', 'dia', 10, 'prorroga', '{}'::smallint[], 'mes', 'Município de São Paulo: dia 10; se não for dia útil, prorroga (conferido no Econet).', true, false),
  ('licencas-sanitarias', 'Licenças sanitárias – conferir vencimentos e renovar', 'Legalização', 'Municipal', 'Todos', 'diaUtil', 1, 'nenhum', '{}'::smallint[], '', 'Conferência mensal. A renovação de cada empresa entra como Demanda, com prazo inicial e final.', true, false),
  ('pis-cofins', 'PIS/COFINS', 'Fiscal', 'Federal', 'Presumido/Real', 'dia', 25, 'antecipa', '{}'::smallint[], 'mes', '', true, false),
  ('rbt12-rba', 'Atualizar RBT12/RBA na matriz', 'Fiscal', 'Interna', 'Simples Nacional', 'dia', 21, 'prorroga', '{}'::smallint[], 'mes', 'Depois da transmissão do PGDAS.', true, false),
  ('salarios', 'Pagamento de salários', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'diaUtil', 5, 'nenhum', '{}'::smallint[], 'mes', 'Contagem da CLT: o sábado conta como dia útil.', true, true),
  ('sieg', 'Relatórios SIEG do fechamento', 'Fiscal', 'Interna', 'Todos', 'diaUtil', 3, 'nenhum', '{}'::smallint[], 'mes', 'Produtos NF-e, CT-e e NFS ABRASF.', true, false),
  ('sindicato', 'Sindicato – PLR, reajuste e abonos (convenção coletiva)', 'Departamento Pessoal', 'Trabalhista', 'Todos', 'dia', 1, 'antecipa', '{}'::smallint[], '', 'Sem data fixa: depende da convenção/acordo coletivo (CCT/ACT). Quando souber a data, edite, ajuste o dia e os meses e ative.', false, false)
on conflict (id) do nothing;


-- ---------------------------------------------------------------------
-- 0018_notificacoes.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0018 — Central de notificações
-- ---------------------------------------------------------------------
-- Um lugar só para tudo que pede a atenção de alguém:
--   * prazos — processos, atribuições, obrigações do calendário e
--     documentos das empresas que estão vencendo ou já venceram;
--   * designações — "foi colocado algo no meu nome";
--   * fórum — posts de quem eu sigo com o sininho ligado, menções,
--     respostas e curtidas (os gatilhos ficam na 0019);
--   * integração de clientes.
--
-- Notificações de prazo são geradas sob demanda por
-- `sincronizar_minhas_notificacoes()`, chamada pelo sininho. Cada uma tem
-- uma chave estável, então chamar de novo não duplica nada — e quando o
-- problema some (processo encerrado, prazo empurrado, obrigação
-- concluída), a notificação se resolve sozinha.
-- =====================================================================

create table if not exists public.notificacoes (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references public.profiles (id) on delete cascade,
  categoria     text not null default 'sistema',
  tipo          text not null,
  titulo        text not null,
  mensagem      text,
  link          text,
  prioridade    text not null default 'normal',
  ator_id       uuid references public.profiles (id) on delete set null,
  origem_tabela text,
  origem_id     text,
  prazo         date,
  -- Deduplicação: a mesma situação atualiza a mesma linha.
  chave         text,
  dados         jsonb not null default '{}'::jsonb,
  lida_em       timestamptz,
  concluida_em  timestamptz,
  arquivada_em  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint notificacoes_categoria check (
    categoria in ('prazo', 'atribuicao', 'processo', 'calendario', 'forum', 'mencao', 'integracao', 'sistema')),
  constraint notificacoes_prioridade check (prioridade in ('baixa', 'normal', 'alta', 'urgente'))
);

comment on table public.notificacoes is
  'Caixa de notificações de cada usuário. Escrita só pelo banco (gatilhos e funções); o usuário lê, marca e arquiva.';

create unique index if not exists notificacoes_chave_unica
  on public.notificacoes (usuario_id, chave) where chave is not null;
create index if not exists notificacoes_usuario_idx
  on public.notificacoes (usuario_id, created_at desc);
create index if not exists notificacoes_pendentes_idx
  on public.notificacoes (usuario_id) where lida_em is null and arquivada_em is null;

alter table public.notificacoes enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'notificacoes' and policyname = 'notificacoes_select') then
    create policy notificacoes_select on public.notificacoes
      for select to authenticated using (usuario_id = (select auth.uid()));
    create policy notificacoes_update on public.notificacoes
      for update to authenticated
      using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
  end if;
end $$;

-- O dono só mexe no estado da notificação, nunca no conteúdo.
revoke insert, update, delete on public.notificacoes from authenticated;
grant update (lida_em, concluida_em, arquivada_em) on public.notificacoes to authenticated;

-- Preferências: categoria desligada não gera notificação nova.
create table if not exists public.notificacao_preferencias (
  usuario_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  categoria  text not null,
  ativo      boolean not null default true,
  primary key (usuario_id, categoria)
);

alter table public.notificacao_preferencias enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'notificacao_preferencias' and policyname = 'notificacao_preferencias_proprias') then
    create policy notificacao_preferencias_proprias on public.notificacao_preferencias
      for all to authenticated
      using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
  end if;
end $$;

-- Para o sininho atualizar sem recarregar a página.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notificacoes') then
    alter publication supabase_realtime add table public.notificacoes;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Gerar uma notificação
-- ---------------------------------------------------------------------
create or replace function public.notificar(
  p_usuario uuid,
  p_categoria text,
  p_tipo text,
  p_titulo text,
  p_mensagem text default null,
  p_link text default null,
  p_prioridade text default 'normal',
  p_ator uuid default null,
  p_origem_tabela text default null,
  p_origem_id text default null,
  p_prazo date default null,
  p_chave text default null,
  p_dados jsonb default '{}'::jsonb,
  -- true: a mesma chave volta a aparecer como não lida (ex.: mais uma curtida)
  p_reabrir boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_usuario is null then return null; end if;
  -- Ninguém é notificado da própria ação.
  if p_ator is not null and p_ator = p_usuario then return null; end if;
  if not exists (select 1 from public.profiles where id = p_usuario and ativo) then return null; end if;
  if exists (
    select 1 from public.notificacao_preferencias np
    where np.usuario_id = p_usuario and np.categoria = p_categoria and not np.ativo
  ) then
    return null;
  end if;

  if p_chave is null then
    insert into public.notificacoes
      (usuario_id, categoria, tipo, titulo, mensagem, link, prioridade, ator_id,
       origem_tabela, origem_id, prazo, dados)
    values
      (p_usuario, p_categoria, p_tipo, left(p_titulo, 300), left(p_mensagem, 1000), p_link,
       coalesce(p_prioridade, 'normal'), p_ator, p_origem_tabela, p_origem_id, p_prazo,
       coalesce(p_dados, '{}'::jsonb))
    returning id into v_id;
    return v_id;
  end if;

  insert into public.notificacoes as n
    (usuario_id, categoria, tipo, titulo, mensagem, link, prioridade, ator_id,
     origem_tabela, origem_id, prazo, chave, dados)
  values
    (p_usuario, p_categoria, p_tipo, left(p_titulo, 300), left(p_mensagem, 1000), p_link,
     coalesce(p_prioridade, 'normal'), p_ator, p_origem_tabela, p_origem_id, p_prazo, p_chave,
     coalesce(p_dados, '{}'::jsonb))
  on conflict (usuario_id, chave) where chave is not null do update set
    titulo     = excluded.titulo,
    mensagem   = excluded.mensagem,
    link       = excluded.link,
    tipo       = excluded.tipo,
    ator_id    = coalesce(excluded.ator_id, n.ator_id),
    prazo      = excluded.prazo,
    dados      = n.dados || excluded.dados,
    updated_at = now(),
    -- Piorou (de "vence em breve" para "atrasado") ou foi pedido: volta a
    -- chamar atenção, mesmo que já tivesse sido lida ou arquivada.
    lida_em = case
      when p_reabrir or n.prioridade is distinct from excluded.prioridade then null
      else n.lida_em end,
    arquivada_em = case
      when (p_reabrir or n.prioridade is distinct from excluded.prioridade) and n.concluida_em is null then null
      else n.arquivada_em end,
    created_at = case when p_reabrir then now() else n.created_at end,
    prioridade = excluded.prioridade
  returning n.id into v_id;

  return v_id;
end;
$$;

revoke all on function public.notificar(uuid, text, text, text, text, text, text, uuid, text, text, date, text, jsonb, boolean)
  from public, anon, authenticated;

comment on function public.notificar(uuid, text, text, text, text, text, text, uuid, text, text, date, text, jsonb, boolean) is
  'Cria (ou atualiza, pela chave) uma notificação. Respeita as preferências e ignora a própria ação.';

-- ---------------------------------------------------------------------
-- Ações do usuário sobre as próprias notificações
-- ---------------------------------------------------------------------
create or replace function public.marcar_notificacoes(p_ids uuid[], p_acao text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qtd integer;
begin
  if (select auth.uid()) is null then return 0; end if;
  if p_acao not in ('lida', 'nao_lida', 'concluir', 'reabrir', 'arquivar', 'restaurar', 'todas_lidas') then
    raise exception 'Ação inválida: %', p_acao using errcode = '22023';
  end if;

  update public.notificacoes n set
    lida_em = case
      when p_acao in ('lida', 'concluir', 'arquivar', 'todas_lidas') then coalesce(n.lida_em, now())
      when p_acao = 'nao_lida' then null
      else n.lida_em end,
    concluida_em = case
      when p_acao = 'concluir' then coalesce(n.concluida_em, now())
      when p_acao = 'reabrir' then null
      else n.concluida_em end,
    arquivada_em = case
      when p_acao = 'arquivar' then coalesce(n.arquivada_em, now())
      when p_acao in ('restaurar', 'reabrir') then null
      else n.arquivada_em end,
    updated_at = now()
  where n.usuario_id = (select auth.uid())
    and (p_acao = 'todas_lidas' and n.lida_em is null and n.arquivada_em is null
         or p_acao <> 'todas_lidas' and n.id = any (coalesce(p_ids, '{}')));

  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

revoke all on function public.marcar_notificacoes(uuid[], text) from public, anon;
grant execute on function public.marcar_notificacoes(uuid[], text) to authenticated;

create or replace function public.contar_notificacoes()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'nao_lidas', count(*) filter (where lida_em is null),
    'urgentes',  count(*) filter (where lida_em is null and prioridade in ('alta', 'urgente')),
    'prazos',    count(*) filter (where categoria = 'prazo' and concluida_em is null),
    'por_categoria', coalesce((
      select jsonb_object_agg(categoria, n) from (
        select categoria, count(*) n from public.notificacoes
        where usuario_id = (select auth.uid()) and lida_em is null and arquivada_em is null
        group by categoria) c), '{}'::jsonb)
  )
  from public.notificacoes
  where usuario_id = (select auth.uid()) and arquivada_em is null;
$$;

revoke all on function public.contar_notificacoes() from public, anon;
grant execute on function public.contar_notificacoes() to authenticated;

-- ---------------------------------------------------------------------
-- Prazos: gerados sob demanda, resolvidos sozinhos
-- ---------------------------------------------------------------------
create or replace function public.sincronizar_minhas_notificacoes()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_hoje  date := public.hoje_brasil();
  v_vivas text[] := '{}';
  v_chave text;
  v_dias  int;
  r record;
begin
  if v_uid is null or not public.is_active() then
    return '{}'::jsonb;
  end if;

  -- 1. Processos do Controle Legalização sob minha responsabilidade
  for r in
    select p.id, p.empresa, p.tipo_servico, p.orgao, p.prazo
    from public.legalizacao_processos p
    where p.responsavel_id = v_uid
      and not public.processo_encerrado(p.status)
      and p.prazo is not null
      and p.prazo <= v_hoje + 3
  loop
    v_dias := r.prazo - v_hoje;
    v_chave := 'prazo:processo:' || r.id;
    perform public.notificar(
      v_uid, 'prazo', 'processo_prazo',
      case when v_dias < 0 then 'Processo atrasado há ' || abs(v_dias) || ' dia(s): ' || r.empresa
           when v_dias = 0 then 'Processo vence hoje: ' || r.empresa
           else 'Processo vence em ' || v_dias || ' dia(s): ' || r.empresa end,
      concat_ws(' · ', coalesce(r.tipo_servico, 'Processo'), r.orgao, 'prazo ' || to_char(r.prazo, 'DD/MM/YYYY')),
      '/controle-legalizacao?processo=' || r.id,
      case when v_dias < 0 then 'urgente' else 'alta' end,
      null, 'legalizacao_processos', r.id::text, r.prazo, v_chave,
      jsonb_build_object('situacao', case when v_dias < 0 then 'atrasado' else 'atencao' end));
    v_vivas := v_vivas || v_chave;
  end loop;

  -- 2. Atribuições recorrentes
  for r in
    select a.id, a.titulo, a.proximo_prazo, a.alerta_dias_antes
    from public.atribuicoes a
    where a.ativa and a.responsavel_id = v_uid
      and a.proximo_prazo - v_hoje <= a.alerta_dias_antes
  loop
    v_dias := r.proximo_prazo - v_hoje;
    v_chave := 'prazo:atribuicao:' || r.id || ':' || r.proximo_prazo;
    perform public.notificar(
      v_uid, 'prazo', 'atribuicao_prazo',
      case when v_dias < 0 then 'Responsabilidade atrasada: ' || r.titulo
           when v_dias = 0 then 'Vence hoje: ' || r.titulo
           else 'Vence em ' || v_dias || ' dia(s): ' || r.titulo end,
      'Prazo ' || to_char(r.proximo_prazo, 'DD/MM/YYYY') || '. Conclua o ciclo para liberar o próximo.',
      '/atribuicoes', case when v_dias < 0 then 'urgente' else 'alta' end,
      null, 'atribuicoes', r.id::text, r.proximo_prazo, v_chave,
      jsonb_build_object('acao', 'concluir_atribuicao', 'atribuicao_id', r.id));
    v_vivas := v_vivas || v_chave;
  end loop;

  -- 3. Calendário de Obrigações: o que está no meu nome e não foi concluído
  if public.tem_permissao('tela.calendario') then
    for r in
      select o.* from public.calendario_agenda(v_hoje - 45, v_hoje + 3) o
      where o.responsavel_id = v_uid and not o.concluido and not o.inicio
    loop
      v_dias := r.prazo - v_hoje;
      v_chave := 'prazo:calendario:' || r.chave;
      perform public.notificar(
        v_uid, 'prazo', 'calendario_prazo',
        case when v_dias < 0 then 'Obrigação atrasada: ' || r.titulo
             when v_dias = 0 then 'Vence hoje: ' || r.titulo
             else 'Vence em ' || v_dias || ' dia(s): ' || r.titulo end,
        concat_ws(' · ', r.departamento, nullif(r.ref, ''), 'prazo ' || to_char(r.prazo, 'DD/MM/YYYY')),
        '/calendario?data=' || to_char(r.prazo, 'YYYY-MM-DD'),
        case when v_dias < 0 then 'urgente' else 'alta' end,
        null, 'calendario', r.chave, r.prazo, v_chave,
        jsonb_build_object('acao', 'concluir_calendario', 'chave_calendario', r.chave));
      v_vivas := v_vivas || v_chave;
    end loop;
  end if;

  -- 4. Documentos das empresas pelas quais sou responsável
  for r in
    select e.id, e.razao_social, d.documento, d.validade
    from public.legalizacao_empresas e
    cross join lateral (values
      ('AVCB / CLCB', e.avcb_clcb_validade),
      ('Vigilância Sanitária', e.vigilancia_sanitaria_validade),
      ('Responsável técnico', e.validade_data)
    ) as d(documento, validade)
    where e.responsavel_id = v_uid
      and d.validade is not null
      and d.validade <= v_hoje + 30
      and d.validade >= v_hoje - 90
  loop
    v_dias := r.validade - v_hoje;
    v_chave := 'prazo:documento:' || r.id || ':' || r.documento || ':' || r.validade;
    perform public.notificar(
      v_uid, 'prazo', 'documento_validade',
      case when v_dias < 0 then r.documento || ' vencido: ' || r.razao_social
           else r.documento || ' vence em ' || v_dias || ' dia(s): ' || r.razao_social end,
      'Validade ' || to_char(r.validade, 'DD/MM/YYYY') || '. Abra um processo de renovação no Controle Legalização.',
      '/legalizacao?empresa=' || r.id,
      case when v_dias < 0 then 'urgente' when v_dias <= 7 then 'alta' else 'normal' end,
      null, 'legalizacao_empresas', r.id::text, r.validade, v_chave, '{}'::jsonb);
    v_vivas := v_vivas || v_chave;
  end loop;

  -- 5. O que deixou de ser problema se resolve sozinho
  update public.notificacoes n
  set concluida_em = now(),
      lida_em = coalesce(n.lida_em, now()),
      dados = n.dados || '{"resolvida_automaticamente": true}'::jsonb,
      updated_at = now()
  where n.usuario_id = v_uid
    and n.categoria = 'prazo'
    and n.concluida_em is null
    and n.chave is not null
    and not (n.chave = any (v_vivas));

  return public.contar_notificacoes();
end;
$$;

revoke all on function public.sincronizar_minhas_notificacoes() from public, anon;
grant execute on function public.sincronizar_minhas_notificacoes() to authenticated;

-- ---------------------------------------------------------------------
-- "Se for colocado algo no nome daquela pessoa, apareça"
-- ---------------------------------------------------------------------
create or replace function public.notificar_designacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ator uuid := (select auth.uid());
  v_ator_nome text := coalesce((select nome from public.profiles where id = (select auth.uid())), 'O portal');
begin
  if tg_table_name = 'legalizacao_processos' then
    if new.responsavel_id is not null
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'processo', 'processo_designado',
        'Processo no seu nome: ' || new.empresa,
        concat_ws(' · ', v_ator_nome || ' designou para você', new.tipo_servico, new.orgao,
                  case when new.prazo is not null then 'prazo ' || to_char(new.prazo, 'DD/MM/YYYY') end),
        '/controle-legalizacao?processo=' || new.id, 'normal', v_ator,
        'legalizacao_processos', new.id::text, new.prazo, null, '{}'::jsonb, false);
    elsif tg_op = 'UPDATE' and new.responsavel_id is not null
          and old.status is distinct from new.status then
      perform public.notificar(
        new.responsavel_id, 'processo', 'processo_status',
        new.empresa || ': status mudou para ' || new.status,
        v_ator_nome || ' alterou o status (antes: ' || coalesce(old.status, '—') || ').',
        '/controle-legalizacao?processo=' || new.id, 'baixa', v_ator,
        'legalizacao_processos', new.id::text, new.prazo, 'status:processo:' || new.id, '{}'::jsonb, true);
    end if;

  elsif tg_table_name = 'atribuicoes' then
    if new.responsavel_id is not null and new.ativa
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'atribuicao', 'atribuicao_designada',
        'Nova responsabilidade: ' || new.titulo,
        v_ator_nome || ' atribuiu a você. Primeiro prazo: ' || to_char(new.proximo_prazo, 'DD/MM/YYYY') || '.',
        '/atribuicoes', 'normal', v_ator, 'atribuicoes', new.id::text, new.proximo_prazo,
        null, '{}'::jsonb, false);
    end if;

  elsif tg_table_name = 'calendario_eventos' then
    if new.responsavel_id is not null
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'calendario', 'calendario_designado',
        case when new.tipo = 'Demanda' then 'Demanda designada para você: '
             when new.tipo like 'Reunião%' then new.tipo || ': '
             else 'Compromisso no seu nome: ' end || new.titulo,
        concat_ws(' · ', v_ator_nome || ' designou',
                  case when new.data_inicio is not null
                       then 'de ' || to_char(new.data_inicio, 'DD/MM') || ' a ' || to_char(new.data, 'DD/MM/YYYY')
                       else 'prazo ' || to_char(new.data, 'DD/MM/YYYY') end,
                  new.departamento),
        '/calendario?data=' || to_char(new.data, 'YYYY-MM-DD') || '&item=e:' || new.id || ':' || to_char(new.data, 'YYYY-MM-DD'),
        'normal', v_ator, 'calendario_eventos', new.id, new.data, null, '{}'::jsonb, false);
    end if;

  elsif tg_table_name = 'calendario_regras' then
    if new.responsavel_id is not null
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'calendario', 'calendario_regra_designada',
        'Obrigação fixa no seu nome: ' || new.nome,
        v_ator_nome || ' definiu você como responsável (' || new.departamento || ').',
        '/calendario?aba=regras', 'normal', v_ator, 'calendario_regras', new.id, null,
        null, '{}'::jsonb, false);
    end if;

  elsif tg_table_name = 'legalizacao_empresas' then
    if new.responsavel_id is not null
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'atribuicao', 'empresa_designada',
        'Empresa sob sua responsabilidade: ' || new.razao_social,
        v_ator_nome || ' definiu você como responsável por esta empresa.',
        '/legalizacao?empresa=' || new.id, 'normal', v_ator, 'legalizacao_empresas', new.id::text,
        null, null, '{}'::jsonb, false);
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.notificar_designacao() from public, anon, authenticated;

create or replace trigger trg_notificar_processos
  after insert or update of responsavel_id, status on public.legalizacao_processos
  for each row execute function public.notificar_designacao();

create or replace trigger trg_notificar_atribuicoes
  after insert or update of responsavel_id on public.atribuicoes
  for each row execute function public.notificar_designacao();

create or replace trigger trg_notificar_calendario_eventos
  after insert or update of responsavel_id on public.calendario_eventos
  for each row execute function public.notificar_designacao();

create or replace trigger trg_notificar_calendario_regras
  after insert or update of responsavel_id on public.calendario_regras
  for each row execute function public.notificar_designacao();

create or replace trigger trg_notificar_empresas
  after update of responsavel_id on public.legalizacao_empresas
  for each row execute function public.notificar_designacao();

-- Integração: quem abriu fica sabendo quando cada departamento finaliza.
create or replace function public.notificar_integracao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_integ record;
begin
  if new.finalizado and (tg_op = 'INSERT' or not old.finalizado) then
    select i.id, i.criado_por, coalesce(i.ficha ->> 'empresa', 'Cliente') as empresa
      into v_integ
    from public.integracoes i where i.id = new.integracao_id;

    perform public.notificar(
      v_integ.criado_por, 'integracao', 'integracao_finalizada',
      new.departamento || ' finalizou a integração de ' || v_integ.empresa,
      coalesce((select nome from public.profiles where id = (select auth.uid())), 'Alguém')
        || ' concluiu o roteiro. O relatório em PDF está liberado.',
      '/integracao-clientes/' || new.integracao_id || '?dept=' || new.departamento,
      'normal', (select auth.uid()), 'integracoes', new.integracao_id, null,
      'integracao:' || new.integracao_id || ':' || new.departamento, '{}'::jsonb, true);
  end if;
  return null;
end;
$$;

revoke all on function public.notificar_integracao() from public, anon, authenticated;

create or replace trigger trg_notificar_integracao
  after insert or update of finalizado on public.integracao_departamentos
  for each row execute function public.notificar_integracao();


-- ---------------------------------------------------------------------
-- 0019_forum_da_meta.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0019 — Fórum da Meta
-- ---------------------------------------------------------------------
-- Uma rede social interna, no espírito do Twitter: posts com fotos,
-- curtidas, respostas em conversa, citações, enquetes, perfis, seguir
-- com sininho, menções (@apelido), hashtags (#tema) e busca.
--
-- Fotos ficam no Storage, num bucket PRIVADO ("portal"): só quem está
-- logado e ativo consegue abrir, por URL assinada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Perfil público dentro do portal
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists apelido     text,
  add column if not exists bio         text,
  add column if not exists cargo       text,
  add column if not exists avatar_path text,
  add column if not exists capa_cor    text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_apelido_formato') then
    alter table public.profiles add constraint profiles_apelido_formato
      check (apelido is null or apelido ~ '^[a-z0-9._]{3,30}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_tamanho') then
    alter table public.profiles add constraint profiles_bio_tamanho
      check (bio is null or length(bio) <= 280);
  end if;
end $$;

create unique index if not exists profiles_apelido_unico on public.profiles (apelido) where apelido is not null;

-- Apelido a partir do e-mail (adm@... → @adm), sem acento, com número se repetir.
create or replace function public.gerar_apelido(p_email text, p_nome text, p_id uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_base text;
  v_tentativa text;
  v_n int := 1;
begin
  v_base := lower(split_part(coalesce(p_email, ''), '@', 1));
  if length(v_base) < 3 then
    v_base := lower(coalesce(p_nome, 'pessoa'));
  end if;
  v_base := translate(v_base,
    'áàâãäéèêëíìîïóòôõöúùûüçñ',
    'aaaaaeeeeiiiiooooouuuucn');
  v_base := regexp_replace(v_base, '[^a-z0-9._]+', '.', 'g');
  v_base := btrim(v_base, '.');
  if length(v_base) < 3 then v_base := 'pessoa'; end if;
  v_base := left(v_base, 26);

  v_tentativa := v_base;
  while exists (select 1 from public.profiles p where p.apelido = v_tentativa and p.id <> p_id) loop
    v_n := v_n + 1;
    v_tentativa := v_base || v_n;
  end loop;
  return v_tentativa;
end;
$$;

revoke all on function public.gerar_apelido(text, text, uuid) from public, anon, authenticated;

create or replace function public.profiles_apelido_automatico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.apelido is null or btrim(new.apelido) = '' then
    new.apelido := public.gerar_apelido(new.email, new.nome, new.id);
  else
    new.apelido := lower(btrim(new.apelido));
  end if;
  return new;
end;
$$;

revoke all on function public.profiles_apelido_automatico() from public, anon, authenticated;

create or replace trigger trg_profiles_apelido
  before insert or update of apelido on public.profiles
  for each row execute function public.profiles_apelido_automatico();

update public.profiles p
set apelido = public.gerar_apelido(p.email, p.nome, p.id)
where p.apelido is null;

-- ---------------------------------------------------------------------
-- 2. Permissões
-- ---------------------------------------------------------------------
insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('tela.forum',          'Fórum da Meta',    'Rede interna: posts, fotos, curtidas, respostas e perfis.', 'telas', '/forum', false, 2),
  ('dados.forum.moderar', 'Moderar o fórum',  'Fixar posts no topo e remover posts de qualquer pessoa.',   'dados', null,     false, 53)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem;

-- O fórum nasce aberto para quem já usa o portal hoje.
insert into public.usuario_permissoes (usuario_id, chave)
select p.id, 'tela.forum' from public.profiles p where p.ativo and p.role <> 'admin'
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 3. Posts
-- ---------------------------------------------------------------------
create table if not exists public.forum_posts (
  id          uuid primary key default gen_random_uuid(),
  autor_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  texto       text not null default '',
  imagens     text[] not null default '{}',
  -- Resposta direta a outro post; `raiz_id` agrupa a conversa inteira.
  pai_id      uuid references public.forum_posts (id) on delete cascade,
  raiz_id     uuid references public.forum_posts (id) on delete cascade,
  -- Citação (repost com comentário)
  citacao_id  uuid references public.forum_posts (id) on delete set null,
  -- {"opcoes": ["A", "B"], "encerra_em": "2026-10-30T18:00:00Z"}
  enquete     jsonb,
  tags        text[] not null default '{}',
  mencoes     uuid[] not null default '{}',
  fixado      boolean not null default false,
  editado_em  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  busca       tsvector generated always as (to_tsvector('portuguese', coalesce(texto, ''))) stored,

  constraint forum_posts_texto check (length(texto) <= 4000),
  constraint forum_posts_imagens check (cardinality(imagens) <= 4),
  constraint forum_posts_conteudo check (
    length(btrim(texto)) > 0 or cardinality(imagens) > 0 or citacao_id is not null or enquete is not null),
  constraint forum_posts_enquete check (
    enquete is null or (
      jsonb_typeof(enquete -> 'opcoes') = 'array'
      and jsonb_array_length(enquete -> 'opcoes') between 2 and 4))
);

comment on table public.forum_posts is 'Fórum da Meta: posts, respostas (pai_id) e citações (citacao_id).';

create index if not exists forum_posts_criacao_idx on public.forum_posts (created_at desc) where pai_id is null;
create index if not exists forum_posts_autor_idx on public.forum_posts (autor_id, created_at desc);
create index if not exists forum_posts_raiz_idx on public.forum_posts (raiz_id, created_at);
create index if not exists forum_posts_pai_idx on public.forum_posts (pai_id);
create index if not exists forum_posts_tags_idx on public.forum_posts using gin (tags);
create index if not exists forum_posts_busca_idx on public.forum_posts using gin (busca);
create index if not exists forum_posts_texto_trgm_idx on public.forum_posts using gin (texto extensions.gin_trgm_ops);

create table if not exists public.forum_curtidas (
  post_id    uuid not null references public.forum_posts (id) on delete cascade,
  usuario_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, usuario_id)
);

create index if not exists forum_curtidas_usuario_idx on public.forum_curtidas (usuario_id, created_at desc);

create table if not exists public.forum_seguidores (
  seguidor_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  seguido_id  uuid not null references public.profiles (id) on delete cascade,
  -- O sininho: avisar a cada post novo dessa pessoa.
  notificar   boolean not null default true,
  created_at  timestamptz not null default now(),
  primary key (seguidor_id, seguido_id),
  constraint forum_seguidores_nao_si_mesmo check (seguidor_id <> seguido_id)
);

create index if not exists forum_seguidores_seguido_idx on public.forum_seguidores (seguido_id);

create table if not exists public.forum_salvos (
  usuario_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  post_id    uuid not null references public.forum_posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (usuario_id, post_id)
);

create table if not exists public.forum_votos (
  post_id    uuid not null references public.forum_posts (id) on delete cascade,
  usuario_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  opcao      smallint not null,
  created_at timestamptz not null default now(),
  primary key (post_id, usuario_id),
  constraint forum_votos_opcao check (opcao between 0 and 3)
);

-- ---------------------------------------------------------------------
-- 4. Antes de gravar: conversa, hashtags, menções e moderação
-- ---------------------------------------------------------------------
create or replace function public.forum_posts_preparar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moderador boolean := (select auth.uid()) is null or public.tem_permissao('dados.forum.moderar');
begin
  new.texto := coalesce(new.texto, '');

  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then new.autor_id := (select auth.uid()); end if;
    if new.pai_id is not null then
      select coalesce(p.raiz_id, p.id) into new.raiz_id from public.forum_posts p where p.id = new.pai_id;
      new.enquete := null;
    else
      new.raiz_id := null;
    end if;
    if not v_moderador then new.fixado := false; end if;
  else
    -- O que não muda depois de publicado
    new.autor_id := old.autor_id;
    new.pai_id := old.pai_id;
    new.raiz_id := old.raiz_id;
    new.created_at := old.created_at;
    if not v_moderador then new.fixado := old.fixado; end if;
    if new.texto is distinct from old.texto or new.imagens is distinct from old.imagens then
      new.editado_em := now();
    end if;
  end if;

  -- #hashtags, minúsculas e sem repetição
  select coalesce(array_agg(distinct lower(m[1])), '{}')
    into new.tags
  from regexp_matches(new.texto, '#([A-Za-z0-9_À-ÿ]{2,40})', 'g') as m;

  -- @menções que existem de verdade
  select coalesce(array_agg(distinct p.id), '{}')
    into new.mencoes
  from regexp_matches(new.texto, '@([a-z0-9._]{3,30})', 'gi') as m
  join public.profiles p on p.apelido = lower(m[1]) and p.ativo;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.forum_posts_preparar() from public, anon, authenticated;

create or replace trigger trg_forum_posts_preparar
  before insert or update on public.forum_posts
  for each row execute function public.forum_posts_preparar();

-- ---------------------------------------------------------------------
-- 5. Depois de gravar: notificações
-- ---------------------------------------------------------------------
create or replace function public.forum_posts_notificar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_autor_nome text;
  v_trecho text;
  v_pai record;
  v_cit record;
  v_alvo uuid;
begin
  select nome into v_autor_nome from public.profiles where id = new.autor_id;
  v_trecho := left(regexp_replace(new.texto, '\s+', ' ', 'g'), 140);
  if v_trecho = '' then v_trecho := '📷 publicou uma foto'; end if;

  -- Menções (no post novo, ou as que entraram numa edição)
  foreach v_alvo in array new.mencoes loop
    if tg_op = 'INSERT' or not (v_alvo = any (coalesce(old.mencoes, '{}'))) then
      perform public.notificar(
        v_alvo, 'mencao', 'forum_mencao',
        v_autor_nome || ' mencionou você', v_trecho,
        '/forum/post/' || new.id, 'normal', new.autor_id, 'forum_posts', new.id::text, null,
        'mencao:' || new.id, '{}'::jsonb, true);
    end if;
  end loop;

  if tg_op <> 'INSERT' then
    return null;
  end if;

  if new.pai_id is not null then
    -- Resposta: avisa o autor do post respondido e o dono da conversa
    select p.autor_id, p.raiz_id into v_pai from public.forum_posts p where p.id = new.pai_id;
    if not (v_pai.autor_id = any (new.mencoes)) then
      perform public.notificar(
        v_pai.autor_id, 'forum', 'forum_resposta',
        v_autor_nome || ' respondeu você', v_trecho,
        '/forum/post/' || coalesce(new.raiz_id, new.pai_id) || '#p-' || new.id, 'normal', new.autor_id,
        'forum_posts', new.id::text, null, null, '{}'::jsonb, false);
    end if;
    if new.raiz_id is not null and new.raiz_id <> new.pai_id then
      perform public.notificar(
        (select autor_id from public.forum_posts where id = new.raiz_id), 'forum', 'forum_conversa',
        v_autor_nome || ' comentou na sua conversa', v_trecho,
        '/forum/post/' || new.raiz_id || '#p-' || new.id, 'baixa', new.autor_id,
        'forum_posts', new.id::text, null, 'conversa:' || new.raiz_id, '{}'::jsonb, true);
    end if;
  else
    -- Post novo: avisa quem segue o autor com o sininho ligado
    perform public.notificar(
      s.seguidor_id, 'forum', 'forum_post_seguido',
      v_autor_nome || ' publicou no Fórum', v_trecho,
      '/forum/post/' || new.id, 'normal', new.autor_id, 'forum_posts', new.id::text, null,
      null, '{}'::jsonb, false)
    from public.forum_seguidores s
    where s.seguido_id = new.autor_id and s.notificar
      and not (s.seguidor_id = any (new.mencoes));
  end if;

  if new.citacao_id is not null then
    select p.autor_id into v_cit from public.forum_posts p where p.id = new.citacao_id;
    perform public.notificar(
      v_cit.autor_id, 'forum', 'forum_citacao',
      v_autor_nome || ' compartilhou seu post', v_trecho,
      '/forum/post/' || new.id, 'baixa', new.autor_id, 'forum_posts', new.id::text, null,
      null, '{}'::jsonb, false);
  end if;

  return null;
end;
$$;

revoke all on function public.forum_posts_notificar() from public, anon, authenticated;

create or replace trigger trg_forum_posts_notificar
  after insert or update of texto on public.forum_posts
  for each row execute function public.forum_posts_notificar();

create or replace function public.forum_curtidas_notificar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post record;
  v_total int;
  v_nome text;
begin
  select p.id, p.autor_id, left(regexp_replace(p.texto, '\s+', ' ', 'g'), 100) as trecho
    into v_post from public.forum_posts p where p.id = new.post_id;
  select count(*) into v_total from public.forum_curtidas where post_id = new.post_id;
  select nome into v_nome from public.profiles where id = new.usuario_id;

  perform public.notificar(
    v_post.autor_id, 'forum', 'forum_curtida',
    case when v_total > 1 then v_nome || ' e mais ' || (v_total - 1) || ' curtiram seu post'
         else v_nome || ' curtiu seu post' end,
    coalesce(nullif(v_post.trecho, ''), '📷 foto'),
    '/forum/post/' || v_post.id, 'baixa', new.usuario_id, 'forum_posts', v_post.id::text, null,
    'curtida:' || v_post.id, jsonb_build_object('total', v_total), true);
  return null;
end;
$$;

revoke all on function public.forum_curtidas_notificar() from public, anon, authenticated;

create or replace trigger trg_forum_curtidas_notificar
  after insert on public.forum_curtidas
  for each row execute function public.forum_curtidas_notificar();

create or replace function public.forum_seguidores_notificar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notificar(
    new.seguido_id, 'forum', 'forum_seguidor',
    (select nome from public.profiles where id = new.seguidor_id) || ' começou a seguir você',
    'Veja o perfil e siga de volta, se quiser.',
    '/forum/perfil/' || new.seguidor_id, 'baixa', new.seguidor_id, 'profiles', new.seguidor_id::text,
    null, 'seguidor:' || new.seguidor_id, '{}'::jsonb, false);
  return null;
end;
$$;

revoke all on function public.forum_seguidores_notificar() from public, anon, authenticated;

create or replace trigger trg_forum_seguidores_notificar
  after insert on public.forum_seguidores
  for each row execute function public.forum_seguidores_notificar();

-- Voto em enquete só enquanto ela estiver aberta e numa opção que existe.
create or replace function public.forum_votos_validar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enquete jsonb;
begin
  select enquete into v_enquete from public.forum_posts where id = new.post_id;
  if v_enquete is null then
    raise exception 'Este post não tem enquete.' using errcode = '22023';
  end if;
  if new.opcao >= jsonb_array_length(v_enquete -> 'opcoes') then
    raise exception 'Opção inexistente.' using errcode = '22023';
  end if;
  if (v_enquete ->> 'encerra_em') is not null and (v_enquete ->> 'encerra_em')::timestamptz < now() then
    raise exception 'A enquete já foi encerrada.' using errcode = '22023';
  end if;
  new.usuario_id := (select auth.uid());
  return new;
end;
$$;

revoke all on function public.forum_votos_validar() from public, anon, authenticated;

create or replace trigger trg_forum_votos_validar
  before insert or update on public.forum_votos
  for each row execute function public.forum_votos_validar();

-- ---------------------------------------------------------------------
-- 6. RLS
-- ---------------------------------------------------------------------
alter table public.forum_posts      enable row level security;
alter table public.forum_curtidas   enable row level security;
alter table public.forum_seguidores enable row level security;
alter table public.forum_salvos     enable row level security;
alter table public.forum_votos      enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'forum_posts' and policyname = 'forum_posts_select') then
    create policy forum_posts_select on public.forum_posts
      for select to authenticated using (public.tem_permissao('tela.forum'));
    create policy forum_posts_insert on public.forum_posts
      for insert to authenticated
      with check (public.tem_permissao('tela.forum') and autor_id = (select auth.uid()));
    create policy forum_posts_update on public.forum_posts
      for update to authenticated
      using (public.tem_permissao('tela.forum')
             and (autor_id = (select auth.uid()) or public.tem_permissao('dados.forum.moderar')))
      with check (public.tem_permissao('tela.forum'));
    create policy forum_posts_delete on public.forum_posts
      for delete to authenticated
      using (autor_id = (select auth.uid()) or public.tem_permissao('dados.forum.moderar'));
  end if;

  if not exists (select 1 from pg_policies where tablename = 'forum_curtidas' and policyname = 'forum_curtidas_select') then
    create policy forum_curtidas_select on public.forum_curtidas
      for select to authenticated using (public.tem_permissao('tela.forum'));
    create policy forum_curtidas_insert on public.forum_curtidas
      for insert to authenticated
      with check (public.tem_permissao('tela.forum') and usuario_id = (select auth.uid()));
    create policy forum_curtidas_delete on public.forum_curtidas
      for delete to authenticated using (usuario_id = (select auth.uid()));
  end if;

  if not exists (select 1 from pg_policies where tablename = 'forum_seguidores' and policyname = 'forum_seguidores_select') then
    create policy forum_seguidores_select on public.forum_seguidores
      for select to authenticated using (public.tem_permissao('tela.forum'));
    create policy forum_seguidores_insert on public.forum_seguidores
      for insert to authenticated
      with check (public.tem_permissao('tela.forum') and seguidor_id = (select auth.uid()));
    create policy forum_seguidores_update on public.forum_seguidores
      for update to authenticated
      using (seguidor_id = (select auth.uid())) with check (seguidor_id = (select auth.uid()));
    create policy forum_seguidores_delete on public.forum_seguidores
      for delete to authenticated using (seguidor_id = (select auth.uid()));
  end if;

  if not exists (select 1 from pg_policies where tablename = 'forum_salvos' and policyname = 'forum_salvos_proprios') then
    create policy forum_salvos_proprios on public.forum_salvos
      for all to authenticated
      using (usuario_id = (select auth.uid()))
      with check (usuario_id = (select auth.uid()) and public.tem_permissao('tela.forum'));
  end if;

  if not exists (select 1 from pg_policies where tablename = 'forum_votos' and policyname = 'forum_votos_select') then
    create policy forum_votos_select on public.forum_votos
      for select to authenticated using (public.tem_permissao('tela.forum'));
    create policy forum_votos_insert on public.forum_votos
      for insert to authenticated
      with check (public.tem_permissao('tela.forum') and usuario_id = (select auth.uid()));
    create policy forum_votos_update on public.forum_votos
      for update to authenticated
      using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
    create policy forum_votos_delete on public.forum_votos
      for delete to authenticated using (usuario_id = (select auth.uid()));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Leitura: feed, conversa, perfil, busca — tudo numa função só
-- ---------------------------------------------------------------------
-- Roda com a RLS de quem pergunta (SECURITY INVOKER). Devolve cada post já
-- com autor, contagens, "eu curti", "eu salvei", enquete apurada e o post
-- citado, para a tela não precisar de dez consultas.
create or replace function public.forum_listar(
  p_modo     text default 'todos',
  p_limite   integer default 20,
  p_antes    timestamptz default null,
  p_autor    uuid default null,
  p_tag      text default null,
  p_busca    text default null,
  p_post     uuid default null
)
returns jsonb
language sql stable set search_path = ''
as $$
  with eu as (select (select auth.uid()) as id),
  base as (
    select p.*
    from public.forum_posts p, eu
    where case p_modo
      when 'todos'     then p.pai_id is null
      when 'seguindo'  then p.pai_id is null and (p.autor_id = eu.id or exists (
                              select 1 from public.forum_seguidores s
                              where s.seguidor_id = eu.id and s.seguido_id = p.autor_id))
      when 'em_alta'   then p.pai_id is null and p.created_at >= now() - interval '7 days'
      when 'salvos'    then exists (select 1 from public.forum_salvos sv where sv.usuario_id = eu.id and sv.post_id = p.id)
      when 'perfil'    then p.autor_id = p_autor and p.pai_id is null
      when 'respostas' then p.autor_id = p_autor and p.pai_id is not null
      when 'curtidas'  then exists (select 1 from public.forum_curtidas c where c.usuario_id = p_autor and c.post_id = p.id)
      when 'midia'     then p.autor_id = p_autor and cardinality(p.imagens) > 0
      when 'tag'       then lower(p_tag) = any (p.tags)
      when 'busca'     then (
                              p.busca @@ websearch_to_tsquery('portuguese', coalesce(p_busca, ''))
                              or p.texto ilike '%' || coalesce(p_busca, '') || '%'
                              or exists (select 1 from public.profiles a where a.id = p.autor_id
                                         and (a.nome ilike '%' || coalesce(p_busca, '') || '%'
                                              or a.apelido ilike '%' || coalesce(p_busca, '') || '%')))
      when 'conversa'  then p.id = p_post or p.raiz_id = p_post
      when 'post'      then p.id = p_post
      else false
    end
    and (p_antes is null or p.created_at < p_antes)
  ),
  contado as (
    select b.*,
      (select count(*) from public.forum_curtidas c where c.post_id = b.id) as n_curtidas,
      (select count(*) from public.forum_posts r where r.pai_id = b.id) as n_respostas,
      (select count(*) from public.forum_posts q where q.citacao_id = b.id) as n_citacoes
    from base b
  ),
  ordenado as (
    select c.*,
      row_number() over (order by
        -- fixados no topo da primeira página do feed geral
        case when p_modo = 'todos' and p_antes is null and c.fixado then 0 else 1 end,
        case when p_modo = 'em_alta' then -(c.n_curtidas + 2 * c.n_respostas + c.n_citacoes) else 0 end,
        case when p_modo = 'conversa' then extract(epoch from c.created_at) else -extract(epoch from c.created_at) end
      ) as pos
    from contado c
  ),
  pagina as (
    select * from ordenado where pos <= least(greatest(coalesce(p_limite, 20), 1), 200)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id,
    'texto', o.texto,
    'imagens', o.imagens,
    'pai_id', o.pai_id,
    'raiz_id', o.raiz_id,
    'citacao_id', o.citacao_id,
    'enquete', o.enquete,
    'tags', o.tags,
    'fixado', o.fixado,
    'editado_em', o.editado_em,
    'created_at', o.created_at,
    'curtidas', o.n_curtidas,
    'respostas', o.n_respostas,
    'citacoes', o.n_citacoes,
    'curti', exists (select 1 from public.forum_curtidas c, eu where c.post_id = o.id and c.usuario_id = eu.id),
    'salvei', exists (select 1 from public.forum_salvos s, eu where s.post_id = o.id and s.usuario_id = eu.id),
    'meu_voto', (select v.opcao from public.forum_votos v, eu where v.post_id = o.id and v.usuario_id = eu.id),
    'votos', case when o.enquete is null then null else (
      select coalesce(jsonb_agg(coalesce(x.n, 0) order by g.i), '[]'::jsonb)
      from generate_series(0, jsonb_array_length(o.enquete -> 'opcoes') - 1) as g(i)
      left join (select v.opcao, count(*) n from public.forum_votos v where v.post_id = o.id group by v.opcao) x
        on x.opcao = g.i) end,
    'autor', (select jsonb_build_object('id', a.id, 'nome', a.nome, 'apelido', a.apelido,
                     'avatar_path', a.avatar_path, 'cargo', a.cargo, 'area', a.area)
              from public.profiles a where a.id = o.autor_id),
    'respondendo_a', (select jsonb_build_object('id', a.id, 'apelido', a.apelido, 'nome', a.nome)
                      from public.forum_posts pp join public.profiles a on a.id = pp.autor_id
                      where pp.id = o.pai_id),
    'citacao', (select jsonb_build_object(
                  'id', q.id, 'texto', q.texto, 'imagens', q.imagens, 'created_at', q.created_at,
                  'autor', (select jsonb_build_object('id', a.id, 'nome', a.nome, 'apelido', a.apelido,
                                   'avatar_path', a.avatar_path)
                            from public.profiles a where a.id = q.autor_id))
                from public.forum_posts q where q.id = o.citacao_id)
  ) order by o.pos), '[]'::jsonb)
  from pagina o;
$$;

revoke all on function public.forum_listar(text, integer, timestamptz, uuid, text, text, uuid) from public, anon;
grant execute on function public.forum_listar(text, integer, timestamptz, uuid, text, text, uuid) to authenticated;

create or replace function public.forum_perfil(p_usuario uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select case when not public.tem_permissao('tela.forum') then null else (
    select jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'apelido', p.apelido, 'bio', p.bio, 'cargo', p.cargo,
      'area', p.area, 'avatar_path', p.avatar_path, 'capa_cor', p.capa_cor, 'desde', p.created_at,
      'posts', (select count(*) from public.forum_posts f where f.autor_id = p.id and f.pai_id is null),
      'respostas', (select count(*) from public.forum_posts f where f.autor_id = p.id and f.pai_id is not null),
      'seguidores', (select count(*) from public.forum_seguidores s where s.seguido_id = p.id),
      'seguindo', (select count(*) from public.forum_seguidores s where s.seguidor_id = p.id),
      'curtidas_recebidas', (select count(*) from public.forum_curtidas c
                             join public.forum_posts f on f.id = c.post_id where f.autor_id = p.id),
      'eu_sigo', exists (select 1 from public.forum_seguidores s
                         where s.seguidor_id = (select auth.uid()) and s.seguido_id = p.id),
      'sininho', coalesce((select s.notificar from public.forum_seguidores s
                           where s.seguidor_id = (select auth.uid()) and s.seguido_id = p.id), false),
      'me_segue', exists (select 1 from public.forum_seguidores s
                          where s.seguidor_id = p.id and s.seguido_id = (select auth.uid()))
    )
    from public.profiles p where p.id = p_usuario and p.ativo
  ) end;
$$;

revoke all on function public.forum_perfil(uuid) from public, anon;
grant execute on function public.forum_perfil(uuid) to authenticated;

create or replace function public.forum_tendencias(p_dias integer default 14)
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('tag', t.tag, 'posts', t.n) order by t.n desc, t.tag), '[]'::jsonb)
  from (
    select unnest(p.tags) as tag, count(*) as n
    from public.forum_posts p
    where p.created_at >= now() - make_interval(days => greatest(coalesce(p_dias, 14), 1))
    group by 1
    order by 2 desc, 1
    limit 10
  ) t;
$$;

revoke all on function public.forum_tendencias(integer) from public, anon;
grant execute on function public.forum_tendencias(integer) to authenticated;

create or replace function public.forum_pessoas(p_busca text default null, p_limite integer default 8)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.tem_permissao('tela.forum') then '[]'::jsonb else (
    select coalesce(jsonb_agg(x.j order by x.ordem, x.nome), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'apelido', p.apelido, 'cargo', p.cargo, 'area', p.area,
        'avatar_path', p.avatar_path,
        'seguidores', (select count(*) from public.forum_seguidores s where s.seguido_id = p.id),
        'eu_sigo', exists (select 1 from public.forum_seguidores s
                           where s.seguidor_id = (select auth.uid()) and s.seguido_id = p.id)
      ) as j,
      -- sem busca: sugestões de quem eu ainda não sigo
      case when exists (select 1 from public.forum_seguidores s
                        where s.seguidor_id = (select auth.uid()) and s.seguido_id = p.id) then 1 else 0 end as ordem,
      p.nome
      from public.profiles p
      where p.ativo and p.id <> (select auth.uid())
        and (
          coalesce(btrim(p_busca), '') = ''
          or p.nome ilike '%' || btrim(p_busca) || '%'
          or p.apelido ilike '%' || btrim(p_busca) || '%'
          or coalesce(p.cargo, '') ilike '%' || btrim(p_busca) || '%'
        )
      order by ordem, p.nome
      limit least(greatest(coalesce(p_limite, 8), 1), 50)
    ) x
  ) end;
$$;

revoke all on function public.forum_pessoas(text, integer) from public, anon;
grant execute on function public.forum_pessoas(text, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Storage: bucket privado para fotos do fórum e de perfil
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portal', 'portal', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'portal_ler_logado') then
    create policy portal_ler_logado on storage.objects
      for select to authenticated
      using (bucket_id = 'portal' and public.is_active());
  end if;
  -- Cada pessoa grava só na própria pasta: forum/<id>/... e avatares/<id>/...
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'portal_gravar_propria_pasta') then
    create policy portal_gravar_propria_pasta on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'portal' and public.is_active()
        and (storage.foldername(name))[1] in ('forum', 'avatares')
        and (storage.foldername(name))[2] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'portal_apagar_proprio') then
    create policy portal_apagar_proprio on storage.objects
      for delete to authenticated
      using (bucket_id = 'portal' and (storage.foldername(name))[2] = (select auth.uid())::text);
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 0020_referencias_brasil.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0020 — Todos os municípios e estados do Brasil
-- ---------------------------------------------------------------------
-- A tela "Consultas por cidade" tinha os 40 municípios da aba Caminhos.
-- Passa a ter os 5.571 municípios e as 27 UFs do IBGE (API de
-- localidades, consultada em out/2026), com filtro por estado, busca e
-- links que a própria equipe pode cadastrar para qualquer cidade.
--
-- Os dados dos municípios estão no fim deste arquivo (bloco gerado).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Normalização de nomes de lugar (sem acento, maiúsculas)
-- ---------------------------------------------------------------------
create or replace function public.normalizar_nome_local(p text)
returns text
language sql immutable set search_path = ''
as $$
  select nullif(btrim(regexp_replace(upper(translate(coalesce(p, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ''’`´',
    'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN    ')), '[^A-Z0-9]+', ' ', 'g')), '');
$$;

revoke all on function public.normalizar_nome_local(text) from public, anon;
grant execute on function public.normalizar_nome_local(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Estados e municípios
-- ---------------------------------------------------------------------
create table if not exists public.brasil_estados (
  uf              text primary key,
  codigo_ibge     smallint not null unique,
  nome            text not null,
  regiao          text not null,
  capital_codigo  integer,
  constraint brasil_estados_uf check (uf ~ '^[A-Z]{2}$')
);

create table if not exists public.brasil_municipios (
  codigo_ibge integer primary key,
  nome        text not null,
  uf          text not null references public.brasil_estados (uf),
  capital     boolean not null default false,
  nome_busca  text generated always as (public.normalizar_nome_local(nome)) stored
);

create index if not exists brasil_municipios_uf_idx on public.brasil_municipios (uf, nome);
create index if not exists brasil_municipios_busca_idx on public.brasil_municipios (nome_busca);
create index if not exists brasil_municipios_busca_trgm_idx
  on public.brasil_municipios using gin (nome_busca extensions.gin_trgm_ops);

alter table public.brasil_estados    enable row level security;
alter table public.brasil_municipios enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'brasil_estados' and policyname = 'brasil_estados_select') then
    create policy brasil_estados_select on public.brasil_estados
      for select to authenticated using (public.is_active());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'brasil_municipios' and policyname = 'brasil_municipios_select') then
    create policy brasil_municipios_select on public.brasil_municipios
      for select to authenticated using (public.is_active());
  end if;
end $$;

insert into public.brasil_estados (uf, codigo_ibge, nome, regiao, capital_codigo) values
  ('RO', 11, 'Rondônia', 'Norte', 1100205),
  ('AC', 12, 'Acre', 'Norte', 1200401),
  ('AM', 13, 'Amazonas', 'Norte', 1302603),
  ('RR', 14, 'Roraima', 'Norte', 1400100),
  ('PA', 15, 'Pará', 'Norte', 1501402),
  ('AP', 16, 'Amapá', 'Norte', 1600303),
  ('TO', 17, 'Tocantins', 'Norte', 1721000),
  ('MA', 21, 'Maranhão', 'Nordeste', 2111300),
  ('PI', 22, 'Piauí', 'Nordeste', 2211001),
  ('CE', 23, 'Ceará', 'Nordeste', 2304400),
  ('RN', 24, 'Rio Grande do Norte', 'Nordeste', 2408102),
  ('PB', 25, 'Paraíba', 'Nordeste', 2507507),
  ('PE', 26, 'Pernambuco', 'Nordeste', 2611606),
  ('AL', 27, 'Alagoas', 'Nordeste', 2704302),
  ('SE', 28, 'Sergipe', 'Nordeste', 2800308),
  ('BA', 29, 'Bahia', 'Nordeste', 2927408),
  ('MG', 31, 'Minas Gerais', 'Sudeste', 3106200),
  ('ES', 32, 'Espírito Santo', 'Sudeste', 3205309),
  ('RJ', 33, 'Rio de Janeiro', 'Sudeste', 3304557),
  ('SP', 35, 'São Paulo', 'Sudeste', 3550308),
  ('PR', 41, 'Paraná', 'Sul', 4106902),
  ('SC', 42, 'Santa Catarina', 'Sul', 4205407),
  ('RS', 43, 'Rio Grande do Sul', 'Sul', 4314902),
  ('MS', 50, 'Mato Grosso do Sul', 'Centro-Oeste', 5002704),
  ('MT', 51, 'Mato Grosso', 'Centro-Oeste', 5103403),
  ('GO', 52, 'Goiás', 'Centro-Oeste', 5208707),
  ('DF', 53, 'Distrito Federal', 'Centro-Oeste', 5300108)
on conflict (uf) do update
  set codigo_ibge = excluded.codigo_ibge, nome = excluded.nome,
      regiao = excluded.regiao, capital_codigo = excluded.capital_codigo;

-- ---------------------------------------------------------------------
-- 3. Links cadastrados pela equipe (nacionais, por estado, por cidade)
-- ---------------------------------------------------------------------
insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('dados.referencias.editar', 'Editar links das consultas', 'Cadastrar e corrigir os links de prefeituras, estados e órgãos.', 'dados', null, false, 43)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem;

alter table public.legalizacao_cidades_links
  add column if not exists municipio_codigo integer references public.brasil_municipios (codigo_ibge);

create table if not exists public.referencias_links (
  id               uuid primary key default gen_random_uuid(),
  escopo           text not null,
  uf               text references public.brasil_estados (uf),
  municipio_codigo integer references public.brasil_municipios (codigo_ibge) on delete cascade,
  categoria        text not null default 'Outro',
  titulo           text not null,
  url              text not null,
  observacao       text,
  ordem            integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),

  constraint referencias_links_escopo check (escopo in ('nacional', 'estado', 'municipio')),
  constraint referencias_links_alvo check (
    (escopo = 'nacional' and uf is null and municipio_codigo is null)
    or (escopo = 'estado' and uf is not null and municipio_codigo is null)
    or (escopo = 'municipio' and municipio_codigo is not null)),
  constraint referencias_links_url check (url ~* '^https?://'),
  constraint referencias_links_titulo check (length(btrim(titulo)) between 2 and 120)
);

create index if not exists referencias_links_municipio_idx on public.referencias_links (municipio_codigo);
create index if not exists referencias_links_uf_idx on public.referencias_links (uf);

create or replace trigger trg_audit_referencias_links
  after insert or update or delete on public.referencias_links
  for each row execute function public.registrar_auditoria();

alter table public.referencias_links enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'referencias_links' and policyname = 'referencias_links_select') then
    create policy referencias_links_select on public.referencias_links
      for select to authenticated using (public.is_active());
    create policy referencias_links_escrita on public.referencias_links
      for all to authenticated
      using (public.tem_permissao('dados.referencias.editar'))
      with check (public.tem_permissao('dados.referencias.editar'));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'legalizacao_cidades_links' and policyname = 'legalizacao_cidades_links_editar') then
    create policy legalizacao_cidades_links_editar on public.legalizacao_cidades_links
      for all to authenticated
      using (public.tem_permissao('dados.referencias.editar'))
      with check (public.tem_permissao('dados.referencias.editar'));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. Consulta da tela: estados (resumo) e municípios (paginado)
-- ---------------------------------------------------------------------
-- Clientes por município: a base de empresas guarda só o nome da cidade.
-- Quando o mesmo nome existe em mais de um estado, a empresa conta para o
-- de SP — onde está a carteira do escritório —, e para nenhum se não houver
-- um em SP (melhor não contar do que contar no lugar errado).
create or replace function public.empresas_por_municipio()
returns table (municipio_codigo integer, empresas bigint)
language sql stable security definer set search_path = ''
as $$
  with candidatos as (
    select m.codigo_ibge, m.uf, m.nome_busca,
           count(*) over (partition by m.nome_busca) as homonimos
    from public.brasil_municipios m
  ),
  escolhido as (
    select c.nome_busca, c.codigo_ibge
    from candidatos c
    where c.homonimos = 1 or c.uf = 'SP'
  )
  select es.codigo_ibge, count(*)
  from public.legalizacao_empresas e
  join escolhido es on es.nome_busca = public.normalizar_nome_local(e.cidade)
  where public.can_read_legalizacao()
  group by es.codigo_ibge;
$$;

revoke all on function public.empresas_por_municipio() from public, anon;
grant execute on function public.empresas_por_municipio() to authenticated;

create or replace function public.referencias_estados()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when not public.is_active() then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
      'uf', e.uf, 'nome', e.nome, 'regiao', e.regiao,
      'capital', (select m.nome from public.brasil_municipios m where m.codigo_ibge = e.capital_codigo),
      'municipios', (select count(*) from public.brasil_municipios m where m.uf = e.uf),
      'com_link', (select count(distinct x.codigo) from (
                     select l.municipio_codigo as codigo from public.legalizacao_cidades_links l
                     join public.brasil_municipios m on m.codigo_ibge = l.municipio_codigo where m.uf = e.uf
                     union
                     select r.municipio_codigo from public.referencias_links r
                     join public.brasil_municipios m on m.codigo_ibge = r.municipio_codigo where m.uf = e.uf) x),
      'empresas', coalesce((select sum(ep.empresas) from public.empresas_por_municipio() ep
                            join public.brasil_municipios m on m.codigo_ibge = ep.municipio_codigo
                            where m.uf = e.uf), 0),
      'links_estado', (select count(*) from public.referencias_links r where r.escopo = 'estado' and r.uf = e.uf)
    ) order by e.nome), '[]'::jsonb)
    from public.brasil_estados e
  ) end;
$$;

revoke all on function public.referencias_estados() from public, anon;
grant execute on function public.referencias_estados() to authenticated;

create or replace function public.referencias_municipios(
  p_uf text default null,
  p_busca text default null,
  p_filtro text default 'todos',      -- todos | com_link | com_clientes | sem_link
  p_limite integer default 60,
  p_offset integer default 0
)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with clientes as (select * from public.empresas_por_municipio()),
  base as (
    select m.*,
      coalesce(c.empresas, 0) as empresas,
      exists (select 1 from public.legalizacao_cidades_links l where l.municipio_codigo = m.codigo_ibge)
        or exists (select 1 from public.referencias_links r where r.municipio_codigo = m.codigo_ibge) as tem_link
    from public.brasil_municipios m
    left join clientes c on c.municipio_codigo = m.codigo_ibge
    where public.is_active()
      and (p_uf is null or p_uf = '' or m.uf = upper(p_uf))
      and (coalesce(btrim(p_busca), '') = ''
           or m.nome_busca like '%' || public.normalizar_nome_local(p_busca) || '%'
           or m.codigo_ibge::text = btrim(p_busca))
  ),
  filtrado as (
    select * from base
    where case p_filtro
      when 'com_link'     then tem_link
      when 'sem_link'     then not tem_link
      when 'com_clientes' then empresas > 0
      else true end
  )
  select jsonb_build_object(
    'total', (select count(*) from filtrado),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
        'codigo', f.codigo_ibge, 'nome', f.nome, 'uf', f.uf, 'capital', f.capital,
        'empresas', f.empresas, 'tem_link', f.tem_link,
        'links_planilha', (select coalesce(jsonb_agg(jsonb_build_object(
                              'id', l.id, 'mobiliario', l.url_contribuinte_mobiliario,
                              'segunda_via', l.url_contribuinte_2025, 'cfm', l.url_consulta_cfm,
                              'observacao', l.observacao)), '[]'::jsonb)
                           from public.legalizacao_cidades_links l where l.municipio_codigo = f.codigo_ibge),
        'links', (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', r.id, 'categoria', r.categoria, 'titulo', r.titulo, 'url', r.url,
                     'observacao', r.observacao) order by r.ordem, r.titulo), '[]'::jsonb)
                  from public.referencias_links r where r.municipio_codigo = f.codigo_ibge)
      ) order by f.empresas desc, f.capital desc, f.nome)
      from (select * from filtrado order by empresas desc, capital desc, nome
            limit least(greatest(coalesce(p_limite, 60), 1), 200)
            offset greatest(coalesce(p_offset, 0), 0)) f
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.referencias_municipios(text, text, text, integer, integer) from public, anon;
grant execute on function public.referencias_municipios(text, text, text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Busca global (Ctrl+K): empresas, processos, posts, pessoas, cidades
-- ---------------------------------------------------------------------
-- SECURITY INVOKER: cada bloco respeita a RLS de quem pesquisa. Quem não
-- vê a base de Legalização simplesmente não recebe empresas.
create or replace function public.busca_global(p_termo text)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_termo text := btrim(coalesce(p_termo, ''));
  v_digitos text := regexp_replace(coalesce(p_termo, ''), '\D', '', 'g');
  v_resultado jsonb := '{}'::jsonb;
begin
  if length(v_termo) < 2 then
    return v_resultado;
  end if;

  v_resultado := v_resultado || jsonb_build_object('empresas', coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.razao_social,
             'detalhe', concat_ws(' · ', e.cnpj, e.cidade, e.status)))
    from (select * from public.legalizacao_empresas e
          where e.razao_social ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(e.cnpj, '') like v_digitos || '%')
             or coalesce(e.codigo, '') = v_termo
          order by case when e.razao_social ilike v_termo || '%' then 0 else 1 end, e.razao_social
          limit 6) e), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('processos', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.empresa,
             'detalhe', concat_ws(' · ', p.tipo_servico, p.status, p.protocolo)))
    from (select * from public.legalizacao_processos p
          where p.empresa ilike '%' || v_termo || '%'
             or coalesce(p.protocolo, '') ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(p.cnpj, '') like v_digitos || '%')
          order by p.updated_at desc limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('posts', coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'titulo', left(f.texto, 120),
             'detalhe', (select a.nome from public.profiles a where a.id = f.autor_id)))
    from (select * from public.forum_posts f
          where f.busca @@ websearch_to_tsquery('portuguese', v_termo) or f.texto ilike '%' || v_termo || '%'
          order by f.created_at desc limit 5) f), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('pessoas', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.nome,
             'detalhe', concat_ws(' · ', '@' || p.apelido, p.cargo)))
    from (select * from public.profiles p
          where p.ativo and (p.nome ilike '%' || v_termo || '%' or coalesce(p.apelido, '') ilike '%' || v_termo || '%')
          order by p.nome limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('cidades', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.codigo_ibge, 'titulo', m.nome || ' / ' || m.uf,
             'detalhe', case when m.capital then 'Capital' else 'Município' end, 'uf', m.uf))
    from (select * from public.brasil_municipios m
          where m.nome_busca like public.normalizar_nome_local(v_termo) || '%'
          order by m.capital desc, length(m.nome), m.nome limit 5) m), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('agenda', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo,
             'detalhe', concat_ws(' · ', nullif(c.tipo, ''), to_char(c.data, 'DD/MM/YYYY'), c.departamento),
             'data', c.data))
    from (select * from public.calendario_eventos c
          where c.titulo ilike '%' || v_termo || '%' or coalesce(c.empresa, '') ilike '%' || v_termo || '%'
          order by c.data desc limit 5) c), '[]'::jsonb));

  return v_resultado;
end;
$$;

revoke all on function public.busca_global(text) from public, anon;
grant execute on function public.busca_global(text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Municípios do IBGE (bloco gerado — não editar à mão)
-- ---------------------------------------------------------------------
insert into public.brasil_municipios (codigo_ibge, nome, uf)
select (r ->> 0)::int, r ->> 1, e.uf
from jsonb_array_elements('[[1100015,"Alta Floresta D''Oeste"],[1100023,"Ariquemes"],[1100031,"Cabixi"],[1100049,"Cacoal"],[1100056,"Cerejeiras"],[1100064,"Colorado do Oeste"],[1100072,"Corumbiara"],[1100080,"Costa Marques"],[1100098,"Espigão D''Oeste"],[1100106,"Guajará-Mirim"],[1100114,"Jaru"],[1100122,"Ji-Paraná"],[1100130,"Machadinho D''Oeste"],[1100148,"Nova Brasilândia D''Oeste"],[1100155,"Ouro Preto do Oeste"],[1100189,"Pimenta Bueno"],[1100205,"Porto Velho"],[1100254,"Presidente Médici"],[1100262,"Rio Crespo"],[1100288,"Rolim de Moura"],[1100296,"Santa Luzia D''Oeste"],[1100304,"Vilhena"],[1100320,"São Miguel do Guaporé"],[1100338,"Nova Mamoré"],[1100346,"Alvorada D''Oeste"],[1100379,"Alto Alegre dos Parecis"],[1100403,"Alto Paraíso"],[1100452,"Buritis"],[1100502,"Novo Horizonte do Oeste"],[1100601,"Cacaulândia"],[1100700,"Campo Novo de Rondônia"],[1100809,"Candeias do Jamari"],[1100908,"Castanheiras"],[1100924,"Chupinguaia"],[1100940,"Cujubim"],[1101005,"Governador Jorge Teixeira"],[1101104,"Itapuã do Oeste"],[1101203,"Ministro Andreazza"],[1101302,"Mirante da Serra"],[1101401,"Monte Negro"],[1101435,"Nova União"],[1101450,"Parecis"],[1101468,"Pimenteiras do Oeste"],[1101476,"Primavera de Rondônia"],[1101484,"São Felipe D''Oeste"],[1101492,"São Francisco do Guaporé"],[1101500,"Seringueiras"],[1101559,"Teixeirópolis"],[1101609,"Theobroma"],[1101708,"Urupá"],[1101757,"Vale do Anari"],[1101807,"Vale do Paraíso"],[1200013,"Acrelândia"],[1200054,"Assis Brasil"],[1200104,"Brasiléia"],[1200138,"Bujari"],[1200179,"Capixaba"],[1200203,"Cruzeiro do Sul"],[1200252,"Epitaciolândia"],[1200302,"Feijó"],[1200328,"Jordão"],[1200336,"Mâncio Lima"],[1200344,"Manoel Urbano"],[1200351,"Marechal Thaumaturgo"],[1200385,"Plácido de Castro"],[1200393,"Porto Walter"],[1200401,"Rio Branco"],[1200427,"Rodrigues Alves"],[1200435,"Santa Rosa do Purus"],[1200450,"Senador Guiomard"],[1200500,"Sena Madureira"],[1200609,"Tarauacá"],[1200708,"Xapuri"],[1200807,"Porto Acre"],[1300029,"Alvarães"],[1300060,"Amaturá"],[1300086,"Anamã"],[1300102,"Anori"],[1300144,"Apuí"],[1300201,"Atalaia do Norte"],[1300300,"Autazes"],[1300409,"Barcelos"],[1300508,"Barreirinha"],[1300607,"Benjamin Constant"],[1300631,"Beruri"],[1300680,"Boa Vista do Ramos"],[1300706,"Boca do Acre"],[1300805,"Borba"],[1300839,"Caapiranga"],[1300904,"Canutama"],[1301001,"Carauari"],[1301100,"Careiro"],[1301159,"Careiro da Várzea"],[1301209,"Coari"],[1301308,"Codajás"],[1301407,"Eirunepé"],[1301506,"Envira"],[1301605,"Fonte Boa"],[1301654,"Guajará"],[1301704,"Humaitá"],[1301803,"Ipixuna"],[1301852,"Iranduba"],[1301902,"Itacoatiara"],[1301951,"Itamarati"],[1302009,"Itapiranga"],[1302108,"Japurá"],[1302207,"Juruá"],[1302306,"Jutaí"],[1302405,"Lábrea"],[1302504,"Manacapuru"],[1302553,"Manaquiri"],[1302603,"Manaus"],[1302702,"Manicoré"],[1302801,"Maraã"],[1302900,"Maués"],[1303007,"Nhamundá"],[1303106,"Nova Olinda do Norte"],[1303205,"Novo Airão"],[1303304,"Novo Aripuanã"],[1303403,"Parintins"],[1303502,"Pauini"],[1303536,"Presidente Figueiredo"],[1303569,"Rio Preto da Eva"],[1303601,"Santa Isabel do Rio Negro"],[1303700,"Santo Antônio do Içá"],[1303809,"São Gabriel da Cachoeira"],[1303908,"São Paulo de Olivença"],[1303957,"São Sebastião do Uatumã"],[1304005,"Silves"],[1304062,"Tabatinga"],[1304104,"Tapauá"],[1304203,"Tefé"],[1304237,"Tonantins"],[1304260,"Uarini"],[1304302,"Urucará"],[1304401,"Urucurituba"],[1400027,"Amajari"],[1400050,"Alto Alegre"],[1400100,"Boa Vista"],[1400159,"Bonfim"],[1400175,"Cantá"],[1400209,"Caracaraí"],[1400233,"Caroebe"],[1400282,"Iracema"],[1400308,"Mucajaí"],[1400407,"Normandia"],[1400456,"Pacaraima"],[1400472,"Rorainópolis"],[1400506,"São João da Baliza"],[1400605,"São Luiz do Anauá"],[1400704,"Uiramutã"],[1500107,"Abaetetuba"],[1500131,"Abel Figueiredo"],[1500206,"Acará"],[1500305,"Afuá"],[1500347,"Água Azul do Norte"],[1500404,"Alenquer"],[1500503,"Almeirim"],[1500602,"Altamira"],[1500701,"Anajás"],[1500800,"Ananindeua"],[1500859,"Anapu"],[1500909,"Augusto Corrêa"],[1500958,"Aurora do Pará"],[1501006,"Aveiro"],[1501105,"Bagre"],[1501204,"Baião"],[1501253,"Bannach"],[1501303,"Barcarena"],[1501402,"Belém"],[1501451,"Belterra"],[1501501,"Benevides"],[1501576,"Bom Jesus do Tocantins"],[1501600,"Bonito"],[1501709,"Bragança"],[1501725,"Brasil Novo"],[1501758,"Brejo Grande do Araguaia"],[1501782,"Breu Branco"],[1501808,"Breves"],[1501907,"Bujaru"],[1501956,"Cachoeira do Piriá"],[1502004,"Cachoeira do Arari"],[1502103,"Cametá"],[1502152,"Canaã dos Carajás"],[1502202,"Capanema"],[1502301,"Capitão Poço"],[1502400,"Castanhal"],[1502509,"Chaves"],[1502608,"Colares"],[1502707,"Conceição do Araguaia"],[1502756,"Concórdia do Pará"],[1502764,"Cumaru do Norte"],[1502772,"Curionópolis"],[1502806,"Curralinho"],[1502855,"Curuá"],[1502905,"Curuçá"],[1502939,"Dom Eliseu"],[1502954,"Eldorado do Carajás"],[1503002,"Faro"],[1503044,"Floresta do Araguaia"],[1503077,"Garrafão do Norte"],[1503093,"Goianésia do Pará"],[1503101,"Gurupá"],[1503200,"Igarapé-Açu"],[1503309,"Igarapé-Miri"],[1503408,"Inhangapi"],[1503457,"Ipixuna do Pará"],[1503507,"Irituia"],[1503606,"Itaituba"],[1503705,"Itupiranga"],[1503754,"Jacareacanga"],[1503804,"Jacundá"],[1503903,"Juruti"],[1504000,"Limoeiro do Ajuru"],[1504059,"Mãe do Rio"],[1504109,"Magalhães Barata"],[1504208,"Marabá"],[1504307,"Maracanã"],[1504406,"Marapanim"],[1504422,"Marituba"],[1504455,"Medicilândia"],[1504505,"Melgaço"],[1504604,"Mocajuba"],[1504703,"Moju"],[1504752,"Mojuí dos Campos"],[1504802,"Monte Alegre"],[1504901,"Muaná"],[1504950,"Nova Esperança do Piriá"],[1504976,"Nova Ipixuna"],[1505007,"Nova Timboteua"],[1505031,"Novo Progresso"],[1505064,"Novo Repartimento"],[1505106,"Óbidos"],[1505205,"Oeiras do Pará"],[1505304,"Oriximiná"],[1505403,"Ourém"],[1505437,"Ourilândia do Norte"],[1505486,"Pacajá"],[1505494,"Palestina do Pará"],[1505502,"Paragominas"],[1505536,"Parauapebas"],[1505551,"Pau D''Arco"],[1505601,"Peixe-Boi"],[1505635,"Piçarra"],[1505650,"Placas"],[1505700,"Ponta de Pedras"],[1505809,"Portel"],[1505908,"Porto de Moz"],[1506005,"Prainha"],[1506104,"Primavera"],[1506112,"Quatipuru"],[1506138,"Redenção"],[1506161,"Rio Maria"],[1506187,"Rondon do Pará"],[1506195,"Rurópolis"],[1506203,"Salinópolis"],[1506302,"Salvaterra"],[1506351,"Santa Bárbara do Pará"],[1506401,"Santa Cruz do Arari"],[1506500,"Santa Izabel do Pará"],[1506559,"Santa Luzia do Pará"],[1506583,"Santa Maria das Barreiras"],[1506609,"Santa Maria do Pará"],[1506708,"Santana do Araguaia"],[1506807,"Santarém"],[1506906,"Santarém Novo"],[1507003,"Santo Antônio do Tauá"],[1507102,"São Caetano de Odivelas"],[1507151,"São Domingos do Araguaia"],[1507201,"São Domingos do Capim"],[1507300,"São Félix do Xingu"],[1507409,"São Francisco do Pará"],[1507458,"São Geraldo do Araguaia"],[1507466,"São João da Ponta"],[1507474,"São João de Pirabas"],[1507508,"São João do Araguaia"],[1507607,"São Miguel do Guamá"],[1507706,"São Sebastião da Boa Vista"],[1507755,"Sapucaia"],[1507805,"Senador José Porfírio"],[1507904,"Soure"],[1507953,"Tailândia"],[1507961,"Terra Alta"],[1507979,"Terra Santa"],[1508001,"Tomé-Açu"],[1508035,"Tracuateua"],[1508050,"Trairão"],[1508084,"Tucumã"],[1508100,"Tucuruí"],[1508126,"Ulianópolis"],[1508159,"Uruará"],[1508209,"Vigia"],[1508308,"Viseu"],[1508357,"Vitória do Xingu"],[1508407,"Xinguara"],[1600055,"Serra do Navio"],[1600105,"Amapá"],[1600154,"Pedra Branca do Amapari"],[1600204,"Calçoene"],[1600212,"Cutias"],[1600238,"Ferreira Gomes"],[1600253,"Itaubal"],[1600279,"Laranjal do Jari"],[1600303,"Macapá"],[1600402,"Mazagão"],[1600501,"Oiapoque"],[1600535,"Porto Grande"],[1600550,"Pracuúba"],[1600600,"Santana"],[1600709,"Tartarugalzinho"],[1600808,"Vitória do Jari"],[1700251,"Abreulândia"],[1700301,"Aguiarnópolis"],[1700350,"Aliança do Tocantins"],[1700400,"Almas"],[1700707,"Alvorada"],[1701002,"Ananás"],[1701051,"Angico"],[1701101,"Aparecida do Rio Negro"],[1701309,"Aragominas"],[1701903,"Araguacema"],[1702000,"Araguaçu"],[1702109,"Araguaína"],[1702158,"Araguanã"],[1702208,"Araguatins"],[1702307,"Arapoema"],[1702406,"Arraias"],[1702554,"Augustinópolis"],[1702703,"Aurora do Tocantins"],[1702901,"Axixá do Tocantins"],[1703008,"Babaçulândia"],[1703057,"Bandeirantes do Tocantins"],[1703073,"Barra do Ouro"],[1703107,"Barrolândia"],[1703206,"Bernardo Sayão"],[1703305,"Bom Jesus do Tocantins"],[1703602,"Brasilândia do Tocantins"],[1703701,"Brejinho de Nazaré"],[1703800,"Buriti do Tocantins"],[1703826,"Cachoeirinha"],[1703842,"Campos Lindos"],[1703867,"Cariri do Tocantins"],[1703883,"Carmolândia"],[1703891,"Carrasco Bonito"],[1703909,"Caseara"],[1704105,"Centenário"],[1704600,"Chapada de Areia"],[1705102,"Chapada da Natividade"],[1705508,"Colinas do Tocantins"],[1705557,"Combinado"],[1705607,"Conceição do Tocantins"],[1706001,"Couto Magalhães"],[1706100,"Cristalândia"],[1706258,"Crixás do Tocantins"],[1706506,"Darcinópolis"],[1707009,"Dianópolis"],[1707108,"Divinópolis do Tocantins"],[1707207,"Dois Irmãos do Tocantins"],[1707306,"Dueré"],[1707405,"Esperantina"],[1707553,"Fátima"],[1707652,"Figueirópolis"],[1707702,"Filadélfia"],[1708205,"Formoso do Araguaia"],[1708254,"Tabocão"],[1708304,"Goianorte"],[1709005,"Goiatins"],[1709302,"Guaraí"],[1709500,"Gurupi"],[1709807,"Ipueiras"],[1710508,"Itacajá"],[1710706,"Itaguatins"],[1710904,"Itapiratins"],[1711100,"Itaporã do Tocantins"],[1711506,"Jaú do Tocantins"],[1711803,"Juarina"],[1711902,"Lagoa da Confusão"],[1711951,"Lagoa do Tocantins"],[1712009,"Lajeado"],[1712157,"Lavandeira"],[1712405,"Lizarda"],[1712454,"Luzinópolis"],[1712504,"Marianópolis do Tocantins"],[1712702,"Mateiros"],[1712801,"Maurilândia do Tocantins"],[1713205,"Miracema do Tocantins"],[1713304,"Miranorte"],[1713601,"Monte do Carmo"],[1713700,"Monte Santo do Tocantins"],[1713809,"Palmeiras do Tocantins"],[1713957,"Muricilândia"],[1714203,"Natividade"],[1714302,"Nazaré"],[1714880,"Nova Olinda"],[1715002,"Nova Rosalândia"],[1715101,"Novo Acordo"],[1715150,"Novo Alegre"],[1715259,"Novo Jardim"],[1715507,"Oliveira de Fátima"],[1715705,"Palmeirante"],[1715754,"Palmeirópolis"],[1716109,"Paraíso do Tocantins"],[1716208,"Paranã"],[1716307,"Pau D''Arco"],[1716505,"Pedro Afonso"],[1716604,"Peixe"],[1716653,"Pequizeiro"],[1716703,"Colméia"],[1717008,"Pindorama do Tocantins"],[1717206,"Piraquê"],[1717503,"Pium"],[1717800,"Ponte Alta do Bom Jesus"],[1717909,"Ponte Alta do Tocantins"],[1718006,"Porto Alegre do Tocantins"],[1718204,"Porto Nacional"],[1718303,"Praia Norte"],[1718402,"Presidente Kennedy"],[1718451,"Pugmil"],[1718501,"Recursolândia"],[1718550,"Riachinho"],[1718659,"Rio da Conceição"],[1718709,"Rio dos Bois"],[1718758,"Rio Sono"],[1718808,"Sampaio"],[1718840,"Sandolândia"],[1718865,"Santa Fé do Araguaia"],[1718881,"Santa Maria do Tocantins"],[1718899,"Santa Rita do Tocantins"],[1718907,"Santa Rosa do Tocantins"],[1719004,"Santa Tereza do Tocantins"],[1720002,"Santa Terezinha do Tocantins"],[1720101,"São Bento do Tocantins"],[1720150,"São Félix do Tocantins"],[1720200,"São Miguel do Tocantins"],[1720259,"São Salvador do Tocantins"],[1720309,"São Sebastião do Tocantins"],[1720499,"São Valério"],[1720655,"Silvanópolis"],[1720804,"Sítio Novo do Tocantins"],[1720853,"Sucupira"],[1720903,"Taguatinga"],[1720937,"Taipas do Tocantins"],[1720978,"Talismã"],[1721000,"Palmas"],[1721109,"Tocantínia"],[1721208,"Tocantinópolis"],[1721257,"Tupirama"],[1721307,"Tupiratins"],[1722081,"Wanderlândia"],[1722107,"Xambioá"],[2100055,"Açailândia"],[2100105,"Afonso Cunha"],[2100154,"Água Doce do Maranhão"],[2100204,"Alcântara"],[2100303,"Aldeias Altas"],[2100402,"Altamira do Maranhão"],[2100436,"Alto Alegre do Maranhão"],[2100477,"Alto Alegre do Pindaré"],[2100501,"Alto Parnaíba"],[2100550,"Amapá do Maranhão"],[2100600,"Amarante do Maranhão"],[2100709,"Anajatuba"],[2100808,"Anapurus"],[2100832,"Apicum-Açu"],[2100873,"Araguanã"],[2100907,"Araioses"],[2100956,"Arame"],[2101004,"Arari"],[2101103,"Axixá"],[2101202,"Bacabal"],[2101251,"Bacabeira"],[2101301,"Bacuri"],[2101350,"Bacurituba"],[2101400,"Balsas"],[2101509,"Barão de Grajaú"],[2101608,"Barra do Corda"],[2101707,"Barreirinhas"],[2101731,"Belágua"],[2101772,"Bela Vista do Maranhão"],[2101806,"Benedito Leite"],[2101905,"Bequimão"],[2101939,"Bernardo do Mearim"],[2101970,"Boa Vista do Gurupi"],[2102002,"Bom Jardim"],[2102036,"Bom Jesus das Selvas"],[2102077,"Bom Lugar"],[2102101,"Brejo"],[2102150,"Brejo de Areia"],[2102200,"Buriti"],[2102309,"Buriti Bravo"],[2102325,"Buriticupu"],[2102358,"Buritirana"],[2102374,"Cachoeira Grande"],[2102408,"Cajapió"],[2102507,"Cajari"],[2102556,"Campestre do Maranhão"],[2102606,"Cândido Mendes"],[2102705,"Cantanhede"],[2102754,"Capinzal do Norte"],[2102804,"Carolina"],[2102903,"Carutapera"],[2103000,"Caxias"],[2103109,"Cedral"],[2103125,"Central do Maranhão"],[2103158,"Centro do Guilherme"],[2103174,"Centro Novo do Maranhão"],[2103208,"Chapadinha"],[2103257,"Cidelândia"],[2103307,"Codó"],[2103406,"Coelho Neto"],[2103505,"Colinas"],[2103554,"Conceição do Lago-Açu"],[2103604,"Coroatá"],[2103703,"Cururupu"],[2103752,"Davinópolis"],[2103802,"Dom Pedro"],[2103901,"Duque Bacelar"],[2104008,"Esperantinópolis"],[2104057,"Estreito"],[2104073,"Feira Nova do Maranhão"],[2104081,"Fernando Falcão"],[2104099,"Formosa da Serra Negra"],[2104107,"Fortaleza dos Nogueiras"],[2104206,"Fortuna"],[2104305,"Godofredo Viana"],[2104404,"Gonçalves Dias"],[2104503,"Governador Archer"],[2104552,"Governador Edison Lobão"],[2104602,"Governador Eugênio Barros"],[2104628,"Governador Luiz Rocha"],[2104651,"Governador Newton Bello"],[2104677,"Governador Nunes Freire"],[2104701,"Graça Aranha"],[2104800,"Grajaú"],[2104909,"Guimarães"],[2105005,"Humberto de Campos"],[2105104,"Icatu"],[2105153,"Igarapé do Meio"],[2105203,"Igarapé Grande"],[2105302,"Imperatriz"],[2105351,"Itaipava do Grajaú"],[2105401,"Itapecuru Mirim"],[2105427,"Itinga do Maranhão"],[2105450,"Jatobá"],[2105476,"Jenipapo dos Vieiras"],[2105500,"João Lisboa"],[2105609,"Joselândia"],[2105658,"Junco do Maranhão"],[2105708,"Lago da Pedra"],[2105807,"Lago do Junco"],[2105906,"Lago Verde"],[2105922,"Lagoa do Mato"],[2105948,"Lago dos Rodrigues"],[2105963,"Lagoa Grande do Maranhão"],[2105989,"Lajeado Novo"],[2106003,"Lima Campos"],[2106102,"Loreto"],[2106201,"Luís Domingues"],[2106300,"Magalhães de Almeida"],[2106326,"Maracaçumé"],[2106359,"Marajá do Sena"],[2106375,"Maranhãozinho"],[2106409,"Mata Roma"],[2106508,"Matinha"],[2106607,"Matões"],[2106631,"Matões do Norte"],[2106672,"Milagres do Maranhão"],[2106706,"Mirador"],[2106755,"Miranda do Norte"],[2106805,"Mirinzal"],[2106904,"Monção"],[2107001,"Montes Altos"],[2107100,"Morros"],[2107209,"Nina Rodrigues"],[2107258,"Nova Colinas"],[2107308,"Nova Iorque"],[2107357,"Nova Olinda do Maranhão"],[2107407,"Olho d''Água das Cunhãs"],[2107456,"Olinda Nova do Maranhão"],[2107506,"Paço do Lumiar"],[2107605,"Palmeirândia"],[2107704,"Paraibano"],[2107803,"Parnarama"],[2107902,"Passagem Franca"],[2108009,"Pastos Bons"],[2108058,"Paulino Neves"],[2108108,"Paulo Ramos"],[2108207,"Pedreiras"],[2108256,"Pedro do Rosário"],[2108306,"Penalva"],[2108405,"Peri Mirim"],[2108454,"Peritoró"],[2108504,"Pindaré-Mirim"],[2108603,"Pinheiro"],[2108702,"Pio XII"],[2108801,"Pirapemas"],[2108900,"Poção de Pedras"],[2109007,"Porto Franco"],[2109056,"Porto Rico do Maranhão"],[2109106,"Presidente Dutra"],[2109205,"Presidente Juscelino"],[2109239,"Presidente Médici"],[2109270,"Presidente Sarney"],[2109304,"Presidente Vargas"],[2109403,"Primeira Cruz"],[2109452,"Raposa"],[2109502,"Riachão"],[2109551,"Ribamar Fiquene"],[2109601,"Rosário"],[2109700,"Sambaíba"],[2109759,"Santa Filomena do Maranhão"],[2109809,"Santa Helena"],[2109908,"Santa Inês"],[2110005,"Santa Luzia"],[2110039,"Santa Luzia do Paruá"],[2110104,"Santa Quitéria do Maranhão"],[2110203,"Santa Rita"],[2110237,"Santana do Maranhão"],[2110278,"Santo Amaro do Maranhão"],[2110302,"Santo Antônio dos Lopes"],[2110401,"São Benedito do Rio Preto"],[2110500,"São Bento"],[2110609,"São Bernardo"],[2110658,"São Domingos do Azeitão"],[2110708,"São Domingos do Maranhão"],[2110807,"São Félix de Balsas"],[2110856,"São Francisco do Brejão"],[2110906,"São Francisco do Maranhão"],[2111003,"São João Batista"],[2111029,"São João do Carú"],[2111052,"São João do Paraíso"],[2111078,"São João do Soter"],[2111102,"São João dos Patos"],[2111201,"São José de Ribamar"],[2111250,"São José dos Basílios"],[2111300,"São Luís"],[2111409,"São Luís Gonzaga do Maranhão"],[2111508,"São Mateus do Maranhão"],[2111532,"São Pedro da Água Branca"],[2111573,"São Pedro dos Crentes"],[2111607,"São Raimundo das Mangabeiras"],[2111631,"São Raimundo do Doca Bezerra"],[2111672,"São Roberto"],[2111706,"São Vicente Ferrer"],[2111722,"Satubinha"],[2111748,"Senador Alexandre Costa"],[2111763,"Senador La Rocque"],[2111789,"Serrano do Maranhão"],[2111805,"Sítio Novo"],[2111904,"Sucupira do Norte"],[2111953,"Sucupira do Riachão"],[2112001,"Tasso Fragoso"],[2112100,"Timbiras"],[2112209,"Timon"],[2112233,"Trizidela do Vale"],[2112274,"Tufilândia"],[2112308,"Tuntum"],[2112407,"Turiaçu"],[2112456,"Turilândia"],[2112506,"Tutóia"],[2112605,"Urbano Santos"],[2112704,"Vargem Grande"],[2112803,"Viana"],[2112852,"Vila Nova dos Martírios"],[2112902,"Vitória do Mearim"],[2113009,"Vitorino Freire"],[2114007,"Zé Doca"],[2200053,"Acauã"],[2200103,"Agricolândia"],[2200202,"Água Branca"],[2200251,"Alagoinha do Piauí"],[2200277,"Alegrete do Piauí"],[2200301,"Alto Longá"],[2200400,"Altos"],[2200459,"Alvorada do Gurguéia"],[2200509,"Amarante"],[2200608,"Angical do Piauí"],[2200707,"Anísio de Abreu"],[2200806,"Antônio Almeida"],[2200905,"Aroazes"],[2200954,"Aroeiras do Itaim"],[2201002,"Arraial"],[2201051,"Assunção do Piauí"],[2201101,"Avelino Lopes"],[2201150,"Baixa Grande do Ribeiro"],[2201176,"Barra D''Alcântara"],[2201200,"Barras"],[2201309,"Barreiras do Piauí"],[2201408,"Barro Duro"],[2201507,"Batalha"],[2201556,"Bela Vista do Piauí"],[2201572,"Belém do Piauí"],[2201606,"Beneditinos"],[2201705,"Bertolínia"],[2201739,"Betânia do Piauí"],[2201770,"Boa Hora"],[2201804,"Bocaina"],[2201903,"Bom Jesus"],[2201919,"Bom Princípio do Piauí"],[2201929,"Bonfim do Piauí"],[2201945,"Boqueirão do Piauí"],[2201960,"Brasileira"],[2201988,"Brejo do Piauí"],[2202000,"Buriti dos Lopes"],[2202026,"Buriti dos Montes"],[2202059,"Cabeceiras do Piauí"],[2202075,"Cajazeiras do Piauí"],[2202083,"Cajueiro da Praia"],[2202091,"Caldeirão Grande do Piauí"],[2202109,"Campinas do Piauí"],[2202117,"Campo Alegre do Fidalgo"],[2202133,"Campo Grande do Piauí"],[2202174,"Campo Largo do Piauí"],[2202208,"Campo Maior"],[2202251,"Canavieira"],[2202307,"Canto do Buriti"],[2202406,"Capitão de Campos"],[2202455,"Capitão Gervásio Oliveira"],[2202505,"Caracol"],[2202539,"Caraúbas do Piauí"],[2202554,"Caridade do Piauí"],[2202604,"Castelo do Piauí"],[2202653,"Caxingó"],[2202703,"Cocal"],[2202711,"Cocal de Telha"],[2202729,"Cocal dos Alves"],[2202737,"Coivaras"],[2202752,"Colônia do Gurguéia"],[2202778,"Colônia do Piauí"],[2202802,"Conceição do Canindé"],[2202851,"Coronel José Dias"],[2202901,"Corrente"],[2203008,"Cristalândia do Piauí"],[2203107,"Cristino Castro"],[2203206,"Curimatá"],[2203230,"Currais"],[2203255,"Curralinhos"],[2203271,"Curral Novo do Piauí"],[2203305,"Demerval Lobão"],[2203354,"Dirceu Arcoverde"],[2203404,"Dom Expedito Lopes"],[2203420,"Domingos Mourão"],[2203453,"Dom Inocêncio"],[2203503,"Elesbão Veloso"],[2203602,"Eliseu Martins"],[2203701,"Esperantina"],[2203750,"Fartura do Piauí"],[2203800,"Flores do Piauí"],[2203859,"Floresta do Piauí"],[2203909,"Floriano"],[2204006,"Francinópolis"],[2204105,"Francisco Ayres"],[2204154,"Francisco Macedo"],[2204204,"Francisco Santos"],[2204303,"Fronteiras"],[2204352,"Geminiano"],[2204402,"Gilbués"],[2204501,"Guadalupe"],[2204550,"Guaribas"],[2204600,"Hugo Napoleão"],[2204659,"Ilha Grande"],[2204709,"Inhuma"],[2204808,"Ipiranga do Piauí"],[2204907,"Isaías Coelho"],[2205003,"Itainópolis"],[2205102,"Itaueira"],[2205151,"Jacobina do Piauí"],[2205201,"Jaicós"],[2205250,"Jardim do Mulato"],[2205276,"Jatobá do Piauí"],[2205300,"Jerumenha"],[2205359,"João Costa"],[2205409,"Joaquim Pires"],[2205458,"Joca Marques"],[2205508,"José de Freitas"],[2205516,"Juazeiro do Piauí"],[2205524,"Júlio Borges"],[2205532,"Jurema"],[2205540,"Lagoinha do Piauí"],[2205557,"Lagoa Alegre"],[2205565,"Lagoa do Barro do Piauí"],[2205573,"Lagoa de São Francisco"],[2205581,"Lagoa do Piauí"],[2205599,"Lagoa do Sítio"],[2205607,"Landri Sales"],[2205706,"Luís Correia"],[2205805,"Luzilândia"],[2205854,"Madeiro"],[2205904,"Manoel Emídio"],[2205953,"Marcolândia"],[2206001,"Marcos Parente"],[2206050,"Massapê do Piauí"],[2206100,"Matias Olímpio"],[2206209,"Miguel Alves"],[2206308,"Miguel Leão"],[2206357,"Milton Brandão"],[2206407,"Monsenhor Gil"],[2206506,"Monsenhor Hipólito"],[2206605,"Monte Alegre do Piauí"],[2206654,"Morro Cabeça no Tempo"],[2206670,"Morro do Chapéu do Piauí"],[2206696,"Murici dos Portelas"],[2206704,"Nazaré do Piauí"],[2206720,"Nazária"],[2206753,"Nossa Senhora de Nazaré"],[2206803,"Nossa Senhora dos Remédios"],[2206902,"Novo Oriente do Piauí"],[2206951,"Novo Santo Antônio"],[2207009,"Oeiras"],[2207108,"Olho D''Água do Piauí"],[2207207,"Padre Marcos"],[2207306,"Paes Landim"],[2207355,"Pajeú do Piauí"],[2207405,"Palmeira do Piauí"],[2207504,"Palmeirais"],[2207553,"Paquetá"],[2207603,"Parnaguá"],[2207702,"Parnaíba"],[2207751,"Passagem Franca do Piauí"],[2207777,"Patos do Piauí"],[2207793,"Pau D''Arco do Piauí"],[2207801,"Paulistana"],[2207850,"Pavussu"],[2207900,"Pedro II"],[2207934,"Pedro Laurentino"],[2207959,"Nova Santa Rita"],[2208007,"Picos"],[2208106,"Pimenteiras"],[2208205,"Pio IX"],[2208304,"Piracuruca"],[2208403,"Piripiri"],[2208502,"Porto"],[2208551,"Porto Alegre do Piauí"],[2208601,"Prata do Piauí"],[2208650,"Queimada Nova"],[2208700,"Redenção do Gurguéia"],[2208809,"Regeneração"],[2208858,"Riacho Frio"],[2208874,"Ribeira do Piauí"],[2208908,"Ribeiro Gonçalves"],[2209005,"Rio Grande do Piauí"],[2209104,"Santa Cruz do Piauí"],[2209153,"Santa Cruz dos Milagres"],[2209203,"Santa Filomena"],[2209302,"Santa Luz"],[2209351,"Santana do Piauí"],[2209377,"Santa Rosa do Piauí"],[2209401,"Santo Antônio de Lisboa"],[2209450,"Santo Antônio dos Milagres"],[2209500,"Santo Inácio do Piauí"],[2209559,"São Braz do Piauí"],[2209609,"São Félix do Piauí"],[2209658,"São Francisco de Assis do Piauí"],[2209708,"São Francisco do Piauí"],[2209757,"São Gonçalo do Gurguéia"],[2209807,"São Gonçalo do Piauí"],[2209856,"São João da Canabrava"],[2209872,"São João da Fronteira"],[2209906,"São João da Serra"],[2209955,"São João da Varjota"],[2209971,"São João do Arraial"],[2210003,"São João do Piauí"],[2210052,"São José do Divino"],[2210102,"São José do Peixe"],[2210201,"São José do Piauí"],[2210300,"São Julião"],[2210359,"São Lourenço do Piauí"],[2210375,"São Luis do Piauí"],[2210383,"São Miguel da Baixa Grande"],[2210391,"São Miguel do Fidalgo"],[2210409,"São Miguel do Tapuio"],[2210508,"São Pedro do Piauí"],[2210607,"São Raimundo Nonato"],[2210623,"Sebastião Barros"],[2210631,"Sebastião Leal"],[2210656,"Sigefredo Pacheco"],[2210706,"Simões"],[2210805,"Simplício Mendes"],[2210904,"Socorro do Piauí"],[2210938,"Sussuapara"],[2210953,"Tamboril do Piauí"],[2210979,"Tanque do Piauí"],[2211001,"Teresina"],[2211100,"União"],[2211209,"Uruçuí"],[2211308,"Valença do Piauí"],[2211357,"Várzea Branca"],[2211407,"Várzea Grande"],[2211506,"Vera Mendes"],[2211605,"Vila Nova do Piauí"],[2211704,"Wall Ferraz"],[2300101,"Abaiara"],[2300150,"Acarape"],[2300200,"Acaraú"],[2300309,"Acopiara"],[2300408,"Aiuaba"],[2300507,"Alcântaras"],[2300606,"Altaneira"],[2300705,"Alto Santo"],[2300754,"Amontada"],[2300804,"Antonina do Norte"],[2300903,"Apuiarés"],[2301000,"Aquiraz"],[2301109,"Aracati"],[2301208,"Aracoiaba"],[2301257,"Ararendá"],[2301307,"Araripe"],[2301406,"Aratuba"],[2301505,"Arneiroz"],[2301604,"Assaré"],[2301703,"Aurora"],[2301802,"Baixio"],[2301851,"Banabuiú"],[2301901,"Barbalha"],[2301950,"Barreira"],[2302008,"Barro"],[2302057,"Barroquinha"],[2302107,"Baturité"],[2302206,"Beberibe"],[2302305,"Bela Cruz"],[2302404,"Boa Viagem"],[2302503,"Brejo Santo"],[2302602,"Camocim"],[2302701,"Campos Sales"],[2302800,"Canindé"],[2302909,"Capistrano"],[2303006,"Caridade"],[2303105,"Cariré"],[2303204,"Caririaçu"],[2303303,"Cariús"],[2303402,"Carnaubal"],[2303501,"Cascavel"],[2303600,"Catarina"],[2303659,"Catunda"],[2303709,"Caucaia"],[2303808,"Cedro"],[2303907,"Chaval"],[2303931,"Choró"],[2303956,"Chorozinho"],[2304004,"Coreaú"],[2304103,"Crateús"],[2304202,"Crato"],[2304236,"Croatá"],[2304251,"Cruz"],[2304269,"Deputado Irapuan Pinheiro"],[2304277,"Ereré"],[2304285,"Eusébio"],[2304301,"Farias Brito"],[2304350,"Forquilha"],[2304400,"Fortaleza"],[2304459,"Fortim"],[2304509,"Frecheirinha"],[2304608,"General Sampaio"],[2304657,"Graça"],[2304707,"Granja"],[2304806,"Granjeiro"],[2304905,"Groaíras"],[2304954,"Guaiúba"],[2305001,"Guaraciaba do Norte"],[2305100,"Guaramiranga"],[2305209,"Hidrolândia"],[2305233,"Horizonte"],[2305266,"Ibaretama"],[2305308,"Ibiapina"],[2305332,"Ibicuitinga"],[2305357,"Icapuí"],[2305407,"Icó"],[2305506,"Iguatu"],[2305605,"Independência"],[2305654,"Ipaporanga"],[2305704,"Ipaumirim"],[2305803,"Ipu"],[2305902,"Ipueiras"],[2306009,"Iracema"],[2306108,"Irauçuba"],[2306207,"Itaiçaba"],[2306256,"Itaitinga"],[2306306,"Itapajé"],[2306405,"Itapipoca"],[2306504,"Itapiúna"],[2306553,"Itarema"],[2306603,"Itatira"],[2306702,"Jaguaretama"],[2306801,"Jaguaribara"],[2306900,"Jaguaribe"],[2307007,"Jaguaruana"],[2307106,"Jardim"],[2307205,"Jati"],[2307254,"Jijoca de Jericoacoara"],[2307304,"Juazeiro do Norte"],[2307403,"Jucás"],[2307502,"Lavras da Mangabeira"],[2307601,"Limoeiro do Norte"],[2307635,"Madalena"],[2307650,"Maracanaú"],[2307700,"Maranguape"],[2307809,"Marco"],[2307908,"Martinópole"],[2308005,"Massapê"],[2308104,"Mauriti"],[2308203,"Meruoca"],[2308302,"Milagres"],[2308351,"Milhã"],[2308377,"Miraíma"],[2308401,"Missão Velha"],[2308500,"Mombaça"],[2308609,"Monsenhor Tabosa"],[2308708,"Morada Nova"],[2308807,"Moraújo"],[2308906,"Morrinhos"],[2309003,"Mucambo"],[2309102,"Mulungu"],[2309201,"Nova Olinda"],[2309300,"Nova Russas"],[2309409,"Novo Oriente"],[2309458,"Ocara"],[2309508,"Orós"],[2309607,"Pacajus"],[2309706,"Pacatuba"],[2309805,"Pacoti"],[2309904,"Pacujá"],[2310001,"Palhano"],[2310100,"Palmácia"],[2310209,"Paracuru"],[2310258,"Paraipaba"],[2310308,"Parambu"],[2310407,"Paramoti"],[2310506,"Pedra Branca"],[2310605,"Penaforte"],[2310704,"Pentecoste"],[2310803,"Pereiro"],[2310852,"Pindoretama"],[2310902,"Piquet Carneiro"],[2310951,"Pires Ferreira"],[2311009,"Poranga"],[2311108,"Porteiras"],[2311207,"Potengi"],[2311231,"Potiretama"],[2311264,"Quiterianópolis"],[2311306,"Quixadá"],[2311355,"Quixelô"],[2311405,"Quixeramobim"],[2311504,"Quixeré"],[2311603,"Redenção"],[2311702,"Reriutaba"],[2311801,"Russas"],[2311900,"Saboeiro"],[2311959,"Salitre"],[2312007,"Santana do Acaraú"],[2312106,"Santana do Cariri"],[2312205,"Santa Quitéria"],[2312304,"São Benedito"],[2312403,"São Gonçalo do Amarante"],[2312502,"São João do Jaguaribe"],[2312601,"São Luís do Curu"],[2312700,"Senador Pompeu"],[2312809,"Senador Sá"],[2312908,"Sobral"],[2313005,"Solonópole"],[2313104,"Tabuleiro do Norte"],[2313203,"Tamboril"],[2313252,"Tarrafas"],[2313302,"Tauá"],[2313351,"Tejuçuoca"],[2313401,"Tianguá"],[2313500,"Trairi"],[2313559,"Tururu"],[2313609,"Ubajara"],[2313708,"Umari"],[2313757,"Umirim"],[2313807,"Uruburetama"],[2313906,"Uruoca"],[2313955,"Varjota"],[2314003,"Várzea Alegre"],[2314102,"Viçosa do Ceará"],[2400109,"Acari"],[2400208,"Assú"],[2400307,"Afonso Bezerra"],[2400406,"Água Nova"],[2400505,"Alexandria"],[2400604,"Almino Afonso"],[2400703,"Alto do Rodrigues"],[2400802,"Angicos"],[2400901,"Antônio Martins"],[2401008,"Apodi"],[2401107,"Areia Branca"],[2401206,"Arez"],[2401305,"Campo Grande"],[2401404,"Baía Formosa"],[2401453,"Baraúna"],[2401503,"Barcelona"],[2401602,"Bento Fernandes"],[2401651,"Bodó"],[2401701,"Bom Jesus"],[2401800,"Brejinho"],[2401859,"Caiçara do Norte"],[2401909,"Caiçara do Rio do Vento"],[2402006,"Caicó"],[2402105,"Campo Redondo"],[2402204,"Canguaretama"],[2402303,"Caraúbas"],[2402402,"Carnaúba dos Dantas"],[2402501,"Carnaubais"],[2402600,"Ceará-Mirim"],[2402709,"Cerro Corá"],[2402808,"Coronel Ezequiel"],[2402907,"Coronel João Pessoa"],[2403004,"Cruzeta"],[2403103,"Currais Novos"],[2403202,"Doutor Severiano"],[2403251,"Parnamirim"],[2403301,"Encanto"],[2403400,"Equador"],[2403509,"Espírito Santo"],[2403608,"Extremoz"],[2403707,"Felipe Guerra"],[2403756,"Fernando Pedroza"],[2403806,"Florânia"],[2403905,"Francisco Dantas"],[2404002,"Frutuoso Gomes"],[2404101,"Galinhos"],[2404200,"Goianinha"],[2404309,"Governador Dix-Sept Rosado"],[2404408,"Grossos"],[2404507,"Guamaré"],[2404606,"Ielmo Marinho"],[2404705,"Ipanguaçu"],[2404804,"Ipueira"],[2404853,"Itajá"],[2404903,"Itaú"],[2405009,"Jaçanã"],[2405108,"Jandaíra"],[2405207,"Janduís"],[2405306,"Januário Cicco"],[2405405,"Japi"],[2405504,"Jardim de Angicos"],[2405603,"Jardim de Piranhas"],[2405702,"Jardim do Seridó"],[2405801,"João Câmara"],[2405900,"João Dias"],[2406007,"José da Penha"],[2406106,"Jucurutu"],[2406155,"Jundiá"],[2406205,"Lagoa d''Anta"],[2406304,"Lagoa de Pedras"],[2406403,"Lagoa de Velhos"],[2406502,"Lagoa Nova"],[2406601,"Lagoa Salgada"],[2406700,"Lajes"],[2406809,"Lajes Pintadas"],[2406908,"Lucrécia"],[2407005,"Luís Gomes"],[2407104,"Macaíba"],[2407203,"Macau"],[2407252,"Major Sales"],[2407302,"Marcelino Vieira"],[2407401,"Martins"],[2407500,"Maxaranguape"],[2407609,"Messias Targino"],[2407708,"Montanhas"],[2407807,"Monte Alegre"],[2407906,"Monte das Gameleiras"],[2408003,"Mossoró"],[2408102,"Natal"],[2408201,"Nísia Floresta"],[2408300,"Nova Cruz"],[2408409,"Olho d''Água do Borges"],[2408508,"Ouro Branco"],[2408607,"Paraná"],[2408706,"Paraú"],[2408805,"Parazinho"],[2408904,"Parelhas"],[2408953,"Rio do Fogo"],[2409100,"Passa e Fica"],[2409209,"Passagem"],[2409308,"Patu"],[2409332,"Santa Maria"],[2409407,"Pau dos Ferros"],[2409506,"Pedra Grande"],[2409605,"Pedra Preta"],[2409704,"Pedro Avelino"],[2409803,"Pedro Velho"],[2409902,"Pendências"],[2410009,"Pilões"],[2410108,"Poço Branco"],[2410207,"Portalegre"],[2410256,"Porto do Mangue"],[2410306,"Serra Caiada"],[2410405,"Pureza"],[2410504,"Rafael Fernandes"],[2410603,"Rafael Godeiro"],[2410702,"Riacho da Cruz"],[2410801,"Riacho de Santana"],[2410900,"Riachuelo"],[2411007,"Rodolfo Fernandes"],[2411056,"Tibau"],[2411106,"Ruy Barbosa"],[2411205,"Santa Cruz"],[2411403,"Santana do Matos"],[2411429,"Santana do Seridó"],[2411502,"Santo Antônio"],[2411601,"São Bento do Norte"],[2411700,"São Bento do Trairí"],[2411809,"São Fernando"],[2411908,"São Francisco do Oeste"],[2412005,"São Gonçalo do Amarante"],[2412104,"São João do Sabugi"],[2412203,"São José de Mipibu"],[2412302,"São José do Campestre"],[2412401,"São José do Seridó"],[2412500,"São Miguel"],[2412559,"São Miguel do Gostoso"],[2412609,"São Paulo do Potengi"],[2412708,"São Pedro"],[2412807,"São Rafael"],[2412906,"São Tomé"],[2413003,"São Vicente"],[2413102,"Senador Elói de Souza"],[2413201,"Senador Georgino Avelino"],[2413300,"Serra de São Bento"],[2413359,"Serra do Mel"],[2413409,"Serra Negra do Norte"],[2413508,"Serrinha"],[2413557,"Serrinha dos Pintos"],[2413607,"Severiano Melo"],[2413706,"Sítio Novo"],[2413805,"Taboleiro Grande"],[2413904,"Taipu"],[2414001,"Tangará"],[2414100,"Tenente Ananias"],[2414159,"Tenente Laurentino Cruz"],[2414209,"Tibau do Sul"],[2414308,"Timbaúba dos Batistas"],[2414407,"Touros"],[2414456,"Triunfo Potiguar"],[2414506,"Umarizal"],[2414605,"Upanema"],[2414704,"Várzea"],[2414753,"Venha-Ver"],[2414803,"Vera Cruz"],[2414902,"Viçosa"],[2415008,"Vila Flor"],[2500106,"Água Branca"],[2500205,"Aguiar"],[2500304,"Alagoa Grande"],[2500403,"Alagoa Nova"],[2500502,"Alagoinha"],[2500536,"Alcantil"],[2500577,"Algodão de Jandaíra"],[2500601,"Alhandra"],[2500700,"São João do Rio do Peixe"],[2500734,"Amparo"],[2500775,"Aparecida"],[2500809,"Araçagi"],[2500908,"Arara"],[2501005,"Araruna"],[2501104,"Areia"],[2501153,"Areia de Baraúnas"],[2501203,"Areial"],[2501302,"Aroeiras"],[2501351,"Assunção"],[2501401,"Baía da Traição"],[2501500,"Bananeiras"],[2501534,"Baraúna"],[2501575,"Barra de Santana"],[2501609,"Barra de Santa Rosa"],[2501708,"Barra de São Miguel"],[2501807,"Bayeux"],[2501906,"Belém"],[2502003,"Belém do Brejo do Cruz"],[2502052,"Bernardino Batista"],[2502102,"Boa Ventura"],[2502151,"Boa Vista"],[2502201,"Bom Jesus"],[2502300,"Bom Sucesso"],[2502409,"Bonito de Santa Fé"],[2502508,"Boqueirão"],[2502607,"Igaracy"],[2502706,"Borborema"],[2502805,"Brejo do Cruz"],[2502904,"Brejo dos Santos"],[2503001,"Caaporã"],[2503100,"Cabaceiras"],[2503209,"Cabedelo"],[2503308,"Cachoeira dos Índios"],[2503407,"Cacimba de Areia"],[2503506,"Cacimba de Dentro"],[2503555,"Cacimbas"],[2503605,"Caiçara"],[2503704,"Cajazeiras"],[2503753,"Cajazeirinhas"],[2503803,"Caldas Brandão"],[2503902,"Camalaú"],[2504009,"Campina Grande"],[2504033,"Capim"],[2504074,"Caraúbas"],[2504108,"Carrapateira"],[2504157,"Casserengue"],[2504207,"Catingueira"],[2504306,"Catolé do Rocha"],[2504355,"Caturité"],[2504405,"Conceição"],[2504504,"Condado"],[2504603,"Conde"],[2504702,"Congo"],[2504801,"Coremas"],[2504850,"Coxixola"],[2504900,"Cruz do Espírito Santo"],[2505006,"Cubati"],[2505105,"Cuité"],[2505204,"Cuitegi"],[2505238,"Cuité de Mamanguape"],[2505279,"Curral de Cima"],[2505303,"Curral Velho"],[2505352,"Damião"],[2505402,"Desterro"],[2505501,"Vista Serrana"],[2505600,"Diamante"],[2505709,"Dona Inês"],[2505808,"Duas Estradas"],[2505907,"Emas"],[2506004,"Esperança"],[2506103,"Fagundes"],[2506202,"Frei Martinho"],[2506251,"Gado Bravo"],[2506301,"Guarabira"],[2506400,"Gurinhém"],[2506509,"Gurjão"],[2506608,"Ibiara"],[2506707,"Imaculada"],[2506806,"Ingá"],[2506905,"Itabaiana"],[2507002,"Itaporanga"],[2507101,"Itapororoca"],[2507200,"Itatuba"],[2507309,"Jacaraú"],[2507408,"Jericó"],[2507507,"João Pessoa"],[2507606,"Juarez Távora"],[2507705,"Juazeirinho"],[2507804,"Junco do Seridó"],[2507903,"Juripiranga"],[2508000,"Juru"],[2508109,"Lagoa"],[2508208,"Lagoa de Dentro"],[2508307,"Lagoa Seca"],[2508406,"Lastro"],[2508505,"Livramento"],[2508554,"Logradouro"],[2508604,"Lucena"],[2508703,"Mãe d''Água"],[2508802,"Malta"],[2508901,"Mamanguape"],[2509008,"Manaíra"],[2509057,"Marcação"],[2509107,"Mari"],[2509156,"Marizópolis"],[2509206,"Massaranduba"],[2509305,"Mataraca"],[2509339,"Matinhas"],[2509370,"Mato Grosso"],[2509396,"Maturéia"],[2509404,"Mogeiro"],[2509503,"Montadas"],[2509602,"Monte Horebe"],[2509701,"Monteiro"],[2509800,"Mulungu"],[2509909,"Natuba"],[2510006,"Nazarezinho"],[2510105,"Nova Floresta"],[2510204,"Nova Olinda"],[2510303,"Nova Palmeira"],[2510402,"Olho d''Água"],[2510501,"Olivedos"],[2510600,"Ouro Velho"],[2510659,"Parari"],[2510709,"Passagem"],[2510808,"Patos"],[2510907,"Paulista"],[2511004,"Pedra Branca"],[2511103,"Pedra Lavrada"],[2511202,"Pedras de Fogo"],[2511301,"Piancó"],[2511400,"Picuí"],[2511509,"Pilar"],[2511608,"Pilões"],[2511707,"Pilõezinhos"],[2511806,"Pirpirituba"],[2511905,"Pitimbu"],[2512002,"Pocinhos"],[2512036,"Poço Dantas"],[2512077,"Poço de José de Moura"],[2512101,"Pombal"],[2512200,"Prata"],[2512309,"Princesa Isabel"],[2512408,"Puxinanã"],[2512507,"Queimadas"],[2512606,"Quixaba"],[2512705,"Remígio"],[2512721,"Pedro Régis"],[2512747,"Riachão"],[2512754,"Riachão do Bacamarte"],[2512762,"Riachão do Poço"],[2512788,"Riacho de Santo Antônio"],[2512804,"Riacho dos Cavalos"],[2512903,"Rio Tinto"],[2513000,"Salgadinho"],[2513109,"Salgado de São Félix"],[2513158,"Santa Cecília"],[2513208,"Santa Cruz"],[2513307,"Santa Helena"],[2513356,"Santa Inês"],[2513406,"Santa Luzia"],[2513505,"Santana de Mangueira"],[2513604,"Santana dos Garrotes"],[2513653,"Joca Claudino"],[2513703,"Santa Rita"],[2513802,"Santa Teresinha"],[2513851,"Santo André"],[2513901,"São Bento"],[2513927,"São Bentinho"],[2513943,"São Domingos do Cariri"],[2513968,"São Domingos"],[2513984,"São Francisco"],[2514008,"São João do Cariri"],[2514107,"São João do Tigre"],[2514206,"São José da Lagoa Tapada"],[2514305,"São José de Caiana"],[2514404,"São José de Espinharas"],[2514453,"São José dos Ramos"],[2514503,"São José de Piranhas"],[2514552,"São José de Princesa"],[2514602,"São José do Bonfim"],[2514651,"São José do Brejo do Cruz"],[2514701,"São José do Sabugi"],[2514800,"São José dos Cordeiros"],[2514909,"São Mamede"],[2515005,"São Miguel de Taipu"],[2515104,"São Sebastião de Lagoa de Roça"],[2515203,"São Sebastião do Umbuzeiro"],[2515302,"Sapé"],[2515401,"São Vicente do Seridó"],[2515500,"Serra Branca"],[2515609,"Serra da Raiz"],[2515708,"Serra Grande"],[2515807,"Serra Redonda"],[2515906,"Serraria"],[2515930,"Sertãozinho"],[2515971,"Sobrado"],[2516003,"Solânea"],[2516102,"Soledade"],[2516151,"Sossêgo"],[2516201,"Sousa"],[2516300,"Sumé"],[2516409,"Tacima"],[2516508,"Taperoá"],[2516607,"Tavares"],[2516706,"Teixeira"],[2516755,"Tenório"],[2516805,"Triunfo"],[2516904,"Uiraúna"],[2517001,"Umbuzeiro"],[2517100,"Várzea"],[2517209,"Vieirópolis"],[2517407,"Zabelê"],[2600054,"Abreu e Lima"],[2600104,"Afogados da Ingazeira"],[2600203,"Afrânio"],[2600302,"Agrestina"],[2600401,"Água Preta"],[2600500,"Águas Belas"],[2600609,"Alagoinha"],[2600708,"Aliança"],[2600807,"Altinho"],[2600906,"Amaraji"],[2601003,"Angelim"],[2601052,"Araçoiaba"],[2601102,"Araripina"],[2601201,"Arcoverde"],[2601300,"Barra de Guabiraba"],[2601409,"Barreiros"],[2601508,"Belém de Maria"],[2601607,"Belém do São Francisco"],[2601706,"Belo Jardim"],[2601805,"Betânia"],[2601904,"Bezerros"],[2602001,"Bodocó"],[2602100,"Bom Conselho"],[2602209,"Bom Jardim"],[2602308,"Bonito"],[2602407,"Brejão"],[2602506,"Brejinho"],[2602605,"Brejo da Madre de Deus"],[2602704,"Buenos Aires"],[2602803,"Buíque"],[2602902,"Cabo de Santo Agostinho"],[2603009,"Cabrobó"],[2603108,"Cachoeirinha"],[2603207,"Caetés"],[2603306,"Calçado"],[2603405,"Calumbi"],[2603454,"Camaragibe"],[2603504,"Camocim de São Félix"],[2603603,"Camutanga"],[2603702,"Canhotinho"],[2603801,"Capoeiras"],[2603900,"Carnaíba"],[2603926,"Carnaubeira da Penha"],[2604007,"Carpina"],[2604106,"Caruaru"],[2604155,"Casinhas"],[2604205,"Catende"],[2604304,"Cedro"],[2604403,"Chã de Alegria"],[2604502,"Chã Grande"],[2604601,"Condado"],[2604700,"Correntes"],[2604809,"Cortês"],[2604908,"Cumaru"],[2605004,"Cupira"],[2605103,"Custódia"],[2605152,"Dormentes"],[2605202,"Escada"],[2605301,"Exu"],[2605400,"Feira Nova"],[2605459,"Fernando de Noronha"],[2605509,"Ferreiros"],[2605608,"Flores"],[2605707,"Floresta"],[2605806,"Frei Miguelinho"],[2605905,"Gameleira"],[2606002,"Garanhuns"],[2606101,"Glória do Goitá"],[2606200,"Goiana"],[2606309,"Granito"],[2606408,"Gravatá"],[2606507,"Iati"],[2606606,"Ibimirim"],[2606705,"Ibirajuba"],[2606804,"Igarassu"],[2606903,"Iguaracy"],[2607000,"Inajá"],[2607109,"Ingazeira"],[2607208,"Ipojuca"],[2607307,"Ipubi"],[2607406,"Itacuruba"],[2607505,"Itaíba"],[2607604,"Ilha de Itamaracá"],[2607653,"Itambé"],[2607703,"Itapetim"],[2607752,"Itapissuma"],[2607802,"Itaquitinga"],[2607901,"Jaboatão dos Guararapes"],[2607950,"Jaqueira"],[2608008,"Jataúba"],[2608057,"Jatobá"],[2608107,"João Alfredo"],[2608206,"Joaquim Nabuco"],[2608255,"Jucati"],[2608305,"Jupi"],[2608404,"Jurema"],[2608453,"Lagoa do Carro"],[2608503,"Lagoa de Itaenga"],[2608602,"Lagoa do Ouro"],[2608701,"Lagoa dos Gatos"],[2608750,"Lagoa Grande"],[2608800,"Lajedo"],[2608909,"Limoeiro"],[2609006,"Macaparana"],[2609105,"Machados"],[2609154,"Manari"],[2609204,"Maraial"],[2609303,"Mirandiba"],[2609402,"Moreno"],[2609501,"Nazaré da Mata"],[2609600,"Olinda"],[2609709,"Orobó"],[2609808,"Orocó"],[2609907,"Ouricuri"],[2610004,"Palmares"],[2610103,"Palmeirina"],[2610202,"Panelas"],[2610301,"Paranatama"],[2610400,"Parnamirim"],[2610509,"Passira"],[2610608,"Paudalho"],[2610707,"Paulista"],[2610806,"Pedra"],[2610905,"Pesqueira"],[2611002,"Petrolândia"],[2611101,"Petrolina"],[2611200,"Poção"],[2611309,"Pombos"],[2611408,"Primavera"],[2611507,"Quipapá"],[2611533,"Quixaba"],[2611606,"Recife"],[2611705,"Riacho das Almas"],[2611804,"Ribeirão"],[2611903,"Rio Formoso"],[2612000,"Sairé"],[2612109,"Salgadinho"],[2612208,"Salgueiro"],[2612307,"Saloá"],[2612406,"Sanharó"],[2612455,"Santa Cruz"],[2612471,"Santa Cruz da Baixa Verde"],[2612505,"Santa Cruz do Capibaribe"],[2612554,"Santa Filomena"],[2612604,"Santa Maria da Boa Vista"],[2612703,"Santa Maria do Cambucá"],[2612802,"Santa Terezinha"],[2612901,"São Benedito do Sul"],[2613008,"São Bento do Una"],[2613107,"São Caitano"],[2613206,"São João"],[2613305,"São Joaquim do Monte"],[2613404,"São José da Coroa Grande"],[2613503,"São José do Belmonte"],[2613602,"São José do Egito"],[2613701,"São Lourenço da Mata"],[2613800,"São Vicente Férrer"],[2613909,"Serra Talhada"],[2614006,"Serrita"],[2614105,"Sertânia"],[2614204,"Sirinhaém"],[2614303,"Moreilândia"],[2614402,"Solidão"],[2614501,"Surubim"],[2614600,"Tabira"],[2614709,"Tacaimbó"],[2614808,"Tacaratu"],[2614857,"Tamandaré"],[2615003,"Taquaritinga do Norte"],[2615102,"Terezinha"],[2615201,"Terra Nova"],[2615300,"Timbaúba"],[2615409,"Toritama"],[2615508,"Tracunhaém"],[2615607,"Trindade"],[2615706,"Triunfo"],[2615805,"Tupanatinga"],[2615904,"Tuparetama"],[2616001,"Venturosa"],[2616100,"Verdejante"],[2616183,"Vertente do Lério"],[2616209,"Vertentes"],[2616308,"Vicência"],[2616407,"Vitória de Santo Antão"],[2616506,"Xexéu"],[2700102,"Água Branca"],[2700201,"Anadia"],[2700300,"Arapiraca"],[2700409,"Atalaia"],[2700508,"Barra de Santo Antônio"],[2700607,"Barra de São Miguel"],[2700706,"Batalha"],[2700805,"Belém"],[2700904,"Belo Monte"],[2701001,"Boca da Mata"],[2701100,"Branquinha"],[2701209,"Cacimbinhas"],[2701308,"Cajueiro"],[2701357,"Campestre"],[2701407,"Campo Alegre"],[2701506,"Campo Grande"],[2701605,"Canapi"],[2701704,"Capela"],[2701803,"Carneiros"],[2701902,"Chã Preta"],[2702009,"Coité do Nóia"],[2702108,"Colônia Leopoldina"],[2702207,"Coqueiro Seco"],[2702306,"Coruripe"],[2702355,"Craíbas"],[2702405,"Delmiro Gouveia"],[2702504,"Dois Riachos"],[2702553,"Estrela de Alagoas"],[2702603,"Feira Grande"],[2702702,"Feliz Deserto"],[2702801,"Flexeiras"],[2702900,"Girau do Ponciano"],[2703007,"Ibateguara"],[2703106,"Igaci"],[2703205,"Igreja Nova"],[2703304,"Inhapi"],[2703403,"Jacaré dos Homens"],[2703502,"Jacuípe"],[2703601,"Japaratinga"],[2703700,"Jaramataia"],[2703759,"Jequiá da Praia"],[2703809,"Joaquim Gomes"],[2703908,"Jundiá"],[2704005,"Junqueiro"],[2704104,"Lagoa da Canoa"],[2704203,"Limoeiro de Anadia"],[2704302,"Maceió"],[2704401,"Major Isidoro"],[2704500,"Maragogi"],[2704609,"Maravilha"],[2704708,"Marechal Deodoro"],[2704807,"Maribondo"],[2704906,"Mar Vermelho"],[2705002,"Mata Grande"],[2705101,"Matriz de Camaragibe"],[2705200,"Messias"],[2705309,"Minador do Negrão"],[2705408,"Monteirópolis"],[2705507,"Murici"],[2705606,"Novo Lino"],[2705705,"Olho d''Água das Flores"],[2705804,"Olho d''Água do Casado"],[2705903,"Olho d''Água Grande"],[2706000,"Olivença"],[2706109,"Ouro Branco"],[2706208,"Palestina"],[2706307,"Palmeira dos Índios"],[2706406,"Pão de Açúcar"],[2706422,"Pariconha"],[2706448,"Paripueira"],[2706505,"Passo de Camaragibe"],[2706604,"Paulo Jacinto"],[2706703,"Penedo"],[2706802,"Piaçabuçu"],[2706901,"Pilar"],[2707008,"Pindoba"],[2707107,"Piranhas"],[2707206,"Poço das Trincheiras"],[2707305,"Porto Calvo"],[2707404,"Porto de Pedras"],[2707503,"Porto Real do Colégio"],[2707602,"Quebrangulo"],[2707701,"Rio Largo"],[2707800,"Roteiro"],[2707909,"Santa Luzia do Norte"],[2708006,"Santana do Ipanema"],[2708105,"Santana do Mundaú"],[2708204,"São Brás"],[2708303,"São José da Laje"],[2708402,"São José da Tapera"],[2708501,"São Luís do Quitunde"],[2708600,"São Miguel dos Campos"],[2708709,"São Miguel dos Milagres"],[2708808,"São Sebastião"],[2708907,"Satuba"],[2708956,"Senador Rui Palmeira"],[2709004,"Tanque d''Arca"],[2709103,"Taquarana"],[2709152,"Teotônio Vilela"],[2709202,"Traipu"],[2709301,"União dos Palmares"],[2709400,"Viçosa"],[2800100,"Amparo do São Francisco"],[2800209,"Aquidabã"],[2800308,"Aracaju"],[2800407,"Arauá"],[2800506,"Areia Branca"],[2800605,"Barra dos Coqueiros"],[2800670,"Boquim"],[2800704,"Brejo Grande"],[2801009,"Campo do Brito"],[2801108,"Canhoba"],[2801207,"Canindé de São Francisco"],[2801306,"Capela"],[2801405,"Carira"],[2801504,"Carmópolis"],[2801603,"Cedro de São João"],[2801702,"Cristinápolis"],[2801900,"Cumbe"],[2802007,"Divina Pastora"],[2802106,"Estância"],[2802205,"Feira Nova"],[2802304,"Frei Paulo"],[2802403,"Gararu"],[2802502,"General Maynard"],[2802601,"Graccho Cardoso"],[2802700,"Ilha das Flores"],[2802809,"Indiaroba"],[2802908,"Itabaiana"],[2803005,"Itabaianinha"],[2803104,"Itabi"],[2803203,"Itaporanga d''Ajuda"],[2803302,"Japaratuba"],[2803401,"Japoatã"],[2803500,"Lagarto"],[2803609,"Laranjeiras"],[2803708,"Macambira"],[2803807,"Malhada dos Bois"],[2803906,"Malhador"],[2804003,"Maruim"],[2804102,"Moita Bonita"],[2804201,"Monte Alegre de Sergipe"],[2804300,"Muribeca"],[2804409,"Neópolis"],[2804458,"Nossa Senhora Aparecida"],[2804508,"Nossa Senhora da Glória"],[2804607,"Nossa Senhora das Dores"],[2804706,"Nossa Senhora de Lourdes"],[2804805,"Nossa Senhora do Socorro"],[2804904,"Pacatuba"],[2805000,"Pedra Mole"],[2805109,"Pedrinhas"],[2805208,"Pinhão"],[2805307,"Pirambu"],[2805406,"Poço Redondo"],[2805505,"Poço Verde"],[2805604,"Porto da Folha"],[2805703,"Propriá"],[2805802,"Riachão do Dantas"],[2805901,"Riachuelo"],[2806008,"Ribeirópolis"],[2806107,"Rosário do Catete"],[2806206,"Salgado"],[2806305,"Santa Luzia do Itanhy"],[2806404,"Santana do São Francisco"],[2806503,"Santa Rosa de Lima"],[2806602,"Santo Amaro das Brotas"],[2806701,"São Cristóvão"],[2806800,"São Domingos"],[2806909,"São Francisco"],[2807006,"São Miguel do Aleixo"],[2807105,"Simão Dias"],[2807204,"Siriri"],[2807303,"Telha"],[2807402,"Tobias Barreto"],[2807501,"Tomar do Geru"],[2807600,"Umbaúba"],[2900108,"Abaíra"],[2900207,"Abaré"],[2900306,"Acajutiba"],[2900355,"Adustina"],[2900405,"Água Fria"],[2900504,"Érico Cardoso"],[2900603,"Aiquara"],[2900702,"Alagoinhas"],[2900801,"Alcobaça"],[2900900,"Almadina"],[2901007,"Amargosa"],[2901106,"Amélia Rodrigues"],[2901155,"América Dourada"],[2901205,"Anagé"],[2901304,"Andaraí"],[2901353,"Andorinha"],[2901403,"Angical"],[2901502,"Anguera"],[2901601,"Antas"],[2901700,"Antônio Cardoso"],[2901809,"Antônio Gonçalves"],[2901908,"Aporá"],[2901957,"Apuarema"],[2902005,"Aracatu"],[2902054,"Araçás"],[2902104,"Araci"],[2902203,"Aramari"],[2902252,"Arataca"],[2902302,"Aratuípe"],[2902401,"Aurelino Leal"],[2902500,"Baianópolis"],[2902609,"Baixa Grande"],[2902658,"Banzaê"],[2902708,"Barra"],[2902807,"Barra da Estiva"],[2902906,"Barra do Choça"],[2903003,"Barra do Mendes"],[2903102,"Barra do Rocha"],[2903201,"Barreiras"],[2903235,"Barro Alto"],[2903276,"Barrocas"],[2903300,"Barro Preto"],[2903409,"Belmonte"],[2903508,"Belo Campo"],[2903607,"Biritinga"],[2903706,"Boa Nova"],[2903805,"Boa Vista do Tupim"],[2903904,"Bom Jesus da Lapa"],[2903953,"Bom Jesus da Serra"],[2904001,"Boninal"],[2904050,"Bonito"],[2904100,"Boquira"],[2904209,"Botuporã"],[2904308,"Brejões"],[2904407,"Brejolândia"],[2904506,"Brotas de Macaúbas"],[2904605,"Brumado"],[2904704,"Buerarema"],[2904753,"Buritirama"],[2904803,"Caatiba"],[2904852,"Cabaceiras do Paraguaçu"],[2904902,"Cachoeira"],[2905008,"Caculé"],[2905107,"Caém"],[2905156,"Caetanos"],[2905206,"Caetité"],[2905305,"Cafarnaum"],[2905404,"Cairu"],[2905503,"Caldeirão Grande"],[2905602,"Camacan"],[2905701,"Camaçari"],[2905800,"Camamu"],[2905909,"Campo Alegre de Lourdes"],[2906006,"Campo Formoso"],[2906105,"Canápolis"],[2906204,"Canarana"],[2906303,"Canavieiras"],[2906402,"Candeal"],[2906501,"Candeias"],[2906600,"Candiba"],[2906709,"Cândido Sales"],[2906808,"Cansanção"],[2906824,"Canudos"],[2906857,"Capela do Alto Alegre"],[2906873,"Capim Grosso"],[2906899,"Caraíbas"],[2906907,"Caravelas"],[2907004,"Cardeal da Silva"],[2907103,"Carinhanha"],[2907202,"Casa Nova"],[2907301,"Castro Alves"],[2907400,"Catolândia"],[2907509,"Catu"],[2907558,"Caturama"],[2907608,"Central"],[2907707,"Chorrochó"],[2907806,"Cícero Dantas"],[2907905,"Cipó"],[2908002,"Coaraci"],[2908101,"Cocos"],[2908200,"Conceição da Feira"],[2908309,"Conceição do Almeida"],[2908408,"Conceição do Coité"],[2908507,"Conceição do Jacuípe"],[2908606,"Conde"],[2908705,"Condeúba"],[2908804,"Contendas do Sincorá"],[2908903,"Coração de Maria"],[2909000,"Cordeiros"],[2909109,"Coribe"],[2909208,"Coronel João Sá"],[2909307,"Correntina"],[2909406,"Cotegipe"],[2909505,"Cravolândia"],[2909604,"Crisópolis"],[2909703,"Cristópolis"],[2909802,"Cruz das Almas"],[2909901,"Curaçá"],[2910008,"Dário Meira"],[2910057,"Dias d''Ávila"],[2910107,"Dom Basílio"],[2910206,"Dom Macedo Costa"],[2910305,"Elísio Medrado"],[2910404,"Encruzilhada"],[2910503,"Entre Rios"],[2910602,"Esplanada"],[2910701,"Euclides da Cunha"],[2910727,"Eunápolis"],[2910750,"Fátima"],[2910776,"Feira da Mata"],[2910800,"Feira de Santana"],[2910859,"Filadélfia"],[2910909,"Firmino Alves"],[2911006,"Floresta Azul"],[2911105,"Formosa do Rio Preto"],[2911204,"Gandu"],[2911253,"Gavião"],[2911303,"Gentio do Ouro"],[2911402,"Glória"],[2911501,"Gongogi"],[2911600,"Governador Mangabeira"],[2911659,"Guajeru"],[2911709,"Guanambi"],[2911808,"Guaratinga"],[2911857,"Heliópolis"],[2911907,"Iaçu"],[2912004,"Ibiassucê"],[2912103,"Ibicaraí"],[2912202,"Ibicoara"],[2912301,"Ibicuí"],[2912400,"Ibipeba"],[2912509,"Ibipitanga"],[2912608,"Ibiquera"],[2912707,"Ibirapitanga"],[2912806,"Ibirapuã"],[2912905,"Ibirataia"],[2913002,"Ibitiara"],[2913101,"Ibititá"],[2913200,"Ibotirama"],[2913309,"Ichu"],[2913408,"Igaporã"],[2913457,"Igrapiúna"],[2913507,"Iguaí"],[2913606,"Ilhéus"],[2913705,"Inhambupe"],[2913804,"Ipecaetá"],[2913903,"Ipiaú"],[2914000,"Ipirá"],[2914109,"Ipupiara"],[2914208,"Irajuba"],[2914307,"Iramaia"],[2914406,"Iraquara"],[2914505,"Irará"],[2914604,"Irecê"],[2914653,"Itabela"],[2914703,"Itaberaba"],[2914802,"Itabuna"],[2914901,"Itacaré"],[2915007,"Itaeté"],[2915106,"Itagi"],[2915205,"Itagibá"],[2915304,"Itagimirim"],[2915353,"Itaguaçu da Bahia"],[2915403,"Itaju do Colônia"],[2915502,"Itajuípe"],[2915601,"Itamaraju"],[2915700,"Itamari"],[2915809,"Itambé"],[2915908,"Itanagra"],[2916005,"Itanhém"],[2916104,"Itaparica"],[2916203,"Itapé"],[2916302,"Itapebi"],[2916401,"Itapetinga"],[2916500,"Itapicuru"],[2916609,"Itapitanga"],[2916708,"Itaquara"],[2916807,"Itarantim"],[2916856,"Itatim"],[2916906,"Itiruçu"],[2917003,"Itiúba"],[2917102,"Itororó"],[2917201,"Ituaçu"],[2917300,"Ituberá"],[2917334,"Iuiu"],[2917359,"Jaborandi"],[2917409,"Jacaraci"],[2917508,"Jacobina"],[2917607,"Jaguaquara"],[2917706,"Jaguarari"],[2917805,"Jaguaripe"],[2917904,"Jandaíra"],[2918001,"Jequié"],[2918100,"Jeremoabo"],[2918209,"Jiquiriçá"],[2918308,"Jitaúna"],[2918357,"João Dourado"],[2918407,"Juazeiro"],[2918456,"Jucuruçu"],[2918506,"Jussara"],[2918555,"Jussari"],[2918605,"Jussiape"],[2918704,"Lafaiete Coutinho"],[2918753,"Lagoa Real"],[2918803,"Laje"],[2918902,"Lajedão"],[2919009,"Lajedinho"],[2919058,"Lajedo do Tabocal"],[2919108,"Lamarão"],[2919157,"Lapão"],[2919207,"Lauro de Freitas"],[2919306,"Lençóis"],[2919405,"Licínio de Almeida"],[2919504,"Livramento de Nossa Senhora"],[2919553,"Luís Eduardo Magalhães"],[2919603,"Macajuba"],[2919702,"Macarani"],[2919801,"Macaúbas"],[2919900,"Macururé"],[2919926,"Madre de Deus"],[2919959,"Maetinga"],[2920007,"Maiquinique"],[2920106,"Mairi"],[2920205,"Malhada"],[2920304,"Malhada de Pedras"],[2920403,"Manoel Vitorino"],[2920452,"Mansidão"],[2920502,"Maracás"],[2920601,"Maragogipe"],[2920700,"Maraú"],[2920809,"Marcionílio Souza"],[2920908,"Mascote"],[2921005,"Mata de São João"],[2921054,"Matina"],[2921104,"Medeiros Neto"],[2921203,"Miguel Calmon"],[2921302,"Milagres"],[2921401,"Mirangaba"],[2921450,"Mirante"],[2921500,"Monte Santo"],[2921609,"Morpará"],[2921708,"Morro do Chapéu"],[2921807,"Mortugaba"],[2921906,"Mucugê"],[2922003,"Mucuri"],[2922052,"Mulungu do Morro"],[2922102,"Mundo Novo"],[2922201,"Muniz Ferreira"],[2922250,"Muquém do São Francisco"],[2922300,"Muritiba"],[2922409,"Mutuípe"],[2922508,"Nazaré"],[2922607,"Nilo Peçanha"],[2922656,"Nordestina"],[2922706,"Nova Canaã"],[2922730,"Nova Fátima"],[2922755,"Nova Ibiá"],[2922805,"Nova Itarana"],[2922854,"Nova Redenção"],[2922904,"Nova Soure"],[2923001,"Nova Viçosa"],[2923035,"Novo Horizonte"],[2923050,"Novo Triunfo"],[2923100,"Olindina"],[2923209,"Oliveira dos Brejinhos"],[2923308,"Ouriçangas"],[2923357,"Ourolândia"],[2923407,"Palmas de Monte Alto"],[2923506,"Palmeiras"],[2923605,"Paramirim"],[2923704,"Paratinga"],[2923803,"Paripiranga"],[2923902,"Pau Brasil"],[2924009,"Paulo Afonso"],[2924058,"Pé de Serra"],[2924108,"Pedrão"],[2924207,"Pedro Alexandre"],[2924306,"Piatã"],[2924405,"Pilão Arcado"],[2924504,"Pindaí"],[2924603,"Pindobaçu"],[2924652,"Pintadas"],[2924678,"Piraí do Norte"],[2924702,"Piripá"],[2924801,"Piritiba"],[2924900,"Planaltino"],[2925006,"Planalto"],[2925105,"Poções"],[2925204,"Pojuca"],[2925253,"Ponto Novo"],[2925303,"Porto Seguro"],[2925402,"Potiraguá"],[2925501,"Prado"],[2925600,"Presidente Dutra"],[2925709,"Presidente Jânio Quadros"],[2925758,"Presidente Tancredo Neves"],[2925808,"Queimadas"],[2925907,"Quijingue"],[2925931,"Quixabeira"],[2925956,"Rafael Jambeiro"],[2926004,"Remanso"],[2926103,"Retirolândia"],[2926202,"Riachão das Neves"],[2926301,"Riachão do Jacuípe"],[2926400,"Riacho de Santana"],[2926509,"Ribeira do Amparo"],[2926608,"Ribeira do Pombal"],[2926657,"Ribeirão do Largo"],[2926707,"Rio de Contas"],[2926806,"Rio do Antônio"],[2926905,"Rio do Pires"],[2927002,"Rio Real"],[2927101,"Rodelas"],[2927200,"Ruy Barbosa"],[2927309,"Salinas da Margarida"],[2927408,"Salvador"],[2927507,"Santa Bárbara"],[2927606,"Santa Brígida"],[2927705,"Santa Cruz Cabrália"],[2927804,"Santa Cruz da Vitória"],[2927903,"Santa Inês"],[2928000,"Santaluz"],[2928059,"Santa Luzia"],[2928109,"Santa Maria da Vitória"],[2928208,"Santana"],[2928307,"Santanópolis"],[2928406,"Santa Rita de Cássia"],[2928505,"Santa Terezinha"],[2928604,"Santo Amaro"],[2928703,"Santo Antônio de Jesus"],[2928802,"Santo Estêvão"],[2928901,"São Desidério"],[2928950,"São Domingos"],[2929008,"São Félix"],[2929057,"São Félix do Coribe"],[2929107,"São Felipe"],[2929206,"São Francisco do Conde"],[2929255,"São Gabriel"],[2929305,"São Gonçalo dos Campos"],[2929354,"São José da Vitória"],[2929370,"São José do Jacuípe"],[2929404,"São Miguel das Matas"],[2929503,"São Sebastião do Passé"],[2929602,"Sapeaçu"],[2929701,"Sátiro Dias"],[2929750,"Saubara"],[2929800,"Saúde"],[2929909,"Seabra"],[2930006,"Sebastião Laranjeiras"],[2930105,"Senhor do Bonfim"],[2930154,"Serra do Ramalho"],[2930204,"Sento Sé"],[2930303,"Serra Dourada"],[2930402,"Serra Preta"],[2930501,"Serrinha"],[2930600,"Serrolândia"],[2930709,"Simões Filho"],[2930758,"Sítio do Mato"],[2930766,"Sítio do Quinto"],[2930774,"Sobradinho"],[2930808,"Souto Soares"],[2930907,"Tabocas do Brejo Velho"],[2931004,"Tanhaçu"],[2931053,"Tanque Novo"],[2931103,"Tanquinho"],[2931202,"Taperoá"],[2931301,"Tapiramutá"],[2931350,"Teixeira de Freitas"],[2931400,"Teodoro Sampaio"],[2931509,"Teofilândia"],[2931608,"Teolândia"],[2931707,"Terra Nova"],[2931806,"Tremedal"],[2931905,"Tucano"],[2932002,"Uauá"],[2932101,"Ubaíra"],[2932200,"Ubaitaba"],[2932309,"Ubatã"],[2932408,"Uibaí"],[2932457,"Umburanas"],[2932507,"Una"],[2932606,"Urandi"],[2932705,"Uruçuca"],[2932804,"Utinga"],[2932903,"Valença"],[2933000,"Valente"],[2933059,"Várzea da Roça"],[2933109,"Várzea do Poço"],[2933158,"Várzea Nova"],[2933174,"Varzedo"],[2933208,"Vera Cruz"],[2933257,"Vereda"],[2933307,"Vitória da Conquista"],[2933406,"Wagner"],[2933455,"Wanderley"],[2933505,"Wenceslau Guimarães"],[2933604,"Xique-Xique"],[3100104,"Abadia dos Dourados"],[3100203,"Abaeté"],[3100302,"Abre Campo"],[3100401,"Acaiaca"],[3100500,"Açucena"],[3100609,"Água Boa"],[3100708,"Água Comprida"],[3100807,"Aguanil"],[3100906,"Águas Formosas"],[3101003,"Águas Vermelhas"],[3101102,"Aimorés"],[3101201,"Aiuruoca"],[3101300,"Alagoa"],[3101409,"Albertina"],[3101508,"Além Paraíba"],[3101607,"Alfenas"],[3101631,"Alfredo Vasconcelos"],[3101706,"Almenara"],[3101805,"Alpercata"],[3101904,"Alpinópolis"],[3102001,"Alterosa"],[3102050,"Alto Caparaó"],[3102100,"Alto Rio Doce"],[3102209,"Alvarenga"],[3102308,"Alvinópolis"],[3102407,"Alvorada de Minas"],[3102506,"Amparo do Serra"],[3102605,"Andradas"],[3102704,"Cachoeira de Pajeú"],[3102803,"Andrelândia"],[3102852,"Angelândia"],[3102902,"Antônio Carlos"],[3103009,"Antônio Dias"],[3103108,"Antônio Prado de Minas"],[3103207,"Araçaí"],[3103306,"Aracitaba"],[3103405,"Araçuaí"],[3103504,"Araguari"],[3103603,"Arantina"],[3103702,"Araponga"],[3103751,"Araporã"],[3103801,"Arapuá"],[3103900,"Araújos"],[3104007,"Araxá"],[3104106,"Arceburgo"],[3104205,"Arcos"],[3104304,"Areado"],[3104403,"Argirita"],[3104452,"Aricanduva"],[3104502,"Arinos"],[3104601,"Astolfo Dutra"],[3104700,"Ataléia"],[3104809,"Augusto de Lima"],[3104908,"Baependi"],[3105004,"Baldim"],[3105103,"Bambuí"],[3105202,"Bandeira"],[3105301,"Bandeira do Sul"],[3105400,"Barão de Cocais"],[3105509,"Barão do Monte Alto"],[3105608,"Barbacena"],[3105707,"Barra Longa"],[3105905,"Barroso"],[3106002,"Bela Vista de Minas"],[3106101,"Belmiro Braga"],[3106200,"Belo Horizonte"],[3106309,"Belo Oriente"],[3106408,"Belo Vale"],[3106507,"Berilo"],[3106606,"Bertópolis"],[3106655,"Berizal"],[3106705,"Betim"],[3106804,"Bias Fortes"],[3106903,"Bicas"],[3107000,"Biquinhas"],[3107109,"Boa Esperança"],[3107208,"Bocaina de Minas"],[3107307,"Bocaiúva"],[3107406,"Bom Despacho"],[3107505,"Bom Jardim de Minas"],[3107604,"Bom Jesus da Penha"],[3107703,"Bom Jesus do Amparo"],[3107802,"Bom Jesus do Galho"],[3107901,"Bom Repouso"],[3108008,"Bom Sucesso"],[3108107,"Bonfim"],[3108206,"Bonfinópolis de Minas"],[3108255,"Bonito de Minas"],[3108305,"Borda da Mata"],[3108404,"Botelhos"],[3108503,"Botumirim"],[3108552,"Brasilândia de Minas"],[3108602,"Brasília de Minas"],[3108701,"Brás Pires"],[3108800,"Braúnas"],[3108909,"Brazópolis"],[3109006,"Brumadinho"],[3109105,"Bueno Brandão"],[3109204,"Buenópolis"],[3109253,"Bugre"],[3109303,"Buritis"],[3109402,"Buritizeiro"],[3109451,"Cabeceira Grande"],[3109501,"Cabo Verde"],[3109600,"Cachoeira da Prata"],[3109709,"Cachoeira de Minas"],[3109808,"Cachoeira Dourada"],[3109907,"Caetanópolis"],[3110004,"Caeté"],[3110103,"Caiana"],[3110202,"Cajuri"],[3110301,"Caldas"],[3110400,"Camacho"],[3110509,"Camanducaia"],[3110608,"Cambuí"],[3110707,"Cambuquira"],[3110806,"Campanário"],[3110905,"Campanha"],[3111002,"Campestre"],[3111101,"Campina Verde"],[3111150,"Campo Azul"],[3111200,"Campo Belo"],[3111309,"Campo do Meio"],[3111408,"Campo Florido"],[3111507,"Campos Altos"],[3111606,"Campos Gerais"],[3111705,"Canaã"],[3111804,"Canápolis"],[3111903,"Cana Verde"],[3112000,"Candeias"],[3112059,"Cantagalo"],[3112109,"Caparaó"],[3112208,"Capela Nova"],[3112307,"Capelinha"],[3112406,"Capetinga"],[3112505,"Capim Branco"],[3112604,"Capinópolis"],[3112653,"Capitão Andrade"],[3112703,"Capitão Enéas"],[3112802,"Capitólio"],[3112901,"Caputira"],[3113008,"Caraí"],[3113107,"Caranaíba"],[3113206,"Carandaí"],[3113305,"Carangola"],[3113404,"Caratinga"],[3113503,"Carbonita"],[3113602,"Careaçu"],[3113701,"Carlos Chagas"],[3113800,"Carmésia"],[3113909,"Carmo da Cachoeira"],[3114006,"Carmo da Mata"],[3114105,"Carmo de Minas"],[3114204,"Carmo do Cajuru"],[3114303,"Carmo do Paranaíba"],[3114402,"Carmo do Rio Claro"],[3114501,"Carmópolis de Minas"],[3114550,"Carneirinho"],[3114600,"Carrancas"],[3114709,"Carvalhópolis"],[3114808,"Carvalhos"],[3114907,"Casa Grande"],[3115003,"Cascalho Rico"],[3115102,"Cássia"],[3115201,"Conceição da Barra de Minas"],[3115300,"Cataguases"],[3115359,"Catas Altas"],[3115409,"Catas Altas da Noruega"],[3115458,"Catuji"],[3115474,"Catuti"],[3115508,"Caxambu"],[3115607,"Cedro do Abaeté"],[3115706,"Central de Minas"],[3115805,"Centralina"],[3115904,"Chácara"],[3116001,"Chalé"],[3116100,"Chapada do Norte"],[3116159,"Chapada Gaúcha"],[3116209,"Chiador"],[3116308,"Cipotânea"],[3116407,"Claraval"],[3116506,"Claro dos Poções"],[3116605,"Cláudio"],[3116704,"Coimbra"],[3116803,"Coluna"],[3116902,"Comendador Gomes"],[3117009,"Comercinho"],[3117108,"Conceição da Aparecida"],[3117207,"Conceição das Pedras"],[3117306,"Conceição das Alagoas"],[3117405,"Conceição de Ipanema"],[3117504,"Conceição do Mato Dentro"],[3117603,"Conceição do Pará"],[3117702,"Conceição do Rio Verde"],[3117801,"Conceição dos Ouros"],[3117836,"Cônego Marinho"],[3117876,"Confins"],[3117900,"Congonhal"],[3118007,"Congonhas"],[3118106,"Congonhas do Norte"],[3118205,"Conquista"],[3118304,"Conselheiro Lafaiete"],[3118403,"Conselheiro Pena"],[3118502,"Consolação"],[3118601,"Contagem"],[3118700,"Coqueiral"],[3118809,"Coração de Jesus"],[3118908,"Cordisburgo"],[3119005,"Cordislândia"],[3119104,"Corinto"],[3119203,"Coroaci"],[3119302,"Coromandel"],[3119401,"Coronel Fabriciano"],[3119500,"Coronel Murta"],[3119609,"Coronel Pacheco"],[3119708,"Coronel Xavier Chaves"],[3119807,"Córrego Danta"],[3119906,"Córrego do Bom Jesus"],[3119955,"Córrego Fundo"],[3120003,"Córrego Novo"],[3120102,"Couto de Magalhães de Minas"],[3120151,"Crisólita"],[3120201,"Cristais"],[3120300,"Cristália"],[3120409,"Cristiano Otoni"],[3120508,"Cristina"],[3120607,"Crucilândia"],[3120706,"Cruzeiro da Fortaleza"],[3120805,"Cruzília"],[3120839,"Cuparaque"],[3120870,"Curral de Dentro"],[3120904,"Curvelo"],[3121001,"Datas"],[3121100,"Delfim Moreira"],[3121209,"Delfinópolis"],[3121258,"Delta"],[3121308,"Descoberto"],[3121407,"Desterro de Entre Rios"],[3121506,"Desterro do Melo"],[3121605,"Diamantina"],[3121704,"Diogo de Vasconcelos"],[3121803,"Dionísio"],[3121902,"Divinésia"],[3122009,"Divino"],[3122108,"Divino das Laranjeiras"],[3122207,"Divinolândia de Minas"],[3122306,"Divinópolis"],[3122355,"Divisa Alegre"],[3122405,"Divisa Nova"],[3122454,"Divisópolis"],[3122470,"Dom Bosco"],[3122504,"Dom Cavati"],[3122603,"Dom Joaquim"],[3122702,"Dom Silvério"],[3122801,"Dom Viçoso"],[3122900,"Dona Euzébia"],[3123007,"Dores de Campos"],[3123106,"Dores de Guanhães"],[3123205,"Dores do Indaiá"],[3123304,"Dores do Turvo"],[3123403,"Doresópolis"],[3123502,"Douradoquara"],[3123528,"Durandé"],[3123601,"Elói Mendes"],[3123700,"Engenheiro Caldas"],[3123809,"Engenheiro Navarro"],[3123858,"Entre Folhas"],[3123908,"Entre Rios de Minas"],[3124005,"Ervália"],[3124104,"Esmeraldas"],[3124203,"Espera Feliz"],[3124302,"Espinosa"],[3124401,"Espírito Santo do Dourado"],[3124500,"Estiva"],[3124609,"Estrela Dalva"],[3124708,"Estrela do Indaiá"],[3124807,"Estrela do Sul"],[3124906,"Eugenópolis"],[3125002,"Ewbank da Câmara"],[3125101,"Extrema"],[3125200,"Fama"],[3125309,"Faria Lemos"],[3125408,"Felício dos Santos"],[3125507,"São Gonçalo do Rio Preto"],[3125606,"Felisburgo"],[3125705,"Felixlândia"],[3125804,"Fernandes Tourinho"],[3125903,"Ferros"],[3125952,"Fervedouro"],[3126000,"Florestal"],[3126109,"Formiga"],[3126208,"Formoso"],[3126307,"Fortaleza de Minas"],[3126406,"Fortuna de Minas"],[3126505,"Francisco Badaró"],[3126604,"Francisco Dumont"],[3126703,"Francisco Sá"],[3126752,"Franciscópolis"],[3126802,"Frei Gaspar"],[3126901,"Frei Inocêncio"],[3126950,"Frei Lagonegro"],[3127008,"Fronteira"],[3127057,"Fronteira dos Vales"],[3127073,"Fruta de Leite"],[3127107,"Frutal"],[3127206,"Funilândia"],[3127305,"Galiléia"],[3127339,"Gameleiras"],[3127354,"Glaucilândia"],[3127370,"Goiabeira"],[3127388,"Goianá"],[3127404,"Gonçalves"],[3127503,"Gonzaga"],[3127602,"Gouveia"],[3127701,"Governador Valadares"],[3127800,"Grão Mogol"],[3127909,"Grupiara"],[3128006,"Guanhães"],[3128105,"Guapé"],[3128204,"Guaraciaba"],[3128253,"Guaraciama"],[3128303,"Guaranésia"],[3128402,"Guarani"],[3128501,"Guarará"],[3128600,"Guarda-Mor"],[3128709,"Guaxupé"],[3128808,"Guidoval"],[3128907,"Guimarânia"],[3129004,"Guiricema"],[3129103,"Gurinhatã"],[3129202,"Heliodora"],[3129301,"Iapu"],[3129400,"Ibertioga"],[3129509,"Ibiá"],[3129608,"Ibiaí"],[3129657,"Ibiracatu"],[3129707,"Ibiraci"],[3129806,"Ibirité"],[3129905,"Ibitiúra de Minas"],[3130002,"Ibituruna"],[3130051,"Icaraí de Minas"],[3130101,"Igarapé"],[3130200,"Igaratinga"],[3130309,"Iguatama"],[3130408,"Ijaci"],[3130507,"Ilicínea"],[3130556,"Imbé de Minas"],[3130606,"Inconfidentes"],[3130655,"Indaiabira"],[3130705,"Indianópolis"],[3130804,"Ingaí"],[3130903,"Inhapim"],[3131000,"Inhaúma"],[3131109,"Inimutaba"],[3131158,"Ipaba"],[3131208,"Ipanema"],[3131307,"Ipatinga"],[3131406,"Ipiaçu"],[3131505,"Ipuiúna"],[3131604,"Iraí de Minas"],[3131703,"Itabira"],[3131802,"Itabirinha"],[3131901,"Itabirito"],[3132008,"Itacambira"],[3132107,"Itacarambi"],[3132206,"Itaguara"],[3132305,"Itaipé"],[3132404,"Itajubá"],[3132503,"Itamarandiba"],[3132602,"Itamarati de Minas"],[3132701,"Itambacuri"],[3132800,"Itambé do Mato Dentro"],[3132909,"Itamogi"],[3133006,"Itamonte"],[3133105,"Itanhandu"],[3133204,"Itanhomi"],[3133303,"Itaobim"],[3133402,"Itapagipe"],[3133501,"Itapecerica"],[3133600,"Itapeva"],[3133709,"Itatiaiuçu"],[3133758,"Itaú de Minas"],[3133808,"Itaúna"],[3133907,"Itaverava"],[3134004,"Itinga"],[3134103,"Itueta"],[3134202,"Ituiutaba"],[3134301,"Itumirim"],[3134400,"Iturama"],[3134509,"Itutinga"],[3134608,"Jaboticatubas"],[3134707,"Jacinto"],[3134806,"Jacuí"],[3134905,"Jacutinga"],[3135001,"Jaguaraçu"],[3135050,"Jaíba"],[3135076,"Jampruca"],[3135100,"Janaúba"],[3135209,"Januária"],[3135308,"Japaraíba"],[3135357,"Japonvar"],[3135407,"Jeceaba"],[3135456,"Jenipapo de Minas"],[3135506,"Jequeri"],[3135605,"Jequitaí"],[3135704,"Jequitibá"],[3135803,"Jequitinhonha"],[3135902,"Jesuânia"],[3136009,"Joaíma"],[3136108,"Joanésia"],[3136207,"João Monlevade"],[3136306,"João Pinheiro"],[3136405,"Joaquim Felício"],[3136504,"Jordânia"],[3136520,"José Gonçalves de Minas"],[3136553,"José Raydan"],[3136579,"Josenópolis"],[3136603,"Nova União"],[3136652,"Juatuba"],[3136702,"Juiz de Fora"],[3136801,"Juramento"],[3136900,"Juruaia"],[3136959,"Juvenília"],[3137007,"Ladainha"],[3137106,"Lagamar"],[3137205,"Lagoa da Prata"],[3137304,"Lagoa dos Patos"],[3137403,"Lagoa Dourada"],[3137502,"Lagoa Formosa"],[3137536,"Lagoa Grande"],[3137601,"Lagoa Santa"],[3137700,"Lajinha"],[3137809,"Lambari"],[3137908,"Lamim"],[3138005,"Laranjal"],[3138104,"Lassance"],[3138203,"Lavras"],[3138302,"Leandro Ferreira"],[3138351,"Leme do Prado"],[3138401,"Leopoldina"],[3138500,"Liberdade"],[3138609,"Lima Duarte"],[3138625,"Limeira do Oeste"],[3138658,"Lontra"],[3138674,"Luisburgo"],[3138682,"Luislândia"],[3138708,"Luminárias"],[3138807,"Luz"],[3138906,"Machacalis"],[3139003,"Machado"],[3139102,"Madre de Deus de Minas"],[3139201,"Malacacheta"],[3139250,"Mamonas"],[3139300,"Manga"],[3139409,"Manhuaçu"],[3139508,"Manhumirim"],[3139607,"Mantena"],[3139706,"Maravilhas"],[3139805,"Mar de Espanha"],[3139904,"Maria da Fé"],[3140001,"Mariana"],[3140100,"Marilac"],[3140159,"Mário Campos"],[3140209,"Maripá de Minas"],[3140308,"Marliéria"],[3140407,"Marmelópolis"],[3140506,"Martinho Campos"],[3140530,"Martins Soares"],[3140555,"Mata Verde"],[3140605,"Materlândia"],[3140704,"Mateus Leme"],[3140803,"Matias Barbosa"],[3140852,"Matias Cardoso"],[3140902,"Matipó"],[3141009,"Mato Verde"],[3141108,"Matozinhos"],[3141207,"Matutina"],[3141306,"Medeiros"],[3141405,"Medina"],[3141504,"Mendes Pimentel"],[3141603,"Mercês"],[3141702,"Mesquita"],[3141801,"Minas Novas"],[3141900,"Minduri"],[3142007,"Mirabela"],[3142106,"Miradouro"],[3142205,"Miraí"],[3142254,"Miravânia"],[3142304,"Moeda"],[3142403,"Moema"],[3142502,"Monjolos"],[3142601,"Monsenhor Paulo"],[3142700,"Montalvânia"],[3142809,"Monte Alegre de Minas"],[3142908,"Monte Azul"],[3143005,"Monte Belo"],[3143104,"Monte Carmelo"],[3143153,"Monte Formoso"],[3143203,"Monte Santo de Minas"],[3143302,"Montes Claros"],[3143401,"Monte Sião"],[3143450,"Montezuma"],[3143500,"Morada Nova de Minas"],[3143609,"Morro da Garça"],[3143708,"Morro do Pilar"],[3143807,"Munhoz"],[3143906,"Muriaé"],[3144003,"Mutum"],[3144102,"Muzambinho"],[3144201,"Nacip Raydan"],[3144300,"Nanuque"],[3144359,"Naque"],[3144375,"Natalândia"],[3144409,"Natércia"],[3144508,"Nazareno"],[3144607,"Nepomuceno"],[3144656,"Ninheira"],[3144672,"Nova Belém"],[3144706,"Nova Era"],[3144805,"Nova Lima"],[3144904,"Nova Módica"],[3145000,"Nova Ponte"],[3145059,"Nova Porteirinha"],[3145109,"Nova Resende"],[3145208,"Nova Serrana"],[3145307,"Novo Cruzeiro"],[3145356,"Novo Oriente de Minas"],[3145372,"Novorizonte"],[3145406,"Olaria"],[3145455,"Olhos-d''Água"],[3145505,"Olímpio Noronha"],[3145604,"Oliveira"],[3145703,"Oliveira Fortes"],[3145802,"Onça de Pitangui"],[3145851,"Oratórios"],[3145877,"Orizânia"],[3145901,"Ouro Branco"],[3146008,"Ouro Fino"],[3146107,"Ouro Preto"],[3146206,"Ouro Verde de Minas"],[3146255,"Padre Carvalho"],[3146305,"Padre Paraíso"],[3146404,"Paineiras"],[3146503,"Pains"],[3146552,"Pai Pedro"],[3146602,"Paiva"],[3146701,"Palma"],[3146750,"Palmópolis"],[3146909,"Papagaios"],[3147006,"Paracatu"],[3147105,"Pará de Minas"],[3147204,"Paraguaçu"],[3147303,"Paraisópolis"],[3147402,"Paraopeba"],[3147501,"Passabém"],[3147600,"Passa Quatro"],[3147709,"Passa Tempo"],[3147808,"Passa Vinte"],[3147907,"Passos"],[3147956,"Patis"],[3148004,"Patos de Minas"],[3148103,"Patrocínio"],[3148202,"Patrocínio do Muriaé"],[3148301,"Paula Cândido"],[3148400,"Paulistas"],[3148509,"Pavão"],[3148608,"Peçanha"],[3148707,"Pedra Azul"],[3148756,"Pedra Bonita"],[3148806,"Pedra do Anta"],[3148905,"Pedra do Indaiá"],[3149002,"Pedra Dourada"],[3149101,"Pedralva"],[3149150,"Pedras de Maria da Cruz"],[3149200,"Pedrinópolis"],[3149309,"Pedro Leopoldo"],[3149408,"Pedro Teixeira"],[3149507,"Pequeri"],[3149606,"Pequi"],[3149705,"Perdigão"],[3149804,"Perdizes"],[3149903,"Perdões"],[3149952,"Periquito"],[3150000,"Pescador"],[3150109,"Piau"],[3150158,"Piedade de Caratinga"],[3150208,"Piedade de Ponte Nova"],[3150307,"Piedade do Rio Grande"],[3150406,"Piedade dos Gerais"],[3150505,"Pimenta"],[3150539,"Pingo-d''Água"],[3150570,"Pintópolis"],[3150604,"Piracema"],[3150703,"Pirajuba"],[3150802,"Piranga"],[3150901,"Piranguçu"],[3151008,"Piranguinho"],[3151107,"Pirapetinga"],[3151206,"Pirapora"],[3151305,"Piraúba"],[3151404,"Pitangui"],[3151503,"Piumhi"],[3151602,"Planura"],[3151701,"Poço Fundo"],[3151800,"Poços de Caldas"],[3151909,"Pocrane"],[3152006,"Pompéu"],[3152105,"Ponte Nova"],[3152131,"Ponto Chique"],[3152170,"Ponto dos Volantes"],[3152204,"Porteirinha"],[3152303,"Porto Firme"],[3152402,"Poté"],[3152501,"Pouso Alegre"],[3152600,"Pouso Alto"],[3152709,"Prados"],[3152808,"Prata"],[3152907,"Pratápolis"],[3153004,"Pratinha"],[3153103,"Presidente Bernardes"],[3153202,"Presidente Juscelino"],[3153301,"Presidente Kubitschek"],[3153400,"Presidente Olegário"],[3153509,"Alto Jequitibá"],[3153608,"Prudente de Morais"],[3153707,"Quartel Geral"],[3153806,"Queluzito"],[3153905,"Raposos"],[3154002,"Raul Soares"],[3154101,"Recreio"],[3154150,"Reduto"],[3154200,"Resende Costa"],[3154309,"Resplendor"],[3154408,"Ressaquinha"],[3154457,"Riachinho"],[3154507,"Riacho dos Machados"],[3154606,"Ribeirão das Neves"],[3154705,"Ribeirão Vermelho"],[3154804,"Rio Acima"],[3154903,"Rio Casca"],[3155009,"Rio Doce"],[3155108,"Rio do Prado"],[3155207,"Rio Espera"],[3155306,"Rio Manso"],[3155405,"Rio Novo"],[3155504,"Rio Paranaíba"],[3155603,"Rio Pardo de Minas"],[3155702,"Rio Piracicaba"],[3155801,"Rio Pomba"],[3155900,"Rio Preto"],[3156007,"Rio Vermelho"],[3156106,"Ritápolis"],[3156205,"Rochedo de Minas"],[3156304,"Rodeiro"],[3156403,"Romaria"],[3156452,"Rosário da Limeira"],[3156502,"Rubelita"],[3156601,"Rubim"],[3156700,"Sabará"],[3156809,"Sabinópolis"],[3156908,"Sacramento"],[3157005,"Salinas"],[3157104,"Salto da Divisa"],[3157203,"Santa Bárbara"],[3157252,"Santa Bárbara do Leste"],[3157278,"Santa Bárbara do Monte Verde"],[3157302,"Santa Bárbara do Tugúrio"],[3157336,"Santa Cruz de Minas"],[3157377,"Santa Cruz de Salinas"],[3157401,"Santa Cruz do Escalvado"],[3157500,"Santa Efigênia de Minas"],[3157609,"Santa Fé de Minas"],[3157658,"Santa Helena de Minas"],[3157708,"Santa Juliana"],[3157807,"Santa Luzia"],[3157906,"Santa Margarida"],[3158003,"Santa Maria de Itabira"],[3158102,"Santa Maria do Salto"],[3158201,"Santa Maria do Suaçuí"],[3158300,"Santana da Vargem"],[3158409,"Santana de Cataguases"],[3158508,"Santana de Pirapama"],[3158607,"Santana do Deserto"],[3158706,"Santana do Garambéu"],[3158805,"Santana do Jacaré"],[3158904,"Santana do Manhuaçu"],[3158953,"Santana do Paraíso"],[3159001,"Santana do Riacho"],[3159100,"Santana dos Montes"],[3159209,"Santa Rita de Caldas"],[3159308,"Santa Rita de Jacutinga"],[3159357,"Santa Rita de Minas"],[3159407,"Santa Rita de Ibitipoca"],[3159506,"Santa Rita do Itueto"],[3159605,"Santa Rita do Sapucaí"],[3159704,"Santa Rosa da Serra"],[3159803,"Santa Vitória"],[3159902,"Santo Antônio do Amparo"],[3160009,"Santo Antônio do Aventureiro"],[3160108,"Santo Antônio do Grama"],[3160207,"Santo Antônio do Itambé"],[3160306,"Santo Antônio do Jacinto"],[3160405,"Santo Antônio do Monte"],[3160454,"Santo Antônio do Retiro"],[3160504,"Santo Antônio do Rio Abaixo"],[3160603,"Santo Hipólito"],[3160702,"Santos Dumont"],[3160801,"São Bento Abade"],[3160900,"São Brás do Suaçuí"],[3160959,"São Domingos das Dores"],[3161007,"São Domingos do Prata"],[3161056,"São Félix de Minas"],[3161106,"São Francisco"],[3161205,"São Francisco de Paula"],[3161304,"São Francisco de Sales"],[3161403,"São Francisco do Glória"],[3161502,"São Geraldo"],[3161601,"São Geraldo da Piedade"],[3161650,"São Geraldo do Baixio"],[3161700,"São Gonçalo do Abaeté"],[3161809,"São Gonçalo do Pará"],[3161908,"São Gonçalo do Rio Abaixo"],[3162005,"São Gonçalo do Sapucaí"],[3162104,"São Gotardo"],[3162203,"São João Batista do Glória"],[3162252,"São João da Lagoa"],[3162302,"São João da Mata"],[3162401,"São João da Ponte"],[3162450,"São João das Missões"],[3162500,"São João del Rei"],[3162559,"São João do Manhuaçu"],[3162575,"São João do Manteninha"],[3162609,"São João do Oriente"],[3162658,"São João do Pacuí"],[3162708,"São João do Paraíso"],[3162807,"São João Evangelista"],[3162906,"São João Nepomuceno"],[3162922,"São Joaquim de Bicas"],[3162948,"São José da Barra"],[3162955,"São José da Lapa"],[3163003,"São José da Safira"],[3163102,"São José da Varginha"],[3163201,"São José do Alegre"],[3163300,"São José do Divino"],[3163409,"São José do Goiabal"],[3163508,"São José do Jacuri"],[3163607,"São José do Mantimento"],[3163706,"São Lourenço"],[3163805,"São Miguel do Anta"],[3163904,"São Pedro da União"],[3164001,"São Pedro dos Ferros"],[3164100,"São Pedro do Suaçuí"],[3164209,"São Romão"],[3164308,"São Roque de Minas"],[3164407,"São Sebastião da Bela Vista"],[3164431,"São Sebastião da Vargem Alegre"],[3164472,"São Sebastião do Anta"],[3164506,"São Sebastião do Maranhão"],[3164605,"São Sebastião do Oeste"],[3164704,"São Sebastião do Paraíso"],[3164803,"São Sebastião do Rio Preto"],[3164902,"São Sebastião do Rio Verde"],[3165008,"São Tiago"],[3165107,"São Tomás de Aquino"],[3165206,"São Tomé das Letras"],[3165305,"São Vicente de Minas"],[3165404,"Sapucaí-Mirim"],[3165503,"Sardoá"],[3165537,"Sarzedo"],[3165552,"Setubinha"],[3165560,"Sem-Peixe"],[3165578,"Senador Amaral"],[3165602,"Senador Cortes"],[3165701,"Senador Firmino"],[3165800,"Senador José Bento"],[3165909,"Senador Modestino Gonçalves"],[3166006,"Senhora de Oliveira"],[3166105,"Senhora do Porto"],[3166204,"Senhora dos Remédios"],[3166303,"Sericita"],[3166402,"Seritinga"],[3166501,"Serra Azul de Minas"],[3166600,"Serra da Saudade"],[3166709,"Serra dos Aimorés"],[3166808,"Serra do Salitre"],[3166907,"Serrania"],[3166956,"Serranópolis de Minas"],[3167004,"Serranos"],[3167103,"Serro"],[3167202,"Sete Lagoas"],[3167301,"Silveirânia"],[3167400,"Silvianópolis"],[3167509,"Simão Pereira"],[3167608,"Simonésia"],[3167707,"Sobrália"],[3167806,"Soledade de Minas"],[3167905,"Tabuleiro"],[3168002,"Taiobeiras"],[3168051,"Taparuba"],[3168101,"Tapira"],[3168200,"Tapiraí"],[3168309,"Taquaraçu de Minas"],[3168408,"Tarumirim"],[3168507,"Teixeiras"],[3168606,"Teófilo Otoni"],[3168705,"Timóteo"],[3168804,"Tiradentes"],[3168903,"Tiros"],[3169000,"Tocantins"],[3169059,"Tocos do Moji"],[3169109,"Toledo"],[3169208,"Tombos"],[3169307,"Três Corações"],[3169356,"Três Marias"],[3169406,"Três Pontas"],[3169505,"Tumiritinga"],[3169604,"Tupaciguara"],[3169703,"Turmalina"],[3169802,"Turvolândia"],[3169901,"Ubá"],[3170008,"Ubaí"],[3170057,"Ubaporanga"],[3170107,"Uberaba"],[3170206,"Uberlândia"],[3170305,"Umburatiba"],[3170404,"Unaí"],[3170438,"União de Minas"],[3170479,"Uruana de Minas"],[3170503,"Urucânia"],[3170529,"Urucuia"],[3170578,"Vargem Alegre"],[3170602,"Vargem Bonita"],[3170651,"Vargem Grande do Rio Pardo"],[3170701,"Varginha"],[3170750,"Varjão de Minas"],[3170800,"Várzea da Palma"],[3170909,"Varzelândia"],[3171006,"Vazante"],[3171030,"Verdelândia"],[3171071,"Veredinha"],[3171105,"Veríssimo"],[3171154,"Vermelho Novo"],[3171204,"Vespasiano"],[3171303,"Viçosa"],[3171402,"Vieiras"],[3171501,"Mathias Lobato"],[3171600,"Virgem da Lapa"],[3171709,"Virgínia"],[3171808,"Virginópolis"],[3171907,"Virgolândia"],[3172004,"Visconde do Rio Branco"],[3172103,"Volta Grande"],[3172202,"Wenceslau Braz"],[3200102,"Afonso Cláudio"],[3200136,"Águia Branca"],[3200169,"Água Doce do Norte"],[3200201,"Alegre"],[3200300,"Alfredo Chaves"],[3200359,"Alto Rio Novo"],[3200409,"Anchieta"],[3200508,"Apiacá"],[3200607,"Aracruz"],[3200706,"Atílio Vivácqua"],[3200805,"Baixo Guandu"],[3200904,"Barra de São Francisco"],[3201001,"Boa Esperança"],[3201100,"Bom Jesus do Norte"],[3201159,"Brejetuba"],[3201209,"Cachoeiro de Itapemirim"],[3201308,"Cariacica"],[3201407,"Castelo"],[3201506,"Colatina"],[3201605,"Conceição da Barra"],[3201704,"Conceição do Castelo"],[3201803,"Divino de São Lourenço"],[3201902,"Domingos Martins"],[3202009,"Dores do Rio Preto"],[3202108,"Ecoporanga"],[3202207,"Fundão"],[3202256,"Governador Lindenberg"],[3202306,"Guaçuí"],[3202405,"Guarapari"],[3202454,"Ibatiba"],[3202504,"Ibiraçu"],[3202553,"Ibitirama"],[3202603,"Iconha"],[3202652,"Irupi"],[3202702,"Itaguaçu"],[3202801,"Itapemirim"],[3202900,"Itarana"],[3203007,"Iúna"],[3203056,"Jaguaré"],[3203106,"Jerônimo Monteiro"],[3203130,"João Neiva"],[3203163,"Laranja da Terra"],[3203205,"Linhares"],[3203304,"Mantenópolis"],[3203320,"Marataízes"],[3203346,"Marechal Floriano"],[3203353,"Marilândia"],[3203403,"Mimoso do Sul"],[3203502,"Montanha"],[3203601,"Mucurici"],[3203700,"Muniz Freire"],[3203809,"Muqui"],[3203908,"Nova Venécia"],[3204005,"Pancas"],[3204054,"Pedro Canário"],[3204104,"Pinheiros"],[3204203,"Piúma"],[3204252,"Ponto Belo"],[3204302,"Presidente Kennedy"],[3204351,"Rio Bananal"],[3204401,"Rio Novo do Sul"],[3204500,"Santa Leopoldina"],[3204559,"Santa Maria de Jetibá"],[3204609,"Santa Teresa"],[3204658,"São Domingos do Norte"],[3204708,"São Gabriel da Palha"],[3204807,"São José do Calçado"],[3204906,"São Mateus"],[3204955,"São Roque do Canaã"],[3205002,"Serra"],[3205010,"Sooretama"],[3205036,"Vargem Alta"],[3205069,"Venda Nova do Imigrante"],[3205101,"Viana"],[3205150,"Vila Pavão"],[3205176,"Vila Valério"],[3205200,"Vila Velha"],[3205309,"Vitória"],[3300100,"Angra dos Reis"],[3300159,"Aperibé"],[3300209,"Araruama"],[3300225,"Areal"],[3300233,"Armação dos Búzios"],[3300258,"Arraial do Cabo"],[3300308,"Barra do Piraí"],[3300407,"Barra Mansa"],[3300456,"Belford Roxo"],[3300506,"Bom Jardim"],[3300605,"Bom Jesus do Itabapoana"],[3300704,"Cabo Frio"],[3300803,"Cachoeiras de Macacu"],[3300902,"Cambuci"],[3300936,"Carapebus"],[3300951,"Comendador Levy Gasparian"],[3301009,"Campos dos Goytacazes"],[3301108,"Cantagalo"],[3301157,"Cardoso Moreira"],[3301207,"Carmo"],[3301306,"Casimiro de Abreu"],[3301405,"Conceição de Macabu"],[3301504,"Cordeiro"],[3301603,"Duas Barras"],[3301702,"Duque de Caxias"],[3301801,"Engenheiro Paulo de Frontin"],[3301850,"Guapimirim"],[3301876,"Iguaba Grande"],[3301900,"Itaboraí"],[3302007,"Itaguaí"],[3302056,"Italva"],[3302106,"Itaocara"],[3302205,"Itaperuna"],[3302254,"Itatiaia"],[3302270,"Japeri"],[3302304,"Laje do Muriaé"],[3302403,"Macaé"],[3302452,"Macuco"],[3302502,"Magé"],[3302601,"Mangaratiba"],[3302700,"Maricá"],[3302809,"Mendes"],[3302858,"Mesquita"],[3302908,"Miguel Pereira"],[3303005,"Miracema"],[3303104,"Natividade"],[3303203,"Nilópolis"],[3303302,"Niterói"],[3303401,"Nova Friburgo"],[3303500,"Nova Iguaçu"],[3303609,"Paracambi"],[3303708,"Paraíba do Sul"],[3303807,"Paraty"],[3303856,"Paty do Alferes"],[3303906,"Petrópolis"],[3303955,"Pinheiral"],[3304003,"Piraí"],[3304102,"Porciúncula"],[3304110,"Porto Real"],[3304128,"Quatis"],[3304144,"Queimados"],[3304151,"Quissamã"],[3304201,"Resende"],[3304300,"Rio Bonito"],[3304409,"Rio Claro"],[3304508,"Rio das Flores"],[3304524,"Rio das Ostras"],[3304557,"Rio de Janeiro"],[3304607,"Santa Maria Madalena"],[3304706,"Santo Antônio de Pádua"],[3304755,"São Francisco de Itabapoana"],[3304805,"São Fidélis"],[3304904,"São Gonçalo"],[3305000,"São João da Barra"],[3305109,"São João de Meriti"],[3305133,"São José de Ubá"],[3305158,"São José do Vale do Rio Preto"],[3305208,"São Pedro da Aldeia"],[3305307,"São Sebastião do Alto"],[3305406,"Sapucaia"],[3305505,"Saquarema"],[3305554,"Seropédica"],[3305604,"Silva Jardim"],[3305703,"Sumidouro"],[3305752,"Tanguá"],[3305802,"Teresópolis"],[3305901,"Trajano de Moraes"],[3306008,"Três Rios"],[3306107,"Valença"],[3306156,"Varre-Sai"],[3306206,"Vassouras"],[3306305,"Volta Redonda"],[3500105,"Adamantina"],[3500204,"Adolfo"],[3500303,"Aguaí"],[3500402,"Águas da Prata"],[3500501,"Águas de Lindóia"],[3500550,"Águas de Santa Bárbara"],[3500600,"Águas de São Pedro"],[3500709,"Agudos"],[3500758,"Alambari"],[3500808,"Alfredo Marcondes"],[3500907,"Altair"],[3501004,"Altinópolis"],[3501103,"Alto Alegre"],[3501152,"Alumínio"],[3501202,"Álvares Florence"],[3501301,"Álvares Machado"],[3501400,"Álvaro de Carvalho"],[3501509,"Alvinlândia"],[3501608,"Americana"],[3501707,"Américo Brasiliense"],[3501806,"Américo de Campos"],[3501905,"Amparo"],[3502002,"Analândia"],[3502101,"Andradina"],[3502200,"Angatuba"],[3502309,"Anhembi"],[3502408,"Anhumas"],[3502507,"Aparecida"],[3502606,"Aparecida d''Oeste"],[3502705,"Apiaí"],[3502754,"Araçariguama"],[3502804,"Araçatuba"],[3502903,"Araçoiaba da Serra"],[3503000,"Aramina"],[3503109,"Arandu"],[3503158,"Arapeí"],[3503208,"Araraquara"],[3503307,"Araras"],[3503356,"Arco-Íris"],[3503406,"Arealva"],[3503505,"Areias"],[3503604,"Areiópolis"],[3503703,"Ariranha"],[3503802,"Artur Nogueira"],[3503901,"Arujá"],[3503950,"Aspásia"],[3504008,"Assis"],[3504107,"Atibaia"],[3504206,"Auriflama"],[3504305,"Avaí"],[3504404,"Avanhandava"],[3504503,"Avaré"],[3504602,"Bady Bassitt"],[3504701,"Balbinos"],[3504800,"Bálsamo"],[3504909,"Bananal"],[3505005,"Barão de Antonina"],[3505104,"Barbosa"],[3505203,"Bariri"],[3505302,"Barra Bonita"],[3505351,"Barra do Chapéu"],[3505401,"Barra do Turvo"],[3505500,"Barretos"],[3505609,"Barrinha"],[3505708,"Barueri"],[3505807,"Bastos"],[3505906,"Batatais"],[3506003,"Bauru"],[3506102,"Bebedouro"],[3506201,"Bento de Abreu"],[3506300,"Bernardino de Campos"],[3506359,"Bertioga"],[3506409,"Bilac"],[3506508,"Birigui"],[3506607,"Biritiba Mirim"],[3506706,"Boa Esperança do Sul"],[3506805,"Bocaina"],[3506904,"Bofete"],[3507001,"Boituva"],[3507100,"Bom Jesus dos Perdões"],[3507159,"Bom Sucesso de Itararé"],[3507209,"Borá"],[3507308,"Boracéia"],[3507407,"Borborema"],[3507456,"Borebi"],[3507506,"Botucatu"],[3507605,"Bragança Paulista"],[3507704,"Braúna"],[3507753,"Brejo Alegre"],[3507803,"Brodowski"],[3507902,"Brotas"],[3508009,"Buri"],[3508108,"Buritama"],[3508207,"Buritizal"],[3508306,"Cabrália Paulista"],[3508405,"Cabreúva"],[3508504,"Caçapava"],[3508603,"Cachoeira Paulista"],[3508702,"Caconde"],[3508801,"Cafelândia"],[3508900,"Caiabu"],[3509007,"Caieiras"],[3509106,"Caiuá"],[3509205,"Cajamar"],[3509254,"Cajati"],[3509304,"Cajobi"],[3509403,"Cajuru"],[3509452,"Campina do Monte Alegre"],[3509502,"Campinas"],[3509601,"Campo Limpo Paulista"],[3509700,"Campos do Jordão"],[3509809,"Campos Novos Paulista"],[3509908,"Cananéia"],[3509957,"Canas"],[3510005,"Cândido Mota"],[3510104,"Cândido Rodrigues"],[3510153,"Canitar"],[3510203,"Capão Bonito"],[3510302,"Capela do Alto"],[3510401,"Capivari"],[3510500,"Caraguatatuba"],[3510609,"Carapicuíba"],[3510708,"Cardoso"],[3510807,"Casa Branca"],[3510906,"Cássia dos Coqueiros"],[3511003,"Castilho"],[3511102,"Catanduva"],[3511201,"Catiguá"],[3511300,"Cedral"],[3511409,"Cerqueira César"],[3511508,"Cerquilho"],[3511607,"Cesário Lange"],[3511706,"Charqueada"],[3511904,"Clementina"],[3512001,"Colina"],[3512100,"Colômbia"],[3512209,"Conchal"],[3512308,"Conchas"],[3512407,"Cordeirópolis"],[3512506,"Coroados"],[3512605,"Coronel Macedo"],[3512704,"Corumbataí"],[3512803,"Cosmópolis"],[3512902,"Cosmorama"],[3513009,"Cotia"],[3513108,"Cravinhos"],[3513207,"Cristais Paulista"],[3513306,"Cruzália"],[3513405,"Cruzeiro"],[3513504,"Cubatão"],[3513603,"Cunha"],[3513702,"Descalvado"],[3513801,"Diadema"],[3513850,"Dirce Reis"],[3513900,"Divinolândia"],[3514007,"Dobrada"],[3514106,"Dois Córregos"],[3514205,"Dolcinópolis"],[3514304,"Dourado"],[3514403,"Dracena"],[3514502,"Duartina"],[3514601,"Dumont"],[3514700,"Echaporã"],[3514809,"Eldorado"],[3514908,"Elias Fausto"],[3514924,"Elisiário"],[3514957,"Embaúba"],[3515004,"Embu das Artes"],[3515103,"Embu-Guaçu"],[3515129,"Emilianópolis"],[3515152,"Engenheiro Coelho"],[3515186,"Espírito Santo do Pinhal"],[3515194,"Espírito Santo do Turvo"],[3515202,"Estrela d''Oeste"],[3515301,"Estrela do Norte"],[3515350,"Euclides da Cunha Paulista"],[3515400,"Fartura"],[3515509,"Fernandópolis"],[3515608,"Fernando Prestes"],[3515657,"Fernão"],[3515707,"Ferraz de Vasconcelos"],[3515806,"Flora Rica"],[3515905,"Floreal"],[3516002,"Flórida Paulista"],[3516101,"Florínea"],[3516200,"Franca"],[3516309,"Francisco Morato"],[3516408,"Franco da Rocha"],[3516507,"Gabriel Monteiro"],[3516606,"Gália"],[3516705,"Garça"],[3516804,"Gastão Vidigal"],[3516853,"Gavião Peixoto"],[3516903,"General Salgado"],[3517000,"Getulina"],[3517109,"Glicério"],[3517208,"Guaiçara"],[3517307,"Guaimbê"],[3517406,"Guaíra"],[3517505,"Guapiaçu"],[3517604,"Guapiara"],[3517703,"Guará"],[3517802,"Guaraçaí"],[3517901,"Guaraci"],[3518008,"Guarani d''Oeste"],[3518107,"Guarantã"],[3518206,"Guararapes"],[3518305,"Guararema"],[3518404,"Guaratinguetá"],[3518503,"Guareí"],[3518602,"Guariba"],[3518701,"Guarujá"],[3518800,"Guarulhos"],[3518859,"Guatapará"],[3518909,"Guzolândia"],[3519006,"Herculândia"],[3519055,"Holambra"],[3519071,"Hortolândia"],[3519105,"Iacanga"],[3519204,"Iacri"],[3519253,"Iaras"],[3519303,"Ibaté"],[3519402,"Ibirá"],[3519501,"Ibirarema"],[3519600,"Ibitinga"],[3519709,"Ibiúna"],[3519808,"Icém"],[3519907,"Iepê"],[3520004,"Igaraçu do Tietê"],[3520103,"Igarapava"],[3520202,"Igaratá"],[3520301,"Iguape"],[3520400,"Ilhabela"],[3520426,"Ilha Comprida"],[3520442,"Ilha Solteira"],[3520509,"Indaiatuba"],[3520608,"Indiana"],[3520707,"Indiaporã"],[3520806,"Inúbia Paulista"],[3520905,"Ipaussu"],[3521002,"Iperó"],[3521101,"Ipeúna"],[3521150,"Ipiguá"],[3521200,"Iporanga"],[3521309,"Ipuã"],[3521408,"Iracemápolis"],[3521507,"Irapuã"],[3521606,"Irapuru"],[3521705,"Itaberá"],[3521804,"Itaí"],[3521903,"Itajobi"],[3522000,"Itaju"],[3522109,"Itanhaém"],[3522158,"Itaoca"],[3522208,"Itapecerica da Serra"],[3522307,"Itapetininga"],[3522406,"Itapeva"],[3522505,"Itapevi"],[3522604,"Itapira"],[3522653,"Itapirapuã Paulista"],[3522703,"Itápolis"],[3522802,"Itaporanga"],[3522901,"Itapuí"],[3523008,"Itapura"],[3523107,"Itaquaquecetuba"],[3523206,"Itararé"],[3523305,"Itariri"],[3523404,"Itatiba"],[3523503,"Itatinga"],[3523602,"Itirapina"],[3523701,"Itirapuã"],[3523800,"Itobi"],[3523909,"Itu"],[3524006,"Itupeva"],[3524105,"Ituverava"],[3524204,"Jaborandi"],[3524303,"Jaboticabal"],[3524402,"Jacareí"],[3524501,"Jaci"],[3524600,"Jacupiranga"],[3524709,"Jaguariúna"],[3524808,"Jales"],[3524907,"Jambeiro"],[3525003,"Jandira"],[3525102,"Jardinópolis"],[3525201,"Jarinu"],[3525300,"Jaú"],[3525409,"Jeriquara"],[3525508,"Joanópolis"],[3525607,"João Ramalho"],[3525706,"José Bonifácio"],[3525805,"Júlio Mesquita"],[3525854,"Jumirim"],[3525904,"Jundiaí"],[3526001,"Junqueirópolis"],[3526100,"Juquiá"],[3526209,"Juquitiba"],[3526308,"Lagoinha"],[3526407,"Laranjal Paulista"],[3526506,"Lavínia"],[3526605,"Lavrinhas"],[3526704,"Leme"],[3526803,"Lençóis Paulista"],[3526902,"Limeira"],[3527009,"Lindóia"],[3527108,"Lins"],[3527207,"Lorena"],[3527256,"Lourdes"],[3527306,"Louveira"],[3527405,"Lucélia"],[3527504,"Lucianópolis"],[3527603,"Luís Antônio"],[3527702,"Luiziânia"],[3527801,"Lupércio"],[3527900,"Lutécia"],[3528007,"Macatuba"],[3528106,"Macaubal"],[3528205,"Macedônia"],[3528304,"Magda"],[3528403,"Mairinque"],[3528502,"Mairiporã"],[3528601,"Manduri"],[3528700,"Marabá Paulista"],[3528809,"Maracaí"],[3528858,"Marapoama"],[3528908,"Mariápolis"],[3529005,"Marília"],[3529104,"Marinópolis"],[3529203,"Martinópolis"],[3529302,"Matão"],[3529401,"Mauá"],[3529500,"Mendonça"],[3529609,"Meridiano"],[3529658,"Mesópolis"],[3529708,"Miguelópolis"],[3529807,"Mineiros do Tietê"],[3529906,"Miracatu"],[3530003,"Mira Estrela"],[3530102,"Mirandópolis"],[3530201,"Mirante do Paranapanema"],[3530300,"Mirassol"],[3530409,"Mirassolândia"],[3530508,"Mococa"],[3530607,"Mogi das Cruzes"],[3530706,"Mogi Guaçu"],[3530805,"Mogi Mirim"],[3530904,"Mombuca"],[3531001,"Monções"],[3531100,"Mongaguá"],[3531209,"Monte Alegre do Sul"],[3531308,"Monte Alto"],[3531407,"Monte Aprazível"],[3531506,"Monte Azul Paulista"],[3531605,"Monte Castelo"],[3531704,"Monteiro Lobato"],[3531803,"Monte Mor"],[3531902,"Morro Agudo"],[3532009,"Morungaba"],[3532058,"Motuca"],[3532108,"Murutinga do Sul"],[3532157,"Nantes"],[3532207,"Narandiba"],[3532306,"Natividade da Serra"],[3532405,"Nazaré Paulista"],[3532504,"Neves Paulista"],[3532603,"Nhandeara"],[3532702,"Nipoã"],[3532801,"Nova Aliança"],[3532827,"Nova Campina"],[3532843,"Nova Canaã Paulista"],[3532868,"Nova Castilho"],[3532900,"Nova Europa"],[3533007,"Nova Granada"],[3533106,"Nova Guataporanga"],[3533205,"Nova Independência"],[3533254,"Novais"],[3533304,"Nova Luzitânia"],[3533403,"Nova Odessa"],[3533502,"Novo Horizonte"],[3533601,"Nuporanga"],[3533700,"Ocauçu"],[3533809,"Óleo"],[3533908,"Olímpia"],[3534005,"Onda Verde"],[3534104,"Oriente"],[3534203,"Orindiúva"],[3534302,"Orlândia"],[3534401,"Osasco"],[3534500,"Oscar Bressane"],[3534609,"Osvaldo Cruz"],[3534708,"Ourinhos"],[3534757,"Ouroeste"],[3534807,"Ouro Verde"],[3534906,"Pacaembu"],[3535002,"Palestina"],[3535101,"Palmares Paulista"],[3535200,"Palmeira d''Oeste"],[3535309,"Palmital"],[3535408,"Panorama"],[3535507,"Paraguaçu Paulista"],[3535606,"Paraibuna"],[3535705,"Paraíso"],[3535804,"Paranapanema"],[3535903,"Paranapuã"],[3536000,"Parapuã"],[3536109,"Pardinho"],[3536208,"Pariquera-Açu"],[3536257,"Parisi"],[3536307,"Patrocínio Paulista"],[3536406,"Paulicéia"],[3536505,"Paulínia"],[3536570,"Paulistânia"],[3536604,"Paulo de Faria"],[3536703,"Pederneiras"],[3536802,"Pedra Bela"],[3536901,"Pedranópolis"],[3537008,"Pedregulho"],[3537107,"Pedreira"],[3537156,"Pedrinhas Paulista"],[3537206,"Pedro de Toledo"],[3537305,"Penápolis"],[3537404,"Pereira Barreto"],[3537503,"Pereiras"],[3537602,"Peruíbe"],[3537701,"Piacatu"],[3537800,"Piedade"],[3537909,"Pilar do Sul"],[3538006,"Pindamonhangaba"],[3538105,"Pindorama"],[3538204,"Pinhalzinho"],[3538303,"Piquerobi"],[3538501,"Piquete"],[3538600,"Piracaia"],[3538709,"Piracicaba"],[3538808,"Piraju"],[3538907,"Pirajuí"],[3539004,"Pirangi"],[3539103,"Pirapora do Bom Jesus"],[3539202,"Pirapozinho"],[3539301,"Pirassununga"],[3539400,"Piratininga"],[3539509,"Pitangueiras"],[3539608,"Planalto"],[3539707,"Platina"],[3539806,"Poá"],[3539905,"Poloni"],[3540002,"Pompéia"],[3540101,"Pongaí"],[3540200,"Pontal"],[3540259,"Pontalinda"],[3540309,"Pontes Gestal"],[3540408,"Populina"],[3540507,"Porangaba"],[3540606,"Porto Feliz"],[3540705,"Porto Ferreira"],[3540754,"Potim"],[3540804,"Potirendaba"],[3540853,"Pracinha"],[3540903,"Pradópolis"],[3541000,"Praia Grande"],[3541059,"Pratânia"],[3541109,"Presidente Alves"],[3541208,"Presidente Bernardes"],[3541307,"Presidente Epitácio"],[3541406,"Presidente Prudente"],[3541505,"Presidente Venceslau"],[3541604,"Promissão"],[3541653,"Quadra"],[3541703,"Quatá"],[3541802,"Queiroz"],[3541901,"Queluz"],[3542008,"Quintana"],[3542107,"Rafard"],[3542206,"Rancharia"],[3542305,"Redenção da Serra"],[3542404,"Regente Feijó"],[3542503,"Reginópolis"],[3542602,"Registro"],[3542701,"Restinga"],[3542800,"Ribeira"],[3542909,"Ribeirão Bonito"],[3543006,"Ribeirão Branco"],[3543105,"Ribeirão Corrente"],[3543204,"Ribeirão do Sul"],[3543238,"Ribeirão dos Índios"],[3543253,"Ribeirão Grande"],[3543303,"Ribeirão Pires"],[3543402,"Ribeirão Preto"],[3543501,"Riversul"],[3543600,"Rifaina"],[3543709,"Rincão"],[3543808,"Rinópolis"],[3543907,"Rio Claro"],[3544004,"Rio das Pedras"],[3544103,"Rio Grande da Serra"],[3544202,"Riolândia"],[3544251,"Rosana"],[3544301,"Roseira"],[3544400,"Rubiácea"],[3544509,"Rubinéia"],[3544608,"Sabino"],[3544707,"Sagres"],[3544806,"Sales"],[3544905,"Sales Oliveira"],[3545001,"Salesópolis"],[3545100,"Salmourão"],[3545159,"Saltinho"],[3545209,"Salto"],[3545308,"Salto de Pirapora"],[3545407,"Salto Grande"],[3545506,"Sandovalina"],[3545605,"Santa Adélia"],[3545704,"Santa Albertina"],[3545803,"Santa Bárbara d''Oeste"],[3546009,"Santa Branca"],[3546108,"Santa Clara d''Oeste"],[3546207,"Santa Cruz da Conceição"],[3546256,"Santa Cruz da Esperança"],[3546306,"Santa Cruz das Palmeiras"],[3546405,"Santa Cruz do Rio Pardo"],[3546504,"Santa Ernestina"],[3546603,"Santa Fé do Sul"],[3546702,"Santa Gertrudes"],[3546801,"Santa Isabel"],[3546900,"Santa Lúcia"],[3547007,"Santa Maria da Serra"],[3547106,"Santa Mercedes"],[3547205,"Santana da Ponte Pensa"],[3547304,"Santana de Parnaíba"],[3547403,"Santa Rita d''Oeste"],[3547502,"Santa Rita do Passa Quatro"],[3547601,"Santa Rosa de Viterbo"],[3547650,"Santa Salete"],[3547700,"Santo Anastácio"],[3547809,"Santo André"],[3547908,"Santo Antônio da Alegria"],[3548005,"Santo Antônio de Posse"],[3548054,"Santo Antônio do Aracanguá"],[3548104,"Santo Antônio do Jardim"],[3548203,"Santo Antônio do Pinhal"],[3548302,"Santo Expedito"],[3548401,"Santópolis do Aguapeí"],[3548500,"Santos"],[3548609,"São Bento do Sapucaí"],[3548708,"São Bernardo do Campo"],[3548807,"São Caetano do Sul"],[3548906,"São Carlos"],[3549003,"São Francisco"],[3549102,"São João da Boa Vista"],[3549201,"São João das Duas Pontes"],[3549250,"São João de Iracema"],[3549300,"São João do Pau d''Alho"],[3549409,"São Joaquim da Barra"],[3549508,"São José da Bela Vista"],[3549607,"São José do Barreiro"],[3549706,"São José do Rio Pardo"],[3549805,"São José do Rio Preto"],[3549904,"São José dos Campos"],[3549953,"São Lourenço da Serra"],[3550001,"São Luiz do Paraitinga"],[3550100,"São Manuel"],[3550209,"São Miguel Arcanjo"],[3550308,"São Paulo"],[3550407,"São Pedro"],[3550506,"São Pedro do Turvo"],[3550605,"São Roque"],[3550704,"São Sebastião"],[3550803,"São Sebastião da Grama"],[3550902,"São Simão"],[3551009,"São Vicente"],[3551108,"Sarapuí"],[3551207,"Sarutaiá"],[3551306,"Sebastianópolis do Sul"],[3551405,"Serra Azul"],[3551504,"Serrana"],[3551603,"Serra Negra"],[3551702,"Sertãozinho"],[3551801,"Sete Barras"],[3551900,"Severínia"],[3552007,"Silveiras"],[3552106,"Socorro"],[3552205,"Sorocaba"],[3552304,"Sud Mennucci"],[3552403,"Sumaré"],[3552502,"Suzano"],[3552551,"Suzanápolis"],[3552601,"Tabapuã"],[3552700,"Tabatinga"],[3552809,"Taboão da Serra"],[3552908,"Taciba"],[3553005,"Taguaí"],[3553104,"Taiaçu"],[3553203,"Taiúva"],[3553302,"Tambaú"],[3553401,"Tanabi"],[3553500,"Tapiraí"],[3553609,"Tapiratiba"],[3553658,"Taquaral"],[3553708,"Taquaritinga"],[3553807,"Taquarituba"],[3553856,"Taquarivaí"],[3553906,"Tarabai"],[3553955,"Tarumã"],[3554003,"Tatuí"],[3554102,"Taubaté"],[3554201,"Tejupá"],[3554300,"Teodoro Sampaio"],[3554409,"Terra Roxa"],[3554508,"Tietê"],[3554607,"Timburi"],[3554656,"Torre de Pedra"],[3554706,"Torrinha"],[3554755,"Trabiju"],[3554805,"Tremembé"],[3554904,"Três Fronteiras"],[3554953,"Tuiuti"],[3555000,"Tupã"],[3555109,"Tupi Paulista"],[3555208,"Turiúba"],[3555307,"Turmalina"],[3555356,"Ubarana"],[3555406,"Ubatuba"],[3555505,"Ubirajara"],[3555604,"Uchoa"],[3555703,"União Paulista"],[3555802,"Urânia"],[3555901,"Uru"],[3556008,"Urupês"],[3556107,"Valentim Gentil"],[3556206,"Valinhos"],[3556305,"Valparaíso"],[3556354,"Vargem"],[3556404,"Vargem Grande do Sul"],[3556453,"Vargem Grande Paulista"],[3556503,"Várzea Paulista"],[3556602,"Vera Cruz"],[3556701,"Vinhedo"],[3556800,"Viradouro"],[3556909,"Vista Alegre do Alto"],[3556958,"Vitória Brasil"],[3557006,"Votorantim"],[3557105,"Votuporanga"],[3557154,"Zacarias"],[3557204,"Chavantes"],[3557303,"Estiva Gerbi"],[4100103,"Abatiá"],[4100202,"Adrianópolis"],[4100301,"Agudos do Sul"],[4100400,"Almirante Tamandaré"],[4100459,"Altamira do Paraná"],[4100509,"Altônia"],[4100608,"Alto Paraná"],[4100707,"Alto Piquiri"],[4100806,"Alvorada do Sul"],[4100905,"Amaporã"],[4101002,"Ampére"],[4101051,"Anahy"],[4101101,"Andirá"],[4101150,"Ângulo"],[4101200,"Antonina"],[4101309,"Antônio Olinto"],[4101408,"Apucarana"],[4101507,"Arapongas"],[4101606,"Arapoti"],[4101655,"Arapuã"],[4101705,"Araruna"],[4101804,"Araucária"],[4101853,"Ariranha do Ivaí"],[4101903,"Assaí"],[4102000,"Assis Chateaubriand"],[4102109,"Astorga"],[4102208,"Atalaia"],[4102307,"Balsa Nova"],[4102406,"Bandeirantes"],[4102505,"Barbosa Ferraz"],[4102604,"Barracão"],[4102703,"Barra do Jacaré"],[4102752,"Bela Vista da Caroba"],[4102802,"Bela Vista do Paraíso"],[4102901,"Bituruna"],[4103008,"Boa Esperança"],[4103024,"Boa Esperança do Iguaçu"],[4103040,"Boa Ventura de São Roque"],[4103057,"Boa Vista da Aparecida"],[4103107,"Bocaiúva do Sul"],[4103156,"Bom Jesus do Sul"],[4103206,"Bom Sucesso"],[4103222,"Bom Sucesso do Sul"],[4103305,"Borrazópolis"],[4103354,"Braganey"],[4103370,"Brasilândia do Sul"],[4103404,"Cafeara"],[4103453,"Cafelândia"],[4103479,"Cafezal do Sul"],[4103503,"Califórnia"],[4103602,"Cambará"],[4103701,"Cambé"],[4103800,"Cambira"],[4103909,"Campina da Lagoa"],[4103958,"Campina do Simão"],[4104006,"Campina Grande do Sul"],[4104055,"Campo Bonito"],[4104105,"Campo do Tenente"],[4104204,"Campo Largo"],[4104253,"Campo Magro"],[4104303,"Campo Mourão"],[4104402,"Cândido de Abreu"],[4104428,"Candói"],[4104451,"Cantagalo"],[4104501,"Capanema"],[4104600,"Capitão Leônidas Marques"],[4104659,"Carambeí"],[4104709,"Carlópolis"],[4104808,"Cascavel"],[4104907,"Castro"],[4105003,"Catanduvas"],[4105102,"Centenário do Sul"],[4105201,"Cerro Azul"],[4105300,"Céu Azul"],[4105409,"Chopinzinho"],[4105508,"Cianorte"],[4105607,"Cidade Gaúcha"],[4105706,"Clevelândia"],[4105805,"Colombo"],[4105904,"Colorado"],[4106001,"Congonhinhas"],[4106100,"Conselheiro Mairinck"],[4106209,"Contenda"],[4106308,"Corbélia"],[4106407,"Cornélio Procópio"],[4106456,"Coronel Domingos Soares"],[4106506,"Coronel Vivida"],[4106555,"Corumbataí do Sul"],[4106571,"Cruzeiro do Iguaçu"],[4106605,"Cruzeiro do Oeste"],[4106704,"Cruzeiro do Sul"],[4106803,"Cruz Machado"],[4106852,"Cruzmaltina"],[4106902,"Curitiba"],[4107009,"Curiúva"],[4107108,"Diamante do Norte"],[4107124,"Diamante do Sul"],[4107157,"Diamante D''Oeste"],[4107207,"Dois Vizinhos"],[4107256,"Douradina"],[4107306,"Doutor Camargo"],[4107405,"Enéas Marques"],[4107504,"Engenheiro Beltrão"],[4107520,"Esperança Nova"],[4107538,"Entre Rios do Oeste"],[4107546,"Espigão Alto do Iguaçu"],[4107553,"Farol"],[4107603,"Faxinal"],[4107652,"Fazenda Rio Grande"],[4107702,"Fênix"],[4107736,"Fernandes Pinheiro"],[4107751,"Figueira"],[4107801,"Floraí"],[4107850,"Flor da Serra do Sul"],[4107900,"Floresta"],[4108007,"Florestópolis"],[4108106,"Flórida"],[4108205,"Formosa do Oeste"],[4108304,"Foz do Iguaçu"],[4108320,"Francisco Alves"],[4108403,"Francisco Beltrão"],[4108452,"Foz do Jordão"],[4108502,"General Carneiro"],[4108551,"Godoy Moreira"],[4108601,"Goioerê"],[4108650,"Goioxim"],[4108700,"Grandes Rios"],[4108809,"Guaíra"],[4108908,"Guairaçá"],[4108957,"Guamiranga"],[4109005,"Guapirama"],[4109104,"Guaporema"],[4109203,"Guaraci"],[4109302,"Guaraniaçu"],[4109401,"Guarapuava"],[4109500,"Guaraqueçaba"],[4109609,"Guaratuba"],[4109658,"Honório Serpa"],[4109708,"Ibaiti"],[4109757,"Ibema"],[4109807,"Ibiporã"],[4109906,"Icaraíma"],[4110003,"Iguaraçu"],[4110052,"Iguatu"],[4110078,"Imbaú"],[4110102,"Imbituva"],[4110201,"Inácio Martins"],[4110300,"Inajá"],[4110409,"Indianópolis"],[4110508,"Ipiranga"],[4110607,"Iporã"],[4110656,"Iracema do Oeste"],[4110706,"Irati"],[4110805,"Iretama"],[4110904,"Itaguajé"],[4110953,"Itaipulândia"],[4111001,"Itambaracá"],[4111100,"Itambé"],[4111209,"Itapejara d''Oeste"],[4111258,"Itaperuçu"],[4111308,"Itaúna do Sul"],[4111407,"Ivaí"],[4111506,"Ivaiporã"],[4111555,"Ivaté"],[4111605,"Ivatuba"],[4111704,"Jaboti"],[4111803,"Jacarezinho"],[4111902,"Jaguapitã"],[4112009,"Jaguariaíva"],[4112108,"Jandaia do Sul"],[4112207,"Janiópolis"],[4112306,"Japira"],[4112405,"Japurá"],[4112504,"Jardim Alegre"],[4112603,"Jardim Olinda"],[4112702,"Jataizinho"],[4112751,"Jesuítas"],[4112801,"Joaquim Távora"],[4112900,"Jundiaí do Sul"],[4112959,"Juranda"],[4113007,"Jussara"],[4113106,"Kaloré"],[4113205,"Lapa"],[4113254,"Laranjal"],[4113304,"Laranjeiras do Sul"],[4113403,"Leópolis"],[4113429,"Lidianópolis"],[4113452,"Lindoeste"],[4113502,"Loanda"],[4113601,"Lobato"],[4113700,"Londrina"],[4113734,"Luiziana"],[4113759,"Lunardelli"],[4113809,"Lupionópolis"],[4113908,"Mallet"],[4114005,"Mamborê"],[4114104,"Mandaguaçu"],[4114203,"Mandaguari"],[4114302,"Mandirituba"],[4114351,"Manfrinópolis"],[4114401,"Mangueirinha"],[4114500,"Manoel Ribas"],[4114609,"Marechal Cândido Rondon"],[4114708,"Maria Helena"],[4114807,"Marialva"],[4114906,"Marilândia do Sul"],[4115002,"Marilena"],[4115101,"Mariluz"],[4115200,"Maringá"],[4115309,"Mariópolis"],[4115358,"Maripá"],[4115408,"Marmeleiro"],[4115457,"Marquinho"],[4115507,"Marumbi"],[4115606,"Matelândia"],[4115705,"Matinhos"],[4115739,"Mato Rico"],[4115754,"Mauá da Serra"],[4115804,"Medianeira"],[4115853,"Mercedes"],[4115903,"Mirador"],[4116000,"Miraselva"],[4116059,"Missal"],[4116109,"Moreira Sales"],[4116208,"Morretes"],[4116307,"Munhoz de Melo"],[4116406,"Nossa Senhora das Graças"],[4116505,"Nova Aliança do Ivaí"],[4116604,"Nova América da Colina"],[4116703,"Nova Aurora"],[4116802,"Nova Cantu"],[4116901,"Nova Esperança"],[4116950,"Nova Esperança do Sudoeste"],[4117008,"Nova Fátima"],[4117057,"Nova Laranjeiras"],[4117107,"Nova Londrina"],[4117206,"Nova Olímpia"],[4117214,"Nova Santa Bárbara"],[4117222,"Nova Santa Rosa"],[4117255,"Nova Prata do Iguaçu"],[4117271,"Nova Tebas"],[4117297,"Novo Itacolomi"],[4117305,"Ortigueira"],[4117404,"Ourizona"],[4117453,"Ouro Verde do Oeste"],[4117503,"Paiçandu"],[4117602,"Palmas"],[4117701,"Palmeira"],[4117800,"Palmital"],[4117909,"Palotina"],[4118006,"Paraíso do Norte"],[4118105,"Paranacity"],[4118204,"Paranaguá"],[4118303,"Paranapoema"],[4118402,"Paranavaí"],[4118451,"Pato Bragado"],[4118501,"Pato Branco"],[4118600,"Paula Freitas"],[4118709,"Paulo Frontin"],[4118808,"Peabiru"],[4118857,"Perobal"],[4118907,"Pérola"],[4119004,"Pérola d''Oeste"],[4119103,"Piên"],[4119152,"Pinhais"],[4119202,"Pinhalão"],[4119251,"Pinhal de São Bento"],[4119301,"Pinhão"],[4119400,"Piraí do Sul"],[4119509,"Piraquara"],[4119608,"Pitanga"],[4119657,"Pitangueiras"],[4119707,"Planaltina do Paraná"],[4119806,"Planalto"],[4119905,"Ponta Grossa"],[4119954,"Pontal do Paraná"],[4120002,"Porecatu"],[4120101,"Porto Amazonas"],[4120150,"Porto Barreiro"],[4120200,"Porto Rico"],[4120309,"Porto Vitória"],[4120333,"Prado Ferreira"],[4120358,"Pranchita"],[4120408,"Presidente Castelo Branco"],[4120507,"Primeiro de Maio"],[4120606,"Prudentópolis"],[4120655,"Quarto Centenário"],[4120705,"Quatiguá"],[4120804,"Quatro Barras"],[4120853,"Quatro Pontes"],[4120903,"Quedas do Iguaçu"],[4121000,"Querência do Norte"],[4121109,"Quinta do Sol"],[4121208,"Quitandinha"],[4121257,"Ramilândia"],[4121307,"Rancho Alegre"],[4121356,"Rancho Alegre D''Oeste"],[4121406,"Realeza"],[4121505,"Rebouças"],[4121604,"Renascença"],[4121703,"Reserva"],[4121752,"Reserva do Iguaçu"],[4121802,"Ribeirão Claro"],[4121901,"Ribeirão do Pinhal"],[4122008,"Rio Azul"],[4122107,"Rio Bom"],[4122156,"Rio Bonito do Iguaçu"],[4122172,"Rio Branco do Ivaí"],[4122206,"Rio Branco do Sul"],[4122305,"Rio Negro"],[4122404,"Rolândia"],[4122503,"Roncador"],[4122602,"Rondon"],[4122651,"Rosário do Ivaí"],[4122701,"Sabáudia"],[4122800,"Salgado Filho"],[4122909,"Salto do Itararé"],[4123006,"Salto do Lontra"],[4123105,"Santa Amélia"],[4123204,"Santa Cecília do Pavão"],[4123303,"Santa Cruz de Monte Castelo"],[4123402,"Santa Fé"],[4123501,"Santa Helena"],[4123600,"Santa Inês"],[4123709,"Santa Isabel do Ivaí"],[4123808,"Santa Izabel do Oeste"],[4123824,"Santa Lúcia"],[4123857,"Santa Maria do Oeste"],[4123907,"Santa Mariana"],[4123956,"Santa Mônica"],[4124004,"Santana do Itararé"],[4124020,"Santa Tereza do Oeste"],[4124053,"Santa Terezinha de Itaipu"],[4124103,"Santo Antônio da Platina"],[4124202,"Santo Antônio do Caiuá"],[4124301,"Santo Antônio do Paraíso"],[4124400,"Santo Antônio do Sudoeste"],[4124509,"Santo Inácio"],[4124608,"São Carlos do Ivaí"],[4124707,"São Jerônimo da Serra"],[4124806,"São João"],[4124905,"São João do Caiuá"],[4125001,"São João do Ivaí"],[4125100,"São João do Triunfo"],[4125209,"São Jorge d''Oeste"],[4125308,"São Jorge do Ivaí"],[4125357,"São Jorge do Patrocínio"],[4125407,"São José da Boa Vista"],[4125456,"São José das Palmeiras"],[4125506,"São José dos Pinhais"],[4125555,"São Manoel do Paraná"],[4125605,"São Mateus do Sul"],[4125704,"São Miguel do Iguaçu"],[4125753,"São Pedro do Iguaçu"],[4125803,"São Pedro do Ivaí"],[4125902,"São Pedro do Paraná"],[4126009,"São Sebastião da Amoreira"],[4126108,"São Tomé"],[4126207,"Sapopema"],[4126256,"Sarandi"],[4126272,"Saudade do Iguaçu"],[4126306,"Sengés"],[4126355,"Serranópolis do Iguaçu"],[4126405,"Sertaneja"],[4126504,"Sertanópolis"],[4126603,"Siqueira Campos"],[4126652,"Sulina"],[4126678,"Tamarana"],[4126702,"Tamboara"],[4126801,"Tapejara"],[4126900,"Tapira"],[4127007,"Teixeira Soares"],[4127106,"Telêmaco Borba"],[4127205,"Terra Boa"],[4127304,"Terra Rica"],[4127403,"Terra Roxa"],[4127502,"Tibagi"],[4127601,"Tijucas do Sul"],[4127700,"Toledo"],[4127809,"Tomazina"],[4127858,"Três Barras do Paraná"],[4127882,"Tunas do Paraná"],[4127908,"Tuneiras do Oeste"],[4127957,"Tupãssi"],[4127965,"Turvo"],[4128005,"Ubiratã"],[4128104,"Umuarama"],[4128203,"União da Vitória"],[4128302,"Uniflor"],[4128401,"Uraí"],[4128500,"Wenceslau Braz"],[4128534,"Ventania"],[4128559,"Vera Cruz do Oeste"],[4128609,"Verê"],[4128625,"Alto Paraíso"],[4128633,"Doutor Ulysses"],[4128658,"Virmond"],[4128708,"Vitorino"],[4128807,"Xambrê"],[4200051,"Abdon Batista"],[4200101,"Abelardo Luz"],[4200200,"Agrolândia"],[4200309,"Agronômica"],[4200408,"Água Doce"],[4200507,"Águas de Chapecó"],[4200556,"Águas Frias"],[4200606,"Águas Mornas"],[4200705,"Alfredo Wagner"],[4200754,"Alto Bela Vista"],[4200804,"Anchieta"],[4200903,"Angelina"],[4201000,"Anita Garibaldi"],[4201109,"Anitápolis"],[4201208,"Antônio Carlos"],[4201257,"Apiúna"],[4201273,"Arabutã"],[4201307,"Araquari"],[4201406,"Araranguá"],[4201505,"Armazém"],[4201604,"Arroio Trinta"],[4201653,"Arvoredo"],[4201703,"Ascurra"],[4201802,"Atalanta"],[4201901,"Aurora"],[4201950,"Balneário Arroio do Silva"],[4202008,"Balneário Camboriú"],[4202057,"Balneário Barra do Sul"],[4202073,"Balneário Gaivota"],[4202081,"Bandeirante"],[4202099,"Barra Bonita"],[4202107,"Barra Velha"],[4202131,"Bela Vista do Toldo"],[4202156,"Belmonte"],[4202206,"Benedito Novo"],[4202305,"Biguaçu"],[4202404,"Blumenau"],[4202438,"Bocaina do Sul"],[4202453,"Bombinhas"],[4202503,"Bom Jardim da Serra"],[4202537,"Bom Jesus"],[4202578,"Bom Jesus do Oeste"],[4202602,"Bom Retiro"],[4202701,"Botuverá"],[4202800,"Braço do Norte"],[4202859,"Braço do Trombudo"],[4202875,"Brunópolis"],[4202909,"Brusque"],[4203006,"Caçador"],[4203105,"Caibi"],[4203154,"Calmon"],[4203204,"Camboriú"],[4203253,"Capão Alto"],[4203303,"Campo Alegre"],[4203402,"Campo Belo do Sul"],[4203501,"Campo Erê"],[4203600,"Campos Novos"],[4203709,"Canelinha"],[4203808,"Canoinhas"],[4203907,"Capinzal"],[4203956,"Capivari de Baixo"],[4204004,"Catanduvas"],[4204103,"Caxambu do Sul"],[4204152,"Celso Ramos"],[4204178,"Cerro Negro"],[4204194,"Chapadão do Lageado"],[4204202,"Chapecó"],[4204251,"Cocal do Sul"],[4204301,"Concórdia"],[4204350,"Cordilheira Alta"],[4204400,"Coronel Freitas"],[4204459,"Coronel Martins"],[4204509,"Corupá"],[4204558,"Correia Pinto"],[4204608,"Criciúma"],[4204707,"Cunha Porã"],[4204756,"Cunhataí"],[4204806,"Curitibanos"],[4204905,"Descanso"],[4205001,"Dionísio Cerqueira"],[4205100,"Dona Emma"],[4205159,"Doutor Pedrinho"],[4205175,"Entre Rios"],[4205191,"Ermo"],[4205209,"Erval Velho"],[4205308,"Faxinal dos Guedes"],[4205357,"Flor do Sertão"],[4205407,"Florianópolis"],[4205431,"Formosa do Sul"],[4205456,"Forquilhinha"],[4205506,"Fraiburgo"],[4205555,"Frei Rogério"],[4205605,"Galvão"],[4205704,"Garopaba"],[4205803,"Garuva"],[4205902,"Gaspar"],[4206009,"Governador Celso Ramos"],[4206108,"Grão-Pará"],[4206207,"Gravatal"],[4206306,"Guabiruba"],[4206405,"Guaraciaba"],[4206504,"Guaramirim"],[4206603,"Guarujá do Sul"],[4206652,"Guatambú"],[4206702,"Herval d''Oeste"],[4206751,"Ibiam"],[4206801,"Ibicaré"],[4206900,"Ibirama"],[4207007,"Içara"],[4207106,"Ilhota"],[4207205,"Imaruí"],[4207304,"Imbituba"],[4207403,"Imbuia"],[4207502,"Indaial"],[4207577,"Iomerê"],[4207601,"Ipira"],[4207650,"Iporã do Oeste"],[4207684,"Ipuaçu"],[4207700,"Ipumirim"],[4207759,"Iraceminha"],[4207809,"Irani"],[4207858,"Irati"],[4207908,"Irineópolis"],[4208005,"Itá"],[4208104,"Itaiópolis"],[4208203,"Itajaí"],[4208302,"Itapema"],[4208401,"Itapiranga"],[4208450,"Itapoá"],[4208500,"Ituporanga"],[4208609,"Jaborá"],[4208708,"Jacinto Machado"],[4208807,"Jaguaruna"],[4208906,"Jaraguá do Sul"],[4208955,"Jardinópolis"],[4209003,"Joaçaba"],[4209102,"Joinville"],[4209151,"José Boiteux"],[4209177,"Jupiá"],[4209201,"Lacerdópolis"],[4209300,"Lages"],[4209409,"Laguna"],[4209458,"Lajeado Grande"],[4209508,"Laurentino"],[4209607,"Lauro Müller"],[4209706,"Lebon Régis"],[4209805,"Leoberto Leal"],[4209854,"Lindóia do Sul"],[4209904,"Lontras"],[4210001,"Luiz Alves"],[4210035,"Luzerna"],[4210050,"Macieira"],[4210100,"Mafra"],[4210209,"Major Gercino"],[4210308,"Major Vieira"],[4210407,"Maracajá"],[4210506,"Maravilha"],[4210555,"Marema"],[4210605,"Massaranduba"],[4210704,"Matos Costa"],[4210803,"Meleiro"],[4210852,"Mirim Doce"],[4210902,"Modelo"],[4211009,"Mondaí"],[4211058,"Monte Carlo"],[4211108,"Monte Castelo"],[4211207,"Morro da Fumaça"],[4211256,"Morro Grande"],[4211306,"Navegantes"],[4211405,"Nova Erechim"],[4211454,"Nova Itaberaba"],[4211504,"Nova Trento"],[4211603,"Nova Veneza"],[4211652,"Novo Horizonte"],[4211702,"Orleans"],[4211751,"Otacílio Costa"],[4211801,"Ouro"],[4211850,"Ouro Verde"],[4211876,"Paial"],[4211892,"Painel"],[4211900,"Palhoça"],[4212007,"Palma Sola"],[4212056,"Palmeira"],[4212106,"Palmitos"],[4212205,"Papanduva"],[4212239,"Paraíso"],[4212254,"Passo de Torres"],[4212270,"Passos Maia"],[4212304,"Paulo Lopes"],[4212403,"Pedras Grandes"],[4212502,"Penha"],[4212601,"Peritiba"],[4212650,"Pescaria Brava"],[4212700,"Petrolândia"],[4212809,"Balneário Piçarras"],[4212908,"Pinhalzinho"],[4213005,"Pinheiro Preto"],[4213104,"Piratuba"],[4213153,"Planalto Alegre"],[4213203,"Pomerode"],[4213302,"Ponte Alta"],[4213351,"Ponte Alta do Norte"],[4213401,"Ponte Serrada"],[4213500,"Porto Belo"],[4213609,"Porto União"],[4213708,"Pouso Redondo"],[4213807,"Praia Grande"],[4213906,"Presidente Castello Branco"],[4214003,"Presidente Getúlio"],[4214102,"Presidente Nereu"],[4214151,"Princesa"],[4214201,"Quilombo"],[4214300,"Rancho Queimado"],[4214409,"Rio das Antas"],[4214508,"Rio do Campo"],[4214607,"Rio do Oeste"],[4214706,"Rio dos Cedros"],[4214805,"Rio do Sul"],[4214904,"Rio Fortuna"],[4215000,"Rio Negrinho"],[4215059,"Rio Rufino"],[4215075,"Riqueza"],[4215109,"Rodeio"],[4215208,"Romelândia"],[4215307,"Salete"],[4215356,"Saltinho"],[4215406,"Salto Veloso"],[4215455,"Sangão"],[4215505,"Santa Cecília"],[4215554,"Santa Helena"],[4215604,"Santa Rosa de Lima"],[4215653,"Santa Rosa do Sul"],[4215679,"Santa Terezinha"],[4215687,"Santa Terezinha do Progresso"],[4215695,"Santiago do Sul"],[4215703,"Santo Amaro da Imperatriz"],[4215752,"São Bernardino"],[4215802,"São Bento do Sul"],[4215901,"São Bonifácio"],[4216008,"São Carlos"],[4216057,"São Cristóvão do Sul"],[4216107,"São Domingos"],[4216206,"São Francisco do Sul"],[4216255,"São João do Oeste"],[4216305,"São João Batista"],[4216354,"São João do Itaperiú"],[4216404,"São João do Sul"],[4216503,"São Joaquim"],[4216602,"São José"],[4216701,"São José do Cedro"],[4216800,"São José do Cerrito"],[4216909,"São Lourenço do Oeste"],[4217006,"São Ludgero"],[4217105,"São Martinho"],[4217154,"São Miguel da Boa Vista"],[4217204,"São Miguel do Oeste"],[4217253,"São Pedro de Alcântara"],[4217303,"Saudades"],[4217402,"Schroeder"],[4217501,"Seara"],[4217550,"Serra Alta"],[4217600,"Siderópolis"],[4217709,"Sombrio"],[4217758,"Sul Brasil"],[4217808,"Taió"],[4217907,"Tangará"],[4217956,"Tigrinhos"],[4218004,"Tijucas"],[4218103,"Timbé do Sul"],[4218202,"Timbó"],[4218251,"Timbó Grande"],[4218301,"Três Barras"],[4218350,"Treviso"],[4218400,"Treze de Maio"],[4218509,"Treze Tílias"],[4218608,"Trombudo Central"],[4218707,"Tubarão"],[4218756,"Tunápolis"],[4218806,"Turvo"],[4218855,"União do Oeste"],[4218905,"Urubici"],[4218954,"Urupema"],[4219002,"Urussanga"],[4219101,"Vargeão"],[4219150,"Vargem"],[4219176,"Vargem Bonita"],[4219200,"Vidal Ramos"],[4219309,"Videira"],[4219358,"Vitor Meireles"],[4219408,"Witmarsum"],[4219507,"Xanxerê"],[4219606,"Xavantina"],[4219705,"Xaxim"],[4219853,"Zortéa"],[4220000,"Balneário Rincão"],[4300034,"Aceguá"],[4300059,"Água Santa"],[4300109,"Agudo"],[4300208,"Ajuricaba"],[4300307,"Alecrim"],[4300406,"Alegrete"],[4300455,"Alegria"],[4300471,"Almirante Tamandaré do Sul"],[4300505,"Alpestre"],[4300554,"Alto Alegre"],[4300570,"Alto Feliz"],[4300604,"Alvorada"],[4300638,"Amaral Ferrador"],[4300646,"Ametista do Sul"],[4300661,"André da Rocha"],[4300703,"Anta Gorda"],[4300802,"Antônio Prado"],[4300851,"Arambaré"],[4300877,"Araricá"],[4300901,"Aratiba"],[4301008,"Arroio do Meio"],[4301057,"Arroio do Sal"],[4301073,"Arroio do Padre"],[4301107,"Arroio dos Ratos"],[4301206,"Arroio do Tigre"],[4301305,"Arroio Grande"],[4301404,"Arvorezinha"],[4301503,"Augusto Pestana"],[4301552,"Áurea"],[4301602,"Bagé"],[4301636,"Balneário Pinhal"],[4301651,"Barão"],[4301701,"Barão de Cotegipe"],[4301750,"Barão do Triunfo"],[4301800,"Barracão"],[4301859,"Barra do Guarita"],[4301875,"Barra do Quaraí"],[4301909,"Barra do Ribeiro"],[4301925,"Barra do Rio Azul"],[4301958,"Barra Funda"],[4302006,"Barros Cassal"],[4302055,"Benjamin Constant do Sul"],[4302105,"Bento Gonçalves"],[4302154,"Boa Vista das Missões"],[4302204,"Boa Vista do Buricá"],[4302220,"Boa Vista do Cadeado"],[4302238,"Boa Vista do Incra"],[4302253,"Boa Vista do Sul"],[4302303,"Bom Jesus"],[4302352,"Bom Princípio"],[4302378,"Bom Progresso"],[4302402,"Bom Retiro do Sul"],[4302451,"Boqueirão do Leão"],[4302501,"Bossoroca"],[4302584,"Bozano"],[4302600,"Braga"],[4302659,"Brochier"],[4302709,"Butiá"],[4302808,"Caçapava do Sul"],[4302907,"Cacequi"],[4303004,"Cachoeira do Sul"],[4303103,"Cachoeirinha"],[4303202,"Cacique Doble"],[4303301,"Caibaté"],[4303400,"Caiçara"],[4303509,"Camaquã"],[4303558,"Camargo"],[4303608,"Cambará do Sul"],[4303673,"Campestre da Serra"],[4303707,"Campina das Missões"],[4303806,"Campinas do Sul"],[4303905,"Campo Bom"],[4304002,"Campo Novo"],[4304101,"Campos Borges"],[4304200,"Candelária"],[4304309,"Cândido Godói"],[4304358,"Candiota"],[4304408,"Canela"],[4304507,"Canguçu"],[4304606,"Canoas"],[4304614,"Canudos do Vale"],[4304622,"Capão Bonito do Sul"],[4304630,"Capão da Canoa"],[4304655,"Capão do Cipó"],[4304663,"Capão do Leão"],[4304671,"Capivari do Sul"],[4304689,"Capela de Santana"],[4304697,"Capitão"],[4304705,"Carazinho"],[4304713,"Caraá"],[4304804,"Carlos Barbosa"],[4304853,"Carlos Gomes"],[4304903,"Casca"],[4304952,"Caseiros"],[4305009,"Catuípe"],[4305108,"Caxias do Sul"],[4305116,"Centenário"],[4305124,"Cerrito"],[4305132,"Cerro Branco"],[4305157,"Cerro Grande"],[4305173,"Cerro Grande do Sul"],[4305207,"Cerro Largo"],[4305306,"Chapada"],[4305355,"Charqueadas"],[4305371,"Charrua"],[4305405,"Chiapetta"],[4305439,"Chuí"],[4305447,"Chuvisca"],[4305454,"Cidreira"],[4305504,"Ciríaco"],[4305587,"Colinas"],[4305603,"Colorado"],[4305702,"Condor"],[4305801,"Constantina"],[4305835,"Coqueiro Baixo"],[4305850,"Coqueiros do Sul"],[4305871,"Coronel Barros"],[4305900,"Coronel Bicaco"],[4305934,"Coronel Pilar"],[4305959,"Cotiporã"],[4305975,"Coxilha"],[4306007,"Crissiumal"],[4306056,"Cristal"],[4306072,"Cristal do Sul"],[4306106,"Cruz Alta"],[4306130,"Cruzaltense"],[4306205,"Cruzeiro do Sul"],[4306304,"David Canabarro"],[4306320,"Derrubadas"],[4306353,"Dezesseis de Novembro"],[4306379,"Dilermando de Aguiar"],[4306403,"Dois Irmãos"],[4306429,"Dois Irmãos das Missões"],[4306452,"Dois Lajeados"],[4306502,"Dom Feliciano"],[4306551,"Dom Pedro de Alcântara"],[4306601,"Dom Pedrito"],[4306700,"Dona Francisca"],[4306734,"Doutor Maurício Cardoso"],[4306759,"Doutor Ricardo"],[4306767,"Eldorado do Sul"],[4306809,"Encantado"],[4306908,"Encruzilhada do Sul"],[4306924,"Engenho Velho"],[4306932,"Entre-Ijuís"],[4306957,"Entre Rios do Sul"],[4306973,"Erebango"],[4307005,"Erechim"],[4307054,"Ernestina"],[4307104,"Herval"],[4307203,"Erval Grande"],[4307302,"Erval Seco"],[4307401,"Esmeralda"],[4307450,"Esperança do Sul"],[4307500,"Espumoso"],[4307559,"Estação"],[4307609,"Estância Velha"],[4307708,"Esteio"],[4307807,"Estrela"],[4307815,"Estrela Velha"],[4307831,"Eugênio de Castro"],[4307864,"Fagundes Varela"],[4307906,"Farroupilha"],[4308003,"Faxinal do Soturno"],[4308052,"Faxinalzinho"],[4308078,"Fazenda Vilanova"],[4308102,"Feliz"],[4308201,"Flores da Cunha"],[4308250,"Floriano Peixoto"],[4308300,"Fontoura Xavier"],[4308409,"Formigueiro"],[4308433,"Forquetinha"],[4308458,"Fortaleza dos Valos"],[4308508,"Frederico Westphalen"],[4308607,"Garibaldi"],[4308656,"Garruchos"],[4308706,"Gaurama"],[4308805,"General Câmara"],[4308854,"Gentil"],[4308904,"Getúlio Vargas"],[4309001,"Giruá"],[4309050,"Glorinha"],[4309100,"Gramado"],[4309126,"Gramado dos Loureiros"],[4309159,"Gramado Xavier"],[4309209,"Gravataí"],[4309258,"Guabiju"],[4309308,"Guaíba"],[4309407,"Guaporé"],[4309506,"Guarani das Missões"],[4309555,"Harmonia"],[4309571,"Herveiras"],[4309605,"Horizontina"],[4309654,"Hulha Negra"],[4309704,"Humaitá"],[4309753,"Ibarama"],[4309803,"Ibiaçá"],[4309902,"Ibiraiaras"],[4309951,"Ibirapuitã"],[4310009,"Ibirubá"],[4310108,"Igrejinha"],[4310207,"Ijuí"],[4310306,"Ilópolis"],[4310330,"Imbé"],[4310363,"Imigrante"],[4310405,"Independência"],[4310413,"Inhacorá"],[4310439,"Ipê"],[4310462,"Ipiranga do Sul"],[4310504,"Iraí"],[4310538,"Itaara"],[4310553,"Itacurubi"],[4310579,"Itapuca"],[4310603,"Itaqui"],[4310652,"Itati"],[4310702,"Itatiba do Sul"],[4310751,"Ivorá"],[4310801,"Ivoti"],[4310850,"Jaboticaba"],[4310876,"Jacuizinho"],[4310900,"Jacutinga"],[4311007,"Jaguarão"],[4311106,"Jaguari"],[4311122,"Jaquirana"],[4311130,"Jari"],[4311155,"Jóia"],[4311205,"Júlio de Castilhos"],[4311239,"Lagoa Bonita do Sul"],[4311254,"Lagoão"],[4311270,"Lagoa dos Três Cantos"],[4311304,"Lagoa Vermelha"],[4311403,"Lajeado"],[4311429,"Lajeado do Bugre"],[4311502,"Lavras do Sul"],[4311601,"Liberato Salzano"],[4311627,"Lindolfo Collor"],[4311643,"Linha Nova"],[4311700,"Machadinho"],[4311718,"Maçambará"],[4311734,"Mampituba"],[4311759,"Manoel Viana"],[4311775,"Maquiné"],[4311791,"Maratá"],[4311809,"Marau"],[4311908,"Marcelino Ramos"],[4311981,"Mariana Pimentel"],[4312005,"Mariano Moro"],[4312054,"Marques de Souza"],[4312104,"Mata"],[4312138,"Mato Castelhano"],[4312153,"Mato Leitão"],[4312179,"Mato Queimado"],[4312203,"Maximiliano de Almeida"],[4312252,"Minas do Leão"],[4312302,"Miraguaí"],[4312351,"Montauri"],[4312377,"Monte Alegre dos Campos"],[4312385,"Monte Belo do Sul"],[4312401,"Montenegro"],[4312427,"Mormaço"],[4312443,"Morrinhos do Sul"],[4312450,"Morro Redondo"],[4312476,"Morro Reuter"],[4312500,"Mostardas"],[4312609,"Muçum"],[4312617,"Muitos Capões"],[4312625,"Muliterno"],[4312658,"Não-Me-Toque"],[4312674,"Nicolau Vergueiro"],[4312708,"Nonoai"],[4312757,"Nova Alvorada"],[4312807,"Nova Araçá"],[4312906,"Nova Bassano"],[4312955,"Nova Boa Vista"],[4313003,"Nova Bréscia"],[4313011,"Nova Candelária"],[4313037,"Nova Esperança do Sul"],[4313060,"Nova Hartz"],[4313086,"Nova Pádua"],[4313102,"Nova Palma"],[4313201,"Nova Petrópolis"],[4313300,"Nova Prata"],[4313334,"Nova Ramada"],[4313359,"Nova Roma do Sul"],[4313375,"Nova Santa Rita"],[4313391,"Novo Cabrais"],[4313409,"Novo Hamburgo"],[4313425,"Novo Machado"],[4313441,"Novo Tiradentes"],[4313466,"Novo Xingu"],[4313490,"Novo Barreiro"],[4313508,"Osório"],[4313607,"Paim Filho"],[4313656,"Palmares do Sul"],[4313706,"Palmeira das Missões"],[4313805,"Palmitinho"],[4313904,"Panambi"],[4313953,"Pantano Grande"],[4314001,"Paraí"],[4314027,"Paraíso do Sul"],[4314035,"Pareci Novo"],[4314050,"Parobé"],[4314068,"Passa Sete"],[4314076,"Passo do Sobrado"],[4314100,"Passo Fundo"],[4314134,"Paulo Bento"],[4314159,"Paverama"],[4314175,"Pedras Altas"],[4314209,"Pedro Osório"],[4314308,"Pejuçara"],[4314407,"Pelotas"],[4314423,"Picada Café"],[4314456,"Pinhal"],[4314464,"Pinhal da Serra"],[4314472,"Pinhal Grande"],[4314498,"Pinheirinho do Vale"],[4314506,"Pinheiro Machado"],[4314548,"Pinto Bandeira"],[4314555,"Pirapó"],[4314605,"Piratini"],[4314704,"Planalto"],[4314753,"Poço das Antas"],[4314779,"Pontão"],[4314787,"Ponte Preta"],[4314803,"Portão"],[4314902,"Porto Alegre"],[4315008,"Porto Lucena"],[4315057,"Porto Mauá"],[4315073,"Porto Vera Cruz"],[4315107,"Porto Xavier"],[4315131,"Pouso Novo"],[4315149,"Presidente Lucena"],[4315156,"Progresso"],[4315172,"Protásio Alves"],[4315206,"Putinga"],[4315305,"Quaraí"],[4315313,"Quatro Irmãos"],[4315321,"Quevedos"],[4315354,"Quinze de Novembro"],[4315404,"Redentora"],[4315453,"Relvado"],[4315503,"Restinga Sêca"],[4315552,"Rio dos Índios"],[4315602,"Rio Grande"],[4315701,"Rio Pardo"],[4315750,"Riozinho"],[4315800,"Roca Sales"],[4315909,"Rodeio Bonito"],[4315958,"Rolador"],[4316006,"Rolante"],[4316105,"Ronda Alta"],[4316204,"Rondinha"],[4316303,"Roque Gonzales"],[4316402,"Rosário do Sul"],[4316428,"Sagrada Família"],[4316436,"Saldanha Marinho"],[4316451,"Salto do Jacuí"],[4316477,"Salvador das Missões"],[4316501,"Salvador do Sul"],[4316600,"Sananduva"],[4316709,"Santa Bárbara do Sul"],[4316733,"Santa Cecília do Sul"],[4316758,"Santa Clara do Sul"],[4316808,"Santa Cruz do Sul"],[4316907,"Santa Maria"],[4316956,"Santa Maria do Herval"],[4316972,"Santa Margarida do Sul"],[4317004,"Santana da Boa Vista"],[4317103,"Sant''Ana do Livramento"],[4317202,"Santa Rosa"],[4317251,"Santa Tereza"],[4317301,"Santa Vitória do Palmar"],[4317400,"Santiago"],[4317509,"Santo Ângelo"],[4317558,"Santo Antônio do Palma"],[4317608,"Santo Antônio da Patrulha"],[4317707,"Santo Antônio das Missões"],[4317756,"Santo Antônio do Planalto"],[4317806,"Santo Augusto"],[4317905,"Santo Cristo"],[4317954,"Santo Expedito do Sul"],[4318002,"São Borja"],[4318051,"São Domingos do Sul"],[4318101,"São Francisco de Assis"],[4318200,"São Francisco de Paula"],[4318309,"São Gabriel"],[4318408,"São Jerônimo"],[4318424,"São João da Urtiga"],[4318432,"São João do Polêsine"],[4318440,"São Jorge"],[4318457,"São José das Missões"],[4318465,"São José do Herval"],[4318481,"São José do Hortêncio"],[4318499,"São José do Inhacorá"],[4318507,"São José do Norte"],[4318606,"São José do Ouro"],[4318614,"São José do Sul"],[4318622,"São José dos Ausentes"],[4318705,"São Leopoldo"],[4318804,"São Lourenço do Sul"],[4318903,"São Luiz Gonzaga"],[4319000,"São Marcos"],[4319109,"São Martinho"],[4319125,"São Martinho da Serra"],[4319158,"São Miguel das Missões"],[4319208,"São Nicolau"],[4319307,"São Paulo das Missões"],[4319356,"São Pedro da Serra"],[4319364,"São Pedro das Missões"],[4319372,"São Pedro do Butiá"],[4319406,"São Pedro do Sul"],[4319505,"São Sebastião do Caí"],[4319604,"São Sepé"],[4319703,"São Valentim"],[4319711,"São Valentim do Sul"],[4319737,"São Valério do Sul"],[4319752,"São Vendelino"],[4319802,"São Vicente do Sul"],[4319901,"Sapiranga"],[4320008,"Sapucaia do Sul"],[4320107,"Sarandi"],[4320206,"Seberi"],[4320230,"Sede Nova"],[4320263,"Segredo"],[4320305,"Selbach"],[4320321,"Senador Salgado Filho"],[4320354,"Sentinela do Sul"],[4320404,"Serafina Corrêa"],[4320453,"Sério"],[4320503,"Sertão"],[4320552,"Sertão Santana"],[4320578,"Sete de Setembro"],[4320602,"Severiano de Almeida"],[4320651,"Silveira Martins"],[4320677,"Sinimbu"],[4320701,"Sobradinho"],[4320800,"Soledade"],[4320859,"Tabaí"],[4320909,"Tapejara"],[4321006,"Tapera"],[4321105,"Tapes"],[4321204,"Taquara"],[4321303,"Taquari"],[4321329,"Taquaruçu do Sul"],[4321352,"Tavares"],[4321402,"Tenente Portela"],[4321436,"Terra de Areia"],[4321451,"Teutônia"],[4321469,"Tio Hugo"],[4321477,"Tiradentes do Sul"],[4321493,"Toropi"],[4321501,"Torres"],[4321600,"Tramandaí"],[4321626,"Travesseiro"],[4321634,"Três Arroios"],[4321667,"Três Cachoeiras"],[4321709,"Três Coroas"],[4321808,"Três de Maio"],[4321832,"Três Forquilhas"],[4321857,"Três Palmeiras"],[4321907,"Três Passos"],[4321956,"Trindade do Sul"],[4322004,"Triunfo"],[4322103,"Tucunduva"],[4322152,"Tunas"],[4322186,"Tupanci do Sul"],[4322202,"Tupanciretã"],[4322251,"Tupandi"],[4322301,"Tuparendi"],[4322327,"Turuçu"],[4322343,"Ubiretama"],[4322350,"União da Serra"],[4322376,"Unistalda"],[4322400,"Uruguaiana"],[4322509,"Vacaria"],[4322525,"Vale Verde"],[4322533,"Vale do Sol"],[4322541,"Vale Real"],[4322558,"Vanini"],[4322608,"Venâncio Aires"],[4322707,"Vera Cruz"],[4322806,"Veranópolis"],[4322855,"Vespasiano Corrêa"],[4322905,"Viadutos"],[4323002,"Viamão"],[4323101,"Vicente Dutra"],[4323200,"Victor Graeff"],[4323309,"Vila Flores"],[4323358,"Vila Lângaro"],[4323408,"Vila Maria"],[4323457,"Vila Nova do Sul"],[4323507,"Vista Alegre"],[4323606,"Vista Alegre do Prata"],[4323705,"Vista Gaúcha"],[4323754,"Vitória das Missões"],[4323770,"Westfália"],[4323804,"Xangri-lá"],[5000203,"Água Clara"],[5000252,"Alcinópolis"],[5000609,"Amambai"],[5000708,"Anastácio"],[5000807,"Anaurilândia"],[5000856,"Angélica"],[5000906,"Antônio João"],[5001003,"Aparecida do Taboado"],[5001102,"Aquidauana"],[5001243,"Aral Moreira"],[5001508,"Bandeirantes"],[5001904,"Bataguassu"],[5002001,"Batayporã"],[5002100,"Bela Vista"],[5002159,"Bodoquena"],[5002209,"Bonito"],[5002308,"Brasilândia"],[5002407,"Caarapó"],[5002605,"Camapuã"],[5002704,"Campo Grande"],[5002803,"Caracol"],[5002902,"Cassilândia"],[5002951,"Chapadão do Sul"],[5003108,"Corguinho"],[5003157,"Coronel Sapucaia"],[5003207,"Corumbá"],[5003256,"Costa Rica"],[5003306,"Coxim"],[5003454,"Deodápolis"],[5003488,"Dois Irmãos do Buriti"],[5003504,"Douradina"],[5003702,"Dourados"],[5003751,"Eldorado"],[5003801,"Fátima do Sul"],[5003900,"Figueirão"],[5004007,"Glória de Dourados"],[5004106,"Guia Lopes da Laguna"],[5004304,"Iguatemi"],[5004403,"Inocência"],[5004502,"Itaporã"],[5004601,"Itaquiraí"],[5004700,"Ivinhema"],[5004809,"Japorã"],[5004908,"Jaraguari"],[5005004,"Jardim"],[5005103,"Jateí"],[5005152,"Juti"],[5005202,"Ladário"],[5005251,"Laguna Carapã"],[5005400,"Maracaju"],[5005608,"Miranda"],[5005681,"Mundo Novo"],[5005707,"Naviraí"],[5005806,"Nioaque"],[5006002,"Nova Alvorada do Sul"],[5006200,"Nova Andradina"],[5006259,"Novo Horizonte do Sul"],[5006275,"Paraíso das Águas"],[5006309,"Paranaíba"],[5006358,"Paranhos"],[5006408,"Pedro Gomes"],[5006606,"Ponta Porã"],[5006903,"Porto Murtinho"],[5007109,"Ribas do Rio Pardo"],[5007208,"Rio Brilhante"],[5007307,"Rio Negro"],[5007406,"Rio Verde de Mato Grosso"],[5007505,"Rochedo"],[5007554,"Santa Rita do Pardo"],[5007695,"São Gabriel do Oeste"],[5007703,"Sete Quedas"],[5007802,"Selvíria"],[5007901,"Sidrolândia"],[5007935,"Sonora"],[5007950,"Tacuru"],[5007976,"Taquarussu"],[5008008,"Terenos"],[5008305,"Três Lagoas"],[5008404,"Vicentina"],[5100102,"Acorizal"],[5100201,"Água Boa"],[5100250,"Alta Floresta"],[5100300,"Alto Araguaia"],[5100359,"Alto Boa Vista"],[5100409,"Alto Garças"],[5100508,"Alto Paraguai"],[5100607,"Alto Taquari"],[5100805,"Apiacás"],[5101001,"Araguaiana"],[5101209,"Araguainha"],[5101258,"Araputanga"],[5101308,"Arenápolis"],[5101407,"Aripuanã"],[5101605,"Barão de Melgaço"],[5101704,"Barra do Bugres"],[5101803,"Barra do Garças"],[5101837,"Boa Esperança do Norte"],[5101852,"Bom Jesus do Araguaia"],[5101902,"Brasnorte"],[5102504,"Cáceres"],[5102603,"Campinápolis"],[5102637,"Campo Novo do Parecis"],[5102678,"Campo Verde"],[5102686,"Campos de Júlio"],[5102694,"Canabrava do Norte"],[5102702,"Canarana"],[5102793,"Carlinda"],[5102850,"Castanheira"],[5103007,"Chapada dos Guimarães"],[5103056,"Cláudia"],[5103106,"Cocalinho"],[5103205,"Colíder"],[5103254,"Colniza"],[5103304,"Comodoro"],[5103353,"Confresa"],[5103361,"Conquista D''Oeste"],[5103379,"Cotriguaçu"],[5103403,"Cuiabá"],[5103437,"Curvelândia"],[5103452,"Denise"],[5103502,"Diamantino"],[5103601,"Dom Aquino"],[5103700,"Feliz Natal"],[5103809,"Figueirópolis D''Oeste"],[5103858,"Gaúcha do Norte"],[5103908,"General Carneiro"],[5103957,"Glória D''Oeste"],[5104104,"Guarantã do Norte"],[5104203,"Guiratinga"],[5104500,"Indiavaí"],[5104526,"Ipiranga do Norte"],[5104542,"Itanhangá"],[5104559,"Itaúba"],[5104609,"Itiquira"],[5104807,"Jaciara"],[5104906,"Jangada"],[5105002,"Jauru"],[5105101,"Juara"],[5105150,"Juína"],[5105176,"Juruena"],[5105200,"Juscimeira"],[5105234,"Lambari D''Oeste"],[5105259,"Lucas do Rio Verde"],[5105309,"Luciara"],[5105507,"Vila Bela da Santíssima Trindade"],[5105580,"Marcelândia"],[5105606,"Matupá"],[5105622,"Mirassol d''Oeste"],[5105903,"Nobres"],[5106000,"Nortelândia"],[5106109,"Nossa Senhora do Livramento"],[5106158,"Nova Bandeirantes"],[5106174,"Nova Nazaré"],[5106182,"Nova Lacerda"],[5106190,"Nova Santa Helena"],[5106208,"Nova Brasilândia"],[5106216,"Nova Canaã do Norte"],[5106224,"Nova Mutum"],[5106232,"Nova Olímpia"],[5106240,"Nova Ubiratã"],[5106257,"Nova Xavantina"],[5106265,"Novo Mundo"],[5106273,"Novo Horizonte do Norte"],[5106281,"Novo São Joaquim"],[5106299,"Paranaíta"],[5106307,"Paranatinga"],[5106315,"Novo Santo Antônio"],[5106372,"Pedra Preta"],[5106422,"Peixoto de Azevedo"],[5106455,"Planalto da Serra"],[5106505,"Poconé"],[5106653,"Pontal do Araguaia"],[5106703,"Ponte Branca"],[5106752,"Pontes e Lacerda"],[5106778,"Porto Alegre do Norte"],[5106802,"Porto dos Gaúchos"],[5106828,"Porto Esperidião"],[5106851,"Porto Estrela"],[5107008,"Poxoréu"],[5107040,"Primavera do Leste"],[5107065,"Querência"],[5107107,"São José dos Quatro Marcos"],[5107156,"Reserva do Cabaçal"],[5107180,"Ribeirão Cascalheira"],[5107198,"Ribeirãozinho"],[5107206,"Rio Branco"],[5107248,"Santa Carmem"],[5107263,"Santo Afonso"],[5107297,"São José do Povo"],[5107305,"São José do Rio Claro"],[5107354,"São José do Xingu"],[5107404,"São Pedro da Cipa"],[5107578,"Rondolândia"],[5107602,"Rondonópolis"],[5107701,"Rosário Oeste"],[5107743,"Santa Cruz do Xingu"],[5107750,"Salto do Céu"],[5107768,"Santa Rita do Trivelato"],[5107776,"Santa Terezinha"],[5107792,"Santo Antônio do Leste"],[5107800,"Santo Antônio de Leverger"],[5107859,"São Félix do Araguaia"],[5107875,"Sapezal"],[5107883,"Serra Nova Dourada"],[5107909,"Sinop"],[5107925,"Sorriso"],[5107941,"Tabaporã"],[5107958,"Tangará da Serra"],[5108006,"Tapurah"],[5108055,"Terra Nova do Norte"],[5108105,"Tesouro"],[5108204,"Torixoréu"],[5108303,"União do Sul"],[5108352,"Vale de São Domingos"],[5108402,"Várzea Grande"],[5108501,"Vera"],[5108600,"Vila Rica"],[5108808,"Nova Guarita"],[5108857,"Nova Marilândia"],[5108907,"Nova Maringá"],[5108956,"Nova Monte Verde"],[5200050,"Abadia de Goiás"],[5200100,"Abadiânia"],[5200134,"Acreúna"],[5200159,"Adelândia"],[5200175,"Água Fria de Goiás"],[5200209,"Água Limpa"],[5200258,"Águas Lindas de Goiás"],[5200308,"Alexânia"],[5200506,"Aloândia"],[5200555,"Alto Horizonte"],[5200605,"Alto Paraíso de Goiás"],[5200803,"Alvorada do Norte"],[5200829,"Amaralina"],[5200852,"Americano do Brasil"],[5200902,"Amorinópolis"],[5201108,"Anápolis"],[5201207,"Anhanguera"],[5201306,"Anicuns"],[5201405,"Aparecida de Goiânia"],[5201454,"Aparecida do Rio Doce"],[5201504,"Aporé"],[5201603,"Araçu"],[5201702,"Aragarças"],[5201801,"Aragoiânia"],[5202155,"Araguapaz"],[5202353,"Arenópolis"],[5202502,"Aruanã"],[5202601,"Aurilândia"],[5202809,"Avelinópolis"],[5203104,"Baliza"],[5203203,"Barro Alto"],[5203302,"Bela Vista de Goiás"],[5203401,"Bom Jardim de Goiás"],[5203500,"Bom Jesus de Goiás"],[5203559,"Bonfinópolis"],[5203575,"Bonópolis"],[5203609,"Brazabrantes"],[5203807,"Britânia"],[5203906,"Buriti Alegre"],[5203939,"Buriti de Goiás"],[5203962,"Buritinópolis"],[5204003,"Cabeceiras"],[5204102,"Cachoeira Alta"],[5204201,"Cachoeira de Goiás"],[5204250,"Cachoeira Dourada"],[5204300,"Caçu"],[5204409,"Caiapônia"],[5204508,"Caldas Novas"],[5204557,"Caldazinha"],[5204607,"Campestre de Goiás"],[5204656,"Campinaçu"],[5204706,"Campinorte"],[5204805,"Campo Alegre de Goiás"],[5204854,"Campo Limpo de Goiás"],[5204904,"Campos Belos"],[5204953,"Campos Verdes"],[5205000,"Carmo do Rio Verde"],[5205059,"Castelândia"],[5205109,"Catalão"],[5205208,"Caturaí"],[5205307,"Cavalcante"],[5205406,"Ceres"],[5205455,"Cezarina"],[5205471,"Chapadão do Céu"],[5205497,"Cidade Ocidental"],[5205513,"Cocalzinho de Goiás"],[5205521,"Colinas do Sul"],[5205703,"Córrego do Ouro"],[5205802,"Corumbá de Goiás"],[5205901,"Corumbaíba"],[5206206,"Cristalina"],[5206305,"Cristianópolis"],[5206404,"Crixás"],[5206503,"Cromínia"],[5206602,"Cumari"],[5206701,"Damianópolis"],[5206800,"Damolândia"],[5206909,"Davinópolis"],[5207105,"Diorama"],[5207253,"Doverlândia"],[5207352,"Edealina"],[5207402,"Edéia"],[5207501,"Estrela do Norte"],[5207535,"Faina"],[5207600,"Fazenda Nova"],[5207808,"Firminópolis"],[5207907,"Flores de Goiás"],[5208004,"Formosa"],[5208103,"Formoso"],[5208152,"Gameleira de Goiás"],[5208301,"Divinópolis de Goiás"],[5208400,"Goianápolis"],[5208509,"Goiandira"],[5208608,"Goianésia"],[5208707,"Goiânia"],[5208806,"Goianira"],[5208905,"Goiás"],[5209101,"Goiatuba"],[5209150,"Gouvelândia"],[5209200,"Guapó"],[5209291,"Guaraíta"],[5209408,"Guarani de Goiás"],[5209457,"Guarinos"],[5209606,"Heitoraí"],[5209705,"Hidrolândia"],[5209804,"Hidrolina"],[5209903,"Iaciara"],[5209937,"Inaciolândia"],[5209952,"Indiara"],[5210000,"Inhumas"],[5210109,"Ipameri"],[5210158,"Ipiranga de Goiás"],[5210208,"Iporá"],[5210307,"Israelândia"],[5210406,"Itaberaí"],[5210562,"Itaguari"],[5210604,"Itaguaru"],[5210802,"Itajá"],[5210901,"Itapaci"],[5211008,"Itapirapuã"],[5211206,"Itapuranga"],[5211305,"Itarumã"],[5211404,"Itauçu"],[5211503,"Itumbiara"],[5211602,"Ivolândia"],[5211701,"Jandaia"],[5211800,"Jaraguá"],[5211909,"Jataí"],[5212006,"Jaupaci"],[5212055,"Jesúpolis"],[5212105,"Joviânia"],[5212204,"Jussara"],[5212253,"Lagoa Santa"],[5212303,"Leopoldo de Bulhões"],[5212501,"Luziânia"],[5212600,"Mairipotaba"],[5212709,"Mambaí"],[5212808,"Mara Rosa"],[5212907,"Marzagão"],[5212956,"Matrinchã"],[5213004,"Maurilândia"],[5213053,"Mimoso de Goiás"],[5213087,"Minaçu"],[5213103,"Mineiros"],[5213400,"Moiporá"],[5213509,"Monte Alegre de Goiás"],[5213707,"Montes Claros de Goiás"],[5213756,"Montividiu"],[5213772,"Montividiu do Norte"],[5213806,"Morrinhos"],[5213855,"Morro Agudo de Goiás"],[5213905,"Mossâmedes"],[5214002,"Mozarlândia"],[5214051,"Mundo Novo"],[5214101,"Mutunópolis"],[5214408,"Nazário"],[5214507,"Nerópolis"],[5214606,"Niquelândia"],[5214705,"Nova América"],[5214804,"Nova Aurora"],[5214838,"Nova Crixás"],[5214861,"Nova Glória"],[5214879,"Nova Iguaçu de Goiás"],[5214903,"Nova Roma"],[5215009,"Nova Veneza"],[5215207,"Novo Brasil"],[5215231,"Novo Gama"],[5215256,"Novo Planalto"],[5215306,"Orizona"],[5215405,"Ouro Verde de Goiás"],[5215504,"Ouvidor"],[5215603,"Padre Bernardo"],[5215652,"Palestina de Goiás"],[5215702,"Palmeiras de Goiás"],[5215801,"Palmelo"],[5215900,"Palminópolis"],[5216007,"Panamá"],[5216304,"Paranaiguara"],[5216403,"Paraúna"],[5216452,"Perolândia"],[5216809,"Petrolina de Goiás"],[5216908,"Pilar de Goiás"],[5217104,"Piracanjuba"],[5217203,"Piranhas"],[5217302,"Pirenópolis"],[5217401,"Pires do Rio"],[5217609,"Planaltina"],[5217708,"Pontalina"],[5218003,"Porangatu"],[5218052,"Porteirão"],[5218102,"Portelândia"],[5218300,"Posse"],[5218391,"Professor Jamil"],[5218508,"Quirinópolis"],[5218607,"Rialma"],[5218706,"Rianápolis"],[5218789,"Rio Quente"],[5218805,"Rio Verde"],[5218904,"Rubiataba"],[5219001,"Sanclerlândia"],[5219100,"Santa Bárbara de Goiás"],[5219209,"Santa Cruz de Goiás"],[5219258,"Santa Fé de Goiás"],[5219308,"Santa Helena de Goiás"],[5219357,"Santa Isabel"],[5219407,"Santa Rita do Araguaia"],[5219456,"Santa Rita do Novo Destino"],[5219506,"Santa Rosa de Goiás"],[5219605,"Santa Tereza de Goiás"],[5219704,"Santa Terezinha de Goiás"],[5219712,"Santo Antônio da Barra"],[5219738,"Santo Antônio de Goiás"],[5219753,"Santo Antônio do Descoberto"],[5219803,"São Domingos"],[5219902,"São Francisco de Goiás"],[5220009,"São João d''Aliança"],[5220058,"São João da Paraúna"],[5220108,"São Luís de Montes Belos"],[5220157,"São Luiz do Norte"],[5220207,"São Miguel do Araguaia"],[5220264,"São Miguel do Passa Quatro"],[5220280,"São Patrício"],[5220405,"São Simão"],[5220454,"Senador Canedo"],[5220504,"Serranópolis"],[5220603,"Silvânia"],[5220686,"Simolândia"],[5220702,"Sítio d''Abadia"],[5221007,"Taquaral de Goiás"],[5221080,"Teresina de Goiás"],[5221197,"Terezópolis de Goiás"],[5221304,"Três Ranchos"],[5221403,"Trindade"],[5221452,"Trombas"],[5221502,"Turvânia"],[5221551,"Turvelândia"],[5221577,"Uirapuru"],[5221601,"Uruaçu"],[5221700,"Uruana"],[5221809,"Urutaí"],[5221858,"Valparaíso de Goiás"],[5221908,"Varjão"],[5222005,"Vianópolis"],[5222054,"Vicentinópolis"],[5222203,"Vila Boa"],[5222302,"Vila Propício"],[5300108,"Brasília"]]'::jsonb) as t(r)
join public.brasil_estados e on e.codigo_ibge = ((r ->> 0)::int / 100000)
on conflict (codigo_ibge) do update set nome = excluded.nome, uf = excluded.uf;

update public.brasil_municipios m set capital = true
from public.brasil_estados e
where e.capital_codigo = m.codigo_ibge and not m.capital;

-- Os 40 links da aba Caminhos ganham o código IBGE do município.
-- "Caieras" estava grafado assim na planilha (é Caieiras/SP) e Cascavel
-- é a do Paraná (o link aponta para cascavel.atende.net, sistema usado no PR).
update public.legalizacao_cidades_links set municipio_codigo = 2901205 where cidade_normalizada = 'ANAGE' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3200607 where cidade_normalizada = 'ARACRUZ' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3104007 where cidade_normalizada = 'ARAXA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3106200 where cidade_normalizada = 'BELO HORIZONTE' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3507605 where cidade_normalizada = 'BRAGANCA PAULISTA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 5300108 where cidade_normalizada = 'BRASILIA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3509007 where cidade_normalizada = 'CAIERAS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3509205 where cidade_normalizada = 'CAJAMAR' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 2905701 where cidade_normalizada = 'CAMACARI' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3509502 where cidade_normalizada = 'CAMPINAS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 4104808 where cidade_normalizada = 'CASCAVEL' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3513009 where cidade_normalizada = 'COTIA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3515186 where cidade_normalizada = 'ESPIRITO SANTO DO PINHAL' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 4205407 where cidade_normalizada = 'FLORIANOPOLIS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 5208608 where cidade_normalizada = 'GOIANESIA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3518800 where cidade_normalizada = 'GUARULHOS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3519600 where cidade_normalizada = 'IBITINGA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3520400 where cidade_normalizada = 'ILHABELA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3520509 where cidade_normalizada = 'INDAIATUBA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3523404 where cidade_normalizada = 'ITATIBA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3524006 where cidade_normalizada = 'ITUPEVA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3525201 where cidade_normalizada = 'JARINU' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3525904 where cidade_normalizada = 'JUNDIAI' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3527306 where cidade_normalizada = 'LOUVEIRA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 1302603 where cidade_normalizada = 'MANAUS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3538709 where cidade_normalizada = 'PIRACICABA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3304557 where cidade_normalizada = 'RIO DE JANEIRO' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3547809 where cidade_normalizada = 'SANTO ANDRE' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3548500 where cidade_normalizada = 'SANTOS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3548708 where cidade_normalizada = 'SAO BERNARDO DO CAMPO' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3549904 where cidade_normalizada = 'SAO JOSE DOS CAMPOS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3550308 where cidade_normalizada = 'SAO PAULO' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3552205 where cidade_normalizada = 'SOROCABA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3552403 where cidade_normalizada = 'SUMARE' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3305802 where cidade_normalizada = 'TERESOPOLIS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3556206 where cidade_normalizada = 'VALINHOS' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3556503 where cidade_normalizada = 'VARZEA PAULISTA' and municipio_codigo is null;
update public.legalizacao_cidades_links set municipio_codigo = 3556701 where cidade_normalizada = 'VINHEDO' and municipio_codigo is null;

-- Links oficiais conferidos em out/2026 (só entram os que responderam).
insert into public.referencias_links (escopo, uf, categoria, titulo, url, ordem)
select v.escopo, v.uf, v.categoria, v.titulo, v.url, v.ordem
from (values
  ('nacional', null, 'Abertura e alteração de empresas', 'REDESIM — registro e licenciamento de empresas', 'https://www.gov.br/empresas-e-negocios/pt-br/redesim', 1),
  ('nacional', null, 'Junta Comercial', 'DREI — lista das Juntas Comerciais de todos os estados', 'https://www.gov.br/empresas-e-negocios/pt-br/drei/juntas-comerciais', 2),
  ('nacional', null, 'Receita Federal', 'Comprovante de inscrição e situação cadastral do CNPJ', 'https://solucoes.receita.fazenda.gov.br/Servicos/cnpjreva/Cnpjreva_Solicitacao.asp', 3),
  ('nacional', null, 'Certidões', 'CNDT — Certidão Negativa de Débitos Trabalhistas (TST)', 'https://cndt-certidao.tst.jus.br/inicio.faces', 4),
  ('nacional', null, 'Certidões', 'CRF — Certificado de Regularidade do FGTS (Caixa)', 'https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf', 5),
  ('nacional', null, 'Saúde', 'CNES — Cadastro Nacional de Estabelecimentos de Saúde', 'https://cnes.datasus.gov.br', 6),
  ('estado', 'AC', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.juceac.ac.gov.br', 1),
  ('estado', 'BA', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.juceb.ba.gov.br', 1),
  ('estado', 'ES', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.jucees.es.gov.br', 1),
  ('estado', 'GO', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.juceg.go.gov.br', 1),
  ('estado', 'MG', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.jucemg.mg.gov.br', 1),
  ('estado', 'MS', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.jucems.ms.gov.br', 1),
  ('estado', 'MT', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.jucemat.mt.gov.br', 1),
  ('estado', 'PE', 'Junta Comercial', 'Junta Comercial do estado', 'https://portal.jucepe.pe.gov.br', 1),
  ('estado', 'PI', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.jucepi.pi.gov.br', 1),
  ('estado', 'PR', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.juntacomercial.pr.gov.br', 1),
  ('estado', 'RJ', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.jucerja.rj.gov.br', 1),
  ('estado', 'RO', 'Junta Comercial', 'Junta Comercial do estado', 'https://rondonia.ro.gov.br/jucer', 1),
  ('estado', 'RR', 'Junta Comercial', 'Junta Comercial do estado', 'https://jucerr.rr.gov.br', 1),
  ('estado', 'RS', 'Junta Comercial', 'Junta Comercial do estado', 'https://jucisrs.rs.gov.br', 1),
  ('estado', 'SC', 'Junta Comercial', 'Junta Comercial do estado', 'https://www.jucesc.sc.gov.br', 1),
  ('estado', 'AC', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://sefaz.ac.gov.br', 2),
  ('estado', 'AL', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.sefaz.al.gov.br', 2),
  ('estado', 'CE', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.sefaz.ce.gov.br', 2),
  ('estado', 'DF', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.receita.fazenda.df.gov.br', 2),
  ('estado', 'ES', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://sefaz.es.gov.br', 2),
  ('estado', 'GO', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://goias.gov.br/economia', 2),
  ('estado', 'MG', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.fazenda.mg.gov.br', 2),
  ('estado', 'MS', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.sefaz.ms.gov.br', 2),
  ('estado', 'PE', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.sefaz.pe.gov.br', 2),
  ('estado', 'PR', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.fazenda.pr.gov.br', 2),
  ('estado', 'RJ', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.fazenda.rj.gov.br', 2),
  ('estado', 'RR', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.sefaz.rr.gov.br', 2),
  ('estado', 'RS', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://receita.fazenda.rs.gov.br', 2),
  ('estado', 'SC', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://www.sef.sc.gov.br', 2),
  ('estado', 'SP', 'Secretaria da Fazenda', 'Secretaria da Fazenda (SEFAZ)', 'https://portal.fazenda.sp.gov.br', 2)
) as v(escopo, uf, categoria, titulo, url, ordem)
where not exists (
  select 1 from public.referencias_links r
  where r.escopo = v.escopo and r.uf is not distinct from v.uf and r.url = v.url);


-- ---------------------------------------------------------------------
-- 0021_forum_tempo_real.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0021 — Fórum em tempo real
-- ---------------------------------------------------------------------
-- O feed avisa "N posts novos" e a conversa recebe respostas sem
-- recarregar. O Realtime respeita a RLS de cada assinante: quem não tem a
-- tela "Fórum da Meta" não recebe nada.
-- =====================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'forum_posts') then
    alter publication supabase_realtime add table public.forum_posts;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 0022_integracao_ficha_e_tempo_real.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0022 — Integração: ficha mesclada; tempo real do calendário
-- ---------------------------------------------------------------------
-- A ficha do cliente é comum a todos os departamentos e cada um a edita
-- durante a própria reunião. Gravar o JSON inteiro faria o último a salvar
-- apagar o que o outro acabou de digitar; o app antigo mandava só os campos
-- alterados (merge do Firestore). Esta função faz o mesmo no Postgres.
--
-- SECURITY INVOKER: a RLS de `integracoes` continua valendo — só quem tem a
-- tela "Integração de Clientes" consegue atualizar.
-- =====================================================================

create or replace function public.integracao_atualizar_ficha(p_id text, p_campos jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  update public.integracoes
     set ficha = coalesce(ficha, '{}'::jsonb) || coalesce(p_campos, '{}'::jsonb)
   where id = p_id
     and jsonb_typeof(coalesce(p_campos, '{}'::jsonb)) = 'object'
  returning ficha;
$$;

revoke all on function public.integracao_atualizar_ficha(text, jsonb) from public, anon;
grant execute on function public.integracao_atualizar_ficha(text, jsonb) to authenticated;

-- Tempo real: "Passagem para os departamentos" atualiza sozinha quando
-- outro departamento finaliza, e o calendário mostra na hora o que um
-- colega concluiu ou cadastrou. O Realtime respeita a RLS de cada assinante.
do $$
declare
  v_tabela text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_tabela in array array['integracao_departamentos', 'integracoes',
                                    'calendario_conclusoes', 'calendario_eventos', 'calendario_regras'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tabela) then
        execute format('alter publication supabase_realtime add table public.%I', v_tabela);
      end if;
    end loop;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 0023_designacao_somente_futuro.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0023 — Designação no calendário: só o que ainda vai vencer
-- ---------------------------------------------------------------------
-- "Se for colocado algo no nome daquela pessoa, apareça" continua valendo,
-- mas um compromisso com data no passado não gera notificação. Sem isso, a
-- importação do histórico do Portal Meta Plano (Apps Script) encheria o
-- sino de cada colaborador com meses de compromissos já encerrados.
-- =====================================================================

create or replace function public.notificar_designacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ator uuid := (select auth.uid());
  v_ator_nome text := coalesce((select nome from public.profiles where id = (select auth.uid())), 'O portal');
begin
  if tg_table_name = 'legalizacao_processos' then
    if new.responsavel_id is not null
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'processo', 'processo_designado',
        'Processo no seu nome: ' || new.empresa,
        concat_ws(' · ', v_ator_nome || ' designou para você', new.tipo_servico, new.orgao,
                  case when new.prazo is not null then 'prazo ' || to_char(new.prazo, 'DD/MM/YYYY') end),
        '/controle-legalizacao?processo=' || new.id, 'normal', v_ator,
        'legalizacao_processos', new.id::text, new.prazo, null, '{}'::jsonb, false);
    elsif tg_op = 'UPDATE' and new.responsavel_id is not null
          and old.status is distinct from new.status then
      perform public.notificar(
        new.responsavel_id, 'processo', 'processo_status',
        new.empresa || ': status mudou para ' || new.status,
        v_ator_nome || ' alterou o status (antes: ' || coalesce(old.status, '—') || ').',
        '/controle-legalizacao?processo=' || new.id, 'baixa', v_ator,
        'legalizacao_processos', new.id::text, new.prazo, 'status:processo:' || new.id, '{}'::jsonb, true);
    end if;

  elsif tg_table_name = 'atribuicoes' then
    if new.responsavel_id is not null and new.ativa
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'atribuicao', 'atribuicao_designada',
        'Nova responsabilidade: ' || new.titulo,
        v_ator_nome || ' atribuiu a você. Primeiro prazo: ' || to_char(new.proximo_prazo, 'DD/MM/YYYY') || '.',
        '/atribuicoes', 'normal', v_ator, 'atribuicoes', new.id::text, new.proximo_prazo,
        null, '{}'::jsonb, false);
    end if;

  elsif tg_table_name = 'calendario_eventos' then
    -- Compromisso que já passou não vira aviso (importação do app antigo e
    -- ajustes de histórico não enchem o sino de ninguém). O que se repete
    -- continua valendo daqui para frente, então avisa.
    if new.responsavel_id is not null
       and (new.data >= current_date or new.recorrencia <> 'nenhuma')
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'calendario', 'calendario_designado',
        case when new.tipo = 'Demanda' then 'Demanda designada para você: '
             when new.tipo like 'Reunião%' then new.tipo || ': '
             else 'Compromisso no seu nome: ' end || new.titulo,
        concat_ws(' · ', v_ator_nome || ' designou',
                  case when new.data_inicio is not null
                       then 'de ' || to_char(new.data_inicio, 'DD/MM') || ' a ' || to_char(new.data, 'DD/MM/YYYY')
                       else 'prazo ' || to_char(new.data, 'DD/MM/YYYY') end,
                  new.departamento),
        '/calendario?data=' || to_char(new.data, 'YYYY-MM-DD') || '&item=e:' || new.id || ':' || to_char(new.data, 'YYYY-MM-DD'),
        'normal', v_ator, 'calendario_eventos', new.id, new.data, null, '{}'::jsonb, false);
    end if;

  elsif tg_table_name = 'calendario_regras' then
    if new.responsavel_id is not null
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'calendario', 'calendario_regra_designada',
        'Obrigação fixa no seu nome: ' || new.nome,
        v_ator_nome || ' definiu você como responsável (' || new.departamento || ').',
        '/calendario?aba=regras', 'normal', v_ator, 'calendario_regras', new.id, null,
        null, '{}'::jsonb, false);
    end if;

  elsif tg_table_name = 'legalizacao_empresas' then
    if new.responsavel_id is not null
       and (tg_op = 'INSERT' or old.responsavel_id is distinct from new.responsavel_id) then
      perform public.notificar(
        new.responsavel_id, 'atribuicao', 'empresa_designada',
        'Empresa sob sua responsabilidade: ' || new.razao_social,
        v_ator_nome || ' definiu você como responsável por esta empresa.',
        '/legalizacao?empresa=' || new.id, 'normal', v_ator, 'legalizacao_empresas', new.id::text,
        null, null, '{}'::jsonb, false);
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.notificar_designacao() from public, anon, authenticated;


-- ---------------------------------------------------------------------
-- 0024_permissoes_colunas_e_opcoes.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0024 — Permissões dos novos módulos, estrutura das planilhas
--                    só para administradores e opções reutilizáveis
-- ---------------------------------------------------------------------
-- 1. Catálogo: uma permissão de tela por módulo novo (tarefas, prospecção,
--    chat, conhecimento, ferramentas) e as de dados que cada um precisa.
-- 2. "Somente administradores criam, editam ou excluem colunas inteiras":
--    a política de `planilha_colunas` passa a exigir is_admin() — preencher
--    células continua dependendo só das permissões de edição de registros.
-- 3. Opções de campos de seleção: a tabela que já alimentava o Controle
--    Legalização vira o serviço único de listas do portal. Toda lista tem
--    "Adicionar outro"; as opções padrão do sistema são protegidas; excluir
--    uma opção em uso exige dizer por qual valor substituir.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Permissões
-- ---------------------------------------------------------------------
insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('tela.tarefas',        'Tarefas e lembretes',     'Quadro Kanban: criar tarefas, mover cartões, comentar e anexar.', 'telas', '/tarefas', false, 5),
  ('tela.prospeccao',     'Prospecção (CRM)',        'Funil comercial, leads, contatos e indicadores.', 'telas', '/prospeccao', false, 6),
  ('tela.chat',           'Chat interno',            'Conversas individuais e em grupo com os colegas.', 'telas', '/chat', false, 7),
  ('tela.conhecimento',   'Central de conhecimento', 'Tutoriais, procedimentos passo a passo e arquivos de consulta.', 'telas', '/conhecimento', false, 8),
  ('tela.ferramentas',    'Ferramentas',             'Calculadoras tributárias e trabalhistas.', 'telas', '/ferramentas', false, 9),
  ('dados.tarefas.gerenciar',     'Gerenciar tarefas de todos',  'Editar, mover e excluir qualquer tarefa do quadro (sem isso, só as que criou ou em que é responsável).', 'dados', null, false, 60),
  ('dados.prospeccao.editar',     'Editar a prospecção',         'Cadastrar e alterar leads, registrar contatos, propostas e próximas ações.', 'dados', null, false, 61),
  ('dados.prospeccao.excluir',    'Excluir leads',               'Apagar um lead inteiro com o histórico.', 'dados', null, false, 62),
  ('dados.conhecimento.editar',   'Escrever na Central de conhecimento', 'Criar e editar tutoriais, procedimentos, categorias e enviar arquivos.', 'dados', null, false, 63),
  ('dados.conhecimento.excluir',  'Excluir conteúdos da Central',        'Apagar tutoriais, procedimentos e arquivos.', 'dados', null, false, 64),
  ('dados.ferramentas.tabelas',   'Atualizar tabelas das calculadoras',  'Alterar faixas, alíquotas e valores de referência usados nas ferramentas.', 'dados', null, true, 65)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem, ativo = true;

-- Estrutura das planilhas: exclusiva de administradores.
update public.permissoes_catalogo
   set somente_admin = true,
       rotulo = 'Criar, editar e excluir colunas',
       descricao = 'Alterar a estrutura das planilhas (colunas inteiras). Exclusivo de administradores.'
 where chave = 'dados.planilha.colunas';

alter policy planilha_colunas_escrita on public.planilha_colunas
  using (public.is_admin())
  with check (public.is_admin());

-- Quem já usa o portal recebe as telas de uso geral (o administrador ajusta
-- depois em Usuários e permissões). Contas sem nenhuma permissão continuam sem.
insert into public.usuario_permissoes (usuario_id, chave)
select p.id, c.chave
from public.profiles p
cross join (values ('tela.tarefas'), ('tela.chat'), ('tela.conhecimento'), ('tela.ferramentas')) as c(chave)
where p.ativo and p.role <> 'admin'
  and exists (select 1 from public.usuario_permissoes up where up.usuario_id = p.id)
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 2. Opções reutilizáveis
-- ---------------------------------------------------------------------
alter table public.legalizacao_opcoes
  add column if not exists padrao boolean not null default false,
  add column if not exists created_by uuid references public.profiles (id) on delete set null default auth.uid();

comment on table public.legalizacao_opcoes is
  'Serviço único de listas de seleção do portal (grupo → valores). `padrao` = opção do sistema, protegida contra exclusão.';

-- Tudo que já existia veio das planilhas ou das migrations: é padrão.
update public.legalizacao_opcoes set padrao = true where not padrao and created_at < now();

/** De qual coluna cada lista é — é o que permite saber se uma opção está em uso. */
create table if not exists public.opcoes_grupos (
  grupo      text primary key,
  rotulo     text not null,
  tabela     text,
  coluna     text,
  -- A base de Legalização guarda os valores em maiúsculas, como na planilha.
  maiusculas boolean not null default false
);

comment on table public.opcoes_grupos is
  'Listas de seleção existentes e a coluna que cada uma alimenta (para checar dependências ao excluir).';

alter table public.opcoes_grupos enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'opcoes_grupos' and policyname = 'opcoes_grupos_select') then
    create policy opcoes_grupos_select on public.opcoes_grupos
      for select to authenticated using (public.is_active());
  end if;
end $$;

insert into public.opcoes_grupos (grupo, rotulo, tabela, coluna, maiusculas) values
  ('processo_status',        'Status do processo',        'legalizacao_processos', 'status', false),
  ('processo_tipo_servico',  'Tipo de serviço',           'legalizacao_processos', 'tipo_servico', false),
  ('processo_orgao',         'Órgão do processo',         'legalizacao_processos', 'orgao', false),
  ('processo_proxima_acao',  'Próxima ação',              'legalizacao_processos', 'proxima_acao', false),
  ('processo_indicador',     'Indicador',                 'legalizacao_processos', 'indicador', false),
  ('empresa_status',         'Status da empresa',         'legalizacao_empresas', 'status', true),
  ('empresa_tributacao',     'Tributação',                'legalizacao_empresas', 'tributacao', true),
  ('empresa_estabelecido',   'Estabelecido',              'legalizacao_empresas', 'estabelecido', true),
  ('empresa_alvara',         'Alvará',                    'legalizacao_empresas', 'alvara', true),
  ('empresa_avcb_clcb',      'AVCB / CLCB',               'legalizacao_empresas', 'avcb_clcb', true),
  ('empresa_lta',            'LTA',                       'legalizacao_empresas', 'lta', true),
  ('empresa_cnes',           'CNES',                      'legalizacao_empresas', 'cnes', true),
  ('empresa_cetesb',         'CETESB',                    'legalizacao_empresas', 'cetesb', true),
  ('empresa_amlurb_tx_lixo', 'AMLURB (TX Lixo)',          'legalizacao_empresas', 'amlurb_tx_lixo', true),
  ('empresa_vigilancia_sanitaria', 'Vigilância Sanitária', 'legalizacao_empresas', 'vigilancia_sanitaria', true),
  ('empresa_extramuros',     'Extramuros',                'legalizacao_empresas', 'extramuros', true),
  ('profissional',           'Profissional',              'legalizacao_empresas', 'profissional', false),
  ('orgao',                  'Órgão de classe',           'legalizacao_empresas', 'orgao', false),
  ('empresa_motivo_saida',   'Motivo da saída',           'legalizacao_empresas', 'motivo_saida', false),
  ('movimentacao_tipo',      'Tipo de movimentação',      'empresa_movimentacoes', 'tipo', false),
  ('lead_origem',            'Origem do lead',            'prospeccao_leads', 'origem', false),
  ('lead_segmento',          'Segmento de atuação',       'prospeccao_leads', 'segmento', false),
  ('lead_motivo_perda',      'Motivo da perda',           'prospeccao_leads', 'motivo_perda', false),
  ('tarefa_categoria',       'Categoria da tarefa',       'tarefas', 'categoria', false)
on conflict (grupo) do update
  set rotulo = excluded.rotulo, tabela = excluded.tabela, coluna = excluded.coluna, maiusculas = excluded.maiusculas;

-- Opções padrão. "HÍBRIDO" entra na tributação, como pedido.
insert into public.legalizacao_opcoes (grupo, valor, ordem, padrao)
select g.grupo, v.valor, v.ordem, true
from (values
  ('empresa_status',     array['ATIVO', 'SUSPENSO', 'INATIVO', 'BAIXADO']),
  ('empresa_tributacao', array['MEI', 'SIMPLES', 'LUCRO PRESUMIDO', 'LUCRO REAL', 'HÍBRIDO', 'NÃO OPTANTE', 'DOMESTICA']),
  ('empresa_estabelecido', array['SIM', 'NÃO', 'NA']),
  ('empresa_alvara',     array['SIM', 'NÃO', 'NA']),
  ('empresa_avcb_clcb',  array['SIM', 'NÃO', 'NA', 'VENCIDA', 'NÃO EMITIDO', 'NÃO PAGO', 'EM ANÁLISE']),
  ('empresa_lta',        array['SIM', 'NÃO', 'NA', 'VENCIDA', 'NÃO EMITIDO', 'NÃO PAGO', 'EM ANÁLISE']),
  ('empresa_cnes',       array['SIM', 'NÃO', 'NA', 'VENCIDA', 'NÃO EMITIDO', 'NÃO PAGO', 'EM ANÁLISE']),
  ('empresa_cetesb',     array['SIM', 'NÃO', 'NA', 'VENCIDA', 'NÃO EMITIDO', 'NÃO PAGO', 'EM ANÁLISE']),
  ('empresa_amlurb_tx_lixo', array['SIM', 'NÃO', 'NA', 'VENCIDA', 'NÃO EMITIDO', 'NÃO PAGO', 'EM ANÁLISE']),
  ('empresa_vigilancia_sanitaria', array['SIM', 'NÃO', 'NA', 'VENCIDA', 'NÃO EMITIDO', 'NÃO PAGO', 'EM ANÁLISE']),
  ('empresa_extramuros', array['SIM', 'NÃO', 'NA', 'VENCIDA', 'NÃO EMITIDO', 'NÃO PAGO', 'EM ANÁLISE']),
  ('empresa_motivo_saida', array['Transferência para outra contabilidade', 'Encerramento da empresa (baixa)', 'Solicitação do cliente', 'Inadimplência', 'Rescisão pelo escritório', 'Empresa sem movimento']),
  ('movimentacao_tipo',  array['Entrada de empresa', 'Saída de empresa', 'Reativação', 'Transferência de contabilidade', 'Alteração de regime tributário', 'Alteração de razão social', 'Mudança de endereço', 'Alteração de sócios', 'Alteração de responsável', 'Alteração cadastral', 'Outra movimentação']),
  ('lead_origem',        array['Indicação', 'Prospecção ativa', 'Site', 'Instagram', 'WhatsApp', 'Google', 'LinkedIn', 'Evento', 'Parceiro']),
  ('lead_segmento',      array['Saúde', 'Comércio', 'Serviços', 'Indústria', 'Tecnologia', 'Construção civil', 'Alimentação', 'Educação', 'Terceiro setor']),
  ('lead_motivo_perda',  array['Preço', 'Fechou com concorrente', 'Permaneceu com o contador atual', 'Sem retorno', 'Sem interesse no momento', 'Fora do perfil']),
  ('tarefa_categoria',   array['Fiscal', 'Contábil', 'Departamento Pessoal', 'Legalização', 'Qualidade', 'Administrativo', 'Comercial', 'Cliente'])
) as g(grupo, valores)
cross join lateral unnest(g.valores) with ordinality as v(valor, ordem)
on conflict (grupo, valor) do update set padrao = true;

-- Opção padrão não some nem muda de nome pela interface.
create or replace function public.opcoes_proteger_padrao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Sem sessão = migration/manutenção.
  if (select auth.uid()) is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    if old.padrao then
      raise exception 'A opção "%" é padrão do sistema e não pode ser excluída.', old.valor using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.padrao and (new.valor is distinct from old.valor or new.grupo is distinct from old.grupo or not new.padrao) then
    raise exception 'A opção "%" é padrão do sistema e não pode ser alterada.', old.valor using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.padrao := false;
    new.created_by := (select auth.uid());
  end if;
  return new;
end;
$$;

revoke all on function public.opcoes_proteger_padrao() from public, anon, authenticated;

create or replace trigger trg_opcoes_proteger_padrao
  before insert or update or delete on public.legalizacao_opcoes
  for each row execute function public.opcoes_proteger_padrao();

create or replace trigger trg_audit_opcoes
  after insert or update or delete on public.legalizacao_opcoes
  for each row execute function public.registrar_auditoria();

/** Em quantos registros a opção está sendo usada. */
create or replace function public.opcao_uso(p_grupo text, p_valor text)
returns integer
language plpgsql stable security definer
set search_path = ''
as $$
declare
  g public.opcoes_grupos;
  v_total integer := 0;
begin
  if not public.is_active() then return 0; end if;
  select * into g from public.opcoes_grupos where grupo = p_grupo;
  if g.tabela is null or to_regclass('public.' || quote_ident(g.tabela)) is null then return 0; end if;
  execute format('select count(*) from public.%I where %I = $1', g.tabela, g.coluna) into v_total using p_valor;
  return v_total;
end;
$$;

/** "Adicionar outro": grava a opção nova e devolve o valor como ficou salvo. */
create or replace function public.opcao_adicionar(p_grupo text, p_valor text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  g public.opcoes_grupos;
  v_valor text := regexp_replace(btrim(coalesce(p_valor, '')), '\s+', ' ', 'g');
  v_existente text;
begin
  if not public.tem_permissao('dados.opcoes.gerenciar') then
    raise exception 'Você não tem permissão para adicionar opções às listas.' using errcode = '42501';
  end if;
  select * into g from public.opcoes_grupos where grupo = p_grupo;
  if not found then
    raise exception 'Lista de opções desconhecida: %', p_grupo using errcode = '22023';
  end if;
  if length(v_valor) < 1 or length(v_valor) > 80 then
    raise exception 'A opção precisa ter entre 1 e 80 caracteres.' using errcode = '22023';
  end if;
  if g.maiusculas then v_valor := upper(v_valor); end if;

  select o.valor into v_existente from public.legalizacao_opcoes o
  where o.grupo = p_grupo and lower(o.valor) = lower(v_valor) limit 1;
  if v_existente is not null then
    update public.legalizacao_opcoes set ativo = true where grupo = p_grupo and valor = v_existente and not ativo;
    return v_existente;
  end if;

  insert into public.legalizacao_opcoes (grupo, valor, ordem, padrao)
  values (p_grupo, v_valor, coalesce((select max(ordem) from public.legalizacao_opcoes where grupo = p_grupo), 0) + 1, false);
  return v_valor;
end;
$$;

/**
 * Exclui uma opção personalizada. Se estiver em uso, só exclui quando vier
 * `p_substituir`: o valor que passa a valer nos registros que a usavam
 * (string vazia = deixar o campo em branco).
 */
create or replace function public.opcao_excluir(p_grupo text, p_valor text, p_substituir text default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  g public.opcoes_grupos;
  o public.legalizacao_opcoes;
  v_uso integer;
begin
  if not public.tem_permissao('dados.opcoes.gerenciar') then
    raise exception 'Você não tem permissão para excluir opções das listas.' using errcode = '42501';
  end if;
  select * into o from public.legalizacao_opcoes where grupo = p_grupo and valor = p_valor;
  if not found then
    raise exception 'Opção não encontrada.' using errcode = '22023';
  end if;
  if o.padrao then
    raise exception 'A opção "%" é padrão do sistema e não pode ser excluída.', p_valor using errcode = '42501';
  end if;
  select * into g from public.opcoes_grupos where grupo = p_grupo;
  v_uso := public.opcao_uso(p_grupo, p_valor);

  if v_uso > 0 then
    if p_substituir is null then
      return jsonb_build_object('ok', false, 'em_uso', v_uso);
    end if;
    if p_substituir <> '' and not exists (
      select 1 from public.legalizacao_opcoes where grupo = p_grupo and valor = p_substituir and valor <> p_valor
    ) then
      raise exception 'Escolha uma opção da lista para substituir.' using errcode = '22023';
    end if;
    execute format('update public.%I set %I = $1 where %I = $2', g.tabela, g.coluna, g.coluna)
      using nullif(p_substituir, ''), p_valor;
  end if;

  delete from public.legalizacao_opcoes where id = o.id;
  return jsonb_build_object('ok', true, 'substituidos', v_uso);
end;
$$;

revoke all on function public.opcao_uso(text, text) from public, anon;
revoke all on function public.opcao_adicionar(text, text) from public, anon;
revoke all on function public.opcao_excluir(text, text, text) from public, anon;
grant execute on function public.opcao_uso(text, text) to authenticated;
grant execute on function public.opcao_adicionar(text, text) to authenticated;
grant execute on function public.opcao_excluir(text, text, text) to authenticated;


-- ---------------------------------------------------------------------
-- 0025_agenda_central.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0025 — Agenda central: um só lugar para tudo que tem data
-- ---------------------------------------------------------------------
-- `calendario_eventos` passa a ser a ESTRUTURA CENTRAL de eventos do portal.
-- Além dos compromissos criados no próprio calendário (modulo = 'calendario'),
-- cada módulo publica aqui o que tem data, hora ou prazo — sempre pela mesma
-- função, `agenda_publicar()`, chamada por gatilho na tabela de origem:
--
--   legalizacao_processos  → modulo 'processos'    (prazo do processo)
--   atribuicoes            → modulo 'atribuicoes'  (próximo prazo do ciclo)
--   integracoes            → modulo 'integracao'   (reunião e retornos)
--   legalizacao_empresas   → modulo 'documentos'   (validades — migration 0026)
--   tarefas                → modulo 'tarefas'      (migration 0027)
--   prospeccao_atividades  → modulo 'prospeccao'   (migration 0028)
--
-- Cada evento guarda a origem (tabela + id + chave), com índice único: criar,
-- alterar data/responsável/status ou excluir na origem atualiza o MESMO
-- evento — nunca duplica. Um módulo novo só precisa de um gatilho que chame
-- `agenda_publicar()`; calendário, agenda individual e notificações vêm juntos.
--
-- Os vencimentos do calendário de obrigações conferido no e-Conet ficam em
-- `calendario_regras` com `fonte = 'econet'` e têm um catálogo próprio, que
-- permite restaurá-los sem duplicar (`calendario_sincronizar_econet()`).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas da estrutura central
-- ---------------------------------------------------------------------
alter table public.calendario_eventos
  add column if not exists modulo           text not null default 'calendario',
  add column if not exists origem_tabela    text,
  add column if not exists origem_id        text,
  add column if not exists origem_chave     text not null default '',
  add column if not exists link             text,
  add column if not exists status           text not null default 'pendente',
  add column if not exists participantes    uuid[] not null default '{}',
  -- Permissão exigida para ver o evento na visão da equipe (nula = regra do departamento).
  add column if not exists permissao        text,
  add column if not exists privado          boolean not null default false,
  add column if not exists hora_fim         time,
  -- true: quem conclui é o módulo de origem (tarefa, processo…); false: conclui-se no calendário.
  add column if not exists status_na_origem boolean not null default false,
  add column if not exists avisar           boolean not null default true;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'calendario_eventos_status') then
    alter table public.calendario_eventos
      add constraint calendario_eventos_status check (status in ('pendente', 'concluido', 'cancelado'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'calendario_eventos_origem') then
    alter table public.calendario_eventos
      add constraint calendario_eventos_origem check ((modulo = 'calendario') = (origem_tabela is null));
  end if;
end $$;

create unique index if not exists calendario_eventos_origem_uidx
  on public.calendario_eventos (origem_tabela, origem_id, origem_chave)
  where origem_tabela is not null;
create index if not exists calendario_eventos_participantes_idx on public.calendario_eventos using gin (participantes);
create index if not exists calendario_eventos_modulo_idx on public.calendario_eventos (modulo);

comment on table public.calendario_eventos is
  'Estrutura central de eventos do portal: compromissos do calendário e tudo que os módulos publicam por agenda_publicar().';

alter table public.calendario_regras
  add column if not exists fonte        text not null default 'equipe',
  add column if not exists conferido_em date;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'calendario_regras_fonte') then
    alter table public.calendario_regras
      add constraint calendario_regras_fonte check (fonte in ('econet', 'equipe'));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Quem vê e quem escreve
-- ---------------------------------------------------------------------
-- Ver: o que é meu (responsável, participante, criador) sempre; compromissos
-- do calendário pela regra do departamento; eventos de módulo, na visão da
-- equipe, só com a tela do calendário E a permissão do módulo de origem.
alter policy calendario_eventos_select on public.calendario_eventos
  using (
    public.is_active() and (
      responsavel_id = (select auth.uid())
      or (select auth.uid()) = any (participantes)
      or created_by = (select auth.uid())
      or (modulo = 'calendario' and public.cal_pode_ver(departamento, visivel_para))
      or (modulo <> 'calendario' and not privado
          and public.tem_permissao('tela.calendario')
          and (permissao is null or public.tem_permissao(permissao)))
    )
  );

-- Escrever direto: só compromissos do próprio calendário. Evento de módulo
-- nasce e muda pela origem (funções SECURITY DEFINER abaixo).
alter policy calendario_eventos_insert on public.calendario_eventos
  with check (modulo = 'calendario' and origem_tabela is null and public.cal_pode_editar(departamento));
alter policy calendario_eventos_update on public.calendario_eventos
  using (modulo = 'calendario' and public.cal_pode_editar(departamento))
  with check (modulo = 'calendario' and origem_tabela is null and public.cal_pode_editar(departamento));
alter policy calendario_eventos_delete on public.calendario_eventos
  using (modulo = 'calendario' and public.cal_pode_editar(departamento));

-- Concluir: quem tem a tela do calendário, ou o dono do evento mesmo sem ela.
alter policy calendario_conclusoes_select on public.calendario_conclusoes
  using (public.is_active());
alter policy calendario_conclusoes_insert on public.calendario_conclusoes
  with check (
    public.is_active() and (concluido_por = (select auth.uid()) or public.is_admin())
    and (public.tem_permissao('tela.calendario')
         or exists (select 1 from public.calendario_eventos e
                    where e.id = split_part(chave, ':', 2)
                      and (e.responsavel_id = (select auth.uid()) or (select auth.uid()) = any (e.participantes))))
  );
alter policy calendario_conclusoes_delete on public.calendario_conclusoes
  using (public.is_active() and (public.tem_permissao('tela.calendario') or concluido_por = (select auth.uid())));

-- O aviso de designação do calendário (0018/0023) vale só para compromissos
-- criados no próprio calendário; os de módulo são avisados por agenda_notificar().
do $$
declare
  v_def text := pg_get_functiondef('public.notificar_designacao'::regproc);
  v_alvo text := 'and (new.data >= current_date or new.recorrencia <> ''nenhuma'')';
begin
  if position('new.modulo = ''calendario''' in v_def) = 0 and position(v_alvo in v_def) > 0 then
    execute replace(v_def, v_alvo, 'and new.modulo = ''calendario'' ' || v_alvo);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Publicar e remover — o serviço que todos os módulos usam
-- ---------------------------------------------------------------------
create or replace function public.agenda_rotulo_modulo(p_modulo text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_modulo
    when 'calendario'  then 'Compromisso'
    when 'tarefas'     then 'Tarefa'
    when 'processos'   then 'Processo de legalização'
    when 'atribuicoes' then 'Atribuição'
    when 'integracao'  then 'Integração de cliente'
    when 'documentos'  then 'Validade de documento'
    when 'prospeccao'  then 'Prospecção'
    else initcap(p_modulo)
  end;
$$;

create or replace function public.agenda_remover(p_tabela text, p_id text, p_chave text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform set_config('portal.agenda_sync', '1', true);
  delete from public.calendario_conclusoes c
  using public.calendario_eventos e
  where e.origem_tabela = p_tabela and e.origem_id = p_id
    and (p_chave is null or e.origem_chave = p_chave)
    and c.chave like 'e:' || e.id || ':%';
  delete from public.calendario_eventos e
  where e.origem_tabela = p_tabela and e.origem_id = p_id
    and (p_chave is null or e.origem_chave = p_chave);
  perform set_config('portal.agenda_sync', '', true);
end;
$$;

create or replace function public.agenda_publicar(
  p_modulo text,
  p_tabela text,
  p_id text,
  p_titulo text,
  p_data date,
  p_chave text default '',
  p_hora time default null,
  p_hora_fim time default null,
  p_responsaveis uuid[] default '{}',
  p_status text default 'pendente',
  p_link text default null,
  p_permissao text default null,
  p_descricao text default '',
  p_departamento text default null,
  p_categoria text default 'Interna',
  p_empresa_id uuid default null,
  p_empresa text default null,
  p_privado boolean default false,
  p_avisar boolean default true,
  p_status_na_origem boolean default true
)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_resp  uuid[];
  v_dep   text;
  v_id    text;
begin
  -- Sem data não há o que mostrar no calendário.
  if p_data is null then
    perform public.agenda_remover(p_tabela, p_id, coalesce(p_chave, ''));
    return null;
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_resp
  from unnest(coalesce(p_responsaveis, '{}')) x where x is not null;

  v_dep := coalesce(
    p_departamento,
    (select public.departamento_de_area(p.area) from public.profiles p where p.id = v_resp[1]),
    (select public.departamento_de_area(p.area) from public.profiles p where p.id = v_uid),
    'Matriz');

  insert into public.calendario_eventos as e (
    titulo, data, hora, hora_fim, tipo, categoria, departamento, responsavel_id, participantes,
    designado_por, designado_por_nome, notas, empresa_id, empresa,
    modulo, origem_tabela, origem_id, origem_chave, link, status, permissao, privado,
    avisar, status_na_origem, created_by
  ) values (
    left(btrim(p_titulo), 140), p_data, p_hora, p_hora_fim, '', coalesce(p_categoria, 'Interna'), v_dep,
    v_resp[1], v_resp,
    v_uid, (select nome from public.profiles where id = v_uid), coalesce(p_descricao, ''), p_empresa_id, p_empresa,
    p_modulo, p_tabela, p_id, coalesce(p_chave, ''), p_link, coalesce(p_status, 'pendente'), p_permissao,
    coalesce(p_privado, false), coalesce(p_avisar, true), coalesce(p_status_na_origem, true), v_uid
  )
  on conflict (origem_tabela, origem_id, origem_chave) where origem_tabela is not null
  do update set
    titulo = excluded.titulo, data = excluded.data, hora = excluded.hora, hora_fim = excluded.hora_fim,
    categoria = excluded.categoria, departamento = excluded.departamento,
    responsavel_id = excluded.responsavel_id, participantes = excluded.participantes,
    notas = excluded.notas, empresa_id = excluded.empresa_id, empresa = excluded.empresa,
    modulo = excluded.modulo, link = excluded.link, status = excluded.status,
    permissao = excluded.permissao, privado = excluded.privado, avisar = excluded.avisar,
    status_na_origem = excluded.status_na_origem
  returning e.id into v_id;

  -- A situação de quem manda na própria conclusão espelha em calendario_conclusoes,
  -- que é o que a grade, os relatórios e os avisos de prazo consultam.
  if coalesce(p_status_na_origem, true) then
    perform set_config('portal.agenda_sync', '1', true);
    delete from public.calendario_conclusoes c
    where c.chave like 'e:' || v_id || ':%'
      and (p_status <> 'concluido' or c.chave <> 'e:' || v_id || ':' || to_char(p_data, 'YYYY-MM-DD'));
    if p_status = 'concluido' then
      insert into public.calendario_conclusoes (chave, mes, concluido_por, concluido_por_nome)
      values ('e:' || v_id || ':' || to_char(p_data, 'YYYY-MM-DD'), to_char(p_data, 'YYYY-MM'), v_uid,
              (select nome from public.profiles where id = v_uid))
      on conflict (chave) do nothing;
    end if;
    perform set_config('portal.agenda_sync', '', true);
  end if;

  return v_id;
end;
$$;

revoke all on function public.agenda_rotulo_modulo(text) from public, anon;
revoke all on function public.agenda_remover(text, text, text) from public, anon, authenticated;
revoke all on function public.agenda_publicar(text, text, text, text, date, text, time, time, uuid[], text, text, text, text, text, text, uuid, text, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.agenda_rotulo_modulo(text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Notificações centrais: atribuição, mudança de data e cancelamento
-- ---------------------------------------------------------------------
create or replace function public.agenda_notificar()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ator  uuid := (select auth.uid());
  v_nome  text;
  v_hoje  date := public.hoje_brasil();
  v_link  text;
  v_quando text;
  v_antes uuid[] := '{}';
  v_agora uuid[];
  p uuid;
begin
  -- Sem sessão (migrations, importações em lote): ninguém é avisado.
  if v_ator is null or new.privado and coalesce(array_length(new.participantes, 1), 0) = 0 then
    return null;
  end if;
  select nome into v_nome from public.profiles where id = v_ator;
  v_link := coalesce(new.link, '/calendario?data=' || to_char(new.data, 'YYYY-MM-DD') || '&item=e:' || new.id || ':' || to_char(new.data, 'YYYY-MM-DD'));
  v_quando := to_char(new.data, 'DD/MM/YYYY') || coalesce(' às ' || to_char(new.hora, 'HH24:MI'), '');
  v_agora := array(select distinct x from unnest(new.participantes || new.responsavel_id) x where x is not null);
  if tg_op = 'UPDATE' then
    v_antes := array(select distinct x from unnest(old.participantes || old.responsavel_id) x where x is not null);
  end if;

  if new.status = 'cancelado' then
    if tg_op = 'UPDATE' and old.status <> 'cancelado' and new.data >= v_hoje then
      foreach p in array v_agora loop
        perform public.notificar(p, 'calendario', 'agenda_cancelada',
          'Cancelado: ' || new.titulo, coalesce(v_nome, 'O portal') || ' cancelou o item de ' || v_quando || '.',
          v_link, 'baixa', v_ator, 'calendario_eventos', new.id, new.data, 'agenda:cancelada:' || new.id, '{}'::jsonb, true);
      end loop;
    end if;
    return null;
  end if;
  if new.status <> 'pendente' or (new.data < v_hoje and new.recorrencia = 'nenhuma') then
    return null;
  end if;

  -- Entrou na agenda de alguém (o calendário próprio já avisa pelo gatilho de designação).
  if new.modulo <> 'calendario' and new.avisar then
    foreach p in array v_agora loop
      if not (p = any (v_antes)) then
        perform public.notificar(p, 'calendario', 'agenda_atribuida',
          public.agenda_rotulo_modulo(new.modulo) || ' na sua agenda: ' || new.titulo,
          concat_ws(' · ', coalesce(v_nome, 'O portal') || ' colocou no seu nome', v_quando),
          v_link, 'normal', v_ator, 'calendario_eventos', new.id, new.data, 'agenda:atribuida:' || new.id, '{}'::jsonb, true);
      end if;
    end loop;
  end if;

  -- Mudou a data ou a hora: quem já estava no evento fica sabendo.
  if tg_op = 'UPDATE' and (old.data is distinct from new.data or old.hora is distinct from new.hora) then
    foreach p in array v_agora loop
      if p = any (v_antes) then
        perform public.notificar(p, 'calendario', 'agenda_alterada',
          'Data alterada: ' || new.titulo,
          coalesce(v_nome, 'O portal') || ' mudou de ' || to_char(old.data, 'DD/MM/YYYY') || coalesce(' às ' || to_char(old.hora, 'HH24:MI'), '') || ' para ' || v_quando || '.',
          v_link, 'normal', v_ator, 'calendario_eventos', new.id, new.data, 'agenda:alterada:' || new.id, '{}'::jsonb, true);
      end if;
    end loop;
  end if;
  return null;
end;
$$;

revoke all on function public.agenda_notificar() from public, anon, authenticated;

create or replace trigger trg_agenda_notificar
  after insert or update of data, hora, responsavel_id, participantes, status on public.calendario_eventos
  for each row execute function public.agenda_notificar();

-- ---------------------------------------------------------------------
-- 5. Concluir: no calendário ou no módulo de origem, nunca em dois lugares
-- ---------------------------------------------------------------------
create or replace function public.agenda_guardar_conclusao()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_chave text := coalesce(new.chave, old.chave);
  e public.calendario_eventos;
begin
  if current_setting('portal.agenda_sync', true) = '1' or v_chave not like 'e:%' then
    return coalesce(new, old);
  end if;
  select * into e from public.calendario_eventos where id = split_part(v_chave, ':', 2);
  if found and e.status_na_origem and (select auth.uid()) is not null then
    raise exception 'Este item é de % — conclua por lá (ou pelo botão do calendário).', public.agenda_rotulo_modulo(e.modulo)
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

revoke all on function public.agenda_guardar_conclusao() from public, anon, authenticated;

create or replace trigger trg_agenda_guardar_conclusao
  before insert or delete on public.calendario_conclusoes
  for each row execute function public.agenda_guardar_conclusao();

/**
 * Concluir (ou reabrir) pelo calendário um evento cujo status mora no módulo
 * de origem: a mudança é feita LÁ, e o gatilho da origem republica o evento.
 */
create or replace function public.agenda_concluir(p_evento text, p_concluir boolean default true)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  e public.calendario_eventos;
begin
  select * into e from public.calendario_eventos where id = p_evento;
  if not found then
    raise exception 'Evento não encontrado.' using errcode = '22023';
  end if;
  if not (public.is_active() and (e.responsavel_id = v_uid or v_uid = any (e.participantes) or e.created_by = v_uid
          or (not e.privado and e.permissao is not null and public.tem_permissao(e.permissao)))) then
    raise exception 'Você não tem acesso a este item.' using errcode = '42501';
  end if;

  if e.origem_tabela = 'tarefas' then
    update public.tarefas
       set status = case when p_concluir then 'concluido' else 'a_fazer' end
     where id = e.origem_id::uuid
       and (status = 'concluido') is distinct from p_concluir;
  elsif e.origem_tabela = 'prospeccao_atividades' then
    update public.prospeccao_atividades
       set concluida = p_concluir, concluida_em = case when p_concluir then now() end
     where id = e.origem_id::uuid;
  elsif e.origem_tabela = 'atribuicoes' and p_concluir then
    perform public.concluir_atribuicao(e.origem_id::uuid, null);
  else
    raise exception 'Abra o item em "%" para alterar a situação.', public.agenda_rotulo_modulo(e.modulo)
      using errcode = '22023';
  end if;
  return jsonb_build_object('ok', true, 'modulo', e.modulo);
end;
$$;

revoke all on function public.agenda_concluir(text, boolean) from public, anon;
grant execute on function public.agenda_concluir(text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Ocorrências do período, com origem, link, participantes e situação
-- ---------------------------------------------------------------------
create or replace function public.agenda_ocorrencias(p_inicio date, p_fim date)
returns table (
  chave text, fonte text, item_id text, titulo text, data date, hora time, prazo date, inicio boolean,
  departamento text, categoria text, tipo text, modulo text, origem text, link text,
  responsavel_id uuid, participantes uuid[], responsavel_nome text,
  empresa_id uuid, empresa text, ref text, status text, status_na_origem boolean
)
language plpgsql stable set search_path = ''
as $$
declare
  v_mes date;
  v_ano int;
  v_m int;
  v_feriados date[];
  v_data date;
  r record;
begin
  if p_fim < p_inicio or p_fim - p_inicio > 400 then
    raise exception 'Período inválido (máximo de 400 dias).' using errcode = '22023';
  end if;

  -- Obrigações fixas (e-Conet e da equipe): data calculada, nunca gravada.
  v_mes := date_trunc('month', p_inicio)::date - interval '1 month';
  while v_mes <= (date_trunc('month', p_fim)::date + interval '1 month') loop
    v_ano := extract(year from v_mes)::int;
    v_m := extract(month from v_mes)::int;
    select array_agg(f.data) into v_feriados
    from (
      select x.data from public.calendario_feriados(v_ano) x
      union select y.data from public.calendario_feriados(v_ano + 1) y
      union select z.data from public.calendario_feriados(v_ano - 1) z
    ) f;

    for r in
      select * from public.calendario_regras cr
      where cr.ativo and (cardinality(cr.meses) = 0 or v_m = any (cr.meses))
    loop
      v_data := public.calendario_data_regra(r.tipo, r.dia, r.ajuste, r.sabado_util, v_ano, v_m, v_feriados);
      if v_data is not null and v_data between p_inicio and p_fim then
        chave := 'r:' || r.id || ':' || to_char(v_data, 'YYYY-MM-DD');
        fonte := 'regra'; item_id := r.id; titulo := r.nome; data := v_data; hora := null; prazo := v_data;
        inicio := false; departamento := r.departamento; categoria := r.categoria; tipo := '';
        modulo := 'obrigacoes'; origem := r.fonte; link := null;
        responsavel_id := r.responsavel_id;
        participantes := case when r.responsavel_id is null then '{}'::uuid[] else array[r.responsavel_id] end;
        responsavel_nome := coalesce((select p.nome from public.profiles p where p.id = r.responsavel_id), r.responsavel_nome);
        empresa_id := null; empresa := null;
        ref := public.calendario_ref_label(r.ref, v_ano, v_m);
        status := 'pendente'; status_na_origem := false;
        return next;
      end if;
    end loop;
    v_mes := v_mes + interval '1 month';
  end loop;

  -- Eventos: compromissos do calendário e tudo que os módulos publicaram.
  for r in
    select * from public.calendario_eventos ce
    where ce.categoria <> 'Feriado' and ce.status <> 'cancelado'
  loop
    modulo := r.modulo; origem := r.modulo; link := r.link; hora := r.hora;
    participantes := r.participantes; status := r.status; status_na_origem := r.status_na_origem;
    fonte := 'evento'; item_id := r.id; departamento := r.departamento; categoria := r.categoria;
    tipo := r.tipo; responsavel_id := r.responsavel_id;
    responsavel_nome := coalesce((select p.nome from public.profiles p where p.id = r.responsavel_id), r.responsavel_nome);
    empresa_id := r.empresa_id; empresa := r.empresa; ref := '';

    if r.tipo = 'Demanda' and r.data_inicio is not null and r.data_inicio < r.data
       and r.data_inicio between p_inicio and p_fim then
      chave := 'e:' || r.id || ':' || to_char(r.data, 'YYYY-MM-DD');
      titulo := '▶ Início: ' || r.titulo; data := r.data_inicio; prazo := r.data; inicio := true;
      return next;
    end if;

    inicio := false; titulo := r.titulo;
    v_mes := date_trunc('month', p_inicio)::date;
    while v_mes <= p_fim loop
      v_ano := extract(year from v_mes)::int;
      v_m := extract(month from v_mes)::int;
      v_data := null;
      if r.recorrencia = 'mensal' then
        v_data := make_date(v_ano, v_m, least(extract(day from r.data)::int,
                    extract(day from (v_mes + interval '1 month - 1 day'))::int));
        if v_data < r.data then v_data := null; end if;
      elsif r.recorrencia = 'anual' then
        if extract(month from r.data)::int = v_m and v_ano >= extract(year from r.data)::int then
          v_data := make_date(v_ano, v_m, least(extract(day from r.data)::int,
                      extract(day from (v_mes + interval '1 month - 1 day'))::int));
        end if;
      elsif date_trunc('month', r.data)::date = v_mes then
        v_data := r.data;
      end if;

      if v_data is not null and v_data between p_inicio and p_fim then
        chave := 'e:' || r.id || ':' || to_char(v_data, 'YYYY-MM-DD');
        data := v_data; prazo := v_data;
        return next;
      end if;
      v_mes := v_mes + interval '1 month';
    end loop;
  end loop;
end;
$$;

create or replace function public.agenda_periodo(p_inicio date, p_fim date)
returns table (
  chave text, fonte text, item_id text, titulo text, data date, hora time, prazo date, inicio boolean,
  departamento text, categoria text, tipo text, modulo text, origem text, link text,
  responsavel_id uuid, participantes uuid[], responsavel_nome text,
  empresa_id uuid, empresa text, ref text, status text, status_na_origem boolean,
  concluido boolean, concluido_em timestamptz, concluido_por_nome text
)
language sql stable set search_path = ''
as $$
  select o.chave, o.fonte, o.item_id, o.titulo, o.data, o.hora, o.prazo, o.inicio, o.departamento,
         o.categoria, o.tipo, o.modulo, o.origem, o.link, o.responsavel_id, o.participantes,
         o.responsavel_nome, o.empresa_id, o.empresa, o.ref, o.status, o.status_na_origem,
         (c.chave is not null) as concluido, c.concluido_em,
         coalesce((select p.nome from public.profiles p where p.id = c.concluido_por), c.concluido_por_nome)
  from public.agenda_ocorrencias(p_inicio, p_fim) o
  left join public.calendario_conclusoes c on c.chave = o.chave
  order by o.data, o.hora nulls first, o.titulo;
$$;

revoke all on function public.agenda_ocorrencias(date, date) from public, anon;
revoke all on function public.agenda_periodo(date, date) from public, anon;
grant execute on function public.agenda_ocorrencias(date, date) to authenticated;
grant execute on function public.agenda_periodo(date, date) to authenticated;

-- A função antiga continua existindo para quem ainda a chama, agora lendo da nova.
create or replace function public.calendario_agenda(p_inicio date, p_fim date)
returns table (
  chave text, fonte text, item_id text, titulo text, data date, prazo date, inicio boolean,
  departamento text, categoria text, tipo text, responsavel_id uuid, responsavel_nome text,
  empresa_id uuid, empresa text, ref text, concluido boolean, concluido_em timestamptz,
  concluido_por_nome text
)
language sql stable set search_path = ''
as $$
  select o.chave, o.fonte, o.item_id, o.titulo, o.data, o.prazo, o.inicio, o.departamento,
         o.categoria, o.tipo, o.responsavel_id, o.responsavel_nome, o.empresa_id, o.empresa, o.ref,
         o.concluido, o.concluido_em, o.concluido_por_nome
  from public.agenda_periodo(p_inicio, p_fim) o;
$$;

-- ---------------------------------------------------------------------
-- 7. Vencimentos e-Conet: catálogo e sincronização sem duplicar
-- ---------------------------------------------------------------------
create table if not exists public.calendario_catalogo_econet (
  id            text primary key,
  dados         jsonb not null,
  conferido_em  date,
  atualizado_em timestamptz not null default now()
);

comment on table public.calendario_catalogo_econet is
  'Calendário de obrigações do Portal Meta Plano (SEED + AJUSTES_ECONET + NOVAS_OBRIGACOES do Codigo.gs). Fonte para restaurar calendario_regras.';

alter table public.calendario_catalogo_econet enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'calendario_catalogo_econet' and policyname = 'calendario_catalogo_econet_select') then
    create policy calendario_catalogo_econet_select on public.calendario_catalogo_econet
      for select to authenticated using (public.tem_permissao('tela.calendario'));
  end if;
end $$;

-- O catálogo é montado a partir das obrigações que a migration 0017 semeou.
-- Num banco em que elas foram apagadas, o retrato vem da trilha de auditoria.
do $$
declare
  v_ids text[] := array['alvaras','caged','certidoes','conselho-rt','darf-inss-irrf','das-mei','das-simples','dasn-simei','dbf',
    'dctfweb','decimo-1','decimo-2','defis','destda','dipam-b','dirbi','ecd','ecf','efd-contrib','efd-icms-ipi','efd-reinf',
    'esocial','faturamento-matriz','fgts','holerite','icms','informes','inss-13','ipi','irpf','irpj-csll-mensal','irpj-csll-tri',
    'iss','licencas-sanitarias','pis-cofins','rbt12-rba','salarios','sieg','sindicato'];
  v_campos text[] := array['id','nome','departamento','categoria','regime','tipo','dia','ajuste','meses','ref','descricao','ativo','sabado_util'];
begin
  insert into public.calendario_catalogo_econet (id, dados)
  select r.id, (select jsonb_object_agg(k, to_jsonb(r) -> k) from unnest(v_campos) k)
  from public.calendario_regras r where r.id = any (v_ids)
  on conflict (id) do nothing;

  insert into public.calendario_catalogo_econet (id, dados)
  select distinct on (a.registro_id) a.registro_id,
         (select jsonb_object_agg(k, a.dados_anteriores -> k) from unnest(v_campos) k)
  from public.audit_logs a
  where a.tabela = 'calendario_regras' and a.acao = 'DELETE' and a.registro_id = any (v_ids)
  order by a.registro_id, a.created_at desc
  on conflict (id) do nothing;

  -- "Sindicato" nasce desligada no app antigo (sem data fixa).
  update public.calendario_catalogo_econet set dados = jsonb_set(dados, '{ativo}', 'false') where id = 'sindicato';
  -- As quatro que o Codigo.gs marca como "conferidas no Econet (out/2026, SP)".
  update public.calendario_catalogo_econet set conferido_em = date '2026-10-01'
  where id in ('dctfweb', 'icms', 'efd-icms-ipi', 'iss') and conferido_em is null;
end $$;

/**
 * Traz para o calendário as obrigações do catálogo que estiverem faltando.
 * Com p_redefinir, também devolve as existentes ao que está no catálogo
 * (mantendo o responsável definido pela equipe). Nunca duplica: a chave é o id.
 */
create or replace function public.calendario_sincronizar_econet(p_redefinir boolean default false)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_incluidas int := 0;
  v_redefinidas int := 0;
begin
  if (select auth.uid()) is not null and not public.tem_permissao('dados.calendario.todos') then
    raise exception 'Só quem administra o calendário de todos os departamentos pode sincronizar as obrigações.' using errcode = '42501';
  end if;

  with novas as (
    insert into public.calendario_regras (id, nome, departamento, categoria, regime, tipo, dia, ajuste, meses, ref, descricao, ativo, sabado_util, fonte, conferido_em)
    select c.id, c.dados ->> 'nome', c.dados ->> 'departamento', c.dados ->> 'categoria', c.dados ->> 'regime',
           c.dados ->> 'tipo', (c.dados ->> 'dia')::smallint, c.dados ->> 'ajuste',
           coalesce(array(select jsonb_array_elements_text(c.dados -> 'meses')::smallint), '{}'),
           coalesce(c.dados ->> 'ref', ''), coalesce(c.dados ->> 'descricao', ''),
           coalesce((c.dados ->> 'ativo')::boolean, true), coalesce((c.dados ->> 'sabado_util')::boolean, false),
           case when c.dados ->> 'categoria' in ('Federal', 'Estadual', 'Municipal', 'Trabalhista') then 'econet' else 'equipe' end,
           c.conferido_em
    from public.calendario_catalogo_econet c
    on conflict (id) do nothing
    returning 1
  ) select count(*) into v_incluidas from novas;

  if p_redefinir then
    with mudadas as (
      update public.calendario_regras r
         set nome = c.dados ->> 'nome', departamento = c.dados ->> 'departamento', categoria = c.dados ->> 'categoria',
             regime = c.dados ->> 'regime', tipo = c.dados ->> 'tipo', dia = (c.dados ->> 'dia')::smallint,
             ajuste = c.dados ->> 'ajuste',
             meses = coalesce(array(select jsonb_array_elements_text(c.dados -> 'meses')::smallint), '{}'),
             ref = coalesce(c.dados ->> 'ref', ''), descricao = coalesce(c.dados ->> 'descricao', ''),
             ativo = coalesce((c.dados ->> 'ativo')::boolean, true),
             sabado_util = coalesce((c.dados ->> 'sabado_util')::boolean, false)
        from public.calendario_catalogo_econet c
       where c.id = r.id
      returning 1
    ) select count(*) into v_redefinidas from mudadas;
  end if;

  -- Marca a origem das que já existiam.
  update public.calendario_regras r
     set fonte = case when r.categoria in ('Federal', 'Estadual', 'Municipal', 'Trabalhista') then 'econet' else 'equipe' end,
         conferido_em = coalesce(r.conferido_em, c.conferido_em)
    from public.calendario_catalogo_econet c
   where c.id = r.id
     and r.fonte is distinct from case when r.categoria in ('Federal', 'Estadual', 'Municipal', 'Trabalhista') then 'econet' else 'equipe' end;

  return jsonb_build_object('incluidas', v_incluidas, 'redefinidas', v_redefinidas,
                            'catalogo', (select count(*) from public.calendario_catalogo_econet));
end;
$$;

revoke all on function public.calendario_sincronizar_econet(boolean) from public, anon;
grant execute on function public.calendario_sincronizar_econet(boolean) to authenticated;

-- Importa agora (restaura o que foi apagado, sem tocar no que existir).
select public.calendario_sincronizar_econet(false);

-- ---------------------------------------------------------------------
-- 8. Módulos que já existiam passam a publicar na agenda
-- ---------------------------------------------------------------------
create or replace function public.agenda_sinc_processo(p public.legalizacao_processos)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.agenda_publicar(
    p_modulo => 'processos', p_tabela => 'legalizacao_processos', p_id => p.id::text,
    p_titulo => coalesce(p.tipo_servico, 'Processo') || ' — ' || p.empresa,
    p_data => p.prazo,
    p_responsaveis => array[p.responsavel_id],
    p_status => case when p.status in ('Concluído', 'Arquivado') then 'concluido'
                     when p.status in ('Cancelado', 'Indeferido') then 'cancelado' else 'pendente' end,
    p_link => '/controle-legalizacao?processo=' || p.id,
    p_permissao => 'tela.processos',
    p_descricao => concat_ws(' · ', 'Status: ' || p.status, p.orgao, 'Próxima ação: ' || p.proxima_acao, 'Protocolo ' || p.protocolo),
    p_departamento => 'Legalização', p_categoria => 'Interna',
    p_empresa_id => p.empresa_id, p_empresa => p.empresa,
    -- A designação do processo já gera o próprio aviso (0018).
    p_avisar => false);
end;
$$;

create or replace function public.agenda_sinc_atribuicao(a public.atribuicoes)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.agenda_publicar(
    p_modulo => 'atribuicoes', p_tabela => 'atribuicoes', p_id => a.id::text,
    p_titulo => a.titulo,
    p_data => case when a.ativa then a.proximo_prazo end,
    p_responsaveis => array[a.responsavel_id],
    p_link => '/atribuicoes', p_permissao => 'tela.atribuicoes',
    p_descricao => coalesce(a.descricao, ''),
    p_departamento => public.departamento_de_area(a.area), p_categoria => 'Interna',
    p_avisar => false);
end;
$$;

create or replace function public.agenda_sinc_integracao(i public.integracoes)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_data text := i.ficha ->> 'dataReuniao';
  v_empresa text := coalesce(nullif(i.ficha ->> 'empresa', ''), 'Cliente');
begin
  -- Aberta a partir de uma reunião do calendário: o evento já existe, não duplica.
  perform public.agenda_publicar(
    p_modulo => 'integracao', p_tabela => 'integracoes', p_id => i.id,
    p_titulo => 'Reunião de Integração — ' || v_empresa,
    p_data => case when i.evento_id is null and v_data ~ '^\d{4}-\d{2}-\d{2}$' then v_data::date end,
    p_responsaveis => array[i.criado_por],
    p_link => '/integracao-clientes/' || i.id, p_permissao => 'tela.integracao',
    p_descricao => concat_ws(' · ', i.ficha ->> 'modalidade', 'Contato: ' || nullif(i.ficha ->> 'canal', '')),
    p_departamento => 'Qualidade', p_categoria => 'Interna',
    p_empresa_id => i.empresa_id, p_empresa => v_empresa,
    p_status_na_origem => false);
end;
$$;

create or replace function public.agenda_sinc_integracao_depto(d public.integracao_departamentos)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_data text := d.dados ->> 'retorno';
  i public.integracoes;
begin
  select * into i from public.integracoes where id = d.integracao_id;
  if not found then return; end if;
  perform public.agenda_publicar(
    p_modulo => 'integracao', p_tabela => 'integracoes', p_id => d.integracao_id,
    p_chave => 'retorno:' || d.departamento,
    p_titulo => 'Retorno de acompanhamento — ' || coalesce(nullif(i.ficha ->> 'empresa', ''), 'Cliente'),
    p_data => case when v_data ~ '^\d{4}-\d{2}-\d{2}$' then v_data::date end,
    p_responsaveis => array[coalesce(d.finalizado_por, d.updated_by)],
    p_link => '/integracao-clientes/' || d.integracao_id || '?dept=' || d.departamento,
    p_permissao => 'tela.integracao',
    p_descricao => 'Combinado na integração (' || d.departamento || ').',
    p_departamento => d.departamento, p_categoria => 'Interna',
    p_empresa_id => i.empresa_id, p_empresa => i.ficha ->> 'empresa',
    p_status_na_origem => false);
end;
$$;

create or replace function public.agenda_gatilho_origem()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'integracao_departamentos' then
      perform public.agenda_remover('integracoes', old.integracao_id, 'retorno:' || old.departamento);
    else
      perform public.agenda_remover(tg_table_name, old.id::text, null);
    end if;
    return old;
  end if;
  if tg_table_name = 'legalizacao_processos' then perform public.agenda_sinc_processo(new);
  elsif tg_table_name = 'atribuicoes' then perform public.agenda_sinc_atribuicao(new);
  elsif tg_table_name = 'integracoes' then perform public.agenda_sinc_integracao(new);
  elsif tg_table_name = 'integracao_departamentos' then perform public.agenda_sinc_integracao_depto(new);
  end if;
  return new;
end;
$$;

revoke all on function public.agenda_sinc_processo(public.legalizacao_processos) from public, anon, authenticated;
revoke all on function public.agenda_sinc_atribuicao(public.atribuicoes) from public, anon, authenticated;
revoke all on function public.agenda_sinc_integracao(public.integracoes) from public, anon, authenticated;
revoke all on function public.agenda_sinc_integracao_depto(public.integracao_departamentos) from public, anon, authenticated;
revoke all on function public.agenda_gatilho_origem() from public, anon, authenticated;

create or replace trigger trg_agenda_processos
  after insert or update or delete on public.legalizacao_processos
  for each row execute function public.agenda_gatilho_origem();
create or replace trigger trg_agenda_atribuicoes
  after insert or update or delete on public.atribuicoes
  for each row execute function public.agenda_gatilho_origem();
create or replace trigger trg_agenda_integracoes
  after insert or update or delete on public.integracoes
  for each row execute function public.agenda_gatilho_origem();
create or replace trigger trg_agenda_integracao_departamentos
  after insert or update or delete on public.integracao_departamentos
  for each row execute function public.agenda_gatilho_origem();

-- O que já existe entra na agenda agora.
select public.agenda_sinc_processo(p) from public.legalizacao_processos p;
select public.agenda_sinc_atribuicao(a) from public.atribuicoes a;
select public.agenda_sinc_integracao(i) from public.integracoes i;
select public.agenda_sinc_integracao_depto(d) from public.integracao_departamentos d;

-- ---------------------------------------------------------------------
-- 9. Avisos de prazo passam a ler a agenda central
-- ---------------------------------------------------------------------
create or replace function public.sincronizar_minhas_notificacoes()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_hoje  date := public.hoje_brasil();
  v_vivas text[] := '{}';
  v_chave text;
  v_dias  int;
  r record;
begin
  if v_uid is null or not public.is_active() then
    return '{}'::jsonb;
  end if;

  -- 1. Processos do Controle Legalização sob minha responsabilidade
  for r in
    select p.id, p.empresa, p.tipo_servico, p.orgao, p.prazo
    from public.legalizacao_processos p
    where p.responsavel_id = v_uid
      and not public.processo_encerrado(p.status)
      and p.prazo is not null
      and p.prazo <= v_hoje + 3
  loop
    v_dias := r.prazo - v_hoje;
    v_chave := 'prazo:processo:' || r.id;
    perform public.notificar(
      v_uid, 'prazo', 'processo_prazo',
      case when v_dias < 0 then 'Processo atrasado há ' || abs(v_dias) || ' dia(s): ' || r.empresa
           when v_dias = 0 then 'Processo vence hoje: ' || r.empresa
           else 'Processo vence em ' || v_dias || ' dia(s): ' || r.empresa end,
      concat_ws(' · ', coalesce(r.tipo_servico, 'Processo'), r.orgao, 'prazo ' || to_char(r.prazo, 'DD/MM/YYYY')),
      '/controle-legalizacao?processo=' || r.id,
      case when v_dias < 0 then 'urgente' else 'alta' end,
      null, 'legalizacao_processos', r.id::text, r.prazo, v_chave,
      jsonb_build_object('situacao', case when v_dias < 0 then 'atrasado' else 'atencao' end));
    v_vivas := v_vivas || v_chave;
  end loop;

  -- 2. Atribuições recorrentes
  for r in
    select a.id, a.titulo, a.proximo_prazo, a.alerta_dias_antes
    from public.atribuicoes a
    where a.ativa and a.responsavel_id = v_uid
      and a.proximo_prazo - v_hoje <= a.alerta_dias_antes
  loop
    v_dias := r.proximo_prazo - v_hoje;
    v_chave := 'prazo:atribuicao:' || r.id || ':' || r.proximo_prazo;
    perform public.notificar(
      v_uid, 'prazo', 'atribuicao_prazo',
      case when v_dias < 0 then 'Responsabilidade atrasada: ' || r.titulo
           when v_dias = 0 then 'Vence hoje: ' || r.titulo
           else 'Vence em ' || v_dias || ' dia(s): ' || r.titulo end,
      'Prazo ' || to_char(r.proximo_prazo, 'DD/MM/YYYY') || '. Conclua o ciclo para liberar o próximo.',
      '/atribuicoes', case when v_dias < 0 then 'urgente' else 'alta' end,
      null, 'atribuicoes', r.id::text, r.proximo_prazo, v_chave,
      jsonb_build_object('acao', 'concluir_atribuicao', 'atribuicao_id', r.id));
    v_vivas := v_vivas || v_chave;
  end loop;

  -- 3. Agenda central: obrigações, compromissos, tarefas, prospecção, integração…
  --    tudo que está no meu nome (responsável ou participante) e não foi concluído.
  --    Processos, atribuições e documentos têm aviso próprio acima e abaixo.
  for r in
    select o.* from public.agenda_periodo(v_hoje - 45, v_hoje + 3) o
    where (o.responsavel_id = v_uid or v_uid = any (o.participantes))
      and not o.concluido and not o.inicio
      and o.modulo not in ('processos', 'atribuicoes', 'documentos')
  loop
    v_dias := r.prazo - v_hoje;
    v_chave := 'prazo:calendario:' || r.chave;
    perform public.notificar(
      v_uid, 'prazo', 'calendario_prazo',
      case when v_dias < 0 then public.agenda_rotulo_modulo(case when r.fonte = 'regra' then 'obrigação' else r.modulo end) || ' em atraso: ' || r.titulo
           when v_dias = 0 then 'Vence hoje: ' || r.titulo
           else 'Vence em ' || v_dias || ' dia(s): ' || r.titulo end,
      concat_ws(' · ', r.departamento, nullif(r.ref, ''), 'prazo ' || to_char(r.prazo, 'DD/MM/YYYY') || coalesce(' às ' || to_char(r.hora, 'HH24:MI'), '')),
      coalesce(r.link, '/calendario?data=' || to_char(r.prazo, 'YYYY-MM-DD') || '&item=' || r.chave),
      case when v_dias < 0 then 'urgente' else 'alta' end,
      null, 'calendario', r.chave, r.prazo, v_chave,
      case when r.status_na_origem
           then jsonb_build_object('acao', 'concluir_agenda', 'evento_id', r.item_id)
           else jsonb_build_object('acao', 'concluir_calendario', 'chave_calendario', r.chave) end);
    v_vivas := v_vivas || v_chave;
  end loop;

  -- 4. Documentos das empresas pelas quais sou responsável
  for r in
    select e.id, e.razao_social, d.documento, d.validade
    from public.legalizacao_empresas e
    cross join lateral (values
      ('AVCB / CLCB', e.avcb_clcb_validade),
      ('Vigilância Sanitária', e.vigilancia_sanitaria_validade),
      ('Responsável técnico', e.validade_data)
    ) as d(documento, validade)
    where e.responsavel_id = v_uid
      and d.validade is not null
      and d.validade <= v_hoje + 30
      and d.validade >= v_hoje - 90
  loop
    v_dias := r.validade - v_hoje;
    v_chave := 'prazo:documento:' || r.id || ':' || r.documento || ':' || r.validade;
    perform public.notificar(
      v_uid, 'prazo', 'documento_validade',
      case when v_dias < 0 then r.documento || ' vencido: ' || r.razao_social
           else r.documento || ' vence em ' || v_dias || ' dia(s): ' || r.razao_social end,
      'Validade ' || to_char(r.validade, 'DD/MM/YYYY') || '. Abra um processo de renovação no Controle Legalização.',
      '/legalizacao?empresa=' || r.id,
      case when v_dias < 0 then 'urgente' when v_dias <= 7 then 'alta' else 'normal' end,
      null, 'legalizacao_empresas', r.id::text, r.validade, v_chave, '{}'::jsonb);
    v_vivas := v_vivas || v_chave;
  end loop;

  -- 5. O que deixou de ser problema se resolve sozinho
  update public.notificacoes n
  set concluida_em = now(),
      lida_em = coalesce(n.lida_em, now()),
      dados = n.dados || '{"resolvida_automaticamente": true}'::jsonb,
      updated_at = now()
  where n.usuario_id = v_uid
    and n.categoria = 'prazo'
    and n.concluida_em is null
    and n.chave is not null
    and not (n.chave = any (v_vivas));

  return public.contar_notificacoes();
end;
$$;

revoke all on function public.sincronizar_minhas_notificacoes() from public, anon;
grant execute on function public.sincronizar_minhas_notificacoes() to authenticated;


-- ---------------------------------------------------------------------
-- 0026_empresas_situacao_e_movimentacoes.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0026 — Empresas ativas/inativas, histórico de movimentações
--                    e documentos
-- ---------------------------------------------------------------------
-- * `situacao` (ativa | inativa) é a situação da empresa NA CARTEIRA do
--   escritório, com data e motivo da saída. Empresa que sai não é apagada:
--   fica inativa, com tudo preservado, e pode ser reativada.
-- * `empresa_movimentacoes` é a linha do tempo de cada empresa. Só aceita
--   INSERT: nada é alterado nem apagado depois de registrado. Mudanças de
--   regime, razão social, cidade, sócios, responsável e situação entram
--   sozinhas, por gatilho, com a situação anterior e a nova.
-- * `empresa_documentos`: arquivos ligados à empresa ou a uma movimentação.
-- * As validades (AVCB, Vigilância, RT) das empresas ativas vão para a
--   agenda central.
-- =====================================================================

alter table public.legalizacao_empresas
  add column if not exists situacao     text not null default 'ativa',
  add column if not exists data_saida   date,
  add column if not exists motivo_saida text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'legalizacao_empresas_situacao') then
    alter table public.legalizacao_empresas
      add constraint legalizacao_empresas_situacao check (situacao in ('ativa', 'inativa'));
  end if;
end $$;

create index if not exists legalizacao_empresas_situacao_idx on public.legalizacao_empresas (situacao);

-- Excluir de vez fica só com administradores (cadastro feito por engano).
-- Quem tinha "excluir" passa a INATIVAR, que preserva os dados.
alter policy legalizacao_empresas_delete on public.legalizacao_empresas
  using (public.is_admin());

-- ---------------------------------------------------------------------
-- Linha do tempo
-- ---------------------------------------------------------------------
create table if not exists public.empresa_movimentacoes (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.legalizacao_empresas (id) on delete cascade,
  tipo               text not null,
  data_ocorrencia    date not null default current_date,
  descricao          text not null default '',
  situacao_anterior  text,
  nova_situacao      text,
  campo              text,
  automatica         boolean not null default false,
  anexos             jsonb not null default '[]'::jsonb,
  registrado_por     uuid references public.profiles (id) on delete set null default auth.uid(),
  registrado_por_nome text,
  registrado_em      timestamptz not null default now(),
  constraint empresa_movimentacoes_tipo check (length(btrim(tipo)) between 1 and 80),
  constraint empresa_movimentacoes_anexos check (jsonb_typeof(anexos) = 'array')
);

comment on table public.empresa_movimentacoes is
  'Histórico de movimentações de cada empresa. Somente inclusão: o que foi registrado não muda nem some.';

create index if not exists empresa_movimentacoes_empresa_idx on public.empresa_movimentacoes (empresa_id, data_ocorrencia desc, registrado_em desc);

alter table public.empresa_movimentacoes enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'empresa_movimentacoes' and policyname = 'empresa_movimentacoes_select') then
    create policy empresa_movimentacoes_select on public.empresa_movimentacoes
      for select to authenticated using (public.can_read_legalizacao());
    create policy empresa_movimentacoes_insert on public.empresa_movimentacoes
      for insert to authenticated with check (public.can_write_legalizacao());
    -- Sem políticas de UPDATE e DELETE: o histórico é permanente.
  end if;
end $$;

create or replace function public.empresa_movimentacao_carimbo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'O histórico de movimentações não pode ser alterado. Registre uma nova movimentação.' using errcode = '42501';
  end if;
  if (select auth.uid()) is not null then
    new.registrado_por := (select auth.uid());
    new.registrado_em := now();
    -- Só os gatilhos do portal marcam uma movimentação como automática.
    if current_setting('portal.mov_auto', true) is distinct from '1' then
      new.automatica := false;
    end if;
  end if;
  new.registrado_por_nome := coalesce((select nome from public.profiles where id = new.registrado_por), new.registrado_por_nome);
  new.tipo := btrim(new.tipo);
  return new;
end;
$$;

revoke all on function public.empresa_movimentacao_carimbo() from public, anon, authenticated;

create or replace trigger trg_empresa_movimentacao_carimbo
  before insert or update on public.empresa_movimentacoes
  for each row execute function public.empresa_movimentacao_carimbo();

-- Situação e status da planilha andam juntos.
create or replace function public.empresa_situacao_coerente()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_inativos text[] := array['INATIVO', 'BAIXADO'];
begin
  if tg_op = 'INSERT' then
    if new.status = any (v_inativos) then new.situacao := 'inativa'; end if;
  else
    -- Mudou o status na célula: a situação acompanha.
    if new.status is distinct from old.status and new.situacao = old.situacao then
      if new.status = any (v_inativos) then new.situacao := 'inativa';
      elsif old.status = any (v_inativos) then new.situacao := 'ativa';
      end if;
    end if;
  end if;

  if new.situacao = 'inativa' then
    new.data_saida := coalesce(new.data_saida, public.hoje_brasil());
    if not (new.status = any (v_inativos)) then new.status := 'INATIVO'; end if;
  else
    if tg_op = 'UPDATE' and old.situacao = 'inativa' then
      new.data_saida := null;
      new.motivo_saida := null;
    end if;
    if new.status = any (v_inativos) then new.status := 'ATIVO'; end if;
  end if;
  return new;
end;
$$;

revoke all on function public.empresa_situacao_coerente() from public, anon, authenticated;

create or replace trigger trg_empresa_situacao_coerente
  before insert or update on public.legalizacao_empresas
  for each row execute function public.empresa_situacao_coerente();

-- Registra sozinho o que muda no cadastro.
create or replace function public.empresa_registrar_movimentacoes()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_obs text := nullif(current_setting('portal.mov_descricao', true), '');
  v_data date := coalesce(nullif(current_setting('portal.mov_data', true), '')::date, public.hoje_brasil());
  v_nome_ant text;
  v_nome_novo text;
begin
  perform set_config('portal.mov_auto', '1', true);

  if tg_op = 'INSERT' then
    insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, nova_situacao, campo, automatica)
    values (new.id, 'Entrada de empresa', coalesce(new.data_inicio, public.hoje_brasil()),
            'Empresa cadastrada na carteira.', concat_ws(' · ', new.tributacao, new.cidade), 'situacao', true);
    perform set_config('portal.mov_auto', '', true);
    return new;
  end if;

  if new.situacao is distinct from old.situacao then
    if new.situacao = 'inativa' then
      insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, situacao_anterior, nova_situacao, campo, automatica)
      values (new.id, 'Saída de empresa', coalesce(new.data_saida, v_data),
              concat_ws(' — ', 'Motivo: ' || new.motivo_saida, v_obs), 'Ativa', 'Inativa', 'situacao', true);
    else
      insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, situacao_anterior, nova_situacao, campo, automatica)
      values (new.id, 'Reativação', v_data,
              concat_ws(' — ', 'Saída anterior em ' || to_char(old.data_saida, 'DD/MM/YYYY') || coalesce(' (' || old.motivo_saida || ')', ''), v_obs),
              'Inativa', 'Ativa', 'situacao', true);
    end if;
  end if;

  if new.tributacao is distinct from old.tributacao then
    insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, situacao_anterior, nova_situacao, campo, automatica)
    values (new.id, 'Alteração de regime tributário', v_data, coalesce(v_obs, ''), old.tributacao, new.tributacao, 'tributacao', true);
  end if;
  if new.razao_social is distinct from old.razao_social then
    insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, situacao_anterior, nova_situacao, campo, automatica)
    values (new.id, 'Alteração de razão social', v_data, coalesce(v_obs, ''), old.razao_social, new.razao_social, 'razao_social', true);
  end if;
  if new.cidade is distinct from old.cidade then
    insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, situacao_anterior, nova_situacao, campo, automatica)
    values (new.id, 'Mudança de endereço', v_data, coalesce(v_obs, 'Cidade alterada no cadastro.'), old.cidade, new.cidade, 'cidade', true);
  end if;
  if new.socio is distinct from old.socio then
    insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, situacao_anterior, nova_situacao, campo, automatica)
    values (new.id, 'Alteração de sócios', v_data, coalesce(v_obs, ''), old.socio, new.socio, 'socio', true);
  end if;
  if new.responsavel_id is distinct from old.responsavel_id then
    select nome into v_nome_ant from public.profiles where id = old.responsavel_id;
    select nome into v_nome_novo from public.profiles where id = new.responsavel_id;
    insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, situacao_anterior, nova_situacao, campo, automatica)
    values (new.id, 'Alteração de responsável', v_data, coalesce(v_obs, 'Responsável pelo atendimento.'), v_nome_ant, v_nome_novo, 'responsavel_id', true);
  end if;
  if new.cnpj is distinct from old.cnpj or new.responsavel_tecnico is distinct from old.responsavel_tecnico
     or new.inscricao_municipal is distinct from old.inscricao_municipal or new.tipo is distinct from old.tipo then
    insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, situacao_anterior, nova_situacao, campo, automatica)
    select new.id, 'Alteração cadastral', v_data, x.rotulo, x.antes, x.depois, x.campo, true
    from (values
      ('cnpj', 'CNPJ', old.cnpj, new.cnpj),
      ('responsavel_tecnico', 'Responsável técnico', old.responsavel_tecnico, new.responsavel_tecnico),
      ('inscricao_municipal', 'Inscrição municipal', old.inscricao_municipal, new.inscricao_municipal),
      ('tipo', 'Tipo', old.tipo, new.tipo)
    ) as x(campo, rotulo, antes, depois)
    where x.antes is distinct from x.depois;
  end if;

  perform set_config('portal.mov_auto', '', true);
  return new;
end;
$$;

revoke all on function public.empresa_registrar_movimentacoes() from public, anon, authenticated;

create or replace trigger trg_empresa_registrar_movimentacoes
  after insert or update on public.legalizacao_empresas
  for each row execute function public.empresa_registrar_movimentacoes();

-- Quem já estava na base ganha o marco de entrada (uma vez).
insert into public.empresa_movimentacoes (empresa_id, tipo, data_ocorrencia, descricao, nova_situacao, campo, automatica, registrado_por, registrado_em)
select e.id, 'Entrada de empresa', coalesce(e.data_inicio, e.created_at::date),
       'Empresa na carteira (registro inicial do histórico).', concat_ws(' · ', e.tributacao, e.cidade), 'situacao', true, null, e.created_at
from public.legalizacao_empresas e
where not exists (select 1 from public.empresa_movimentacoes m where m.empresa_id = e.id);

/** Saída da carteira: inativa, guarda data e motivo e registra na linha do tempo. */
create or replace function public.empresa_inativar(p_empresa uuid, p_data date, p_motivo text, p_observacao text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_write_legalizacao() then
    raise exception 'Você não tem permissão para inativar empresas.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Informe o motivo da saída.' using errcode = '22023';
  end if;
  perform set_config('portal.mov_descricao', coalesce(p_observacao, ''), true);
  update public.legalizacao_empresas
     set situacao = 'inativa', data_saida = coalesce(p_data, public.hoje_brasil()), motivo_saida = btrim(p_motivo)
   where id = p_empresa and situacao = 'ativa';
  if not found then
    raise exception 'Empresa não encontrada ou já inativa.' using errcode = '22023';
  end if;
  perform set_config('portal.mov_descricao', '', true);
end;
$$;

create or replace function public.empresa_reativar(p_empresa uuid, p_data date default null, p_observacao text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_write_legalizacao() then
    raise exception 'Você não tem permissão para reativar empresas.' using errcode = '42501';
  end if;
  perform set_config('portal.mov_descricao', coalesce(p_observacao, ''), true);
  perform set_config('portal.mov_data', coalesce(p_data::text, ''), true);
  update public.legalizacao_empresas set situacao = 'ativa' where id = p_empresa and situacao = 'inativa';
  if not found then
    raise exception 'Empresa não encontrada ou já ativa.' using errcode = '22023';
  end if;
  perform set_config('portal.mov_descricao', '', true);
  perform set_config('portal.mov_data', '', true);
end;
$$;

revoke all on function public.empresa_inativar(uuid, date, text, text) from public, anon;
revoke all on function public.empresa_reativar(uuid, date, text) from public, anon;
grant execute on function public.empresa_inativar(uuid, date, text, text) to authenticated;
grant execute on function public.empresa_reativar(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------------
-- Documentos da empresa
-- ---------------------------------------------------------------------
create table if not exists public.empresa_documentos (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.legalizacao_empresas (id) on delete cascade,
  movimentacao_id  uuid references public.empresa_movimentacoes (id) on delete set null,
  nome             text not null,
  caminho          text not null unique,
  tipo             text,
  tamanho          bigint,
  categoria        text,
  enviado_por      uuid references public.profiles (id) on delete set null default auth.uid(),
  enviado_por_nome text,
  created_at       timestamptz not null default now(),
  constraint empresa_documentos_nome check (length(btrim(nome)) between 1 and 200)
);

create index if not exists empresa_documentos_empresa_idx on public.empresa_documentos (empresa_id, created_at desc);

alter table public.empresa_documentos enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'empresa_documentos' and policyname = 'empresa_documentos_select') then
    create policy empresa_documentos_select on public.empresa_documentos
      for select to authenticated using (public.can_read_legalizacao());
    create policy empresa_documentos_insert on public.empresa_documentos
      for insert to authenticated with check (public.can_write_legalizacao() and enviado_por = (select auth.uid()));
    create policy empresa_documentos_delete on public.empresa_documentos
      for delete to authenticated using (public.is_admin() or (enviado_por = (select auth.uid()) and public.can_write_legalizacao()));
  end if;
end $$;

create or replace trigger trg_audit_empresa_documentos
  after insert or delete on public.empresa_documentos
  for each row execute function public.registrar_auditoria();

-- ---------------------------------------------------------------------
-- Validades na agenda central
-- ---------------------------------------------------------------------
create or replace function public.agenda_sinc_empresa(e public.legalizacao_empresas)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  d record;
begin
  for d in
    select * from (values
      ('avcb', 'AVCB / CLCB', e.avcb_clcb_validade, 'Estadual'),
      ('visa', 'Vigilância Sanitária', e.vigilancia_sanitaria_validade, 'Municipal'),
      ('rt', 'Responsável técnico', e.validade_data, 'Outro')
    ) as x(chave, documento, validade, categoria)
  loop
    perform public.agenda_publicar(
      p_modulo => 'documentos', p_tabela => 'legalizacao_empresas', p_id => e.id::text, p_chave => d.chave,
      p_titulo => 'Vence ' || d.documento || ' — ' || e.razao_social,
      p_data => case when e.situacao = 'ativa' then d.validade end,
      p_responsaveis => array[e.responsavel_id],
      p_link => '/legalizacao?empresa=' || e.id, p_permissao => 'tela.legalizacao',
      p_descricao => 'Validade do documento. Abra um processo de renovação no Controle Legalização.',
      p_departamento => 'Legalização', p_categoria => d.categoria,
      p_empresa_id => e.id, p_empresa => e.razao_social,
      p_avisar => false, p_status_na_origem => false);
  end loop;
end;
$$;

create or replace function public.agenda_gatilho_empresa()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.agenda_remover('legalizacao_empresas', old.id::text, null);
    return old;
  end if;
  if tg_op = 'INSERT'
     or new.avcb_clcb_validade is distinct from old.avcb_clcb_validade
     or new.vigilancia_sanitaria_validade is distinct from old.vigilancia_sanitaria_validade
     or new.validade_data is distinct from old.validade_data
     or new.situacao is distinct from old.situacao
     or new.razao_social is distinct from old.razao_social
     or new.responsavel_id is distinct from old.responsavel_id then
    perform public.agenda_sinc_empresa(new);
  end if;
  return new;
end;
$$;

revoke all on function public.agenda_sinc_empresa(public.legalizacao_empresas) from public, anon, authenticated;
revoke all on function public.agenda_gatilho_empresa() from public, anon, authenticated;

create or replace trigger trg_agenda_empresas
  after insert or update or delete on public.legalizacao_empresas
  for each row execute function public.agenda_gatilho_empresa();

select public.agenda_sinc_empresa(e) from public.legalizacao_empresas e
where e.avcb_clcb_validade is not null or e.vigilancia_sanitaria_validade is not null or e.validade_data is not null;


-- ---------------------------------------------------------------------
-- 0027_tarefas.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0027 — Tarefas e lembretes (Kanban)
-- ---------------------------------------------------------------------
-- Quadro com as colunas A fazer · Em andamento · Em revisão · Concluído ·
-- Cancelado. Cada tarefa pode ter vários responsáveis, prioridade, prazo
-- (data e hora), checklist, comentários, anexos e histórico.
-- Tarefa com prazo entra sozinha na agenda central (0025): aparece no
-- calendário de cada responsável e gera os avisos de atribuição e de prazo.
-- =====================================================================

create table if not exists public.tarefas (
  id              uuid primary key default gen_random_uuid(),
  titulo          text not null,
  descricao       text not null default '',
  tipo            text not null default 'tarefa',
  status          text not null default 'a_fazer',
  prioridade      text not null default 'normal',
  categoria       text,
  vencimento      date,
  hora            time,
  responsaveis    uuid[] not null default '{}',
  privada         boolean not null default false,
  empresa_id      uuid references public.legalizacao_empresas (id) on delete set null,
  empresa         text,
  checklist       jsonb not null default '[]'::jsonb,
  ordem           double precision not null default extract(epoch from now()),
  criado_por      uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome text,
  concluida_em    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint tarefas_titulo check (length(btrim(titulo)) between 1 and 160),
  constraint tarefas_tipo check (tipo in ('tarefa', 'lembrete')),
  constraint tarefas_status check (status in ('a_fazer', 'em_andamento', 'em_revisao', 'concluido', 'cancelado')),
  constraint tarefas_prioridade check (prioridade in ('baixa', 'normal', 'alta', 'urgente')),
  constraint tarefas_checklist check (jsonb_typeof(checklist) = 'array')
);

create index if not exists tarefas_status_idx on public.tarefas (status, ordem);
create index if not exists tarefas_responsaveis_idx on public.tarefas using gin (responsaveis);
create index if not exists tarefas_vencimento_idx on public.tarefas (vencimento);

create table if not exists public.tarefa_comentarios (
  id          uuid primary key default gen_random_uuid(),
  tarefa_id   uuid not null references public.tarefas (id) on delete cascade,
  autor_id    uuid references public.profiles (id) on delete set null default auth.uid(),
  autor_nome  text,
  texto       text not null,
  created_at  timestamptz not null default now(),
  constraint tarefa_comentarios_texto check (length(btrim(texto)) between 1 and 4000)
);

create table if not exists public.tarefa_anexos (
  id           uuid primary key default gen_random_uuid(),
  tarefa_id    uuid not null references public.tarefas (id) on delete cascade,
  nome         text not null,
  caminho      text not null unique,
  tipo         text,
  tamanho      bigint,
  enviado_por  uuid references public.profiles (id) on delete set null default auth.uid(),
  enviado_por_nome text,
  created_at   timestamptz not null default now()
);

create table if not exists public.tarefa_historico (
  id          uuid primary key default gen_random_uuid(),
  tarefa_id   uuid not null references public.tarefas (id) on delete cascade,
  autor_id    uuid references public.profiles (id) on delete set null,
  autor_nome  text,
  acao        text not null,
  de          text,
  para        text,
  created_at  timestamptz not null default now()
);

create index if not exists tarefa_comentarios_tarefa_idx on public.tarefa_comentarios (tarefa_id, created_at);
create index if not exists tarefa_anexos_tarefa_idx on public.tarefa_anexos (tarefa_id);
create index if not exists tarefa_historico_tarefa_idx on public.tarefa_historico (tarefa_id, created_at);

-- ---------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------
create or replace function public.tarefa_pode_ver(p_tarefa uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_active() and exists (
    select 1 from public.tarefas t
    where t.id = p_tarefa
      and ((select auth.uid()) = any (t.responsaveis) or t.criado_por = (select auth.uid())
           or (not t.privada and public.tem_permissao('tela.tarefas')))
  );
$$;

create or replace function public.tarefa_pode_editar(p_tarefa uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.tem_permissao('tela.tarefas') and exists (
    select 1 from public.tarefas t
    where t.id = p_tarefa
      and ((select auth.uid()) = any (t.responsaveis) or t.criado_por = (select auth.uid())
           or (not t.privada and public.tem_permissao('dados.tarefas.gerenciar')))
  );
$$;

revoke all on function public.tarefa_pode_ver(uuid) from public, anon;
revoke all on function public.tarefa_pode_editar(uuid) from public, anon;
grant execute on function public.tarefa_pode_ver(uuid) to authenticated;
grant execute on function public.tarefa_pode_editar(uuid) to authenticated;

alter table public.tarefas            enable row level security;
alter table public.tarefa_comentarios enable row level security;
alter table public.tarefa_anexos      enable row level security;
alter table public.tarefa_historico   enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'tarefas' and policyname = 'tarefas_select') then
    create policy tarefas_select on public.tarefas for select to authenticated
      using (public.is_active() and ((select auth.uid()) = any (responsaveis) or criado_por = (select auth.uid())
             or (not privada and public.tem_permissao('tela.tarefas'))));
    create policy tarefas_insert on public.tarefas for insert to authenticated
      with check (public.tem_permissao('tela.tarefas') and criado_por = (select auth.uid()));
    create policy tarefas_update on public.tarefas for update to authenticated
      using (public.tem_permissao('tela.tarefas') and ((select auth.uid()) = any (responsaveis) or criado_por = (select auth.uid())
             or (not privada and public.tem_permissao('dados.tarefas.gerenciar'))))
      with check (public.tem_permissao('tela.tarefas'));
    create policy tarefas_delete on public.tarefas for delete to authenticated
      using (public.tem_permissao('tela.tarefas') and (criado_por = (select auth.uid())
             or (not privada and public.tem_permissao('dados.tarefas.gerenciar'))));

    create policy tarefa_comentarios_select on public.tarefa_comentarios for select to authenticated
      using (public.tarefa_pode_ver(tarefa_id));
    create policy tarefa_comentarios_insert on public.tarefa_comentarios for insert to authenticated
      with check (public.tarefa_pode_ver(tarefa_id) and autor_id = (select auth.uid()));
    create policy tarefa_comentarios_delete on public.tarefa_comentarios for delete to authenticated
      using (autor_id = (select auth.uid()) or public.tem_permissao('dados.tarefas.gerenciar'));

    create policy tarefa_anexos_select on public.tarefa_anexos for select to authenticated
      using (public.tarefa_pode_ver(tarefa_id));
    create policy tarefa_anexos_insert on public.tarefa_anexos for insert to authenticated
      with check (public.tarefa_pode_ver(tarefa_id) and enviado_por = (select auth.uid()));
    create policy tarefa_anexos_delete on public.tarefa_anexos for delete to authenticated
      using (enviado_por = (select auth.uid()) or public.tem_permissao('dados.tarefas.gerenciar'));

    -- O histórico é escrito só pelos gatilhos.
    create policy tarefa_historico_select on public.tarefa_historico for select to authenticated
      using (public.tarefa_pode_ver(tarefa_id));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Carimbos, histórico, agenda e avisos
-- ---------------------------------------------------------------------
create or replace function public.tarefa_rotulo_status(p text)
returns text language sql immutable set search_path = ''
as $$
  select case p when 'a_fazer' then 'A fazer' when 'em_andamento' then 'Em andamento' when 'em_revisao' then 'Em revisão'
                when 'concluido' then 'Concluído' when 'cancelado' then 'Cancelado' else p end;
$$;

create or replace function public.tarefa_carimbo()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.titulo := btrim(new.titulo);
  new.responsaveis := coalesce(array(select distinct x from unnest(new.responsaveis) x where x is not null), '{}');
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then new.criado_por := (select auth.uid()); end if;
    new.criado_por_nome := (select nome from public.profiles where id = new.criado_por);
  else
    new.criado_por := old.criado_por;
    new.criado_por_nome := old.criado_por_nome;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  if new.status = 'concluido' then
    new.concluida_em := coalesce(case when tg_op = 'UPDATE' and old.status = 'concluido' then old.concluida_em end, now());
  else
    new.concluida_em := null;
  end if;
  if new.vencimento is null then new.hora := null; end if;
  return new;
end;
$$;

create or replace function public.tarefa_depois()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nome text := (select nome from public.profiles where id = (select auth.uid()));
  p uuid;
begin
  if tg_op = 'DELETE' then
    perform public.agenda_remover('tarefas', old.id::text, null);
    return old;
  end if;

  -- Histórico
  if tg_op = 'INSERT' then
    insert into public.tarefa_historico (tarefa_id, autor_id, autor_nome, acao, para)
    values (new.id, v_uid, v_nome, 'criou', public.tarefa_rotulo_status(new.status));
  else
    if new.status is distinct from old.status then
      insert into public.tarefa_historico (tarefa_id, autor_id, autor_nome, acao, de, para)
      values (new.id, v_uid, v_nome, 'moveu', public.tarefa_rotulo_status(old.status), public.tarefa_rotulo_status(new.status));
    end if;
    if new.responsaveis is distinct from old.responsaveis then
      insert into public.tarefa_historico (tarefa_id, autor_id, autor_nome, acao, de, para)
      values (new.id, v_uid, v_nome, 'responsáveis',
              (select string_agg(nome, ', ' order by nome) from public.profiles where id = any (old.responsaveis)),
              (select string_agg(nome, ', ' order by nome) from public.profiles where id = any (new.responsaveis)));
    end if;
    if new.vencimento is distinct from old.vencimento or new.hora is distinct from old.hora then
      insert into public.tarefa_historico (tarefa_id, autor_id, autor_nome, acao, de, para)
      values (new.id, v_uid, v_nome, 'prazo',
              to_char(old.vencimento, 'DD/MM/YYYY') || coalesce(' ' || to_char(old.hora, 'HH24:MI'), ''),
              to_char(new.vencimento, 'DD/MM/YYYY') || coalesce(' ' || to_char(new.hora, 'HH24:MI'), ''));
    end if;
    if new.prioridade is distinct from old.prioridade then
      insert into public.tarefa_historico (tarefa_id, autor_id, autor_nome, acao, de, para)
      values (new.id, v_uid, v_nome, 'prioridade', old.prioridade, new.prioridade);
    end if;
    if new.titulo is distinct from old.titulo then
      insert into public.tarefa_historico (tarefa_id, autor_id, autor_nome, acao, de, para)
      values (new.id, v_uid, v_nome, 'título', old.titulo, new.titulo);
    end if;
    if new.descricao is distinct from old.descricao then
      insert into public.tarefa_historico (tarefa_id, autor_id, autor_nome, acao) values (new.id, v_uid, v_nome, 'descrição');
    end if;
  end if;

  -- Agenda central: com prazo, entra no calendário de cada responsável.
  perform public.agenda_publicar(
    p_modulo => 'tarefas', p_tabela => 'tarefas', p_id => new.id::text,
    p_titulo => case when new.tipo = 'lembrete' then 'Lembrete: ' else '' end || new.titulo,
    p_data => new.vencimento, p_hora => new.hora,
    p_responsaveis => case when cardinality(new.responsaveis) = 0 then array[new.criado_por] else new.responsaveis end,
    p_status => case new.status when 'concluido' then 'concluido' when 'cancelado' then 'cancelado' else 'pendente' end,
    p_link => '/tarefas?tarefa=' || new.id, p_permissao => 'tela.tarefas',
    p_descricao => concat_ws(' · ', 'Prioridade ' || new.prioridade, public.tarefa_rotulo_status(new.status), nullif(left(new.descricao, 300), '')),
    p_categoria => 'Interna', p_empresa_id => new.empresa_id, p_empresa => new.empresa,
    p_privado => new.privada);

  -- Sem prazo não há evento: o aviso de atribuição sai daqui.
  if new.vencimento is null and new.status not in ('concluido', 'cancelado') then
    foreach p in array new.responsaveis loop
      if tg_op = 'INSERT' or not (p = any (old.responsaveis)) then
        perform public.notificar(p, 'atribuicao', 'tarefa_atribuida',
          'Tarefa no seu nome: ' || new.titulo, coalesce(v_nome, 'O portal') || ' atribuiu a você (sem prazo definido).',
          '/tarefas?tarefa=' || new.id, case when new.prioridade in ('alta', 'urgente') then 'alta' else 'normal' end,
          v_uid, 'tarefas', new.id::text, null, 'tarefa:atribuida:' || new.id, '{}'::jsonb, true);
      end if;
    end loop;
  end if;
  return new;
end;
$$;

create or replace function public.tarefa_filho_carimbo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nome text := (select nome from public.profiles where id = (select auth.uid()));
  t public.tarefas;
  p uuid;
begin
  select * into t from public.tarefas where id = new.tarefa_id;
  if tg_table_name = 'tarefa_comentarios' then
    new.autor_id := coalesce(v_uid, new.autor_id);
    new.autor_nome := coalesce(v_nome, new.autor_nome);
    foreach p in array (t.responsaveis || t.criado_por) loop
      perform public.notificar(p, 'atribuicao', 'tarefa_comentario',
        'Novo comentário: ' || t.titulo, coalesce(v_nome, 'Alguém') || ': ' || left(new.texto, 140),
        '/tarefas?tarefa=' || t.id, 'normal', v_uid, 'tarefas', t.id::text, null,
        'tarefa:comentario:' || t.id, '{}'::jsonb, true);
    end loop;
  else
    new.enviado_por := coalesce(v_uid, new.enviado_por);
    new.enviado_por_nome := coalesce(v_nome, new.enviado_por_nome);
    insert into public.tarefa_historico (tarefa_id, autor_id, autor_nome, acao, para)
    values (new.tarefa_id, v_uid, v_nome, 'anexou', new.nome);
  end if;
  return new;
end;
$$;

revoke all on function public.tarefa_carimbo() from public, anon, authenticated;
revoke all on function public.tarefa_depois() from public, anon, authenticated;
revoke all on function public.tarefa_filho_carimbo() from public, anon, authenticated;

create or replace trigger trg_tarefa_carimbo
  before insert or update on public.tarefas
  for each row execute function public.tarefa_carimbo();
create or replace trigger trg_tarefa_depois
  after insert or update or delete on public.tarefas
  for each row execute function public.tarefa_depois();
create or replace trigger trg_tarefa_comentario_carimbo
  before insert on public.tarefa_comentarios
  for each row execute function public.tarefa_filho_carimbo();
create or replace trigger trg_tarefa_anexo_carimbo
  before insert on public.tarefa_anexos
  for each row execute function public.tarefa_filho_carimbo();

-- Quadro em tempo real: o cartão que um colega move aparece movido para todos.
do $$
declare v_tabela text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_tabela in array array['tarefas', 'tarefa_comentarios'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tabela) then
        execute format('alter publication supabase_realtime add table public.%I', v_tabela);
      end if;
    end loop;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 0028_prospeccao.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0028 — Prospecção (CRM comercial da Meta Plano)
-- ---------------------------------------------------------------------
-- Funil configurável (etapas), leads, histórico de contatos, propostas e
-- próximas ações. Toda ação AGENDADA (reunião, retorno, ligação marcada)
-- vai para a agenda central e avisa o responsável. Os indicadores do painel
-- saem de `prospeccao_indicadores()`, calculados sobre os registros reais.
-- =====================================================================

create table if not exists public.prospeccao_etapas (
  id     uuid primary key default gen_random_uuid(),
  nome   text not null,
  ordem  integer not null default 0,
  cor    text not null default '#64748b',
  -- 'aberta' = em andamento · 'ganha' = cliente convertido · 'perdida' = oportunidade perdida
  tipo   text not null default 'aberta',
  ativo  boolean not null default true,
  constraint prospeccao_etapas_nome check (length(btrim(nome)) between 1 and 60),
  constraint prospeccao_etapas_tipo check (tipo in ('aberta', 'ganha', 'perdida'))
);

insert into public.prospeccao_etapas (nome, ordem, cor, tipo)
select v.nome, v.ordem, v.cor, v.tipo
from (values
  ('Lead identificado', 1, '#64748b', 'aberta'),
  ('Primeiro contato realizado', 2, '#2f62c9', 'aberta'),
  ('Aguardando retorno', 3, '#b7791f', 'aberta'),
  ('Em negociação', 4, '#7b4fc4', 'aberta'),
  ('Reunião agendada', 5, '#0e7490', 'aberta'),
  ('Proposta enviada', 6, '#c2417a', 'aberta'),
  ('Cliente convertido', 7, '#15803d', 'ganha'),
  ('Oportunidade perdida', 8, '#b91c1c', 'perdida')
) as v(nome, ordem, cor, tipo)
where not exists (select 1 from public.prospeccao_etapas);

create table if not exists public.prospeccao_leads (
  id               uuid primary key default gen_random_uuid(),
  empresa          text not null,
  cnpj             text,
  segmento         text,
  contato          text,
  telefone         text,
  whatsapp         text,
  email            text,
  cidade           text,
  uf               text,
  origem           text,
  responsavel_id   uuid references public.profiles (id) on delete set null,
  data_entrada     date not null default current_date,
  observacoes      text not null default '',
  etapa_id         uuid not null references public.prospeccao_etapas (id),
  etapa_desde      timestamptz not null default now(),
  valor_estimado   numeric(12, 2),
  motivo_perda     text,
  ultimo_contato_em date,
  proxima_acao_em  date,
  convertido_em    timestamptz,
  perdido_em       timestamptz,
  -- Empresa da base de Legalização, quando o lead vira cliente.
  empresa_id       uuid references public.legalizacao_empresas (id) on delete set null,
  ordem            double precision not null default extract(epoch from now()),
  criado_por       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint prospeccao_leads_empresa check (length(btrim(empresa)) between 1 and 160),
  constraint prospeccao_leads_uf check (uf is null or uf ~ '^[A-Z]{2}$')
);

create index if not exists prospeccao_leads_etapa_idx on public.prospeccao_leads (etapa_id, ordem);
create index if not exists prospeccao_leads_responsavel_idx on public.prospeccao_leads (responsavel_id);

create table if not exists public.prospeccao_atividades (
  id              uuid primary key default gen_random_uuid(),
  lead_id         uuid not null references public.prospeccao_leads (id) on delete cascade,
  tipo            text not null default 'nota',
  descricao       text not null default '',
  data            date not null default current_date,
  hora            time,
  -- agendada = próxima ação marcada (vai para o calendário); concluida = já aconteceu
  agendada        boolean not null default false,
  concluida       boolean not null default true,
  concluida_em    timestamptz,
  resultado       text,
  valor           numeric(12, 2),
  responsavel_id  uuid references public.profiles (id) on delete set null,
  criado_por      uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome text,
  created_at      timestamptz not null default now(),
  constraint prospeccao_atividades_tipo check (tipo in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita', 'proposta', 'nota', 'etapa'))
);

create index if not exists prospeccao_atividades_lead_idx on public.prospeccao_atividades (lead_id, data desc, created_at desc);
create index if not exists prospeccao_atividades_pendentes_idx on public.prospeccao_atividades (data) where not concluida;

alter table public.prospeccao_etapas     enable row level security;
alter table public.prospeccao_leads      enable row level security;
alter table public.prospeccao_atividades enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'prospeccao_leads' and policyname = 'prospeccao_leads_select') then
    create policy prospeccao_etapas_select on public.prospeccao_etapas for select to authenticated
      using (public.tem_permissao('tela.prospeccao'));
    -- "As etapas deverão ser configuráveis por administradores."
    create policy prospeccao_etapas_escrita on public.prospeccao_etapas for all to authenticated
      using (public.is_admin()) with check (public.is_admin());

    create policy prospeccao_leads_select on public.prospeccao_leads for select to authenticated
      using (public.tem_permissao('tela.prospeccao'));
    create policy prospeccao_leads_insert on public.prospeccao_leads for insert to authenticated
      with check (public.tem_permissao('dados.prospeccao.editar'));
    create policy prospeccao_leads_update on public.prospeccao_leads for update to authenticated
      using (public.tem_permissao('dados.prospeccao.editar')) with check (public.tem_permissao('dados.prospeccao.editar'));
    create policy prospeccao_leads_delete on public.prospeccao_leads for delete to authenticated
      using (public.tem_permissao('dados.prospeccao.excluir'));

    create policy prospeccao_atividades_select on public.prospeccao_atividades for select to authenticated
      using (public.tem_permissao('tela.prospeccao'));
    create policy prospeccao_atividades_insert on public.prospeccao_atividades for insert to authenticated
      with check (public.tem_permissao('dados.prospeccao.editar'));
    create policy prospeccao_atividades_update on public.prospeccao_atividades for update to authenticated
      using (public.tem_permissao('dados.prospeccao.editar')) with check (public.tem_permissao('dados.prospeccao.editar'));
    create policy prospeccao_atividades_delete on public.prospeccao_atividades for delete to authenticated
      using (public.tem_permissao('dados.prospeccao.editar') and (criado_por = (select auth.uid()) or public.tem_permissao('dados.prospeccao.excluir')));
  end if;
end $$;

create or replace function public.prospeccao_rotulo_tipo(p text)
returns text language sql immutable set search_path = ''
as $$
  select case p when 'ligacao' then 'Ligação' when 'whatsapp' then 'WhatsApp' when 'email' then 'E-mail'
                when 'reuniao' then 'Reunião' when 'visita' then 'Visita' when 'proposta' then 'Proposta'
                when 'etapa' then 'Mudança de etapa' else 'Anotação' end;
$$;

create or replace function public.prospeccao_lead_carimbo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_tipo text;
begin
  new.empresa := btrim(new.empresa);
  new.cnpj := nullif(regexp_replace(coalesce(new.cnpj, ''), '\D', '', 'g'), '');
  new.uf := nullif(upper(btrim(coalesce(new.uf, ''))), '');
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.criado_por := old.criado_por;
    new.updated_at := now();
  end if;
  if tg_op = 'INSERT' or new.etapa_id is distinct from old.etapa_id then
    select tipo into v_tipo from public.prospeccao_etapas where id = new.etapa_id;
    new.etapa_desde := now();
    new.convertido_em := case when v_tipo = 'ganha' then coalesce(new.convertido_em, now()) end;
    new.perdido_em := case when v_tipo = 'perdida' then coalesce(new.perdido_em, now()) end;
    if v_tipo <> 'perdida' then new.motivo_perda := null; end if;
  end if;
  return new;
end;
$$;

create or replace function public.prospeccao_lead_depois()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome text := (select nome from public.profiles where id = (select auth.uid()));
begin
  if tg_op = 'INSERT' then
    insert into public.prospeccao_atividades (lead_id, tipo, descricao, data, concluida, responsavel_id, criado_por_nome)
    values (new.id, 'etapa', 'Lead cadastrado em "' || (select nome from public.prospeccao_etapas where id = new.etapa_id) || '".',
            new.data_entrada, true, new.responsavel_id, v_nome);
  elsif new.etapa_id is distinct from old.etapa_id then
    insert into public.prospeccao_atividades (lead_id, tipo, descricao, data, concluida, responsavel_id, criado_por_nome, resultado)
    values (new.id, 'etapa',
            'De "' || (select nome from public.prospeccao_etapas where id = old.etapa_id) || '" para "' ||
            (select nome from public.prospeccao_etapas where id = new.etapa_id) || '".',
            public.hoje_brasil(), true, new.responsavel_id, v_nome, new.motivo_perda);
  end if;
  -- Trocar o responsável leva junto as ações que ainda vão acontecer.
  if tg_op = 'UPDATE' and new.responsavel_id is distinct from old.responsavel_id then
    update public.prospeccao_atividades set responsavel_id = new.responsavel_id
     where lead_id = new.id and not concluida and responsavel_id is not distinct from old.responsavel_id;
  end if;
  if tg_op = 'UPDATE' and new.empresa is distinct from old.empresa then
    update public.prospeccao_atividades set descricao = descricao where lead_id = new.id and agendada and not concluida;
  end if;
  return new;
end;
$$;

create or replace function public.prospeccao_atividade_carimbo()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then new.criado_por := (select auth.uid()); end if;
    new.criado_por_nome := coalesce((select nome from public.profiles where id = new.criado_por), new.criado_por_nome);
  end if;
  if new.concluida then
    new.concluida_em := coalesce(new.concluida_em, now());
  else
    new.concluida_em := null;
  end if;
  return new;
end;
$$;

create or replace function public.prospeccao_atividade_depois()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_lead uuid := coalesce(new.lead_id, old.lead_id);
  l public.prospeccao_leads;
begin
  if tg_op = 'DELETE' then
    perform public.agenda_remover('prospeccao_atividades', old.id::text, null);
  end if;

  update public.prospeccao_leads x
     set ultimo_contato_em = (select max(a.data) from public.prospeccao_atividades a
                              where a.lead_id = v_lead and a.concluida and a.tipo not in ('nota', 'etapa')),
         proxima_acao_em = (select min(a.data) from public.prospeccao_atividades a
                            where a.lead_id = v_lead and not a.concluida)
   where x.id = v_lead;

  if tg_op <> 'DELETE' then
    select * into l from public.prospeccao_leads where id = new.lead_id;
    perform public.agenda_publicar(
      p_modulo => 'prospeccao', p_tabela => 'prospeccao_atividades', p_id => new.id::text,
      p_titulo => public.prospeccao_rotulo_tipo(new.tipo) || ' — ' || l.empresa,
      p_data => case when new.agendada then new.data end, p_hora => new.hora,
      p_responsaveis => array[coalesce(new.responsavel_id, l.responsavel_id)],
      p_status => case when new.concluida then 'concluido' else 'pendente' end,
      p_link => '/prospeccao?lead=' || new.lead_id, p_permissao => 'tela.prospeccao',
      p_descricao => concat_ws(' · ', nullif(new.descricao, ''), 'Contato: ' || l.contato, l.telefone),
      p_departamento => 'Matriz', p_categoria => 'Interna', p_empresa => l.empresa);
  end if;
  return coalesce(new, old);
end;
$$;

revoke all on function public.prospeccao_lead_carimbo() from public, anon, authenticated;
revoke all on function public.prospeccao_lead_depois() from public, anon, authenticated;
revoke all on function public.prospeccao_atividade_carimbo() from public, anon, authenticated;
revoke all on function public.prospeccao_atividade_depois() from public, anon, authenticated;

create or replace trigger trg_prospeccao_lead_carimbo
  before insert or update on public.prospeccao_leads
  for each row execute function public.prospeccao_lead_carimbo();
create or replace trigger trg_prospeccao_lead_depois
  after insert or update on public.prospeccao_leads
  for each row execute function public.prospeccao_lead_depois();
create or replace trigger trg_prospeccao_atividade_carimbo
  before insert or update on public.prospeccao_atividades
  for each row execute function public.prospeccao_atividade_carimbo();
create or replace trigger trg_prospeccao_atividade_depois
  after insert or update or delete on public.prospeccao_atividades
  for each row execute function public.prospeccao_atividade_depois();

create or replace trigger trg_audit_prospeccao_leads
  after insert or update or delete on public.prospeccao_leads
  for each row execute function public.registrar_auditoria();
create or replace trigger trg_audit_prospeccao_etapas
  after insert or update or delete on public.prospeccao_etapas
  for each row execute function public.registrar_auditoria();

/** Indicadores do painel comercial — sempre sobre os registros reais. */
create or replace function public.prospeccao_indicadores(p_inicio date, p_fim date)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with leads as (
    select l.*, e.tipo as etapa_tipo, e.nome as etapa_nome
    from public.prospeccao_leads l join public.prospeccao_etapas e on e.id = l.etapa_id
    where public.tem_permissao('tela.prospeccao')
  ),
  periodo as (
    select
      count(*) filter (where data_entrada between p_inicio and p_fim) as novos,
      count(*) filter (where etapa_tipo = 'ganha' and convertido_em::date between p_inicio and p_fim) as convertidos,
      count(*) filter (where etapa_tipo = 'perdida' and perdido_em::date between p_inicio and p_fim) as perdidos,
      coalesce(sum(valor_estimado) filter (where etapa_tipo = 'ganha' and convertido_em::date between p_inicio and p_fim), 0) as valor_ganho
    from leads
  )
  select jsonb_build_object(
    'total', (select count(*) from leads),
    'em_aberto', (select count(*) from leads where etapa_tipo = 'aberta'),
    'novos', (select novos from periodo),
    'convertidos', (select convertidos from periodo),
    'perdidos', (select perdidos from periodo),
    'valor_ganho', (select valor_ganho from periodo),
    'valor_em_aberto', (select coalesce(sum(valor_estimado), 0) from leads where etapa_tipo = 'aberta'),
    'taxa_conversao', (select case when convertidos + perdidos > 0 then round(convertidos * 100.0 / (convertidos + perdidos), 1) end from periodo),
    'funil', (select coalesce(jsonb_agg(jsonb_build_object('etapa_id', e.id, 'nome', e.nome, 'cor', e.cor, 'tipo', e.tipo,
                 'total', (select count(*) from leads l where l.etapa_id = e.id),
                 'valor', (select coalesce(sum(l.valor_estimado), 0) from leads l where l.etapa_id = e.id)) order by e.ordem), '[]'::jsonb)
              from public.prospeccao_etapas e where e.ativo and public.tem_permissao('tela.prospeccao')),
    'por_responsavel', (select coalesce(jsonb_agg(x order by x ->> 'nome'), '[]'::jsonb) from (
        select jsonb_build_object('id', l.responsavel_id, 'nome', coalesce(p.nome, 'Sem responsável'),
                 'leads', count(*), 'em_aberto', count(*) filter (where l.etapa_tipo = 'aberta'),
                 'convertidos', count(*) filter (where l.etapa_tipo = 'ganha' and l.convertido_em::date between p_inicio and p_fim),
                 'perdidos', count(*) filter (where l.etapa_tipo = 'perdida' and l.perdido_em::date between p_inicio and p_fim)) as x
        from leads l left join public.profiles p on p.id = l.responsavel_id
        group by l.responsavel_id, p.nome) s),
    'por_origem', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', o.origem, 'total', o.total, 'convertidos', o.convertidos) order by o.total desc), '[]'::jsonb) from (
        select coalesce(nullif(origem, ''), 'Não informada') as origem, count(*) as total,
               count(*) filter (where etapa_tipo = 'ganha') as convertidos
        from leads group by 1) o),
    'por_mes', (select coalesce(jsonb_agg(jsonb_build_object('mes', to_char(m, 'YYYY-MM'),
                 'novos', (select count(*) from leads l where date_trunc('month', l.data_entrada) = m),
                 'convertidos', (select count(*) from leads l where l.etapa_tipo = 'ganha' and date_trunc('month', l.convertido_em) = m),
                 'perdidos', (select count(*) from leads l where l.etapa_tipo = 'perdida' and date_trunc('month', l.perdido_em) = m)) order by m), '[]'::jsonb)
               from generate_series(date_trunc('month', public.hoje_brasil()) - interval '5 months', date_trunc('month', public.hoje_brasil()), interval '1 month') m),
    'motivos_perda', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', x.motivo, 'total', x.total) order by x.total desc), '[]'::jsonb) from (
        select coalesce(nullif(motivo_perda, ''), 'Não informado') as motivo, count(*) as total
        from leads where etapa_tipo = 'perdida' group by 1) x),
    'pendentes', (select count(*) from public.prospeccao_atividades a join leads l on l.id = a.lead_id where not a.concluida),
    'atrasadas', (select count(*) from public.prospeccao_atividades a join leads l on l.id = a.lead_id where not a.concluida and a.data < public.hoje_brasil()),
    'sem_proxima_acao', (select count(*) from leads where etapa_tipo = 'aberta' and proxima_acao_em is null),
    'proximos', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select jsonb_build_object('id', a.id, 'lead_id', a.lead_id, 'empresa', l.empresa, 'tipo', a.tipo, 'descricao', a.descricao,
                 'data', a.data, 'hora', a.hora, 'responsavel', p.nome) as x
        from public.prospeccao_atividades a join leads l on l.id = a.lead_id
        left join public.profiles p on p.id = coalesce(a.responsavel_id, l.responsavel_id)
        where not a.concluida order by a.data, a.hora nulls last limit 12) s)
  );
$$;

revoke all on function public.prospeccao_rotulo_tipo(text) from public, anon;
revoke all on function public.prospeccao_indicadores(date, date) from public, anon;
grant execute on function public.prospeccao_rotulo_tipo(text) to authenticated;
grant execute on function public.prospeccao_indicadores(date, date) to authenticated;

do $$
declare v_tabela text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_tabela in array array['prospeccao_leads'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tabela) then
        execute format('alter publication supabase_realtime add table public.%I', v_tabela);
      end if;
    end loop;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 0029_chat.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0029 — Chat interno (conversas individuais e em grupo)
-- ---------------------------------------------------------------------
-- Mensagens e arquivos ficam no banco e no Storage privado: o histórico não
-- depende do navegador e não tem limite de quantidade. Só participa quem está
-- na conversa — a RLS checa isso em cada leitura, inclusive no tempo real.
-- Conversas nascem e mudam por funções (abrir direta, criar grupo, grupo do
-- departamento, entrar/sair), nunca por INSERT direto do navegador.
-- =====================================================================

create table if not exists public.chat_conversas (
  id                    uuid primary key default gen_random_uuid(),
  tipo                  text not null,
  nome                  text,
  departamento          text,
  -- Par de usuários da conversa direta (menor:maior), para nunca haver duas.
  direta_chave          text unique,
  criado_por            uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now(),
  ultima_mensagem_em    timestamptz not null default now(),
  ultima_mensagem_resumo text,
  ultima_mensagem_autor uuid references public.profiles (id) on delete set null,
  constraint chat_conversas_tipo check (tipo in ('direta', 'grupo')),
  constraint chat_conversas_nome check (tipo = 'direta' or length(btrim(coalesce(nome, ''))) between 1 and 80)
);

create unique index if not exists chat_conversas_departamento_uidx
  on public.chat_conversas (departamento) where departamento is not null;

create table if not exists public.chat_participantes (
  conversa_id       uuid not null references public.chat_conversas (id) on delete cascade,
  usuario_id        uuid not null references public.profiles (id) on delete cascade,
  papel             text not null default 'membro',
  ultima_leitura_em timestamptz not null default now(),
  entrou_em         timestamptz not null default now(),
  -- Saiu ou foi removido do grupo: a linha fica (o histórico é preservado).
  saiu_em           timestamptz,
  primary key (conversa_id, usuario_id),
  constraint chat_participantes_papel check (papel in ('admin', 'membro'))
);

create index if not exists chat_participantes_usuario_idx on public.chat_participantes (usuario_id);

create table if not exists public.chat_mensagens (
  id          uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.chat_conversas (id) on delete cascade,
  autor_id    uuid references public.profiles (id) on delete set null default auth.uid(),
  texto       text not null default '',
  -- [{ caminho, nome, tipo, tamanho }]
  anexos      jsonb not null default '[]'::jsonb,
  resposta_a  uuid references public.chat_mensagens (id) on delete set null,
  editada_em  timestamptz,
  excluida_em timestamptz,
  created_at  timestamptz not null default now(),
  constraint chat_mensagens_conteudo check (length(texto) <= 8000 and jsonb_typeof(anexos) = 'array'
                                             and (length(btrim(texto)) > 0 or jsonb_array_length(anexos) > 0 or excluida_em is not null))
);

create index if not exists chat_mensagens_conversa_idx on public.chat_mensagens (conversa_id, created_at desc);

create or replace function public.chat_participa(p_conversa uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_active() and exists (
    select 1 from public.chat_participantes p
    where p.conversa_id = p_conversa and p.usuario_id = (select auth.uid()) and p.saiu_em is null);
$$;

revoke all on function public.chat_participa(uuid) from public, anon;
grant execute on function public.chat_participa(uuid) to authenticated;

alter table public.chat_conversas     enable row level security;
alter table public.chat_participantes enable row level security;
alter table public.chat_mensagens     enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'chat_mensagens' and policyname = 'chat_mensagens_select') then
    create policy chat_conversas_select on public.chat_conversas for select to authenticated
      using (public.chat_participa(id));
    create policy chat_participantes_select on public.chat_participantes for select to authenticated
      using (public.chat_participa(conversa_id));
    -- A pessoa só mexe na própria linha (marcar como lida).
    create policy chat_participantes_update on public.chat_participantes for update to authenticated
      using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

    create policy chat_mensagens_select on public.chat_mensagens for select to authenticated
      using (public.chat_participa(conversa_id));
    create policy chat_mensagens_insert on public.chat_mensagens for insert to authenticated
      with check (public.tem_permissao('tela.chat') and autor_id = (select auth.uid()) and public.chat_participa(conversa_id));
    create policy chat_mensagens_update on public.chat_mensagens for update to authenticated
      using (autor_id = (select auth.uid()) and public.chat_participa(conversa_id))
      with check (autor_id = (select auth.uid()));
  end if;
end $$;

create or replace function public.chat_mensagem_carimbo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.autor_id := coalesce((select auth.uid()), new.autor_id);
    new.created_at := now();
    new.editada_em := null;
    new.excluida_em := null;
    return new;
  end if;
  -- Editar ou apagar a própria mensagem: o resto não muda.
  new.conversa_id := old.conversa_id;
  new.autor_id := old.autor_id;
  new.created_at := old.created_at;
  new.resposta_a := old.resposta_a;
  if new.excluida_em is not null and old.excluida_em is null then
    new.excluida_em := now();
    new.texto := '';
    new.anexos := '[]'::jsonb;
  elsif old.excluida_em is not null then
    return old;
  elsif new.texto is distinct from old.texto then
    new.editada_em := now();
    new.anexos := old.anexos;
  end if;
  return new;
end;
$$;

create or replace function public.chat_mensagem_depois()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.chat_conversas c
     set ultima_mensagem_em = new.created_at,
         ultima_mensagem_autor = new.autor_id,
         ultima_mensagem_resumo = case
           when length(btrim(new.texto)) > 0 then left(new.texto, 120)
           else '📎 ' || coalesce(new.anexos -> 0 ->> 'nome', 'Arquivo') end
   where c.id = new.conversa_id;
  update public.chat_participantes
     set ultima_leitura_em = new.created_at
   where conversa_id = new.conversa_id and usuario_id = new.autor_id;
  return null;
end;
$$;

revoke all on function public.chat_mensagem_carimbo() from public, anon, authenticated;
revoke all on function public.chat_mensagem_depois() from public, anon, authenticated;

create or replace trigger trg_chat_mensagem_carimbo
  before insert or update on public.chat_mensagens
  for each row execute function public.chat_mensagem_carimbo();
create or replace trigger trg_chat_mensagem_depois
  after insert on public.chat_mensagens
  for each row execute function public.chat_mensagem_depois();

-- ---------------------------------------------------------------------
-- Funções do chat
-- ---------------------------------------------------------------------
create or replace function public.chat_abrir_direta(p_usuario uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_chave text;
  v_id uuid;
begin
  if not public.tem_permissao('tela.chat') then
    raise exception 'Você não tem acesso ao chat.' using errcode = '42501';
  end if;
  if p_usuario is null or p_usuario = v_uid or not exists (select 1 from public.profiles where id = p_usuario and ativo) then
    raise exception 'Escolha um colega ativo para conversar.' using errcode = '22023';
  end if;
  v_chave := least(v_uid::text, p_usuario::text) || ':' || greatest(v_uid::text, p_usuario::text);
  select id into v_id from public.chat_conversas where direta_chave = v_chave;
  if v_id is null then
    insert into public.chat_conversas (tipo, direta_chave, criado_por) values ('direta', v_chave, v_uid)
    on conflict (direta_chave) do update set direta_chave = excluded.direta_chave
    returning id into v_id;
    insert into public.chat_participantes (conversa_id, usuario_id) values (v_id, v_uid), (v_id, p_usuario)
    on conflict do nothing;
  end if;
  return v_id;
end;
$$;

create or replace function public.chat_criar_grupo(p_nome text, p_participantes uuid[])
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if not public.tem_permissao('tela.chat') then
    raise exception 'Você não tem acesso ao chat.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_nome, ''))) not between 1 and 80 then
    raise exception 'Dê um nome ao grupo (até 80 caracteres).' using errcode = '22023';
  end if;
  insert into public.chat_conversas (tipo, nome, criado_por) values ('grupo', btrim(p_nome), v_uid) returning id into v_id;
  insert into public.chat_participantes (conversa_id, usuario_id, papel) values (v_id, v_uid, 'admin');
  insert into public.chat_participantes (conversa_id, usuario_id)
  select v_id, p.id from public.profiles p
  where p.id = any (coalesce(p_participantes, '{}')) and p.ativo and p.id <> v_uid
  on conflict do nothing;
  return v_id;
end;
$$;

/** Grupo do departamento: um por departamento, com todo mundo ativo daquele time. */
create or replace function public.chat_grupo_departamento(p_departamento text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_dep text := coalesce(p_departamento, public.meu_departamento());
  v_id uuid;
begin
  if not public.tem_permissao('tela.chat') then
    raise exception 'Você não tem acesso ao chat.' using errcode = '42501';
  end if;
  if v_dep is distinct from public.meu_departamento() and not public.is_admin() then
    raise exception 'Você só pode abrir o grupo do seu departamento.' using errcode = '42501';
  end if;
  if v_dep not in ('Matriz', 'Fiscal', 'Departamento Pessoal', 'Contabilidade', 'Legalização', 'Qualidade') then
    raise exception 'Departamento inválido.' using errcode = '22023';
  end if;
  select id into v_id from public.chat_conversas where departamento = v_dep;
  if v_id is null then
    insert into public.chat_conversas (tipo, nome, departamento, criado_por)
    values ('grupo', 'Equipe ' || v_dep, v_dep, v_uid)
    on conflict (departamento) where departamento is not null do update set nome = excluded.nome
    returning id into v_id;
  end if;
  -- Quem entrou no time depois passa a fazer parte ao abrir o grupo.
  insert into public.chat_participantes (conversa_id, usuario_id, ultima_leitura_em)
  select v_id, p.id, now() from public.profiles p
  where p.ativo and public.departamento_de_area(p.area) = v_dep
  on conflict do nothing;
  insert into public.chat_participantes (conversa_id, usuario_id) values (v_id, v_uid) on conflict do nothing;
  return v_id;
end;
$$;

create or replace function public.chat_gerenciar_participante(p_conversa uuid, p_usuario uuid, p_acao text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  c public.chat_conversas;
  v_admin boolean;
begin
  select * into c from public.chat_conversas where id = p_conversa;
  if not found or c.tipo <> 'grupo' or not public.chat_participa(p_conversa) then
    raise exception 'Grupo não encontrado.' using errcode = '22023';
  end if;
  v_admin := public.is_admin() or c.criado_por = v_uid or exists (
    select 1 from public.chat_participantes
    where conversa_id = p_conversa and usuario_id = v_uid and papel = 'admin' and saiu_em is null);
  if p_acao = 'adicionar' then
    if not v_admin then
      raise exception 'Só quem administra o grupo adiciona pessoas.' using errcode = '42501';
    end if;
    insert into public.chat_participantes (conversa_id, usuario_id)
    select p_conversa, p.id from public.profiles p where p.id = p_usuario and p.ativo
    on conflict (conversa_id, usuario_id) do update set saiu_em = null, ultima_leitura_em = now();
  elsif p_acao = 'remover' then
    if p_usuario <> v_uid and not v_admin then
      raise exception 'Só quem administra o grupo remove pessoas.' using errcode = '42501';
    end if;
    update public.chat_participantes set saiu_em = now()
     where conversa_id = p_conversa and usuario_id = p_usuario and saiu_em is null;
  else
    raise exception 'Ação inválida.' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.chat_renomear(p_conversa uuid, p_nome text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.chat_participa(p_conversa) or length(btrim(coalesce(p_nome, ''))) not between 1 and 80 then
    raise exception 'Não foi possível renomear.' using errcode = '22023';
  end if;
  update public.chat_conversas set nome = btrim(p_nome) where id = p_conversa and tipo = 'grupo';
end;
$$;

/** Minhas conversas, com o outro lado, a última mensagem e as não lidas. */
create or replace function public.chat_minhas_conversas()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x.c order by x.ultima desc), '[]'::jsonb)
  from (
    select c.ultima_mensagem_em as ultima,
      jsonb_build_object(
        'id', c.id, 'tipo', c.tipo, 'nome', c.nome, 'departamento', c.departamento, 'criado_por', c.criado_por,
        'ultima_mensagem_em', c.ultima_mensagem_em, 'ultima_mensagem_resumo', c.ultima_mensagem_resumo,
        'ultima_mensagem_autor', c.ultima_mensagem_autor, 'meu_papel', eu.papel,
        'nao_lidas', (select count(*) from public.chat_mensagens m
                      where m.conversa_id = c.id and m.created_at > eu.ultima_leitura_em
                        and m.autor_id is distinct from eu.usuario_id and m.excluida_em is null),
        'participantes', (select coalesce(jsonb_agg(jsonb_build_object(
                             'id', p.id, 'nome', p.nome, 'apelido', p.apelido, 'avatar_path', p.avatar_path,
                             'area', p.area, 'cargo', p.cargo, 'papel', cp.papel, 'ativo', p.ativo) order by p.nome), '[]'::jsonb)
                          from public.chat_participantes cp join public.profiles p on p.id = cp.usuario_id
                          where cp.conversa_id = c.id and (cp.saiu_em is null or c.tipo = 'direta'))
      ) as c
    from public.chat_participantes eu
    join public.chat_conversas c on c.id = eu.conversa_id
    where eu.usuario_id = (select auth.uid()) and eu.saiu_em is null and public.is_active()
  ) x;
$$;

create or replace function public.chat_nao_lidas()
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum((select count(*) from public.chat_mensagens m
                       where m.conversa_id = eu.conversa_id and m.created_at > eu.ultima_leitura_em
                         and m.autor_id is distinct from eu.usuario_id and m.excluida_em is null)), 0)::int
  from public.chat_participantes eu
  where eu.usuario_id = (select auth.uid()) and eu.saiu_em is null and public.is_active();
$$;

create or replace function public.chat_marcar_lida(p_conversa uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.chat_participantes set ultima_leitura_em = now()
  where conversa_id = p_conversa and usuario_id = (select auth.uid());
$$;

/** Busca no histórico das MINHAS conversas. */
create or replace function public.chat_buscar(p_termo text, p_conversa uuid default null)
returns table (id uuid, conversa_id uuid, autor_id uuid, autor_nome text, texto text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.conversa_id, m.autor_id, p.nome, m.texto, m.created_at
  from public.chat_mensagens m
  join public.chat_participantes eu on eu.conversa_id = m.conversa_id and eu.usuario_id = (select auth.uid()) and eu.saiu_em is null
  left join public.profiles p on p.id = m.autor_id
  where public.is_active() and length(btrim(coalesce(p_termo, ''))) >= 2 and m.excluida_em is null
    and (p_conversa is null or m.conversa_id = p_conversa)
    and (m.texto ilike '%' || replace(replace(btrim(p_termo), '%', '\%'), '_', '\_') || '%'
         or exists (select 1 from jsonb_array_elements(m.anexos) a
                    where a ->> 'nome' ilike '%' || replace(replace(btrim(p_termo), '%', '\%'), '_', '\_') || '%'))
  order by m.created_at desc
  limit 80;
$$;

revoke all on function public.chat_abrir_direta(uuid) from public, anon;
revoke all on function public.chat_criar_grupo(text, uuid[]) from public, anon;
revoke all on function public.chat_grupo_departamento(text) from public, anon;
revoke all on function public.chat_gerenciar_participante(uuid, uuid, text) from public, anon;
revoke all on function public.chat_renomear(uuid, text) from public, anon;
revoke all on function public.chat_minhas_conversas() from public, anon;
revoke all on function public.chat_nao_lidas() from public, anon;
revoke all on function public.chat_marcar_lida(uuid) from public, anon;
revoke all on function public.chat_buscar(text, uuid) from public, anon;
grant execute on function public.chat_abrir_direta(uuid) to authenticated;
grant execute on function public.chat_criar_grupo(text, uuid[]) to authenticated;
grant execute on function public.chat_grupo_departamento(text) to authenticated;
grant execute on function public.chat_gerenciar_participante(uuid, uuid, text) to authenticated;
grant execute on function public.chat_renomear(uuid, text) to authenticated;
grant execute on function public.chat_minhas_conversas() to authenticated;
grant execute on function public.chat_nao_lidas() to authenticated;
grant execute on function public.chat_marcar_lida(uuid) to authenticated;
grant execute on function public.chat_buscar(text, uuid) to authenticated;

do $$
declare v_tabela text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_tabela in array array['chat_mensagens', 'chat_participantes'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tabela) then
        execute format('alter publication supabase_realtime add table public.%I', v_tabela);
      end if;
    end loop;
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 0030_conhecimento.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0030 — Central de conhecimento (aprendizagem e procedimentos)
-- ---------------------------------------------------------------------
-- Três formas de registrar conhecimento, numa tabela só (`tipo`):
--   tutorial      → conteúdo em blocos (texto, imagem, vídeo, destaque, arquivo)
--   procedimento  → passo a passo com checklist interativo por pessoa
--   arquivo       → documentos enviados (PDF, Word, Excel, imagens…)
-- Com categorias e subcategorias, departamento, palavras-chave, busca,
-- controle de versões (cada alteração de conteúdo guarda um retrato),
-- favoritos, avaliação "foi útil?" e progresso do checklist.
-- =====================================================================

create or replace function public.texto_normalizado(p text)
returns text
language sql immutable set search_path = ''
as $$
  select translate(lower(coalesce(p, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn');
$$;

create table if not exists public.conhecimento_categorias (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null,
  descricao    text,
  pai_id       uuid references public.conhecimento_categorias (id) on delete set null,
  departamento text,
  ordem        integer not null default 0,
  criado_por   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint conhecimento_categorias_nome check (length(btrim(nome)) between 1 and 80),
  constraint conhecimento_categorias_pai check (pai_id is distinct from id)
);

create table if not exists public.conhecimento_artigos (
  id                  uuid primary key default gen_random_uuid(),
  titulo              text not null,
  resumo              text not null default '',
  tipo                text not null default 'tutorial',
  categoria_id        uuid references public.conhecimento_categorias (id) on delete set null,
  departamento        text,
  atividade           text,
  palavras_chave      text[] not null default '{}',
  -- [{ id, tipo: 'texto'|'titulo'|'imagem'|'video'|'destaque'|'arquivo', ... }]
  blocos              jsonb not null default '[]'::jsonb,
  -- [{ id, titulo, descricao, importante, imagem }]
  passos              jsonb not null default '[]'::jsonb,
  -- [{ caminho, nome, tipo, tamanho }]
  anexos              jsonb not null default '[]'::jsonb,
  publicado           boolean not null default true,
  destaque            boolean not null default false,
  versao              integer not null default 1,
  nota_alteracao      text,
  visualizacoes       integer not null default 0,
  uteis               integer not null default 0,
  nao_uteis           integer not null default 0,
  texto_busca         text not null default '',
  criado_por          uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome     text,
  atualizado_por      uuid references public.profiles (id) on delete set null,
  atualizado_por_nome text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint conhecimento_artigos_titulo check (length(btrim(titulo)) between 1 and 160),
  constraint conhecimento_artigos_tipo check (tipo in ('tutorial', 'procedimento', 'arquivo')),
  constraint conhecimento_artigos_json check (jsonb_typeof(blocos) = 'array' and jsonb_typeof(passos) = 'array' and jsonb_typeof(anexos) = 'array')
);

create index if not exists conhecimento_artigos_categoria_idx on public.conhecimento_artigos (categoria_id);
create index if not exists conhecimento_artigos_atualizado_idx on public.conhecimento_artigos (updated_at desc);

create table if not exists public.conhecimento_versoes (
  id         uuid primary key default gen_random_uuid(),
  artigo_id  uuid not null references public.conhecimento_artigos (id) on delete cascade,
  versao     integer not null,
  titulo     text not null,
  retrato    jsonb not null,
  nota       text,
  autor_id   uuid references public.profiles (id) on delete set null,
  autor_nome text,
  created_at timestamptz not null default now(),
  unique (artigo_id, versao)
);

create table if not exists public.conhecimento_favoritos (
  usuario_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  artigo_id  uuid not null references public.conhecimento_artigos (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (usuario_id, artigo_id)
);

create table if not exists public.conhecimento_avaliacoes (
  usuario_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  artigo_id  uuid not null references public.conhecimento_artigos (id) on delete cascade,
  util       boolean not null,
  comentario text,
  updated_at timestamptz not null default now(),
  primary key (usuario_id, artigo_id)
);

create table if not exists public.conhecimento_progresso (
  usuario_id    uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  artigo_id     uuid not null references public.conhecimento_artigos (id) on delete cascade,
  passos_feitos text[] not null default '{}',
  updated_at    timestamptz not null default now(),
  primary key (usuario_id, artigo_id)
);

alter table public.conhecimento_categorias enable row level security;
alter table public.conhecimento_artigos    enable row level security;
alter table public.conhecimento_versoes    enable row level security;
alter table public.conhecimento_favoritos  enable row level security;
alter table public.conhecimento_avaliacoes enable row level security;
alter table public.conhecimento_progresso  enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'conhecimento_artigos' and policyname = 'conhecimento_artigos_select') then
    create policy conhecimento_categorias_select on public.conhecimento_categorias for select to authenticated
      using (public.tem_permissao('tela.conhecimento'));
    create policy conhecimento_categorias_insert on public.conhecimento_categorias for insert to authenticated
      with check (public.tem_permissao('dados.conhecimento.editar'));
    create policy conhecimento_categorias_update on public.conhecimento_categorias for update to authenticated
      using (public.tem_permissao('dados.conhecimento.editar')) with check (public.tem_permissao('dados.conhecimento.editar'));
    create policy conhecimento_categorias_delete on public.conhecimento_categorias for delete to authenticated
      using (public.tem_permissao('dados.conhecimento.excluir'));

    -- Rascunho só aparece para quem escreve.
    create policy conhecimento_artigos_select on public.conhecimento_artigos for select to authenticated
      using (public.tem_permissao('tela.conhecimento')
             and (publicado or criado_por = (select auth.uid()) or public.tem_permissao('dados.conhecimento.editar')));
    create policy conhecimento_artigos_insert on public.conhecimento_artigos for insert to authenticated
      with check (public.tem_permissao('dados.conhecimento.editar'));
    create policy conhecimento_artigos_update on public.conhecimento_artigos for update to authenticated
      using (public.tem_permissao('dados.conhecimento.editar')) with check (public.tem_permissao('dados.conhecimento.editar'));
    create policy conhecimento_artigos_delete on public.conhecimento_artigos for delete to authenticated
      using (public.tem_permissao('dados.conhecimento.excluir'));

    create policy conhecimento_versoes_select on public.conhecimento_versoes for select to authenticated
      using (public.tem_permissao('tela.conhecimento'));

    create policy conhecimento_favoritos_proprios on public.conhecimento_favoritos for all to authenticated
      using (usuario_id = (select auth.uid()))
      with check (usuario_id = (select auth.uid()) and public.tem_permissao('tela.conhecimento'));
    create policy conhecimento_avaliacoes_proprias on public.conhecimento_avaliacoes for all to authenticated
      using (usuario_id = (select auth.uid()) or public.tem_permissao('dados.conhecimento.editar'))
      with check (usuario_id = (select auth.uid()) and public.tem_permissao('tela.conhecimento'));
    create policy conhecimento_progresso_proprio on public.conhecimento_progresso for all to authenticated
      using (usuario_id = (select auth.uid()))
      with check (usuario_id = (select auth.uid()) and public.tem_permissao('tela.conhecimento'));
  end if;
end $$;

-- Carimbos, texto de busca e controle de versões.
create or replace function public.conhecimento_artigo_carimbo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nome text := (select nome from public.profiles where id = (select auth.uid()));
  v_mudou boolean;
begin
  new.titulo := btrim(new.titulo);
  new.palavras_chave := coalesce(array(select distinct lower(btrim(x)) from unnest(new.palavras_chave) x where btrim(x) <> ''), '{}');

  if tg_op = 'INSERT' then
    if v_uid is not null then new.criado_por := v_uid; end if;
    new.criado_por_nome := coalesce((select nome from public.profiles where id = new.criado_por), new.criado_por_nome);
    new.atualizado_por := new.criado_por;
    new.atualizado_por_nome := new.criado_por_nome;
    new.versao := 1;
    new.visualizacoes := 0; new.uteis := 0; new.nao_uteis := 0;
    v_mudou := true;
  else
    new.criado_por := old.criado_por;
    new.criado_por_nome := old.criado_por_nome;
    new.created_at := old.created_at;
    v_mudou := new.titulo is distinct from old.titulo or new.resumo is distinct from old.resumo
            or new.blocos is distinct from old.blocos or new.passos is distinct from old.passos
            or new.anexos is distinct from old.anexos;
    if v_mudou then
      new.versao := old.versao + 1;
      new.updated_at := now();
      new.atualizado_por := coalesce(v_uid, old.atualizado_por);
      new.atualizado_por_nome := coalesce(v_nome, old.atualizado_por_nome);
    else
      new.versao := old.versao;
      -- Contadores e leitura não mexem na data de atualização.
      if new.categoria_id is distinct from old.categoria_id or new.publicado is distinct from old.publicado
         or new.palavras_chave is distinct from old.palavras_chave or new.departamento is distinct from old.departamento then
        new.updated_at := now();
      else
        new.updated_at := old.updated_at;
      end if;
    end if;
  end if;

  new.texto_busca := public.texto_normalizado(concat_ws(' ', new.titulo, new.resumo, new.atividade, new.departamento,
    array_to_string(new.palavras_chave, ' '),
    (select string_agg(concat_ws(' ', b ->> 'texto', b ->> 'titulo', b ->> 'legenda', b ->> 'nome'), ' ') from jsonb_array_elements(new.blocos) b),
    (select string_agg(concat_ws(' ', p ->> 'titulo', p ->> 'descricao'), ' ') from jsonb_array_elements(new.passos) p),
    (select string_agg(a ->> 'nome', ' ') from jsonb_array_elements(new.anexos) a)));
  return new;
end;
$$;

create or replace function public.conhecimento_artigo_versao()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.versao is distinct from old.versao then
    insert into public.conhecimento_versoes (artigo_id, versao, titulo, retrato, nota, autor_id, autor_nome)
    values (new.id, new.versao, new.titulo,
            jsonb_build_object('titulo', new.titulo, 'resumo', new.resumo, 'blocos', new.blocos, 'passos', new.passos, 'anexos', new.anexos),
            nullif(btrim(coalesce(new.nota_alteracao, '')), ''), new.atualizado_por, new.atualizado_por_nome)
    on conflict (artigo_id, versao) do nothing;
  end if;
  return null;
end;
$$;

create or replace function public.conhecimento_avaliacao_contar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_artigo uuid := coalesce(new.artigo_id, old.artigo_id);
begin
  update public.conhecimento_artigos a
     set uteis = (select count(*) from public.conhecimento_avaliacoes v where v.artigo_id = v_artigo and v.util),
         nao_uteis = (select count(*) from public.conhecimento_avaliacoes v where v.artigo_id = v_artigo and not v.util)
   where a.id = v_artigo;
  return null;
end;
$$;

revoke all on function public.conhecimento_artigo_carimbo() from public, anon, authenticated;
revoke all on function public.conhecimento_artigo_versao() from public, anon, authenticated;
revoke all on function public.conhecimento_avaliacao_contar() from public, anon, authenticated;

create or replace trigger trg_conhecimento_artigo_carimbo
  before insert or update on public.conhecimento_artigos
  for each row execute function public.conhecimento_artigo_carimbo();
create or replace trigger trg_conhecimento_artigo_versao
  after insert or update on public.conhecimento_artigos
  for each row execute function public.conhecimento_artigo_versao();
create or replace trigger trg_conhecimento_avaliacao_contar
  after insert or update or delete on public.conhecimento_avaliacoes
  for each row execute function public.conhecimento_avaliacao_contar();
create or replace trigger trg_audit_conhecimento_artigos
  after insert or delete on public.conhecimento_artigos
  for each row execute function public.registrar_auditoria();

/** Conta a leitura (uma chamada por abertura do artigo). */
create or replace function public.conhecimento_registrar_leitura(p_artigo uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.conhecimento_artigos set visualizacoes = visualizacoes + 1
  where id = p_artigo and public.tem_permissao('tela.conhecimento');
$$;

revoke all on function public.texto_normalizado(text) from public, anon;
revoke all on function public.conhecimento_registrar_leitura(uuid) from public, anon;
grant execute on function public.texto_normalizado(text) to authenticated;
grant execute on function public.conhecimento_registrar_leitura(uuid) to authenticated;

-- Categorias iniciais: uma por departamento, para a Central não nascer vazia de estrutura.
insert into public.conhecimento_categorias (nome, descricao, departamento, ordem)
select v.nome, v.descricao, v.departamento, v.ordem
from (values
  ('Fiscal', 'Apurações, obrigações acessórias e rotinas fiscais.', 'Fiscal', 1),
  ('Contabilidade', 'Fechamentos, conciliações e demonstrações.', 'Contabilidade', 2),
  ('Departamento Pessoal', 'Admissão, folha, férias, rescisão e eSocial.', 'Departamento Pessoal', 3),
  ('Legalização', 'Abertura, alteração, licenças e órgãos.', 'Legalização', 4),
  ('Qualidade e atendimento', 'Integração de clientes, padrões e atendimento.', 'Qualidade', 5),
  ('Portal e sistemas', 'Como usar o portal e os sistemas do escritório.', null, 6)
) as v(nome, descricao, departamento, ordem)
where not exists (select 1 from public.conhecimento_categorias);


-- ---------------------------------------------------------------------
-- 0031_ferramentas_e_arquivos.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0031 — Ferramentas (tabelas das calculadoras) e arquivos
-- ---------------------------------------------------------------------
-- 1. `ferramentas_tabelas`: as regras que as calculadoras usam ficam no
--    banco, com vigência, legislação e link da fonte. Atualizar uma faixa
--    ou alíquota é incluir uma linha nova com a data de início — a
--    ferramenta escolhe a que vale na data de referência do cálculo, sem
--    mexer em código. Só administradores alteram.
--    Valores conferidos em 10/11/2026 nas fontes oficiais citadas em cada linha.
-- 2. `ferramentas_calculos`: memória pessoal dos últimos cálculos.
-- 3. Bucket privado "arquivos" para chat, tarefas, conhecimento e documentos
--    de empresas, com regra de acesso por pasta.
-- =====================================================================

create table if not exists public.ferramentas_tabelas (
  id              uuid primary key default gen_random_uuid(),
  chave           text not null,
  vigencia_inicio date not null,
  titulo          text not null,
  dados           jsonb not null,
  fonte           text not null,
  fonte_url       text,
  observacao      text,
  conferido_em    date,
  atualizado_por  uuid references public.profiles (id) on delete set null,
  updated_at      timestamptz not null default now(),
  unique (chave, vigencia_inicio),
  constraint ferramentas_tabelas_dados check (jsonb_typeof(dados) = 'object')
);

create table if not exists public.ferramentas_calculos (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  ferramenta  text not null,
  titulo      text not null,
  entrada     jsonb not null default '{}'::jsonb,
  resultado   jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists ferramentas_calculos_usuario_idx on public.ferramentas_calculos (usuario_id, ferramenta, created_at desc);

alter table public.ferramentas_tabelas  enable row level security;
alter table public.ferramentas_calculos enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'ferramentas_tabelas' and policyname = 'ferramentas_tabelas_select') then
    create policy ferramentas_tabelas_select on public.ferramentas_tabelas for select to authenticated
      using (public.tem_permissao('tela.ferramentas'));
    create policy ferramentas_tabelas_escrita on public.ferramentas_tabelas for all to authenticated
      using (public.is_admin()) with check (public.is_admin());
    create policy ferramentas_calculos_proprios on public.ferramentas_calculos for all to authenticated
      using (usuario_id = (select auth.uid()))
      with check (usuario_id = (select auth.uid()) and public.tem_permissao('tela.ferramentas'));
  end if;
end $$;

create or replace function public.ferramentas_tabela_carimbo()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.atualizado_por := coalesce((select auth.uid()), new.atualizado_por);
  return new;
end;
$$;

revoke all on function public.ferramentas_tabela_carimbo() from public, anon, authenticated;

create or replace trigger trg_ferramentas_tabela_carimbo
  before insert or update on public.ferramentas_tabelas
  for each row execute function public.ferramentas_tabela_carimbo();
create or replace trigger trg_audit_ferramentas_tabelas
  after insert or update or delete on public.ferramentas_tabelas
  for each row execute function public.registrar_auditoria();

insert into public.ferramentas_tabelas (chave, vigencia_inicio, titulo, dados, fonte, fonte_url, observacao, conferido_em) values
('salario_minimo', '2026-01-01', 'Salário mínimo nacional',
 '{"valor": 1621.00}',
 'Decreto nº 12.797/2025', null, null, '2026-11-10'),

('inss_empregado', '2026-01-01', 'INSS — empregado, doméstico e avulso (tabela progressiva)',
 '{"teto": 8475.55, "faixas": [{"ate": 1621.00, "aliquota": 7.5}, {"ate": 2902.84, "aliquota": 9}, {"ate": 4354.27, "aliquota": 12}, {"ate": 8475.55, "aliquota": 14}]}',
 'Portaria Interministerial MPS/MF nº 13, de 9/1/2026',
 'https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal',
 'Alíquotas aplicadas faixa a faixa (EC 103/2019). Vale a partir da competência janeiro/2026.', '2026-11-10'),

('inss_individual', '2026-01-01', 'INSS — contribuinte individual, pró-labore e facultativo',
 '{"minimo": 1621.00, "teto": 8475.55, "aliquota_prolabore": 11, "aliquota_normal": 20, "aliquota_simplificado": 11, "aliquota_mei": 5, "patronal": 20}',
 'Lei nº 8.212/1991, arts. 21, 22 e 30, § 4º; Portaria Interministerial MPS/MF nº 13/2026',
 'https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal',
 'Pró-labore e autônomo que presta serviço a empresa: 11% retidos, até o teto. Contribuição patronal de 20% não se aplica a empresas do Simples nos Anexos I, II, III e V.', '2026-11-10'),

('irrf_mensal', '2026-01-01', 'IRRF — tabela progressiva mensal e redução da Lei 15.270/2025',
 '{"dependente": 189.59, "desconto_simplificado": 607.20, "faixas": [{"ate": 2428.80, "aliquota": 0, "deducao": 0}, {"ate": 2826.65, "aliquota": 7.5, "deducao": 182.16}, {"ate": 3751.05, "aliquota": 15, "deducao": 394.16}, {"ate": 4664.68, "aliquota": 22.5, "deducao": 675.49}, {"ate": null, "aliquota": 27.5, "deducao": 908.73}], "reducao": {"isento_ate": 5000.00, "limite": 7350.00, "valor_maximo": 312.89, "constante": 978.62, "fator": 0.133145}}',
 'Lei nº 15.191/2025 (tabela) e Lei nº 15.270/2025 (redução) — tabelas 2026 da Receita Federal',
 'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026',
 'Redução: até R$ 5.000,00 de rendimentos tributáveis o imposto é zerado (redução de até R$ 312,89); de R$ 5.000,01 a R$ 7.350,00, redução = 978,62 − 0,133145 × rendimentos tributáveis.', '2026-11-10'),

('fgts', '1990-05-14', 'FGTS — depósito mensal e multa rescisória',
 '{"aliquota": 8, "aliquota_aprendiz": 2, "multa_sem_justa_causa": 40, "multa_acordo": 20}',
 'Lei nº 8.036/1990, arts. 15 e 18; CLT, art. 484-A (rescisão por acordo)', null, null, '2026-11-10'),

('aviso_previo', '2011-10-13', 'Aviso prévio proporcional',
 '{"dias_base": 30, "dias_por_ano": 3, "maximo": 90}',
 'Lei nº 12.506/2011; CLT, art. 487', null,
 '30 dias + 3 dias por ano completo de serviço na mesma empresa, até 90 dias.', '2026-11-10'),

('mei', '2026-01-01', 'MEI — DAS mensal e limite',
 '{"limite_anual": 81000.00, "inss_percentual": 5, "icms": 1.00, "iss": 5.00, "caminhoneiro_percentual": 12, "limite_caminhoneiro": 251600.00}',
 'LC nº 123/2006, arts. 18-A e 18-F; salário mínimo do Decreto nº 12.797/2025', null,
 'INSS = 5% do salário mínimo (12% para o MEI transportador autônomo de cargas), mais R$ 1,00 de ICMS e/ou R$ 5,00 de ISS conforme a atividade.', '2026-11-10'),

('simples_nacional', '2018-01-01', 'Simples Nacional — Anexos I a V',
 '{"limite": 4800000.00, "sublimite": 3600000.00, "fator_r": 28,
   "anexos": {
     "I":   {"nome": "Comércio", "tributos": ["IRPJ", "CSLL", "Cofins", "PIS/Pasep", "CPP", "ICMS"],
             "faixas": [{"ate": 180000, "aliquota": 4.00, "deducao": 0, "reparticao": [5.50, 3.50, 12.74, 2.76, 41.50, 34.00]},
                        {"ate": 360000, "aliquota": 7.30, "deducao": 5940, "reparticao": [5.50, 3.50, 12.74, 2.76, 41.50, 34.00]},
                        {"ate": 720000, "aliquota": 9.50, "deducao": 13860, "reparticao": [5.50, 3.50, 12.74, 2.76, 42.00, 33.50]},
                        {"ate": 1800000, "aliquota": 10.70, "deducao": 22500, "reparticao": [5.50, 3.50, 12.74, 2.76, 42.00, 33.50]},
                        {"ate": 3600000, "aliquota": 14.30, "deducao": 87300, "reparticao": [5.50, 3.50, 12.74, 2.76, 42.00, 33.50]},
                        {"ate": 4800000, "aliquota": 19.00, "deducao": 378000, "reparticao": [13.50, 10.00, 28.27, 6.13, 42.10, 0]}]},
     "II":  {"nome": "Indústria", "tributos": ["IRPJ", "CSLL", "Cofins", "PIS/Pasep", "CPP", "IPI", "ICMS"],
             "faixas": [{"ate": 180000, "aliquota": 4.50, "deducao": 0, "reparticao": [5.50, 3.50, 11.51, 2.49, 37.50, 7.50, 32.00]},
                        {"ate": 360000, "aliquota": 7.80, "deducao": 5940, "reparticao": [5.50, 3.50, 11.51, 2.49, 37.50, 7.50, 32.00]},
                        {"ate": 720000, "aliquota": 10.00, "deducao": 13860, "reparticao": [5.50, 3.50, 11.51, 2.49, 37.50, 7.50, 32.00]},
                        {"ate": 1800000, "aliquota": 11.20, "deducao": 22500, "reparticao": [5.50, 3.50, 11.51, 2.49, 37.50, 7.50, 32.00]},
                        {"ate": 3600000, "aliquota": 14.70, "deducao": 85500, "reparticao": [5.50, 3.50, 11.51, 2.49, 37.50, 7.50, 32.00]},
                        {"ate": 4800000, "aliquota": 30.00, "deducao": 720000, "reparticao": [8.50, 7.50, 20.96, 4.54, 23.50, 35.00, 0]}]},
     "III": {"nome": "Serviços (Anexo III)", "tributos": ["IRPJ", "CSLL", "Cofins", "PIS/Pasep", "CPP", "ISS"],
             "faixas": [{"ate": 180000, "aliquota": 6.00, "deducao": 0, "reparticao": [4.00, 3.50, 12.82, 2.78, 43.40, 33.50]},
                        {"ate": 360000, "aliquota": 11.20, "deducao": 9360, "reparticao": [4.00, 3.50, 14.05, 3.05, 43.40, 32.00]},
                        {"ate": 720000, "aliquota": 13.50, "deducao": 17640, "reparticao": [4.00, 3.50, 13.64, 2.96, 43.40, 32.50]},
                        {"ate": 1800000, "aliquota": 16.00, "deducao": 35640, "reparticao": [4.00, 3.50, 13.64, 2.96, 43.40, 32.50]},
                        {"ate": 3600000, "aliquota": 21.00, "deducao": 125640, "reparticao": [4.00, 3.50, 12.82, 2.78, 43.40, 33.50]},
                        {"ate": 4800000, "aliquota": 33.00, "deducao": 648000, "reparticao": [35.00, 15.00, 16.03, 3.47, 30.50, 0]}]},
     "IV":  {"nome": "Serviços (Anexo IV — CPP fora do DAS)", "tributos": ["IRPJ", "CSLL", "Cofins", "PIS/Pasep", "ISS"],
             "faixas": [{"ate": 180000, "aliquota": 4.50, "deducao": 0, "reparticao": [18.80, 15.20, 17.67, 3.83, 44.50]},
                        {"ate": 360000, "aliquota": 9.00, "deducao": 8100, "reparticao": [19.80, 15.20, 20.55, 4.45, 40.00]},
                        {"ate": 720000, "aliquota": 10.20, "deducao": 12420, "reparticao": [20.80, 15.20, 19.73, 4.27, 40.00]},
                        {"ate": 1800000, "aliquota": 14.00, "deducao": 39780, "reparticao": [17.80, 19.20, 18.90, 4.10, 40.00]},
                        {"ate": 3600000, "aliquota": 22.00, "deducao": 183780, "reparticao": [18.80, 19.20, 18.08, 3.92, 40.00]},
                        {"ate": 4800000, "aliquota": 33.00, "deducao": 828000, "reparticao": [53.50, 21.50, 20.55, 4.45, 0]}]},
     "V":   {"nome": "Serviços (Anexo V — sujeito ao Fator R)", "tributos": ["IRPJ", "CSLL", "Cofins", "PIS/Pasep", "CPP", "ISS"],
             "faixas": [{"ate": 180000, "aliquota": 15.50, "deducao": 0, "reparticao": [25.00, 15.00, 14.10, 3.05, 28.85, 14.00]},
                        {"ate": 360000, "aliquota": 18.00, "deducao": 4500, "reparticao": [23.00, 15.00, 14.10, 3.05, 27.85, 17.00]},
                        {"ate": 720000, "aliquota": 19.50, "deducao": 9900, "reparticao": [24.00, 15.00, 14.92, 3.23, 23.85, 19.00]},
                        {"ate": 1800000, "aliquota": 20.50, "deducao": 17100, "reparticao": [21.00, 15.00, 15.74, 3.41, 23.85, 21.00]},
                        {"ate": 3600000, "aliquota": 23.00, "deducao": 62100, "reparticao": [23.00, 12.50, 14.10, 3.05, 23.85, 23.50]},
                        {"ate": 4800000, "aliquota": 30.50, "deducao": 540000, "reparticao": [35.00, 15.50, 16.44, 3.56, 29.50, 0]}]}
   }}',
 'LC nº 123/2006, Anexos I a V (redação da LC nº 155/2016), art. 18 e § 5º-J (Fator R)',
 'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm',
 'Alíquota efetiva = (RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12. Acima de R$ 3,6 milhões (sublimite), ICMS e ISS são recolhidos fora do DAS. Na 5ª faixa dos Anexos III, IV e V o ISS efetivo é limitado a 5%, com a diferença transferida aos tributos federais.', '2026-11-10'),

('lucro_presumido', '2026-01-01', 'Lucro Presumido — presunção e alíquotas',
 '{"irpj": 15, "adicional_irpj": 10, "limite_adicional_mensal": 20000.00, "csll": 9, "pis": 0.65, "cofins": 3,
   "presuncao": {
     "comercio":  {"nome": "Comércio e indústria", "irpj": 8, "csll": 12},
     "servicos":  {"nome": "Serviços em geral", "irpj": 32, "csll": 32},
     "hospitalares": {"nome": "Serviços hospitalares (sociedade empresária)", "irpj": 8, "csll": 12},
     "transporte_cargas": {"nome": "Transporte de cargas", "irpj": 8, "csll": 12},
     "transporte_passageiros": {"nome": "Transporte de passageiros", "irpj": 16, "csll": 12},
     "combustiveis": {"nome": "Revenda de combustíveis", "irpj": 1.6, "csll": 12}
   },
   "acrescimo_lc224": {"percentual": 10, "limite_anual": 5000000.00, "irpj_desde": "2026-01-01", "csll_desde": "2026-04-01"}}',
 'Lei nº 9.249/1995, arts. 15 e 20; Lei nº 9.430/1996; Lei nº 9.718/1998; LC nº 224/2025', null,
 'LC 224/2025: os percentuais de presunção sobem 10% sobre a parcela da receita bruta anual que passar de R$ 5 milhões (IRPJ desde 1º/1/2026; CSLL após a noventena, a partir do 2º trimestre de 2026). Confirme a regulamentação da Receita antes de usar em planejamento. PIS/Cofins no regime cumulativo.', '2026-11-10'),

('lucro_real', '2003-02-01', 'Lucro Real — alíquotas',
 '{"irpj": 15, "adicional_irpj": 10, "limite_adicional_mensal": 20000.00, "csll": 9, "pis": 1.65, "cofins": 7.6}',
 'Lei nº 9.249/1995; Lei nº 10.637/2002 (PIS) e Lei nº 10.833/2003 (Cofins) — regime não cumulativo', null,
 'PIS/Cofins não cumulativos: o valor devido depende dos créditos. CSLL de 9% para a regra geral (instituições financeiras e seguradoras têm alíquotas maiores).', '2026-11-10'),

('acrescimos_federais', '1997-01-01', 'Tributos federais em atraso — multa e juros de mora',
 '{"multa_dia": 0.33, "multa_teto": 20, "juros_mes_pagamento": 1}',
 'Lei nº 9.430/1996, art. 61', 'https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/pagamentos-e-parcelamentos/taxa-de-juros-selic',
 'Multa de mora de 0,33% por dia de atraso, limitada a 20%. Juros: Selic acumulada do mês seguinte ao vencimento até o mês anterior ao pagamento, mais 1% no mês do pagamento.', '2026-11-10')
on conflict (chave, vigencia_inicio) do nothing;

-- ---------------------------------------------------------------------
-- Arquivos: bucket privado com acesso por pasta
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('arquivos', 'arquivos', false, 26214400, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/pdf', 'text/plain', 'text/csv',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/zip', 'application/x-zip-compressed', 'application/xml', 'text/xml',
  'video/mp4', 'video/webm', 'audio/mpeg', 'audio/ogg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

/**
 * Quem pode ler ou gravar um arquivo, pela pasta:
 *   chat/<conversa>/…          participantes da conversa
 *   tarefas/<tarefa>/…         quem vê a tarefa
 *   conhecimento/<artigo>/…    quem vê a Central (grava: quem escreve nela)
 *   empresas/<empresa>/…       quem lê a Legalização (grava: quem edita)
 */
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
    else false
  end;
end;
$$;

revoke all on function public.arquivo_acesso(text, boolean) from public, anon;
grant execute on function public.arquivo_acesso(text, boolean) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'arquivos_ler') then
    create policy arquivos_ler on storage.objects for select to authenticated
      using (bucket_id = 'arquivos' and public.arquivo_acesso(name, false));
    create policy arquivos_gravar on storage.objects for insert to authenticated
      with check (bucket_id = 'arquivos' and public.arquivo_acesso(name, true));
    create policy arquivos_apagar on storage.objects for delete to authenticated
      using (bucket_id = 'arquivos' and (owner_id = (select auth.uid())::text or public.is_admin()));
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 0032_chat_participante_protegido.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0032: participante do chat só altera a própria leitura
--
-- A política de UPDATE de `chat_participantes` deixa cada pessoa mexer na
-- própria linha, para marcar a conversa como lida. Sem esta trava, a mesma
-- política permitiria, por chamada direta à API, virar "admin" do grupo
-- (`papel`) ou voltar a um grupo de onde foi removida (`saiu_em`).
--
-- Entrar, sair e mudar de papel continuam passando só pelas funções
-- `chat_gerenciar_participante`, `chat_criar_grupo` e
-- `chat_grupo_departamento`, que conferem quem pode fazer o quê.
-- =====================================================================

create or replace function public.chat_participante_proteger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Chamada direta do usuário (as funções do chat rodam como dono do banco).
  if current_user = 'authenticated' then
    new.conversa_id := old.conversa_id;
    new.usuario_id := old.usuario_id;
    new.papel := old.papel;
    new.entrou_em := old.entrou_em;
    new.saiu_em := old.saiu_em;
  end if;
  return new;
end;
$$;

revoke all on function public.chat_participante_proteger() from public, anon, authenticated;

create or replace trigger trg_chat_participante_proteger
  before update on public.chat_participantes
  for each row execute function public.chat_participante_proteger();


-- ---------------------------------------------------------------------
-- 0033_contabil.sql
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 0034_contabil_estrutura.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0034: estrutura inicial das abas do Contábil
-- Gerado por scripts/import-contabil.ts a partir da CHECK_LIST_MATRIZ 2026.
-- Só estrutura (abas e colunas): nenhum dado de cliente.
-- Depois da carga, o administrador do Contábil ajusta pela tela.
-- =====================================================================

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('fechamento', 'Fechamento (matriz)', 'Cadastro principal do Contábil: uma linha por empresa, com parâmetros, conciliações mensais e a posição do fechamento de cada mês.', 10, 'matriz', false, $cx$[]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'codigo', 'Cód.', 'texto', null, null, '{}'::text[], 70, 10, true, 'codigo', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'razao_social', 'Empresa', 'texto', null, null, '{}'::text[], 300, 20, true, 'razao_social', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'cnpj', 'CNPJ', 'texto', null, null, '{}'::text[], 160, 30, false, 'cnpj', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'ie', 'IE', 'texto', null, null, '{}'::text[], 120, 40, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'tributacao', 'Trib.', 'lista', null, null, array['SN', 'LP', 'LR', 'MEI', 'IMUNE/ISENTA', 'HÍBRIDO']::text[], 80, 50, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'uf', 'UF', 'texto', null, null, '{}'::text[], 60, 60, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'municipio', 'Município', 'texto', null, null, '{}'::text[], 140, 70, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'porte', 'Porte', 'lista', null, null, array['ME', 'EPP', 'DEMAIS']::text[], 80, 80, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'prioridade', 'Priori./Status', 'status', null, 'P1 crítica · P2 alta · P3 média · P4 baixa', array['P0', 'P1', 'P2', 'P3', 'P4', 'SUSPENSA', 'BAIXADA', 'TRANSFERIDA', 'NÃO FAZER']::text[], 110, 90, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'inicio', 'Início', 'mes', null, null, '{}'::text[], 90, 100, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'saida', 'Saída/Baixa', 'mes', null, null, '{}'::text[], 100, 110, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'data_abertura', 'Data de abertura', 'data', null, null, '{}'::text[], 110, 120, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'integracao_cliente', 'Integração cliente × MPC', 'texto', null, null, '{}'::text[], 150, 130, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'responsavel', 'Responsável', 'lista', null, null, array['SABRINA', 'LUZIA', 'ANA CAROLINA', 'DANIELA', 'N/A']::text[], 130, 140, false, 'responsavel', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'atividade', 'Atividade', 'texto', null, null, '{}'::text[], 170, 150, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'rbt12', 'RBT 12 (09/2026)', 'moeda', null, null, '{}'::text[], 130, 160, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'rba', 'RBA', 'moeda', null, null, '{}'::text[], 120, 170, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'movimento', 'Movimento 09/2026', 'status', null, null, array['COM MOVIMENTO', 'SEM MOVIMENTO', 'N/A']::text[], 140, 180, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'funcionarios', 'Funcionários', 'texto', null, 'Movimentação de empregados', '{}'::text[], 170, 190, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'sistema_financeiro', 'Sistema financeiro', 'texto', null, null, '{}'::text[], 140, 200, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'contabilidade', 'Contabilidade', 'texto', null, null, '{}'::text[], 150, 210, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'volume', 'Volume', 'status', null, null, array['BAIXO', 'MEDIO', 'ALTA']::text[], 90, 220, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'status_caixa', 'Status caixa', 'texto', null, null, '{}'::text[], 110, 230, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'docs_contador_anterior', 'Documentos contador anterior', 'texto', null, null, '{}'::text[], 180, 240, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'parametros_contabil', 'Parâmetros contábil', 'status', null, null, array['SIM', 'NÃO', 'NA', 'N/A']::text[], 110, 250, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'particularidades', 'Particularidades das empresas', 'longo', null, null, '{}'::text[], 260, 260, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fechamento_recebido_por', 'Fechamento recebido por?', 'texto', null, null, '{}'::text[], 140, 270, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'ecd', 'ECD', 'status', 'Anuais — vide manual', null, array['SIM', 'NÃO', 'NA', 'N/A']::text[], 70, 280, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'ecf', 'ECF', 'status', 'Anuais — vide manual', null, array['SIM', 'NÃO', 'NA', 'N/A']::text[], 70, 290, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'livros_diario_razao', 'Livros (PDF diário e razão)', 'status', 'Anuais — vide manual', 'Item 6, 25.3', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 120, 300, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'declaracao_responsabilidade', 'Declaração de responsabilidade', 'status', 'Anuais — vide manual', 'Item 6, 25', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 130, 310, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_capital_social', 'Capital social', 'status', 'Conciliações mensais — vide manual', 'Conferência — Item 6', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 320, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_dre', 'DRE', 'status', 'Conciliações mensais — vide manual', 'Conferência — Item 6, passo 1', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 330, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_faturamento', 'Faturamento', 'status', 'Conciliações mensais — vide manual', 'Item 6, passos 1 e 2', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 340, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_impostos', 'Impostos', 'status', 'Conciliações mensais — vide manual', 'Item 6, passos 1 e 3', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 350, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_entradas', 'Entradas', 'status', 'Conciliações mensais — vide manual', 'Item 6, passo 3', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 360, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_cad_patrimonio', 'Cad. patrimônio', 'status', 'Conciliações mensais — vide manual', 'Item 6, passo 3; 9.4', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 370, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_tomados', 'Tomados', 'status', 'Conciliações mensais — vide manual', 'Item 6, passo 3; 9.3', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 380, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_despesas_fixas', 'Despesas fixas', 'status', 'Conciliações mensais — vide manual', 'Item 6, passos 1 e 21', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 390, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_doc', 'DOC', 'status', 'Conciliações mensais — vide manual', 'Item 5', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 400, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_parcelamento', 'Parcelamento', 'status', 'Conciliações mensais — vide manual', 'Item 6, passo 16', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 410, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_aplic_irpj_csll', 'Aplic. IRPJ-CSLL', 'status', 'Conciliações mensais — vide manual', null, array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 420, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_situacao_fiscal', 'Situação fiscal', 'status', 'Conciliações mensais — vide manual', 'Item 6, passo 17; subitem 74', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 430, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_formalizacao', 'Formalização', 'status', 'Conciliações mensais — vide manual', 'Item 6, passo 95', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 440, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_saldos_part', 'Saldos-Part', 'status', 'Conciliações mensais — vide manual', 'Item 6, passo 95', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 450, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_obrigacoes_acessorias', 'Obrigações acessórias', 'status', 'Conciliações mensais — vide manual', 'Item 6, passo 25.4', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 460, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_distrib_lucros', 'Distrib. lucros', 'status', 'Conciliações mensais — vide manual', 'Ver manual Reinf — POP', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 470, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'conc_demonstrativos', 'Demonstrativos', 'status', 'Conciliações mensais — vide manual', 'Item 6, 25.1 e 25.2', array['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE']::text[], 100, 480, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_01', 'Janeiro', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 490, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_02', 'Fevereiro', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 500, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_03', 'Março', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 510, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_04', 'Abril', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 520, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_05', 'Maio', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 530, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_06', 'Junho', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 540, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_07', 'Julho', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 550, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_08', 'Agosto', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 560, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_09', 'Setembro', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 570, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_10', 'Outubro', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 580, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_11', 'Novembro', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 590, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'fech_2026_12', 'Dezembro', 'status', 'Posição do fechamento 2026', null, array['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado']::text[], 120, 600, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('fechamento', 'obs', 'Observações', 'longo', null, null, '{}'::text[], 260, 610, false, null, null, null, true) on conflict (aba_id, chave) do nothing;

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('lucros_reinf', 'Lucros e Reinf', 'Parâmetros da EFD-Reinf e distribuição de lucros por trimestre (1º tri até 15/05/2026 · 2º até 15/08/2026 · 3º até 16/11/2026 · 4º até 15/02/2027).', 20, 'empresas', false, $cx$[]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'codigo', 'Cód.', 'texto', null, null, '{}'::text[], 70, 10, true, 'codigo', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'razao_social', 'Empresa', 'texto', null, null, '{}'::text[], 300, 20, true, 'razao_social', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'cnpj', 'CNPJ', 'texto', null, null, '{}'::text[], 160, 30, false, 'cnpj', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'tributacao', 'Tributação', 'referencia', 'Parâmetros Reinf', null, '{}'::text[], 90, 40, false, null, 'tributacao', null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'porte', 'Porte', 'referencia', 'Parâmetros Reinf', null, '{}'::text[], 80, 50, false, null, 'porte', null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'socios', 'Sócios', 'texto', 'Parâmetros Reinf', null, '{}'::text[], 80, 60, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'id_socios', 'ID sócios', 'longo', 'Parâmetros Reinf', null, '{}'::text[], 230, 70, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'inicio_mpc', 'Início MPC', 'mes', 'Parâmetros Reinf', null, '{}'::text[], 100, 80, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'processada_dp', 'Processada no DP', 'texto', 'Parâmetros Reinf', null, '{}'::text[], 110, 90, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'situacao', 'Saída/Baixa', 'texto', 'Parâmetros Reinf', null, '{}'::text[], 120, 100, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'responsavel_reinf', 'Responsável', 'texto', 'Parâmetros Reinf', null, '{}'::text[], 120, 110, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'movimento', 'Com/sem movimento', 'referencia', 'Parâmetros Reinf', 'Vem da coluna "Movimento" da matriz', '{}'::text[], 130, 120, false, null, 'movimento', null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'fat_1tri', 'Faturamento 1º tri', 'moeda', '1º tri 2026 — entrega até 15/05/2026', null, '{}'::text[], 120, 130, false, null, null, null, false) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_01', 'Janeiro', 'moeda', '1º tri 2026 — entrega até 15/05/2026', null, '{}'::text[], 110, 140, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_02', 'Fevereiro', 'moeda', '1º tri 2026 — entrega até 15/05/2026', null, '{}'::text[], 110, 150, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_03', 'Março', 'moeda', '1º tri 2026 — entrega até 15/05/2026', null, '{}'::text[], 110, 160, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'reinf_1tri', '1º tri — Reinf', 'status', '1º tri 2026 — entrega até 15/05/2026', null, array['SIM', 'NÃO', 'VERIFICAR', 'FAZER']::text[], 100, 170, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'fat_2tri', 'Faturamento 2º tri', 'moeda', '2º tri 2026 — entrega até 15/08/2026', null, '{}'::text[], 120, 180, false, null, null, null, false) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_04', 'Abril', 'moeda', '2º tri 2026 — entrega até 15/08/2026', null, '{}'::text[], 110, 190, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_05', 'Maio', 'moeda', '2º tri 2026 — entrega até 15/08/2026', null, '{}'::text[], 110, 200, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_06', 'Junho', 'moeda', '2º tri 2026 — entrega até 15/08/2026', null, '{}'::text[], 110, 210, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'reinf_2tri', '2º tri — Reinf', 'status', '2º tri 2026 — entrega até 15/08/2026', null, array['SIM', 'NÃO']::text[], 100, 220, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'fat_3tri', 'Faturamento 3º tri', 'moeda', '3º tri 2026 — entrega até 16/11/2026', null, '{}'::text[], 120, 230, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_07', 'Julho', 'moeda', '3º tri 2026 — entrega até 16/11/2026', null, '{}'::text[], 110, 240, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_08', 'Agosto', 'moeda', '3º tri 2026 — entrega até 16/11/2026', null, '{}'::text[], 110, 250, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_09', 'Setembro', 'moeda', '3º tri 2026 — entrega até 16/11/2026', null, '{}'::text[], 110, 260, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'reinf_3tri', '3º tri — Reinf', 'status', '3º tri 2026 — entrega até 16/11/2026', null, array['SIM', 'NÃO', 'AGUARDANDO LEGALIZAÇÃO']::text[], 110, 270, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'pendencia_fiscal_3tri', 'Pendência fiscal 3º tri', 'status', '3º tri 2026 — entrega até 16/11/2026', null, array['SIM', 'NÃO', 'TRANSFERIDA', 'SUSPENSA', 'BAIXADA']::text[], 130, 280, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'validacao_ecac_3tri', 'Validação e-CAC — EFD-Reinf 3º tri', 'status', '3º tri 2026 — entrega até 16/11/2026', null, array['SIM', 'NÃO', 'N/A', 'RETIFICAR', 'NA MATRIZ']::text[], 150, 290, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'fat_4tri', 'Faturamento 4º tri', 'moeda', '4º tri 2026 — entrega até 15/02/2027', null, '{}'::text[], 120, 300, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_10', 'Outubro', 'moeda', '4º tri 2026 — entrega até 15/02/2027', null, '{}'::text[], 110, 310, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_11', 'Novembro', 'moeda', '4º tri 2026 — entrega até 15/02/2027', null, '{}'::text[], 110, 320, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'dist_2026_12', 'Dezembro', 'moeda', '4º tri 2026 — entrega até 15/02/2027', null, '{}'::text[], 110, 330, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'reinf_4tri', '4º tri — Reinf', 'status', '4º tri 2026 — entrega até 15/02/2027', null, array['SIM', 'NÃO']::text[], 100, 340, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'pendencia_fiscal_4tri', 'Pendência fiscal', 'status', '4º tri 2026 — entrega até 15/02/2027', null, array['SIM', 'NÃO']::text[], 110, 350, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'processado_dp_4tri', 'Processado no DP', 'texto', '4º tri 2026 — entrega até 15/02/2027', null, '{}'::text[], 150, 360, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'lucro_acumulado_anteriores', 'Lucro acumulado (anos anteriores)', 'moeda', 'Lucros', null, '{}'::text[], 140, 370, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'resultado_exercicio', 'Resultado do exercício (DRE)', 'moeda', 'Lucros', null, '{}'::text[], 140, 380, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'total_distribuido_ano', 'Total distribuído no ano', 'moeda', 'Lucros', null, '{}'::text[], 140, 390, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('lucros_reinf', 'lucro_acum_proximo', 'Lucro acumulado próximo exercício', 'moeda', 'Lucros', null, '{}'::text[], 150, 400, false, null, null, null, true) on conflict (aba_id, chave) do nothing;

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('faturamento', 'Faturamento', 'Faturamento mensal (Simples Nacional) de 2026, com total do ano somado automaticamente.', 30, 'empresas', false, $cx$[]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'codigo', 'Cód.', 'texto', null, null, '{}'::text[], 70, 10, true, 'codigo', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'razao_social', 'Empresa', 'texto', null, null, '{}'::text[], 300, 20, true, 'razao_social', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'cnpj', 'CNPJ', 'texto', null, null, '{}'::text[], 160, 30, false, 'cnpj', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'tributacao', 'Trib.', 'referencia', null, null, '{}'::text[], 70, 40, false, null, 'tributacao', null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'prioridade', 'Status', 'referencia', null, null, '{}'::text[], 90, 50, false, null, 'prioridade', null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'atividade', 'Atividade', 'referencia', null, null, '{}'::text[], 150, 60, false, null, 'atividade', null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_01', '01/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 70, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_02', '02/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 80, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_03', '03/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 90, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_04', '04/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 100, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_05', '05/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 110, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_06', '06/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 120, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_07', '07/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 130, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_08', '08/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 140, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_09', '09/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 150, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_10', '10/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 160, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_11', '11/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 170, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'fat_2026_12', '12/2026', 'moeda', 'Faturamento 2026', null, '{}'::text[], 110, 180, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'total_2026', 'Total 2026', 'soma', 'Faturamento 2026', 'Soma automática dos meses', '{}'::text[], 130, 190, false, null, null, $cx${"colunas":["fat_2026_01","fat_2026_02","fat_2026_03","fat_2026_04","fat_2026_05","fat_2026_06","fat_2026_07","fat_2026_08","fat_2026_09","fat_2026_10","fat_2026_11","fat_2026_12"]}$cx$::jsonb, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('faturamento', 'observacoes', 'Observações', 'longo', null, null, '{}'::text[], 260, 200, false, null, null, null, true) on conflict (aba_id, chave) do nothing;

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('transferidas', 'Transferidas', 'Empresas transferidas para outro escritório: dados de cadastro, data da transferência e situação dos fechamentos.', 40, 'lista', false, $cx$[]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'codigo', 'Cód.', 'texto', null, null, '{}'::text[], 70, 10, true, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'razao_social', 'Empresa', 'texto', null, null, '{}'::text[], 300, 20, true, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'cnpj', 'CNPJ', 'texto', null, null, '{}'::text[], 160, 30, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'ie', 'IE', 'texto', null, null, '{}'::text[], 120, 40, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'tributacao', 'Trib.', 'lista', null, null, array['SN', 'LP', 'LR', 'MEI', 'IMUNE/ISENTA', 'HÍBRIDO']::text[], 80, 50, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'uf', 'UF', 'texto', null, null, '{}'::text[], 60, 60, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'municipio', 'Município', 'texto', null, null, '{}'::text[], 130, 70, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'inicio', 'Início', 'data', null, null, '{}'::text[], 100, 80, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'data_abertura', 'Data de abertura', 'data', null, null, '{}'::text[], 110, 90, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'data_transferencia', 'Data da transferência', 'data', null, null, '{}'::text[], 130, 100, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'regime', 'Regime', 'texto', null, null, '{}'::text[], 220, 110, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'nome_fantasia', 'Nome fantasia', 'texto', null, null, '{}'::text[], 200, 120, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'fone', 'Fone', 'texto', null, null, '{}'::text[], 120, 130, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'nire', 'NIRE', 'texto', null, null, '{}'::text[], 120, 140, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'insc_municipal', 'Insc. municipal', 'texto', null, null, '{}'::text[], 120, 150, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'dt_insc_municipal', 'Dt. insc. municipal', 'data', null, null, '{}'::text[], 120, 160, false, null, null, null, false) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'ativa', 'Ativa?', 'texto', null, null, '{}'::text[], 80, 170, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'motivo_cancelamento', 'Motivo do cancelamento', 'texto', null, null, '{}'::text[], 200, 180, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('transferidas', 'fechamentos', 'Fechamentos', 'status', null, null, array['CONCLUIDO', 'PENDENTE']::text[], 110, 190, false, null, null, null, true) on conflict (aba_id, chave) do nothing;

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('baixadas', 'Baixadas', 'Empresas baixadas e os prazos das declarações de extinção, calculados pela data da baixa e pela tributação (regras da aba Prazos de entrega).', 50, 'lista', false, $cx$[]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'codigo', 'Cód.', 'texto', null, null, '{}'::text[], 70, 10, true, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'razao_social', 'Empresa', 'texto', null, null, '{}'::text[], 280, 20, true, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'cnpj', 'CNPJ', 'texto', null, null, '{}'::text[], 160, 30, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'ie', 'IE', 'texto', null, null, '{}'::text[], 110, 40, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'tributacao', 'Trib.', 'lista', null, null, array['SN', 'LP', 'LR', 'MEI', 'IMUNE/ISENTA', 'HÍBRIDO']::text[], 70, 50, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'uf', 'UF', 'texto', null, null, '{}'::text[], 60, 60, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'municipio', 'Município', 'texto', null, null, '{}'::text[], 120, 70, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'inicio', 'Início', 'data', null, null, '{}'::text[], 100, 80, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'data_abertura', 'Data de abertura', 'data', null, null, '{}'::text[], 110, 90, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'data_baixa', 'Data da baixa', 'data', null, null, '{}'::text[], 110, 100, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'prazo_defis', 'Prazo DEFIS / DASN-SIMEI', 'prazo', 'Simples / MEI', null, '{}'::text[], 130, 110, false, null, null, $cx${"regra":"defis","data":"data_baixa","tributacao":"tributacao"}$cx$::jsonb, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'defis_entregue', 'Declaração entregue — DEFIS', 'texto', 'Simples / MEI', null, '{}'::text[], 160, 120, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'prazo_ecd', 'Prazo ECD', 'prazo', 'ECD', null, '{}'::text[], 100, 130, false, null, null, $cx${"regra":"ecd","data":"data_baixa","tributacao":"tributacao"}$cx$::jsonb, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'ecd_entregue', 'Declaração entregue — ECD', 'texto', 'ECD', null, '{}'::text[], 160, 140, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'prazo_ecf', 'Prazo ECF', 'prazo', 'ECF', null, '{}'::text[], 100, 150, false, null, null, $cx${"regra":"ecf","data":"data_baixa","tributacao":"tributacao"}$cx$::jsonb, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'ecf_entregue', 'Declaração entregue — ECF', 'texto', 'ECF', null, '{}'::text[], 160, 160, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'prazo_efd_contribuicoes', 'Prazo EFD-Contribuições', 'texto', 'EFD-Contribuições', 'Informado manualmente', '{}'::text[], 130, 170, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'efd_entregue', 'Declaração entregue — EFD-Contribuições', 'texto', 'EFD-Contribuições', null, '{}'::text[], 180, 180, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'prazo_reinf', 'Prazo Reinf — distribuição de lucros', 'prazo', 'Reinf', null, '{}'::text[], 150, 190, false, null, null, $cx${"regra":"reinf_lucros","data":"data_baixa","tributacao":"tributacao"}$cx$::jsonb, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'reinf_entregue', 'Reinf — distribuição de lucros', 'texto', 'Reinf', null, '{}'::text[], 180, 200, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('baixadas', 'observacao', 'Observação', 'longo', null, null, '{}'::text[], 240, 210, false, null, null, null, true) on conflict (aba_id, chave) do nothing;

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('senhas', 'Senhas — sistemas financeiros', 'Acessos aos sistemas financeiros dos clientes. Aba restrita: só aparece para quem o administrador do Contábil liberar, e cada senha revelada fica registrada na auditoria.', 60, 'empresas', true, $cx$[]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('senhas', 'codigo', 'Cód.', 'texto', null, null, '{}'::text[], 70, 10, true, 'codigo', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('senhas', 'razao_social', 'Empresa', 'texto', null, null, '{}'::text[], 300, 20, true, 'razao_social', null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('senhas', 'site', 'Site', 'texto', null, null, '{}'::text[], 260, 30, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('senhas', 'login', 'Login', 'segredo', null, null, '{}'::text[], 200, 40, false, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('senhas', 'senha', 'Senha', 'segredo', null, null, '{}'::text[], 200, 50, false, null, null, null, true) on conflict (aba_id, chave) do nothing;

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('patrimonios', 'Patrimônios', 'Empresas com controle de patrimônio (cadastro patrimonial).', 70, 'lista', false, $cx$[]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('patrimonios', 'codigo', 'Cód.', 'texto', null, null, '{}'::text[], 70, 10, true, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('patrimonios', 'razao_social', 'Empresa', 'texto', null, null, '{}'::text[], 340, 20, true, null, null, null, true) on conflict (aba_id, chave) do nothing;
insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values ('patrimonios', 'observacao', 'Observação', 'longo', null, null, '{}'::text[], 260, 30, false, null, null, null, true) on conflict (aba_id, chave) do nothing;

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('legendas', 'Legendas', 'Significado das cores, prioridades e códigos de conferência usados na planilha.', 80, 'referencia', false, $cx$[{"id":"l1","tipo":"titulo","texto":"Situação da empresa (cor da linha)"},{"id":"l2","tipo":"texto","texto":"Roxo — serviços suspensos\nAzul — demandas mensais\nVermelho — baixadas\nAzul-claro — MEI\nLaranja — não fazemos a contabilidade\nCinza — transferidas"},{"id":"l3","tipo":"titulo","texto":"Prioridades"},{"id":"l4","tipo":"texto","texto":"P1 — crítica\nP2 — alta\nP3 — média\nP4 — baixa"},{"id":"l5","tipo":"titulo","texto":"Conciliações mensais (vide manual)"},{"id":"l6","tipo":"texto","texto":"OK — conferência realizada / cadastro feito ou preenchido conforme o manual\nSM — sem movimento\nNA — não se aplica"}]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;

insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values ('prazos_entrega', 'Prazos de entrega', 'Prazos das declarações no encerramento da empresa (transcrição da aba PRAZOS DE ENTREGA). São as regras usadas nos prazos calculados da aba Baixadas.', 90, 'referencia', false, $cx$[{"id":"p1","tipo":"titulo","texto":"ECD — extinção, cisão, fusão ou incorporação"},{"id":"p2","tipo":"texto","texto":"IN RFB nº 2.003/2021, art. 5º, § 3º (redação da IN RFB nº 2.142/2023):\nI — evento entre janeiro e maio: até o último dia útil de junho do mesmo ano;\nII — evento entre junho e dezembro: até o último dia útil do mês seguinte ao do evento.\n§ 4º — não se aplica à incorporadora quando incorporadora e incorporada estavam sob o mesmo controle societário desde o ano-calendário anterior."},{"id":"p3","tipo":"titulo","texto":"ECF — extinção, cisão, fusão ou incorporação"},{"id":"p4","tipo":"texto","texto":"IN RFB nº 2.004/2021, art. 3º, § 2º:\nI — evento entre janeiro e abril: até o último dia útil de julho do mesmo ano;\nII — evento entre maio e dezembro: até o último dia útil do 3º mês seguinte ao do evento.\nPrazo encerra às 23h59min59s (horário de Brasília) do dia fixado. Assinatura com certificado ICP-Brasil."},{"id":"p5","tipo":"titulo","texto":"DEFIS (Simples Nacional) e DASN-SIMEI (MEI) — extinção"},{"id":"p6","tipo":"texto","texto":"Até o último dia do mês de junho, quando o evento ocorrer no primeiro quadrimestre (janeiro a abril);\naté o último dia do mês seguinte ao do evento, nos demais casos."},{"id":"p7","tipo":"titulo","texto":"EFD-Reinf — distribuição de lucros"},{"id":"p8","tipo":"texto","texto":"A planilha usava como referência o próprio mês da baixa. Confira o prazo do evento de encerramento no manual da EFD-Reinf."},{"id":"p9","tipo":"destaque","tom":"atencao","texto":"Diferença encontrada na migração: na planilha original, o prazo da ECD era calculado sempre como o mês seguinte ao da baixa. O portal aplica a regra transcrita acima (baixa de janeiro a maio → junho). Confira as baixas desse período."}]$cx$::jsonb)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;


-- ---------------------------------------------------------------------
-- 0035_ganho_capital.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- Calculadora de ganho de capital na venda de bens do ativo imobilizado
-- (feita pelo setor Contábil). Os números ficam em `ferramentas_tabelas`,
-- como nas demais calculadoras: o administrador confere e atualiza em
-- Ferramentas → Tabelas e vigências.
-- =====================================================================

insert into public.ferramentas_tabelas (chave, vigencia_inicio, titulo, dados, fonte, fonte_url, observacao, conferido_em) values
('ganho_capital', '2017-01-01', 'Ganho de capital — venda de bens do ativo imobilizado (PJ)',
 '{"faixas_simples": [{"ate": 5000000, "aliquota": 15}, {"ate": 10000000, "aliquota": 17.5}, {"ate": 30000000, "aliquota": 20}, {"ate": null, "aliquota": 22.5}],
   "irpj": 15, "adicional": 10, "limite_adicional_mensal": 20000,
   "csll": [9, 15, 20],
   "depreciacao": [
     {"rotulo": "Veículos de passageiros", "taxa": 20},
     {"rotulo": "Caminhões e veículos de carga", "taxa": 25},
     {"rotulo": "Máquinas e equipamentos", "taxa": 10},
     {"rotulo": "Móveis e utensílios", "taxa": 10},
     {"rotulo": "Computadores e periféricos", "taxa": 20},
     {"rotulo": "Instalações", "taxa": 10},
     {"rotulo": "Edificações", "taxa": 4},
     {"rotulo": "Terrenos (não depreciam)", "taxa": 0}
   ]}',
 'Simples Nacional: Lei nº 13.259/2016, art. 2º, c/c Lei nº 8.981/1995, art. 21, e LC nº 123/2006, art. 13, § 1º, VI · Presumido e Real: Lei nº 9.249/1995, art. 3º; Lei nº 9.430/1996, arts. 4º, 25 e 29; Lei nº 7.689/1988, art. 3º (CSLL) · Venda a prazo no Real: RIR/2018, art. 503 · Taxas de depreciação: IN RFB nº 1.700/2017, Anexo III',
 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2016/lei/l13259.htm',
 'Transcrito da calculadora do setor Contábil. Simples: IR progressivo de 15% a 22,5% sobre o ganho, em DARF fora do DAS. Presumido: ganho somado à base do trimestre sem presunção. Adicional de 10% sobre o que passar de R$ 20.000 por mês do período. CSLL de 9% na regra geral; 15% e 20% são as alíquotas específicas do art. 3º da Lei 7.689/1988 (instituições financeiras e equiparadas) — confirme a do cliente.',
 '2026-12-10')
on conflict (chave, vigencia_inicio) do nothing;


-- ---------------------------------------------------------------------
-- 0036_contabil_modulo.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0036: Contábil como módulo integrado ao portal
--
--   1. Prazos de encerramento das baixadas (DEFIS/DASN-SIMEI, ECD, ECF)
--      calculados no banco e publicados na agenda central (calendário).
--   2. Contábil na busca global (Ctrl+K), respeitando o acesso de cada um.
--   3. Ficha 360 da empresa: todas as abas que a pessoa vê + histórico.
--   4. Resumo da carteira para o Início e para o menu.
--
-- Nada do que já existe é removido: as funções da agenda e da busca são
-- recriadas com o mesmo comportamento, só com o Contábil a mais.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Prazos de encerramento (mesma regra de src/lib/contabil.ts → calcularPrazo)
-- ---------------------------------------------------------------------

/** Último dia útil do mês (fins de semana e feriados nacionais/cadastrados). */
create or replace function public.contabil_ultimo_util(p_ano integer, p_mes integer)
returns date
language plpgsql stable set search_path = ''
as $$
declare
  v_data date := (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date;
  v_feriados date[] := array(select f.data from public.calendario_feriados(p_ano) f);
begin
  while not public.calendario_eh_util(v_data, v_feriados, false) loop
    v_data := v_data - 1;
  end loop;
  return v_data;
end;
$$;

/**
 * Prazos das declarações de encerramento de uma linha da aba Baixadas.
 *  - DEFIS (SN) / DASN-SIMEI (MEI): baixa de jan a abr → 30/06; depois, último dia do mês seguinte;
 *  - ECD (LP/LR): baixa de jan a mai → último dia útil de junho; depois, último dia útil do mês seguinte
 *    (IN RFB 2.003/2021, art. 5º, § 3º);
 *  - ECF (LP/LR): baixa de jan a abr → último dia útil de julho; depois, último dia útil do 3º mês seguinte
 *    (IN RFB 2.004/2021, art. 3º, § 2º).
 * `entregue` traz o que foi anotado na coluna de entrega (ex.: "ENTREGUE EM 27/04/2026", "NÃO É OBRIGADA").
 */
create or replace function public.contabil_prazos_baixada(p_dados jsonb)
returns table (chave text, rotulo text, data date, entregue text)
language plpgsql stable set search_path = ''
as $$
declare
  v_baixa date;
  v_trib text := upper(btrim(coalesce(p_dados ->> 'tributacao', '')));
  v_ano int;
  v_mes int;
  v_alvo date;
begin
  begin
    v_baixa := (p_dados ->> 'data_baixa')::date;
  exception when others then
    return;
  end;
  if v_baixa is null then return; end if;
  v_ano := extract(year from v_baixa)::int;
  v_mes := extract(month from v_baixa)::int;

  if v_trib in ('SN', 'MEI') then
    chave := 'defis';
    rotulo := case when v_trib = 'MEI' then 'DASN-SIMEI de encerramento' else 'DEFIS de encerramento' end;
    data := case when v_mes <= 4 then make_date(v_ano, 6, 30)
                 else (make_date(v_ano, v_mes, 1) + interval '2 month - 1 day')::date end;
    entregue := nullif(btrim(coalesce(p_dados ->> 'defis_entregue', '')), '');
    return next;
  end if;

  if v_trib in ('LP', 'LR') then
    chave := 'ecd';
    rotulo := 'ECD de encerramento';
    v_alvo := case when v_mes <= 5 then make_date(v_ano, 6, 1) else (make_date(v_ano, v_mes, 1) + interval '1 month')::date end;
    data := public.contabil_ultimo_util(extract(year from v_alvo)::int, extract(month from v_alvo)::int);
    entregue := nullif(btrim(coalesce(p_dados ->> 'ecd_entregue', '')), '');
    return next;

    chave := 'ecf';
    rotulo := 'ECF de encerramento';
    v_alvo := case when v_mes <= 4 then make_date(v_ano, 7, 1) else (make_date(v_ano, v_mes, 1) + interval '3 month')::date end;
    data := public.contabil_ultimo_util(extract(year from v_alvo)::int, extract(month from v_alvo)::int);
    entregue := nullif(btrim(coalesce(p_dados ->> 'ecf_entregue', '')), '');
    return next;
  end if;
end;
$$;

revoke all on function public.contabil_ultimo_util(integer, integer) from public, anon;
revoke all on function public.contabil_prazos_baixada(jsonb) from public, anon;
grant execute on function public.contabil_ultimo_util(integer, integer) to authenticated;
grant execute on function public.contabil_prazos_baixada(jsonb) to authenticated;

-- Rótulo do novo módulo na agenda (demais rótulos inalterados).
create or replace function public.agenda_rotulo_modulo(p_modulo text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_modulo
    when 'calendario'  then 'Compromisso'
    when 'tarefas'     then 'Tarefa'
    when 'processos'   then 'Processo de legalização'
    when 'atribuicoes' then 'Atribuição'
    when 'integracao'  then 'Integração de cliente'
    when 'documentos'  then 'Validade de documento'
    when 'prospeccao'  then 'Prospecção'
    when 'contabil'    then 'Obrigação contábil'
    else initcap(p_modulo)
  end;
$$;

/** Publica (ou atualiza) na agenda os prazos de encerramento de uma linha das Baixadas. */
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
  -- Quem é responsável pela empresa na matriz (nome) → perfil com esse nome, quando houver.
  select coalesce(array_agg(pr.id), '{}') into v_resp
  from public.contabil_empresas e
  join public.profiles pr on pr.ativo
   and public.texto_normalizado(pr.nome) like public.texto_normalizado(btrim(e.responsavel)) || '%'
  where e.id = li.contabil_empresa_id and nullif(btrim(e.responsavel), '') is not null;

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

  -- Prazo que deixou de existir (data ou tributação mudou): sai da agenda.
  delete from public.calendario_eventos ev
   where ev.origem_tabela = 'contabil_linhas' and ev.origem_id = li.id::text
     and not (ev.origem_chave = any (v_feitas));
end;
$$;

create or replace function public.contabil_gatilho_agenda()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  begin
    if tg_op = 'DELETE' then
      if old.aba_id = 'baixadas' then
        perform public.agenda_remover('contabil_linhas', old.id::text, null);
      end if;
      return old;
    end if;
    if new.aba_id = 'baixadas' and (tg_op = 'INSERT' or new.dados is distinct from old.dados) then
      perform public.contabil_sinc_agenda_baixada(new);
    end if;
  exception when others then
    -- A agenda nunca pode impedir a gravação da planilha.
    raise warning 'contabil_gatilho_agenda: %', sqlerrm;
  end;
  return coalesce(new, old);
end;
$$;

revoke all on function public.contabil_sinc_agenda_baixada(public.contabil_linhas) from public, anon, authenticated;
revoke all on function public.contabil_gatilho_agenda() from public, anon, authenticated;

create or replace trigger trg_contabil_agenda
  after insert or update or delete on public.contabil_linhas
  for each row execute function public.contabil_gatilho_agenda();

-- Carga inicial dos prazos já existentes.
select public.contabil_sinc_agenda_baixada(li) from public.contabil_linhas li where li.aba_id = 'baixadas';

-- ---------------------------------------------------------------------
-- 2. Busca global: empresas do Contábil
-- ---------------------------------------------------------------------
create or replace function public.contabil_busca(p_termo text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb;
  v_termo text := btrim(coalesce(p_termo, ''));
  v_doc text := regexp_replace(upper(coalesce(p_termo, '')), '[^0-9A-Z]', '', 'g');
begin
  if length(v_termo) < 2 or not public.tem_permissao('tela.contabil') then
    return '[]'::jsonb;
  end if;
  v_acesso := public.contabil_acesso_efetivo();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.razao_social,
             'detalhe', concat_ws(' · ', nullif(e.codigo, ''), e.dados ->> 'tributacao', e.responsavel,
                                  case e.categoria when 'ativa' then null when 'demandas_mensais' then 'Demandas mensais'
                                       when 'nao_fazemos' then 'Não fazemos' else initcap(e.categoria) end)))
    from (select * from public.contabil_empresas e
          where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
            and (public.texto_normalizado(e.razao_social) like '%' || public.texto_normalizado(v_termo) || '%'
                 or (length(v_doc) >= 3 and coalesce(e.cnpj, '') like v_doc || '%')
                 or coalesce(e.codigo, '') = v_termo)
          order by case when e.razao_social ilike v_termo || '%' then 0 else 1 end, e.razao_social
          limit 6) e), '[]'::jsonb);
end;
$$;

revoke all on function public.contabil_busca(text) from public, anon;
grant execute on function public.contabil_busca(text) to authenticated;

create or replace function public.busca_global(p_termo text)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  v_termo text := btrim(coalesce(p_termo, ''));
  v_digitos text := regexp_replace(coalesce(p_termo, ''), '\D', '', 'g');
  v_resultado jsonb := '{}'::jsonb;
begin
  if length(v_termo) < 2 then
    return v_resultado;
  end if;

  v_resultado := v_resultado || jsonb_build_object('empresas', coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.razao_social,
             'detalhe', concat_ws(' · ', e.cnpj, e.cidade, e.status)))
    from (select * from public.legalizacao_empresas e
          where e.razao_social ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(e.cnpj, '') like v_digitos || '%')
             or coalesce(e.codigo, '') = v_termo
          order by case when e.razao_social ilike v_termo || '%' then 0 else 1 end, e.razao_social
          limit 6) e), '[]'::jsonb));

  -- Contábil: a função própria aplica as regras de acesso da planilha.
  v_resultado := v_resultado || jsonb_build_object('contabil', public.contabil_busca(v_termo));

  v_resultado := v_resultado || jsonb_build_object('processos', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.empresa,
             'detalhe', concat_ws(' · ', p.tipo_servico, p.status, p.protocolo)))
    from (select * from public.legalizacao_processos p
          where p.empresa ilike '%' || v_termo || '%'
             or coalesce(p.protocolo, '') ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(p.cnpj, '') like v_digitos || '%')
          order by p.updated_at desc limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('posts', coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'titulo', left(f.texto, 120),
             'detalhe', (select a.nome from public.profiles a where a.id = f.autor_id)))
    from (select * from public.forum_posts f
          where f.busca @@ websearch_to_tsquery('portuguese', v_termo) or f.texto ilike '%' || v_termo || '%'
          order by f.created_at desc limit 5) f), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('pessoas', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.nome,
             'detalhe', concat_ws(' · ', '@' || p.apelido, p.cargo)))
    from (select * from public.profiles p
          where p.ativo and (p.nome ilike '%' || v_termo || '%' or coalesce(p.apelido, '') ilike '%' || v_termo || '%')
          order by p.nome limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('cidades', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.codigo_ibge, 'titulo', m.nome || ' / ' || m.uf,
             'detalhe', case when m.capital then 'Capital' else 'Município' end, 'uf', m.uf))
    from (select * from public.brasil_municipios m
          where m.nome_busca like public.normalizar_nome_local(v_termo) || '%'
          order by m.capital desc, length(m.nome), m.nome limit 5) m), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('agenda', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo,
             'detalhe', concat_ws(' · ', nullif(c.tipo, ''), to_char(c.data, 'DD/MM/YYYY'), c.departamento),
             'data', c.data))
    from (select * from public.calendario_eventos c
          where c.titulo ilike '%' || v_termo || '%' or coalesce(c.empresa, '') ilike '%' || v_termo || '%'
          order by c.data desc limit 5) c), '[]'::jsonb));

  return v_resultado;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Ficha 360 da empresa
-- ---------------------------------------------------------------------
/**
 * Tudo o que a pessoa pode ver de uma empresa do Contábil, numa chamada:
 * a linha da matriz, a linha de cada aba por empresa e as linhas das listas
 * (transferidas, baixadas, patrimônios) — cada uma já filtrada pelas regras
 * de acesso — e o histórico de alterações (só das colunas que ela vê; senhas
 * nunca aparecem no histórico).
 */
create or replace function public.contabil_ficha(p_id uuid)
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
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then
    raise exception 'Você não tem acesso ao Contábil.' using errcode = '42501';
  end if;
  select * into e from public.contabil_empresas where id = p_id;
  if not found or not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
    raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  v_ids := array[e.id::text];

  for a in select * from public.contabil_abas x where x.tipo <> 'referencia' and public.contabil_aba_visivel(x, v_acesso) order by x.ordem loop
    -- Senhas nunca saem pela ficha (nem para quem pode vê-las): ficam só na planilha, com registro de quem revelou.
    v_segredos := coalesce(array(select c.chave from public.contabil_colunas c where c.aba_id = a.id and c.tipo = 'segredo'), '{}');
    select coalesce(jsonb_agg(jsonb_build_object('chave', c.chave, 'rotulo', c.rotulo, 'tipo', c.tipo, 'grupo', c.grupo,
                                                 'campo_empresa', c.campo_empresa, 'referencia', c.referencia, 'formula', c.formula)
                              order by c.ordem) filter (where c.tipo <> 'segredo'), '[]'::jsonb),
           v_rotulos || jsonb_build_object(a.id, coalesce(jsonb_object_agg(c.chave, c.rotulo) filter (where c.tipo <> 'segredo'), '{}'::jsonb))
      into v_colunas, v_rotulos
    from public.contabil_colunas_visiveis(a.id, v_acesso) c;

    if a.tipo = 'matriz' then
      v_linhas := jsonb_build_array(jsonb_build_object('id', e.id, 'dados', public.contabil_filtrar_dados(e.dados, a.id, v_acesso) - v_segredos, 'notas', e.notas, 'updated_at', e.updated_at));
    else
      select coalesce(jsonb_agg(jsonb_build_object('id', li.id,
               'dados', (public.contabil_filtrar_dados(li.dados, a.id, v_acesso) - v_segredos)
                        || case when a.tipo = 'empresas' then coalesce((
                             select jsonb_object_agg(c.chave, e.dados -> c.referencia)
                             from public.contabil_colunas_visiveis(a.id, v_acesso) c
                             where c.tipo = 'referencia' and c.referencia is not null and e.dados ? c.referencia), '{}'::jsonb)
                           else '{}'::jsonb end,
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

  -- Histórico: quem mudou o quê, só nas colunas visíveis (valores de senha nunca saem).
  select coalesce(jsonb_agg(h order by h ->> 'quando' desc), '[]'::jsonb) into v_hist
  from (
    select jsonb_build_object(
             'quando', l.created_at, 'quem', coalesce(l.usuario_nome, l.usuario_email, 'Importação / sistema'), 'acao', l.acao,
             'aba', case when l.tabela = 'contabil_empresas' then (select id from public.contabil_abas where tipo = 'matriz' limit 1)
                         else l.dados_novos ->> 'aba_id' end,
             'mudancas', (
               select coalesce(jsonb_agg(jsonb_build_object('chave', k.key, 'antes', l.dados_anteriores -> 'dados' -> k.key, 'depois', l.dados_novos -> 'dados' -> k.key)), '[]'::jsonb)
               from (select key from jsonb_each(coalesce(l.dados_novos -> 'dados', '{}'::jsonb))
                     union select key from jsonb_each(coalesce(l.dados_anteriores -> 'dados', '{}'::jsonb))) k
               where (l.dados_anteriores -> 'dados' -> k.key) is distinct from (l.dados_novos -> 'dados' -> k.key)
             ),
             'campos', to_jsonb(l.campos_alterados)) h
    from public.audit_logs l
    where l.tabela in ('contabil_empresas', 'contabil_linhas') and l.registro_id = any (v_ids)
      and l.acao::text in ('INSERT', 'UPDATE')
    order by l.created_at desc
    limit 60
  ) x;

  -- Só as mudanças de colunas que a pessoa vê, com o rótulo; sem senhas.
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
                                  'responsavel', e.responsavel, 'categoria', e.categoria, 'cor', e.cor,
                                  'legalizacao_id', e.empresa_id, 'created_at', e.created_at, 'updated_at', e.updated_at),
    'abas', v_abas, 'historico', v_hist, 'legalizacao', v_leg, 'acesso', v_acesso);
end;
$$;

revoke all on function public.contabil_ficha(uuid) from public, anon;
grant execute on function public.contabil_ficha(uuid) to authenticated;

/** Id do cadastro do Contábil ligado a uma empresa da Legalização (para o atalho "Ver no Contábil"). */
create or replace function public.contabil_id_da_legalizacao(p_legalizacao uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select e.id from public.contabil_empresas e
  where e.empresa_id = p_legalizacao
    and public.contabil_empresa_visivel(e.responsavel, e.id, public.contabil_acesso_efetivo())
  limit 1;
$$;
revoke all on function public.contabil_id_da_legalizacao(uuid) from public, anon;
grant execute on function public.contabil_id_da_legalizacao(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Resumo da carteira (Início)
-- Mesma classificação de src/lib/contabil-painel.ts → classificarFechamento.
-- ---------------------------------------------------------------------
create or replace function public.contabil_classe_fechamento(p text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when nullif(btrim(coalesce(p, '')), '') is null then 'vazio'
    when upper(btrim(p)) like 'ENCERRADO%' or upper(btrim(p)) like 'SEM MOVIMENTO%' then 'encerrado'
    when upper(btrim(p)) = 'PENDENTE' then 'pendente'
    when upper(btrim(p)) in ('NÃO FAZER', 'NAO FAZER', 'SUSPENSO', 'SUSPENSA', 'BAIXADO', 'BAIXADA', 'NA', 'N/A')
         or upper(btrim(p)) like 'TRANSFER%' then 'fora'
    else 'andamento'
  end;
$$;
revoke all on function public.contabil_classe_fechamento(text) from public, anon;
grant execute on function public.contabil_classe_fechamento(text) to authenticated;

create or replace function public.contabil_resumo()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_matriz public.contabil_abas;
  v_meses text[];
  v_comp text;
  v_res jsonb;
  v_ver_fech boolean;
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then
    return null;
  end if;
  select * into v_matriz from public.contabil_abas where tipo = 'matriz' limit 1;
  if not public.contabil_aba_visivel(v_matriz, v_acesso) then
    return jsonb_build_object('carteira', null);
  end if;

  select coalesce(array_agg(c.chave order by c.chave), '{}') into v_meses
  from public.contabil_colunas_visiveis(v_matriz.id, v_acesso) c where c.chave ~ '^fech_\d{4}_\d{2}$';
  v_ver_fech := coalesce(array_length(v_meses, 1), 0) > 0;

  -- Competência em trabalho: a mais recente com alguma empresa encerrada, pendente ou em andamento.
  if v_ver_fech then
    select m into v_comp from unnest(v_meses) m
    where exists (select 1 from public.contabil_empresas e
                  where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
                    and public.contabil_classe_fechamento(e.dados ->> m) in ('encerrado', 'pendente', 'andamento'))
    order by m desc limit 1;
  end if;

  select jsonb_build_object(
           'carteira', count(*) filter (where e.categoria in ('ativa', 'demandas_mensais', 'mei')),
           'total', count(*),
           'competencia', v_comp,
           'encerradas', count(*) filter (where v_comp is not null and public.contabil_classe_fechamento(e.dados ->> v_comp) = 'encerrado'),
           'pendentes', count(*) filter (where v_comp is not null and public.contabil_classe_fechamento(e.dados ->> v_comp) = 'pendente'),
           'andamento', count(*) filter (where v_comp is not null and public.contabil_classe_fechamento(e.dados ->> v_comp) = 'andamento'),
           'base', count(*) filter (where v_comp is not null and (
                     public.contabil_classe_fechamento(e.dados ->> v_comp) in ('encerrado', 'pendente', 'andamento')
                     or (public.contabil_classe_fechamento(e.dados ->> v_comp) = 'vazio' and e.categoria in ('ativa', 'demandas_mensais', 'mei')
                         -- só os meses entre o início e a saída da empresa no escritório (AAAA-MM)
                         and coalesce(nullif(left(e.dados ->> 'inicio', 7), ''), '0000-00') <= replace(substr(v_comp, 6), '_', '-')
                         and coalesce(nullif(left(e.dados ->> 'saida', 7), ''), '9999-99') >= replace(substr(v_comp, 6), '_', '-')))))
    into v_res
  from public.contabil_empresas e
  where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);

  return v_res || jsonb_build_object(
    'prazos', (select coalesce(jsonb_agg(jsonb_build_object('titulo', ev.titulo, 'data', ev.data) order by ev.data), '[]'::jsonb)
               from (select ev.titulo, ev.data from public.calendario_eventos ev
                     where ev.modulo = 'contabil' and ev.status = 'pendente' and ev.data <= public.hoje_brasil() + 45
                     order by ev.data limit 5) ev));
end;
$$;
revoke all on function public.contabil_resumo() from public, anon;
grant execute on function public.contabil_resumo() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Tabelas legais que o Contábil usa (ganho de capital, limites do MEI e
--    do Simples) — leitura para quem tem a tela do Contábil mesmo sem a tela
--    de Ferramentas. Só estas chaves; a edição continua só do administrador.
-- ---------------------------------------------------------------------
create or replace function public.contabil_tabelas()
returns setof public.ferramentas_tabelas
language sql stable security definer set search_path = ''
as $$
  select t.* from public.ferramentas_tabelas t
  where (public.tem_permissao('tela.contabil') or public.tem_permissao('tela.ferramentas'))
    and t.chave in ('ganho_capital', 'mei', 'simples_nacional')
  order by t.chave, t.vigencia_inicio;
$$;
revoke all on function public.contabil_tabelas() from public, anon;
grant execute on function public.contabil_tabelas() to authenticated;


-- ---------------------------------------------------------------------
-- 0037_contabil_periodos.sql
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 0038_monitoramento.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0038 — Monitoramento de atividade no portal
-- =====================================================================
-- O que cada pessoa faz DENTRO do portal: sessões (login, logout, abas),
-- minutos ativos / ociosos / em segundo plano, telas abertas, cliques em
-- botões e links, erros de tela e tentativas de login que falharam.
-- As alterações de dados continuam em audit_logs (0004) e entram no mesmo
-- painel.
--
-- Quem vê: SÓ o administrador geral (profiles.role = 'admin', is_admin()).
-- Não existe permissão no catálogo para isso — não dá para conceder a
-- outra pessoa pela tela de Usuários.
-- Quem grava: cada pessoa, só sobre ela mesma, pelas RPCs atividade_*
-- (SECURITY DEFINER com auth.uid()). As tabelas não aceitam escrita direta.
-- Não se grava o que a pessoa digita: só a tela, o rótulo do botão/link
-- clicado e o estado (ativo/ocioso/segundo plano) minuto a minuto.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.atividade_sessoes (
  id               uuid primary key default gen_random_uuid(),
  usuario_id       uuid not null references public.profiles (id) on delete cascade,
  inicio           timestamptz not null default now(),
  ultimo_pulso     timestamptz not null default now(),
  fim              timestamptz,
  motivo_fim       text check (motivo_fim in ('logout', 'inatividade')),
  login            boolean not null default false,   -- a sessão começou num login (e não numa aba nova)
  ip               text,
  user_agent       text,
  navegador        text,
  sistema          text,
  dispositivo      text,                              -- computador | celular | tablet
  tela             text,                              -- resolução, ex.: 1920x1080
  segundos_ativos  integer not null default 0,
  segundos_ociosos integer not null default 0,
  segundos_fundo   integer not null default 0,
  paginas          integer not null default 0,
  rota_atual       text,
  estado_atual     smallint not null default 3        -- 1 segundo plano · 2 ocioso · 3 ativo
);
comment on table public.atividade_sessoes is
  'Uma linha por aba do portal aberta. Sem pulso há 3 min = encerrada (fechou a aba ou o computador dormiu).';
create index if not exists atividade_sessoes_usuario_idx on public.atividade_sessoes (usuario_id, inicio desc);
create index if not exists atividade_sessoes_abertas_idx on public.atividade_sessoes (ultimo_pulso desc) where fim is null;

create table if not exists public.atividade_minutos (
  usuario_id uuid not null references public.profiles (id) on delete cascade,
  minuto     timestamptz not null,
  estado     smallint not null check (estado between 1 and 3),  -- o maior estado do minuto entre as abas
  rota       text,
  sessao_id  uuid,
  primary key (usuario_id, minuto)
);
comment on table public.atividade_minutos is
  'Linha do tempo minuto a minuto por pessoa (várias abas não contam em dobro): 3 ativo, 2 ocioso, 1 segundo plano.';
create index if not exists atividade_minutos_minuto_idx on public.atividade_minutos (minuto);

create table if not exists public.atividade_eventos (
  id         bigint generated always as identity primary key,
  usuario_id uuid references public.profiles (id) on delete cascade,
  sessao_id  uuid references public.atividade_sessoes (id) on delete set null,
  tipo       text not null check (tipo in ('login', 'logout', 'abriu', 'pagina', 'clique', 'erro', 'login_falhou')),
  rota       text,
  rotulo     text,
  ip         text,
  detalhe    jsonb,
  criado_em  timestamptz not null default now()
);
comment on table public.atividade_eventos is
  'Eventos de uso do portal: login/logout, aba aberta, tela visitada, clique em botão/link, erro de tela, login que falhou.';
create index if not exists atividade_eventos_usuario_idx on public.atividade_eventos (usuario_id, criado_em desc);
create index if not exists atividade_eventos_criado_idx on public.atividade_eventos (criado_em desc);
create index if not exists atividade_eventos_tipo_idx on public.atividade_eventos (tipo, criado_em desc);

create table if not exists public.monitoramento_config (
  id         boolean primary key default true check (id),
  expediente jsonb not null default '{"inicio": "08:00", "fim": "18:00", "dias": [1, 2, 3, 4, 5]}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.monitoramento_config (id) values (true) on conflict (id) do nothing;

alter table public.atividade_sessoes enable row level security;
alter table public.atividade_minutos enable row level security;
alter table public.atividade_eventos enable row level security;
alter table public.monitoramento_config enable row level security;

do $$
declare t text;
begin
  foreach t in array array['atividade_sessoes', 'atividade_minutos', 'atividade_eventos', 'monitoramento_config'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_admin_le') then
      execute format('create policy %I on public.%I for select to authenticated using (public.is_admin())', t || '_admin_le', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2. Ajudantes
-- ---------------------------------------------------------------------
-- IP de quem chamou a RPC, a partir dos cabeçalhos que o PostgREST repassa.
create or replace function public.atividade_ip()
returns text
language plpgsql stable set search_path = ''
as $$
declare h json;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  if h is null then return null; end if;
  return nullif(left(btrim(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), h ->> 'x-real-ip', '')), 64), '');
exception when others then
  return null;
end;
$$;
revoke all on function public.atividade_ip() from public, anon, authenticated;

-- Fecha as abas que pararam de pulsar (fechou o navegador, desligou o computador).
create or replace function public.atividade_fechar_abandonadas(p_usuario uuid default null)
returns void
language sql security definer set search_path = ''
as $$
  update public.atividade_sessoes
     set fim = ultimo_pulso, motivo_fim = 'inatividade'
   where fim is null
     and ultimo_pulso < now() - interval '3 minutes'
     and (p_usuario is null or usuario_id = p_usuario);
$$;
revoke all on function public.atividade_fechar_abandonadas(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Coleta (cada pessoa sobre si mesma)
-- ---------------------------------------------------------------------
create or replace function public.atividade_iniciar(p_info jsonb default '{}'::jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_id    uuid;
  v_ip    text := public.atividade_ip();
  v_login boolean := coalesce((p_info ->> 'login')::boolean, false);
  v_rota  text := left(p_info ->> 'rota', 300);
begin
  if v_uid is null then raise exception 'Sem sessão.' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and ativo) then return null; end if;
  if jsonb_typeof(p_info) <> 'object' then p_info := '{}'::jsonb; end if;

  perform public.atividade_fechar_abandonadas(v_uid);

  insert into public.atividade_sessoes (usuario_id, login, ip, user_agent, navegador, sistema, dispositivo, tela, rota_atual)
  values (v_uid, v_login, v_ip, left(p_info ->> 'user_agent', 400), left(p_info ->> 'navegador', 40),
          left(p_info ->> 'sistema', 40), left(p_info ->> 'dispositivo', 20), left(p_info ->> 'tela', 20), v_rota)
  returning id into v_id;

  insert into public.atividade_eventos (usuario_id, sessao_id, tipo, rota, ip, detalhe)
  values (v_uid, v_id, case when v_login then 'login' else 'abriu' end, v_rota, v_ip,
          jsonb_strip_nulls(jsonb_build_object('navegador', left(p_info ->> 'navegador', 40), 'sistema', left(p_info ->> 'sistema', 40),
                                               'dispositivo', left(p_info ->> 'dispositivo', 20), 'tela', left(p_info ->> 'tela', 20))));

  -- Retenção: cliques ficam ~13 meses.
  if random() < 0.02 then
    delete from public.atividade_eventos where tipo = 'clique' and criado_em < now() - interval '400 days';
  end if;
  return v_id;
end;
$$;

create or replace function public.atividade_pulso(
  p_sessao   uuid,
  p_estado   smallint,
  p_segundos integer,
  p_rota     text,
  p_eventos  jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  s        public.atividade_sessoes;
  v_seg    integer := greatest(0, least(coalesce(p_segundos, 0), 120));
  v_estado smallint := case when p_estado in (1, 2, 3) then p_estado else 1 end;
  e        jsonb;
  v_em     timestamptz;
  v_pags   integer := 0;
  v_rota   text := left(p_rota, 300);
begin
  if v_uid is null then raise exception 'Sem sessão.' using errcode = '42501'; end if;
  select * into s from public.atividade_sessoes where id = p_sessao and usuario_id = v_uid for update;
  if not found or s.fim is not null then return jsonb_build_object('nova', true); end if;
  -- Computador dormiu / aba congelada por muito tempo: encerra e pede sessão nova.
  if s.ultimo_pulso < now() - interval '30 minutes' then
    update public.atividade_sessoes set fim = s.ultimo_pulso, motivo_fim = 'inatividade' where id = s.id;
    return jsonb_build_object('nova', true);
  end if;

  update public.atividade_sessoes
     set ultimo_pulso     = now(),
         segundos_ativos  = segundos_ativos  + case when v_estado = 3 then v_seg else 0 end,
         segundos_ociosos = segundos_ociosos + case when v_estado = 2 then v_seg else 0 end,
         segundos_fundo   = segundos_fundo   + case when v_estado = 1 then v_seg else 0 end,
         rota_atual       = coalesce(v_rota, rota_atual),
         estado_atual     = v_estado
   where id = s.id;

  insert into public.atividade_minutos as m (usuario_id, minuto, estado, rota, sessao_id)
  values (v_uid, date_trunc('minute', now()), v_estado, left(split_part(coalesce(v_rota, s.rota_atual, ''), '?', 1), 200), s.id)
  on conflict (usuario_id, minuto) do update
     set estado    = greatest(m.estado, excluded.estado),
         rota      = case when excluded.estado >= m.estado then excluded.rota else m.rota end,
         sessao_id = case when excluded.estado >= m.estado then excluded.sessao_id else m.sessao_id end;

  if jsonb_typeof(p_eventos) = 'array' then
    for e in select value from jsonb_array_elements(p_eventos) with ordinality as x(value, n) where n <= 60 loop
      continue when jsonb_typeof(e) <> 'object' or coalesce(e ->> 'tipo', '') not in ('pagina', 'clique', 'erro');
      begin
        v_em := (e ->> 'em')::timestamptz;
      exception when others then
        v_em := null;
      end;
      if v_em is null or v_em > now() or v_em < now() - interval '15 minutes' then v_em := now(); end if;
      insert into public.atividade_eventos (usuario_id, sessao_id, tipo, rota, rotulo, detalhe, criado_em)
      values (v_uid, s.id, e ->> 'tipo', left(e ->> 'rota', 300), left(e ->> 'rotulo', 160),
              case when jsonb_typeof(e -> 'detalhe') = 'object' and length((e -> 'detalhe')::text) <= 2000 then e -> 'detalhe' end,
              v_em);
      if e ->> 'tipo' = 'pagina' then v_pags := v_pags + 1; end if;
    end loop;
  end if;
  if v_pags > 0 then
    update public.atividade_sessoes set paginas = paginas + v_pags where id = s.id;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.atividade_encerrar(p_sessao uuid, p_motivo text default 'logout')
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then return; end if;
  update public.atividade_sessoes
     set fim = now(), motivo_fim = case when p_motivo = 'inatividade' then 'inatividade' else 'logout' end, ultimo_pulso = now()
   where id = p_sessao and usuario_id = v_uid and fim is null;
  if found and coalesce(p_motivo, 'logout') = 'logout' then
    insert into public.atividade_eventos (usuario_id, sessao_id, tipo, ip) values (v_uid, p_sessao, 'logout', public.atividade_ip());
  end if;
end;
$$;

-- Tentativa de login que falhou (chamada da tela de login, ainda sem sessão).
-- Limitada para não virar porta de spam: 30 por e-mail e 300 no total por hora.
create or replace function public.atividade_login_falhou(p_email text, p_user_agent text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(left(coalesce(p_email, ''), 160)));
  v_uid   uuid;
begin
  if v_email = '' or v_email !~ '^[^@\s]+@[^@\s]+$' then return; end if;
  if (select count(*) from public.atividade_eventos where tipo = 'login_falhou' and criado_em > now() - interval '1 hour') >= 300 then return; end if;
  if (select count(*) from public.atividade_eventos where tipo = 'login_falhou' and criado_em > now() - interval '1 hour' and detalhe ->> 'email' = v_email) >= 30 then return; end if;
  select id into v_uid from public.profiles where lower(email) = v_email limit 1;
  insert into public.atividade_eventos (usuario_id, tipo, ip, detalhe)
  values (v_uid, 'login_falhou', public.atividade_ip(),
          jsonb_strip_nulls(jsonb_build_object('email', v_email, 'conhecido', v_uid is not null, 'user_agent', left(p_user_agent, 300))));
end;
$$;

revoke all on function public.atividade_iniciar(jsonb) from public, anon;
revoke all on function public.atividade_pulso(uuid, smallint, integer, text, jsonb) from public, anon;
revoke all on function public.atividade_encerrar(uuid, text) from public, anon;
revoke all on function public.atividade_login_falhou(text, text) from public;
grant execute on function public.atividade_iniciar(jsonb) to authenticated;
grant execute on function public.atividade_pulso(uuid, smallint, integer, text, jsonb) to authenticated;
grant execute on function public.atividade_encerrar(uuid, text) to authenticated;
grant execute on function public.atividade_login_falhou(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Leitura (só administrador geral)
-- ---------------------------------------------------------------------
create or replace function public.monitor_exigir_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Somente o administrador geral acessa o monitoramento.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.monitor_exigir_admin() from public, anon;

-- Resumo do período: por pessoa, série diária, mapa de calor, telas, ações.
-- A gravação de profiles.ultimo_acesso a cada login não conta como "alteração de dados".
create or replace function public.monitor_resumo(p_de date, p_ate date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  tz    constant text := 'America/Sao_Paulo';
  v_ini timestamptz := (p_de::timestamp at time zone 'America/Sao_Paulo');
  v_fim timestamptz := ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo');
  r     jsonb;
begin
  perform public.monitor_exigir_admin();
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 366 then
    raise exception 'Período inválido (até 1 ano).' using errcode = '22023';
  end if;

  with
  mins as (
    select m.usuario_id, m.minuto, m.estado, m.rota, (m.minuto at time zone tz) as hl
      from public.atividade_minutos m
     where m.minuto >= v_ini and m.minuto < v_fim
  ),
  dias as (
    select usuario_id, hl::date as dia, min(hl) as primeira, max(hl) as ultima,
           count(*) filter (where estado = 3) as ativos, count(*) filter (where estado = 2) as ociosos,
           count(*) filter (where estado = 1) as fundo
      from mins group by 1, 2
  ),
  por_pessoa as (
    select usuario_id, sum(ativos) as ativos, sum(ociosos) as ociosos, sum(fundo) as fundo, count(*) as dias,
           avg(extract(epoch from primeira::time))::int as chegada_s, avg(extract(epoch from ultima::time))::int as saida_s
      from dias group by 1
  ),
  ev as (
    select usuario_id,
           count(*) filter (where tipo = 'login') as logins, count(*) filter (where tipo = 'pagina') as paginas,
           count(*) filter (where tipo = 'clique') as cliques, count(*) filter (where tipo = 'erro') as erros,
           count(*) filter (where tipo = 'login_falhou') as falhas
      from public.atividade_eventos
     where criado_em >= v_ini and criado_em < v_fim and usuario_id is not null
     group by 1
  ),
  ses as (
    select usuario_id, count(*) as sessoes from public.atividade_sessoes where inicio >= v_ini and inicio < v_fim group by 1
  ),
  ac as (
    select usuario_id,
           count(*) filter (where acao = 'INSERT') as criou,
           count(*) filter (where acao in ('UPDATE', 'ADMIN_UPDATE')) as editou,
           count(*) filter (where acao = 'DELETE') as excluiu,
           count(*) filter (where acao = 'EXPORT') as exportou,
           count(*) filter (where acao = 'IMPORT') as importou,
           count(*) filter (where acao = 'ADMIN_READ') as confidencial,
           count(*) as total
      from public.audit_logs
     where created_at >= v_ini and created_at < v_fim and usuario_id is not null
       and not (tabela = 'profiles' and acao::text = 'UPDATE' and coalesce(cardinality(campos_alterados), 0) > 0 and campos_alterados <@ array['ultimo_acesso', 'updated_at']::text[])
     group by 1
  ),
  msg as (select autor_id as usuario_id, count(*) as n from public.chat_mensagens where created_at >= v_ini and created_at < v_fim group by 1),
  pst as (select autor_id as usuario_id, count(*) as n from public.forum_posts where created_at >= v_ini and created_at < v_fim group by 1),
  tar as (select criado_por as usuario_id, count(*) as n from public.tarefas where created_at >= v_ini and created_at < v_fim group by 1),
  agora as (
    select distinct on (usuario_id) usuario_id, estado_atual, rota_atual, inicio, dispositivo
      from public.atividade_sessoes
     where fim is null and ultimo_pulso > now() - interval '2 minutes'
     order by usuario_id, estado_atual desc, ultimo_pulso desc
  ),
  visto as (select usuario_id, max(ultimo_pulso) as ultimo from public.atividade_sessoes group by 1)
  select jsonb_build_object(
    'de', p_de, 'ate', p_ate, 'gerado_em', now(),
    'expediente', (select expediente from public.monitoramento_config limit 1),
    'pessoas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'email', p.email, 'area', p.area, 'role', p.role, 'ativo', p.ativo, 'cargo', p.cargo,
        'ultimo_acesso', p.ultimo_acesso, 'ultimo_visto', v.ultimo,
        'online', a.usuario_id is not null, 'estado', a.estado_atual, 'rota', a.rota_atual, 'online_desde', a.inicio, 'dispositivo', a.dispositivo,
        'ativos', coalesce(pp.ativos, 0), 'ociosos', coalesce(pp.ociosos, 0), 'fundo', coalesce(pp.fundo, 0), 'dias', coalesce(pp.dias, 0),
        'chegada_s', pp.chegada_s, 'saida_s', pp.saida_s,
        'sessoes', coalesce(se.sessoes, 0), 'logins', coalesce(e.logins, 0), 'paginas', coalesce(e.paginas, 0),
        'cliques', coalesce(e.cliques, 0), 'erros', coalesce(e.erros, 0), 'falhas', coalesce(e.falhas, 0),
        'criou', coalesce(ac.criou, 0), 'editou', coalesce(ac.editou, 0), 'excluiu', coalesce(ac.excluiu, 0),
        'exportou', coalesce(ac.exportou, 0), 'importou', coalesce(ac.importou, 0), 'confidencial', coalesce(ac.confidencial, 0),
        'acoes', coalesce(ac.total, 0), 'mensagens', coalesce(msg.n, 0), 'posts', coalesce(pst.n, 0), 'tarefas', coalesce(tar.n, 0)
      ) order by p.nome)
      from public.profiles p
      left join por_pessoa pp on pp.usuario_id = p.id
      left join ev e on e.usuario_id = p.id
      left join ses se on se.usuario_id = p.id
      left join ac on ac.usuario_id = p.id
      left join msg on msg.usuario_id = p.id
      left join pst on pst.usuario_id = p.id
      left join tar on tar.usuario_id = p.id
      left join agora a on a.usuario_id = p.id
      left join visto v on v.usuario_id = p.id), '[]'::jsonb),
    'serie', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'd', dia, 'a', ativos, 'o', ociosos, 'f', fundo,
                                          'p', to_char(primeira, 'HH24:MI'), 'ul', to_char(ultima, 'HH24:MI')) order by dia)
      from dias), '[]'::jsonb),
    'calor', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'w', w, 'h', h, 'n', n))
      from (select usuario_id, extract(isodow from hl)::int as w, extract(hour from hl)::int as h, count(*) as n
              from mins where estado = 3 group by 1, 2, 3) x), '[]'::jsonb),
    'telas', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'r', rota, 'a', ativos, 'm', total))
      from (select usuario_id, coalesce(nullif(rota, ''), '/') as rota, count(*) filter (where estado = 3) as ativos, count(*) as total
              from mins group by 1, 2) x), '[]'::jsonb),
    'visitas', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'r', rota, 'n', n))
      from (select usuario_id, split_part(coalesce(rota, '/'), '?', 1) as rota, count(*) as n
              from public.atividade_eventos
             where tipo = 'pagina' and criado_em >= v_ini and criado_em < v_fim and usuario_id is not null
             group by 1, 2) x), '[]'::jsonb),
    'modulos', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 't', tabela, 'a', acao, 'n', n))
      from (select usuario_id, tabela, acao::text as acao, count(*) as n
              from public.audit_logs
             where created_at >= v_ini and created_at < v_fim and usuario_id is not null
               and not (tabela = 'profiles' and acao::text = 'UPDATE' and coalesce(cardinality(campos_alterados), 0) > 0 and campos_alterados <@ array['ultimo_acesso', 'updated_at']::text[])
             group by 1, 2, 3) x), '[]'::jsonb),
    -- Faixa do último dia do período em blocos de 15 min (96 por pessoa), para a miniatura dos cartões.
    'faixas', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'b', b, 'e', e))
      from (select usuario_id, (extract(hour from hl) * 4 + floor(extract(minute from hl) / 15))::int as b, max(estado) as e
              from mins where hl::date = p_ate group by 1, 2) x), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;

-- Quem está no portal agora (pulso nos últimos 2 minutos).
create or replace function public.monitor_agora()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare r jsonb;
begin
  perform public.monitor_exigir_admin();
  select coalesce(jsonb_agg(x order by x ->> 'nome'), '[]'::jsonb) into r
    from (
      select jsonb_build_object(
               'usuario_id', s.usuario_id, 'nome', p.nome, 'area', p.area,
               'estado', max(s.estado_atual), 'abas', count(*),
               'rota', (array_agg(s.rota_atual order by s.estado_atual desc, s.ultimo_pulso desc))[1],
               'desde', min(s.inicio), 'ultimo_pulso', max(s.ultimo_pulso),
               'dispositivo', (array_agg(s.dispositivo order by s.ultimo_pulso desc))[1],
               'navegador', (array_agg(s.navegador order by s.ultimo_pulso desc))[1],
               'sistema', (array_agg(s.sistema order by s.ultimo_pulso desc))[1],
               'ip', (array_agg(s.ip order by s.ultimo_pulso desc))[1]) as x
        from public.atividade_sessoes s
        join public.profiles p on p.id = s.usuario_id
       where s.fim is null and s.ultimo_pulso > now() - interval '2 minutes'
       group by s.usuario_id, p.nome, p.area
    ) t;
  return r;
end;
$$;

-- O dia de uma pessoa: minuto a minuto, sessões, eventos e alterações de dados.
create or replace function public.monitor_pessoa_dia(p_usuario uuid, p_dia date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  tz    constant text := 'America/Sao_Paulo';
  v_ini timestamptz := (p_dia::timestamp at time zone 'America/Sao_Paulo');
  v_fim timestamptz := ((p_dia + 1)::timestamp at time zone 'America/Sao_Paulo');
  r     jsonb;
begin
  perform public.monitor_exigir_admin();
  select jsonb_build_object(
    'dia', p_dia,
    'minutos', coalesce((
      select jsonb_agg(jsonb_build_object('i', (extract(hour from (minuto at time zone tz)) * 60 + extract(minute from (minuto at time zone tz)))::int,
                                          'e', estado, 'r', rota) order by minuto)
        from public.atividade_minutos where usuario_id = p_usuario and minuto >= v_ini and minuto < v_fim), '[]'::jsonb),
    'sessoes', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'inicio', inicio,
                                          'fim', coalesce(fim, case when ultimo_pulso < now() - interval '3 minutes' then ultimo_pulso end),
                                          'aberta', fim is null and ultimo_pulso >= now() - interval '3 minutes',
                                          'motivo', coalesce(motivo_fim, case when fim is null and ultimo_pulso < now() - interval '3 minutes' then 'inatividade' end),
                                          'login', login, 'ip', ip, 'navegador', navegador, 'sistema', sistema, 'dispositivo', dispositivo, 'tela', tela,
                                          'ativos', segundos_ativos, 'ociosos', segundos_ociosos, 'fundo', segundos_fundo, 'paginas', paginas) order by inicio)
        from public.atividade_sessoes
       where usuario_id = p_usuario and inicio < v_fim and coalesce(fim, ultimo_pulso) >= v_ini), '[]'::jsonb),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'rota', rota, 'rotulo', rotulo, 'ip', ip, 'detalhe', detalhe, 'em', criado_em) order by criado_em)
        from (select * from public.atividade_eventos
               where usuario_id = p_usuario and criado_em >= v_ini and criado_em < v_fim
               order by criado_em limit 3000) e), '[]'::jsonb),
    'dados', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'acao', acao, 'tabela', tabela, 'registro_id', registro_id, 'campos', campos_alterados, 'em', created_at) order by created_at)
        from (select * from public.audit_logs
               where usuario_id = p_usuario and created_at >= v_ini and created_at < v_fim
               order by created_at limit 2000) a), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;

-- Aparelhos, navegadores e IPs que a pessoa já usou.
create or replace function public.monitor_pessoa_aparelhos(p_usuario uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare r jsonb;
begin
  perform public.monitor_exigir_admin();
  select jsonb_build_object(
    'aparelhos', coalesce((
      select jsonb_agg(x order by x ->> 'ultimo' desc) from (
        select jsonb_build_object('dispositivo', dispositivo, 'navegador', navegador, 'sistema', sistema, 'tela', max(tela),
                                  'sessoes', count(*), 'primeiro', min(inicio), 'ultimo', max(ultimo_pulso)) as x
          from public.atividade_sessoes where usuario_id = p_usuario
         group by dispositivo, navegador, sistema) t), '[]'::jsonb),
    'ips', coalesce((
      select jsonb_agg(x order by x ->> 'ultimo' desc) from (
        select jsonb_build_object('ip', ip, 'vezes', count(*), 'primeiro', min(em), 'ultimo', max(em)) as x
          from (select ip, inicio as em from public.atividade_sessoes where usuario_id = p_usuario and ip is not null
                union all
                select ip, criado_em from public.atividade_eventos where usuario_id = p_usuario and tipo = 'login' and ip is not null) u
         group by ip) t), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;

-- Registro unificado: eventos de uso + alterações de dados (audit_logs), mais recente primeiro.
-- p_tipos: login, logout, abriu, pagina, clique, erro, login_falhou, criou, editou, excluiu, exportou, importou, confidencial.
create or replace function public.monitor_registros(
  p_de      date,
  p_ate     date,
  p_usuario uuid default null,
  p_area    text default null,
  p_tipos   text[] default null,
  p_busca   text default null,
  p_antes   timestamptz default null,
  p_limite  integer default 100
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_ini   timestamptz := (p_de::timestamp at time zone 'America/Sao_Paulo');
  v_fim   timestamptz := least(((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo'), coalesce(p_antes, 'infinity'::timestamptz));
  v_lim   integer := greatest(1, least(coalesce(p_limite, 100), 500));
  v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
  v_dados text[];
  r       jsonb;
begin
  perform public.monitor_exigir_admin();
  if p_ate - p_de > 366 then raise exception 'Período inválido (até 1 ano).' using errcode = '22023'; end if;
  v_dados := array(
    select a from unnest(coalesce(p_tipos, array['criou', 'editou', 'excluiu', 'exportou', 'importou', 'confidencial'])) t,
           lateral (select case t when 'criou' then 'INSERT' when 'editou' then 'UPDATE' when 'excluiu' then 'DELETE'
                                  when 'exportou' then 'EXPORT' when 'importou' then 'IMPORT' when 'confidencial' then 'ADMIN_READ' end as a) m
     where a is not null);
  if 'UPDATE' = any (v_dados) then v_dados := array_append(v_dados, 'ADMIN_UPDATE'); end if;

  with
  eventos as (
    select 'e' || e.id as chave, e.criado_em as em, e.usuario_id, e.tipo, e.rota, e.rotulo, e.ip, e.detalhe,
           null::text as acao, null::text as tabela, null::text as registro_id, null::text[] as campos, null::bigint as audit_id
      from public.atividade_eventos e
     where e.criado_em >= v_ini and e.criado_em < v_fim
       and (p_tipos is null or e.tipo = any (p_tipos))
       and (p_usuario is null or e.usuario_id = p_usuario)
     order by e.criado_em desc
     limit v_lim * 4
  ),
  dados as (
    select 'a' || a.id, a.created_at, a.usuario_id, 'dados'::text, null::text, null::text, null::text, null::jsonb,
           a.acao::text, a.tabela, a.registro_id, a.campos_alterados, a.id
      from public.audit_logs a
     where a.created_at >= v_ini and a.created_at < v_fim and a.usuario_id is not null
       and cardinality(v_dados) > 0 and a.acao::text = any (v_dados)
       and (p_usuario is null or a.usuario_id = p_usuario)
     order by a.created_at desc
     limit v_lim * 4
  ),
  tudo as (
    select u.*, p.nome, p.area::text as area
      from (select * from eventos union all select * from dados) u
      left join public.profiles p on p.id = u.usuario_id
     where (p_area is null or p.area::text = p_area)
       and (v_busca is null
            or coalesce(u.rotulo, '') ilike '%' || v_busca || '%'
            or coalesce(u.rota, '') ilike '%' || v_busca || '%'
            or coalesce(u.tabela, '') ilike '%' || v_busca || '%'
            or coalesce(p.nome, '') ilike '%' || v_busca || '%'
            or coalesce(u.detalhe ->> 'email', '') ilike '%' || v_busca || '%')
     order by u.em desc
     limit v_lim
  )
  select jsonb_build_object(
    'itens', coalesce(jsonb_agg(jsonb_build_object(
      'chave', chave, 'em', em, 'usuario_id', usuario_id, 'nome', nome, 'area', area, 'tipo', tipo, 'rota', rota,
      'rotulo', rotulo, 'ip', ip, 'detalhe', detalhe, 'acao', acao, 'tabela', tabela, 'registro_id', registro_id,
      'campos', campos, 'audit_id', audit_id) order by em desc), '[]'::jsonb),
    'mais', count(*) >= v_lim,
    'proximo', min(em)
  ) into r
  from tudo;
  return r;
end;
$$;

-- Alertas do período, calculados na hora.
create or replace function public.monitor_alertas(p_de date, p_ate date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  tz     constant text := 'America/Sao_Paulo';
  v_ini  timestamptz := (p_de::timestamp at time zone 'America/Sao_Paulo');
  v_fim  timestamptz := ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo');
  v_exp  jsonb := coalesce((select expediente from public.monitoramento_config limit 1), '{"inicio": "08:00", "fim": "18:00", "dias": [1, 2, 3, 4, 5]}'::jsonb);
  v_hi   time := coalesce((v_exp ->> 'inicio')::time, '08:00');
  v_hf   time := coalesce((v_exp ->> 'fim')::time, '18:00');
  v_dias int[] := coalesce(array(select jsonb_array_elements_text(v_exp -> 'dias')::int), array[1, 2, 3, 4, 5]);
  r      jsonb;
begin
  perform public.monitor_exigir_admin();
  if p_ate - p_de > 366 then raise exception 'Período inválido (até 1 ano).' using errcode = '22023'; end if;

  with
  falhas as (
    select 'login_falhou' as tipo,
           case when count(*) >= 5 then 'alta' else 'media' end as gravidade,
           max(usuario_id::text)::uuid as usuario_id, max(criado_em) as em,
           count(*) || ' tentativa(s) de login com senha errada' ||
             case when bool_or(coalesce((detalhe ->> 'conhecido')::boolean, false)) then '' else ' — e-mail que não é de nenhum usuário' end as titulo,
           jsonb_build_object('email', detalhe ->> 'email', 'tentativas', count(*),
                              'ips', to_jsonb(array_remove(array_agg(distinct ip), null)), 'dia', (criado_em at time zone tz)::date) as detalhe
      from public.atividade_eventos
     where tipo = 'login_falhou' and criado_em >= v_ini and criado_em < v_fim
     group by detalhe ->> 'email', (criado_em at time zone tz)::date
    having count(*) >= 2
  ),
  fora as (
    select 'fora_expediente', case when count(*) >= 60 then 'media' else 'baixa' end,
           usuario_id, max(minuto),
           count(*) || ' min ativos fora do expediente' ||
             case when not (extract(isodow from min(minuto at time zone tz))::int = any (v_dias)) then ' (dia sem expediente)' else '' end,
           jsonb_build_object('dia', (minuto at time zone tz)::date, 'minutos', count(*),
                              'de', to_char(min(minuto at time zone tz), 'HH24:MI'), 'ate', to_char(max(minuto at time zone tz), 'HH24:MI'))
      from public.atividade_minutos
     where minuto >= v_ini and minuto < v_fim and estado = 3
       and (not (extract(isodow from (minuto at time zone tz))::int = any (v_dias))
            or (minuto at time zone tz)::time < v_hi or (minuto at time zone tz)::time >= v_hf)
     group by usuario_id, (minuto at time zone tz)::date
    having count(*) >= 15
  ),
  novos as (
    select 'novo_aparelho', 'baixa', s.usuario_id, s.inicio,
           'Entrou de um aparelho novo: ' || concat_ws(' · ', s.dispositivo, s.navegador, s.sistema),
           jsonb_build_object('ip', s.ip, 'dispositivo', s.dispositivo, 'navegador', s.navegador, 'sistema', s.sistema)
      from public.atividade_sessoes s
     where s.inicio >= v_ini and s.inicio < v_fim
       and exists (select 1 from public.atividade_sessoes o where o.usuario_id = s.usuario_id and o.inicio < s.inicio)
       and not exists (select 1 from public.atividade_sessoes o
                        where o.usuario_id = s.usuario_id and o.inicio < s.inicio
                          and o.navegador is not distinct from s.navegador and o.sistema is not distinct from s.sistema
                          and o.dispositivo is not distinct from s.dispositivo)
  ),
  ips as (
    select 'novo_ip', 'baixa', s.usuario_id, min(s.inicio),
           'Entrou de um endereço de internet (IP) novo',
           jsonb_build_object('ip', s.ip)
      from public.atividade_sessoes s
     where s.inicio >= v_ini and s.inicio < v_fim and s.ip is not null
       and exists (select 1 from public.atividade_sessoes o where o.usuario_id = s.usuario_id and o.inicio < s.inicio and o.ip is not null)
       and not exists (select 1 from public.atividade_sessoes o where o.usuario_id = s.usuario_id and o.inicio < s.inicio and o.ip = s.ip)
     group by s.usuario_id, s.ip
  ),
  simultaneo as (
    select 'ips_simultaneos', 'alta', a.usuario_id, max(greatest(a.inicio, b.inicio)),
           'Sessões ao mesmo tempo em IPs diferentes (conta compartilhada?)',
           jsonb_build_object('ips', to_jsonb(array_agg(distinct a.ip) || array_agg(distinct b.ip)))
      from public.atividade_sessoes a
      join public.atividade_sessoes b
        on b.usuario_id = a.usuario_id and b.id > a.id and b.ip is distinct from a.ip and a.ip is not null and b.ip is not null
       and b.inicio < coalesce(a.fim, a.ultimo_pulso) and a.inicio < coalesce(b.fim, b.ultimo_pulso)
     where a.inicio >= v_ini and a.inicio < v_fim
     group by a.usuario_id, (a.inicio at time zone tz)::date
  ),
  exclusoes as (
    select 'exclusoes', case when count(*) >= 10 then 'alta' else 'media' end, usuario_id, max(created_at),
           count(*) || ' exclusão(ões) de dados no dia',
           jsonb_build_object('dia', (created_at at time zone tz)::date, 'tabelas', to_jsonb(array_agg(distinct tabela)), 'quantidade', count(*))
      from public.audit_logs
     where acao = 'DELETE' and usuario_id is not null and created_at >= v_ini and created_at < v_fim
     group by usuario_id, (created_at at time zone tz)::date
    having count(*) >= 3
  ),
  exportacoes as (
    select 'exportacao', 'media', usuario_id, created_at,
           'Exportou dados (' || tabela || ')',
           jsonb_build_object('tabela', tabela, 'contexto', contexto)
      from public.audit_logs
     where acao = 'EXPORT' and usuario_id is not null and created_at >= v_ini and created_at < v_fim
  ),
  confidencial as (
    select 'confidencial', 'media', usuario_id, max(created_at),
           count(*) || ' acesso(s) a dado confidencial (' || tabela || ')',
           jsonb_build_object('tabela', tabela, 'dia', (created_at at time zone tz)::date, 'quantidade', count(*))
      from public.audit_logs
     where acao = 'ADMIN_READ' and usuario_id is not null and created_at >= v_ini and created_at < v_fim
     group by usuario_id, tabela, (created_at at time zone tz)::date
  ),
  erros as (
    select 'erros', 'baixa', usuario_id, max(criado_em),
           count(*) || ' erro(s) de tela no portal',
           jsonb_build_object('dia', (criado_em at time zone tz)::date, 'exemplos', to_jsonb((array_agg(distinct left(rotulo, 120)))[1:3]))
      from public.atividade_eventos
     where tipo = 'erro' and criado_em >= v_ini and criado_em < v_fim
     group by usuario_id, (criado_em at time zone tz)::date
    having count(*) >= 3
  ),
  tudo as (
    select * from falhas union all select * from fora union all select * from novos union all select * from ips
    union all select * from simultaneo union all select * from exclusoes union all select * from exportacoes
    union all select * from confidencial union all select * from erros
  )
  select coalesce(jsonb_agg(jsonb_build_object('tipo', t.tipo, 'gravidade', t.gravidade, 'usuario_id', t.usuario_id, 'nome', p.nome,
                                               'area', p.area, 'em', t.em, 'titulo', t.titulo, 'detalhe', t.detalhe)
                            order by case t.gravidade when 'alta' then 0 when 'media' then 1 else 2 end, t.em desc), '[]'::jsonb)
    into r
    from tudo t left join public.profiles p on p.id = t.usuario_id;
  return r;
end;
$$;

create or replace function public.monitor_salvar_expediente(p_expediente jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.monitor_exigir_admin();
  if jsonb_typeof(p_expediente) <> 'object'
     or (p_expediente ->> 'inicio') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or (p_expediente ->> 'fim') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or (p_expediente ->> 'inicio')::time >= (p_expediente ->> 'fim')::time
     or jsonb_typeof(p_expediente -> 'dias') <> 'array' then
    raise exception 'Expediente inválido.' using errcode = '22023';
  end if;
  update public.monitoramento_config
     set expediente = jsonb_build_object('inicio', p_expediente ->> 'inicio', 'fim', p_expediente ->> 'fim',
                                         'dias', coalesce((select jsonb_agg(distinct d::int) from jsonb_array_elements_text(p_expediente -> 'dias') d
                                                            where d ~ '^[1-7]$'), '[]'::jsonb)),
         updated_at = now(), updated_by = (select auth.uid())
   where id;
end;
$$;

revoke all on function public.monitor_resumo(date, date) from public, anon;
revoke all on function public.monitor_agora() from public, anon;
revoke all on function public.monitor_pessoa_dia(uuid, date) from public, anon;
revoke all on function public.monitor_pessoa_aparelhos(uuid) from public, anon;
revoke all on function public.monitor_registros(date, date, uuid, text, text[], text, timestamptz, integer) from public, anon;
revoke all on function public.monitor_alertas(date, date) from public, anon;
revoke all on function public.monitor_salvar_expediente(jsonb) from public, anon;
grant execute on function public.monitor_resumo(date, date) to authenticated;
grant execute on function public.monitor_agora() to authenticated;
grant execute on function public.monitor_pessoa_dia(uuid, date) to authenticated;
grant execute on function public.monitor_pessoa_aparelhos(uuid) to authenticated;
grant execute on function public.monitor_registros(date, date, uuid, text, text[], text, timestamptz, integer) to authenticated;
grant execute on function public.monitor_alertas(date, date) to authenticated;
grant execute on function public.monitor_salvar_expediente(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Histórico: logins que o Supabase ainda guarda (sessões em auth.sessions).
--    O tempo de uso só existe a partir desta migration.
-- ---------------------------------------------------------------------
insert into public.atividade_eventos (usuario_id, tipo, ip, detalhe, criado_em)
select s.user_id, 'login', host(s.ip), jsonb_strip_nulls(jsonb_build_object('historico', true, 'user_agent', left(s.user_agent, 300))), s.created_at
  from auth.sessions s
  join public.profiles p on p.id = s.user_id
 where not exists (select 1 from public.atividade_eventos e
                    where e.usuario_id = s.user_id and e.tipo = 'login' and e.criado_em = s.created_at);


-- ---------------------------------------------------------------------
-- 0039_contabil_lote.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0039 — Contábil: preencher em lote
-- ---------------------------------------------------------------------
-- O mesmo valor ("OK", "ENCERRADO", "N/A", um texto qualquer…) em várias
-- empresas e várias colunas de uma vez, num mês. A tela chama uma vez
-- por mês do intervalo escolhido (jan a out = 10 chamadas), então cada
-- chamada é curta e o progresso aparece mês a mês.
--
-- Mesmas regras de contabil_salvar (0037): aba e coluna visíveis, coluna
-- editável para a pessoa, empresas dentro do acesso dela, mês travado
-- recusa as colunas por período, senha nunca entra em lote. As gravações
-- passam pela auditoria (gatilhos de contabil_valores/empresas/linhas).
-- Nada é apagado, a não ser que a pessoa escolha "deixar em branco".
-- Pode rodar mais de uma vez.
-- =====================================================================

/** Valor atual de uma célula (para "só preencher as vazias"). */
create or replace function public.contabil_valor_atual(p_aba public.contabil_abas, p_id uuid, p_coluna public.contabil_colunas, p_competencia text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_periodo text := case when p_coluna.escopo in ('mensal', 'trimestral', 'anual') then public.contabil_periodo(p_coluna.escopo, p_competencia) end;
  v_emp uuid;
  v jsonb;
begin
  if p_aba.tipo = 'matriz' then
    v_emp := p_id;
  else
    select coalesce(li.contabil_empresa_id, p_id) into v_emp from public.contabil_linhas li where li.id = p_id and li.aba_id = p_aba.id;
    v_emp := coalesce(v_emp, p_id);
  end if;
  if v_periodo is not null and p_aba.tipo in ('matriz', 'empresas') then
    select public.contabil_v(dados -> p_coluna.chave) into v from public.contabil_valores
     where aba_id = p_aba.id and contabil_empresa_id = v_emp and periodo = v_periodo;
  elsif p_aba.tipo = 'matriz' then
    if p_coluna.campo_empresa is not null then
      execute format('select to_jsonb(%I) from public.contabil_empresas where id = $1', p_coluna.campo_empresa) into v using p_id;
    else
      select public.contabil_v(dados -> p_coluna.chave) into v from public.contabil_empresas where id = p_id;
    end if;
  else
    select public.contabil_v(dados -> p_coluna.chave) into v from public.contabil_linhas
     where aba_id = p_aba.id and (id = p_id or contabil_empresa_id = p_id) limit 1;
  end if;
  return case when v is null or jsonb_typeof(v) = 'null' or nullif(btrim(v #>> '{}'), '') is null then null else v end;
end;
$$;
revoke all on function public.contabil_valor_atual(public.contabil_abas, uuid, public.contabil_colunas, text) from public, anon, authenticated;

/**
 * Preenche várias empresas (p_ids: ids das linhas da tela) e várias colunas
 * (p_valores: {coluna: valor}; null = deixar em branco) no mês p_competencia.
 * Colunas por período gravam no mês/trimestre/ano daquele mês; colunas fixas
 * (cadastro) gravam no cadastro — a tela manda essas só uma vez.
 * Devolve {alteradas, iguais, mantidas, sem_acesso, formulas, erros[]}:
 *   alteradas  = células que mudaram;
 *   iguais     = já tinham exatamente esse valor;
 *   mantidas   = já tinham outro valor e "só vazias" estava ligado;
 *   sem_acesso = linhas fora do acesso da pessoa (não gravadas);
 *   formulas   = alguma linha atingida tem fórmula (a tela recalcula).
 */
create or replace function public.contabil_preencher(
  p_aba text,
  p_competencia text,
  p_ids uuid[],
  p_valores jsonb,
  p_somente_vazias boolean default false
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  c public.contabil_colunas;
  k record;
  v_valor jsonb;
  v_periodo text;
  v_emps uuid[] := '{}';
  v_linhas uuid[] := '{}';
  v_alteradas int := 0;
  v_iguais int := 0;
  v_mantidas int := 0;
  v_sem_acesso int := 0;
  v_n int;
  v_m int;
  v_atual jsonb;
  v_formulas boolean := false;
  v_erros jsonb := '[]'::jsonb;
  v_id uuid;
begin
  perform public.contabil_competencia_ok(p_competencia);
  if p_ids is null or cardinality(p_ids) = 0 then
    return jsonb_build_object('alteradas', 0, 'iguais', 0, 'mantidas', 0, 'sem_acesso', 0, 'formulas', false, 'erros', '[]'::jsonb);
  end if;
  if cardinality(p_ids) > 3000 then
    raise exception 'Lote grande demais (até 3.000 linhas por vez).' using errcode = '22023';
  end if;
  if jsonb_typeof(p_valores) <> 'object' or (select count(*) from jsonb_object_keys(p_valores)) not between 1 and 60 then
    raise exception 'Escolha de 1 a 60 colunas.' using errcode = '22023';
  end if;

  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) or v_aba.tipo not in ('matriz', 'empresas', 'lista') then
    raise exception 'Aba não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  if not coalesce((v_acesso ->> 'pode_editar')::boolean, false) then
    raise exception 'Você não pode alterar esta planilha.' using errcode = '42501';
  end if;

  -- Linhas da tela → empresas (colunas por período) e linhas (cadastro), só as do acesso da pessoa.
  if v_aba.tipo in ('matriz', 'empresas') then
    select coalesce(array_agg(distinct e.id), '{}') into v_emps
      from unnest(p_ids) x
      left join public.contabil_linhas li on li.id = x and li.aba_id = p_aba
      join public.contabil_empresas e on e.id = coalesce(li.contabil_empresa_id, x)
     where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);
    select coalesce(array_agg(distinct x), '{}') into v_linhas
      from unnest(p_ids) x
      left join public.contabil_linhas li on li.id = x and li.aba_id = p_aba
      join public.contabil_empresas e on e.id = coalesce(li.contabil_empresa_id, x)
     where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);
  else
    select coalesce(array_agg(distinct li.id), '{}') into v_linhas
      from unnest(p_ids) x
      join public.contabil_linhas li on li.id = x and li.aba_id = p_aba
      left join public.contabil_empresas e on e.id = li.contabil_empresa_id
     where case when li.contabil_empresa_id is not null then public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
                else coalesce((v_acesso ->> 'admin')::boolean, false) or v_acesso ->> 'linhas_modo' = 'todas' end;
  end if;
  v_sem_acesso := (select count(distinct x) from unnest(p_ids) x) - cardinality(v_linhas);

  for k in select * from jsonb_each(p_valores) loop
    select * into c from public.contabil_colunas_visiveis(p_aba, v_acesso) x where x.chave = k.key;
    if not found then
      v_erros := v_erros || jsonb_build_object('coluna', k.key, 'erro', 'Coluna não encontrada ou oculta para você.');
      continue;
    end if;
    if coalesce((v_acesso -> 'colunas_leitura' -> p_aba) ? c.chave, false) or c.tipo in ('soma', 'prazo', 'referencia', 'acumulado') then
      v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro', 'Coluna só para leitura.');
      continue;
    end if;
    if c.tipo = 'segredo' then
      v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro', 'Senhas não entram no preenchimento em lote.');
      continue;
    end if;
    v_valor := case when k.value is null or jsonb_typeof(k.value) = 'null' or nullif(btrim(k.value #>> '{}'), '') is null then null else k.value end;
    if v_valor is not null and jsonb_typeof(v_valor) not in ('string', 'number') then
      v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro', 'Valor inválido (fórmulas não entram no lote).');
      continue;
    end if;
    if length(coalesce(v_valor #>> '{}', '')) > 5000 then
      v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro', 'Texto muito longo (máximo de 5.000 caracteres).');
      continue;
    end if;

    if c.escopo in ('mensal', 'trimestral', 'anual') and v_aba.tipo in ('matriz', 'empresas') then
      -- Coluna por período: tudo de uma vez em contabil_valores.
      if public.contabil_mes_travado(p_competencia) then
        v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro',
          format('O mês %s/%s está travado: peça ao administrador do Contábil para destravar.', substr(p_competencia, 6, 2), left(p_competencia, 4)));
        continue;
      end if;
      v_periodo := public.contabil_periodo(c.escopo, p_competencia);

      select count(*) filter (where atual is not distinct from v_valor or (v_valor is null and atual is null)),
             count(*) filter (where p_somente_vazias and atual is not null and atual is distinct from v_valor)
        into v_m, v_n
        from (
          select case when nullif(btrim(coalesce(public.contabil_v(v.dados -> c.chave) #>> '{}', '')), '') is null then null
                      else public.contabil_v(v.dados -> c.chave) end as atual
            from unnest(v_emps) e
            left join public.contabil_valores v on v.aba_id = p_aba and v.contabil_empresa_id = e and v.periodo = v_periodo
        ) s;
      v_mantidas := v_mantidas + coalesce(v_n, 0);
      v_iguais := v_iguais + coalesce(v_m, 0);

      if v_valor is null then
        if not p_somente_vazias then
          update public.contabil_valores v set dados = v.dados - c.chave
           where v.aba_id = p_aba and v.periodo = v_periodo and v.contabil_empresa_id = any(v_emps) and v.dados ? c.chave;
          get diagnostics v_n = row_count;
          v_alteradas := v_alteradas + v_n;
        end if;
      else
        insert into public.contabil_valores as v (aba_id, contabil_empresa_id, periodo, dados)
        select p_aba, e, v_periodo, jsonb_build_object(c.chave, v_valor) from unnest(v_emps) e
        on conflict (aba_id, contabil_empresa_id, periodo) do update
          set dados = jsonb_set(v.dados, array[c.chave], v_valor)
          where v.dados -> c.chave is distinct from v_valor
            and (not p_somente_vazias or nullif(btrim(coalesce(public.contabil_v(v.dados -> c.chave) #>> '{}', '')), '') is null);
        get diagnostics v_n = row_count;
        v_alteradas := v_alteradas + v_n;
      end if;

      if not v_formulas then
        v_formulas := exists (
          select 1 from public.contabil_valores v, jsonb_each(v.dados) d
           where v.aba_id = p_aba and v.periodo = v_periodo and v.contabil_empresa_id = any(v_emps)
             and jsonb_typeof(d.value) = 'object' and d.value ? 'f');
      end if;
    else
      -- Coluna fixa (cadastro) ou aba de lista: célula a célula, pelas regras de contabil_salvar.
      foreach v_id in array v_linhas loop
        v_atual := public.contabil_valor_atual(v_aba, v_id, c, p_competencia);
        if v_atual is not distinct from v_valor or (v_atual is not null and v_valor is not null and v_atual #>> '{}' = v_valor #>> '{}') then
          v_iguais := v_iguais + 1;
          continue;
        end if;
        if p_somente_vazias and v_atual is not null then
          v_mantidas := v_mantidas + 1;
          continue;
        end if;
        begin
          perform public.contabil_salvar(p_aba, case when v_aba.tipo = 'matriz' then 'empresa' else 'linha' end, v_id, c.chave,
                                         coalesce(v_valor, 'null'::jsonb), p_competencia);
          v_alteradas := v_alteradas + 1;
        exception when others then
          v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'id', v_id, 'erro', sqlerrm);
        end;
      end loop;
      if not v_formulas then
        v_formulas := exists (
          select 1 from public.contabil_empresas e, jsonb_each(e.dados) d
           where v_aba.tipo = 'matriz' and e.id = any(v_linhas) and jsonb_typeof(d.value) = 'object' and d.value ? 'f')
          or exists (
          select 1 from public.contabil_linhas li, jsonb_each(li.dados) d
           where li.aba_id = p_aba and (li.id = any(v_linhas) or li.contabil_empresa_id = any(v_linhas))
             and jsonb_typeof(d.value) = 'object' and d.value ? 'f');
      end if;
    end if;
  end loop;

  return jsonb_build_object('alteradas', v_alteradas, 'iguais', v_iguais, 'mantidas', v_mantidas,
                            'sem_acesso', greatest(v_sem_acesso, 0), 'formulas', v_formulas, 'erros', v_erros);
end;
$$;
revoke all on function public.contabil_preencher(text, text, uuid[], jsonb, boolean) from public, anon;
grant execute on function public.contabil_preencher(text, text, uuid[], jsonb, boolean) to authenticated;

comment on function public.contabil_preencher(text, text, uuid[], jsonb, boolean) is
  'Preenchimento em lote do Contábil (várias empresas × colunas num mês), com as regras de contabil_salvar.';


-- ---------------------------------------------------------------------
-- 0040_perfil.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- 0040 — Meu perfil mais completo
-- ---------------------------------------------------------------------
-- Cada pessoa passa a cuidar, em /perfil, de: foto, telefone, WhatsApp,
-- ramal, aniversário (dia e mês), cargo, @apelido, bio e cor da capa.
--
-- Nada muda em quem pode alterar o quê:
--   * a política profiles_update_proprio (0010) já deixa a pessoa
--     editar a própria linha;
--   * o gatilho protect_profile_privileges (0013) continua impedindo que
--     ela mude a própria função, área ou situação.
-- Esta migration só acrescenta campos e regras de formato, para que um
-- valor inválido não entre nem por fora da tela.
--
-- O aniversário guarda só dia e mês ("MM-DD"): o perfil é visível para
-- a equipe, então o ano de nascimento não é pedido nem guardado.
-- =====================================================================

alter table public.profiles
  add column if not exists whatsapp    text,
  add column if not exists ramal       text,
  add column if not exists aniversario text;

comment on column public.profiles.whatsapp is 'WhatsApp de trabalho, só dígitos com DDD (opcional; pode ser igual ao telefone).';
comment on column public.profiles.ramal is 'Ramal interno, só dígitos.';
comment on column public.profiles.aniversario is 'Dia e mês do aniversário, "MM-DD" (sem o ano).';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_telefone_formato') then
    alter table public.profiles add constraint profiles_telefone_formato
      check (telefone is null or telefone ~ '^[0-9]{8,13}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_whatsapp_formato') then
    alter table public.profiles add constraint profiles_whatsapp_formato
      check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_ramal_formato') then
    alter table public.profiles add constraint profiles_ramal_formato
      check (ramal is null or ramal ~ '^[0-9]{1,8}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_aniversario_formato') then
    alter table public.profiles add constraint profiles_aniversario_formato
      check (aniversario is null or aniversario ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_cargo_tamanho') then
    alter table public.profiles add constraint profiles_cargo_tamanho
      check (cargo is null or length(cargo) <= 80);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_capa_cor_formato') then
    alter table public.profiles add constraint profiles_capa_cor_formato
      check (capa_cor is null or capa_cor ~ '^#[0-9a-fA-F]{6}$');
  end if;
  -- A foto tem de estar na pasta da própria pessoa (a única em que ela
  -- consegue gravar no bucket "portal"): ninguém aponta a foto de outro.
  if not exists (select 1 from pg_constraint where conname = 'profiles_avatar_propria_pasta') then
    alter table public.profiles add constraint profiles_avatar_propria_pasta
      check (avatar_path is null or avatar_path like 'avatares/' || id::text || '/%');
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 0041_legislacao.sql
-- ---------------------------------------------------------------------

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


-- ---------------------------------------------------------------------
-- 0042_legislacao_busca.sql
-- ---------------------------------------------------------------------

-- =====================================================================
-- PortalMPC — 0042 — Legislação e ajuda na busca global (Ctrl+K)
-- ---------------------------------------------------------------------
-- Mesma função da 0036, com um grupo a mais no fim ("legislacao"). A
-- função continua sem security definer: cada pessoa só encontra o que a
-- RLS de cada tabela já deixa ver (Legislação: quem tem tela.legislacao).
-- =====================================================================

create or replace function public.busca_global(p_termo text)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  v_termo text := btrim(coalesce(p_termo, ''));
  v_digitos text := regexp_replace(coalesce(p_termo, ''), '\D', '', 'g');
  v_resultado jsonb := '{}'::jsonb;
begin
  if length(v_termo) < 2 then
    return v_resultado;
  end if;

  v_resultado := v_resultado || jsonb_build_object('empresas', coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.razao_social,
             'detalhe', concat_ws(' · ', e.cnpj, e.cidade, e.status)))
    from (select * from public.legalizacao_empresas e
          where e.razao_social ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(e.cnpj, '') like v_digitos || '%')
             or coalesce(e.codigo, '') = v_termo
          order by case when e.razao_social ilike v_termo || '%' then 0 else 1 end, e.razao_social
          limit 6) e), '[]'::jsonb));

  -- Contábil: a função própria aplica as regras de acesso da planilha.
  v_resultado := v_resultado || jsonb_build_object('contabil', public.contabil_busca(v_termo));

  v_resultado := v_resultado || jsonb_build_object('processos', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.empresa,
             'detalhe', concat_ws(' · ', p.tipo_servico, p.status, p.protocolo)))
    from (select * from public.legalizacao_processos p
          where p.empresa ilike '%' || v_termo || '%'
             or coalesce(p.protocolo, '') ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(p.cnpj, '') like v_digitos || '%')
          order by p.updated_at desc limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('posts', coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'titulo', left(f.texto, 120),
             'detalhe', (select a.nome from public.profiles a where a.id = f.autor_id)))
    from (select * from public.forum_posts f
          where f.busca @@ websearch_to_tsquery('portuguese', v_termo) or f.texto ilike '%' || v_termo || '%'
          order by f.created_at desc limit 5) f), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('pessoas', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.nome,
             'detalhe', concat_ws(' · ', '@' || p.apelido, p.cargo)))
    from (select * from public.profiles p
          where p.ativo and (p.nome ilike '%' || v_termo || '%' or coalesce(p.apelido, '') ilike '%' || v_termo || '%')
          order by p.nome limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('cidades', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.codigo_ibge, 'titulo', m.nome || ' / ' || m.uf,
             'detalhe', case when m.capital then 'Capital' else 'Município' end, 'uf', m.uf))
    from (select * from public.brasil_municipios m
          where m.nome_busca like public.normalizar_nome_local(v_termo) || '%'
          order by m.capital desc, length(m.nome), m.nome limit 5) m), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('agenda', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo,
             'detalhe', concat_ws(' · ', nullif(c.tipo, ''), to_char(c.data, 'DD/MM/YYYY'), c.departamento),
             'data', c.data))
    from (select * from public.calendario_eventos c
          where c.titulo ilike '%' || v_termo || '%' or coalesce(c.empresa, '') ilike '%' || v_termo || '%'
          order by c.data desc limit 5) c), '[]'::jsonb));

  -- Legislação e ajuda: a RLS (função sem security definer) mostra só a quem tem a tela.
  v_resultado := v_resultado || jsonb_build_object('legislacao', coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'titulo', l.titulo,
             'detalhe', concat_ws(' · ', nullif(l.numero, ''), l.orgao, case l.situacao when 'revogada' then 'revogada' when 'alterada' then 'alterada' end)))
    from (select * from public.legislacao_normas l
          where l.excluida_em is null
            and l.texto_busca like '%' || public.texto_normalizado(v_termo) || '%'
          order by case when public.texto_normalizado(l.titulo) like '%' || public.texto_normalizado(v_termo) || '%' then 0 else 1 end,
                   l.fixada desc, l.updated_at desc
          limit 5) l), '[]'::jsonb));

  return v_resultado;
end;
$$;


commit;
