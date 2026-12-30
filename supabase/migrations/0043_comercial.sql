-- =====================================================================
-- PortalMPC — 0043 — Comercial (estrutura)
-- ---------------------------------------------------------------------
-- Módulo que segue a lógica das três planilhas do Comercial:
--   · Planilha de Propostas          → tabela de honorários por regime, kits
--                                       por profissão, textos e pacotes de CNAE
--   · Planejamento Lucro Real        → 12 meses de receita, custos e despesas
--   · Diagnóstico de Maturidade      → questionário 0–3, níveis e relatório
-- e liga tudo ao que o portal já tem: Prospecção (lead), Legalização
-- (empresa, processo), Integração de clientes, Tarefas, Agenda e ADM.
--
-- IMPORTANTE: preços, textos e questionário são dados internos do
-- escritório. Eles NÃO ficam neste arquivo (o repositório é público):
-- entram por carga (scripts/import-comercial.ts → supabase/seed/comercial/).
--
-- Acesso:
--   tela.comercial             ver o módulo
--   dados.comercial.editar     criar e alterar propostas, simulações,
--                              planejamentos e diagnósticos
--   dados.comercial.excluir    lixeira
--   dados.comercial.tabelas    preços, kits, textos, questionários e CNAEs
-- Ninguém recebe por padrão (o administrador já tem tudo).
-- Proposta marcada como "restrita" só aparece para administradores.
-- Excluir é sempre lógico (excluida_em).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Catálogo: serviços, preços, kits, textos, CNAEs, questionários
-- ---------------------------------------------------------------------
create table if not exists public.comercial_servicos (
  id               uuid primary key default gen_random_uuid(),
  chave            text not null unique,
  nome             text not null,
  -- mensal = entra no honorário do mês · pontual = cobrado uma vez
  grupo            text not null default 'mensal',
  -- honorario = trabalho da casa · repasse = taxa pública ou de terceiro
  natureza         text not null default 'honorario',
  -- o que está incluído (sai na proposta impressa)
  escopo           text not null default '',
  observacao       text not null default '',
  -- motivos em que o serviço entra sozinho / entra como opcional
  motivos          text[] not null default '{}',
  motivos_opcional text[] not null default '{}',
  -- só quando há estabelecimento físico
  exige_local      boolean not null default false,
  -- ao implantar a proposta, abre este processo no Controle Legalização
  processo_tipo    text,
  processo_orgao   text,
  ordem            integer not null default 0,
  ativo            boolean not null default true,
  atualizado_por   uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint comercial_servicos_chave check (chave ~ '^[a-z0-9_]{2,60}$'),
  constraint comercial_servicos_nome check (length(btrim(nome)) between 1 and 120),
  constraint comercial_servicos_grupo check (grupo in ('mensal', 'pontual')),
  constraint comercial_servicos_natureza check (natureza in ('honorario', 'repasse')),
  constraint comercial_servicos_textos check (length(escopo) <= 4000 and length(observacao) <= 600)
);

create table if not exists public.comercial_precos (
  id             uuid primary key default gen_random_uuid(),
  servico_id     uuid not null references public.comercial_servicos (id) on delete cascade,
  regime         text not null,
  -- valor cheio, por unidade (coluna "Valor" da planilha)
  valor          numeric(12, 2) not null default 0,
  -- quantidade de referência (coluna "Qt.")
  quantidade     numeric(10, 2) not null default 1,
  -- total com desconto (coluna "Total")
  praticado      numeric(12, 2) not null default 0,
  -- por_funcionario = cobra o valor por funcionário acima da franquia
  cobranca       text not null default 'fixo',
  franquia       integer not null default 0,
  -- false = a casa não oferece este serviço neste regime
  ativo          boolean not null default true,
  atualizado_por uuid references public.profiles (id) on delete set null,
  updated_at     timestamptz not null default now(),
  constraint comercial_precos_unico unique (servico_id, regime),
  constraint comercial_precos_regime check (regime in ('mei', 'simples', 'presumido', 'real')),
  constraint comercial_precos_valores check (valor >= 0 and praticado >= 0 and quantidade > 0 and franquia >= 0),
  constraint comercial_precos_cobranca check (cobranca in ('fixo', 'por_funcionario'))
);

create table if not exists public.comercial_kits (
  id              uuid primary key default gen_random_uuid(),
  chave           text not null unique,
  nome            text not null,
  conselho_sigla  text,
  conselho_nome   text,
  taxa_conselho   numeric(12, 2),
  capital_ate     numeric(14, 2),
  conselho_obs    text not null default '',
  -- chaves de comercial_servicos na ordem da proposta; 'conselho' = a taxa deste kit
  servicos        text[] not null default '{}',
  -- aviso mostrado a quem usa o kit (divergência a confirmar)
  conferir        text not null default '',
  ano_referencia  integer,
  cnae_pacote_id  uuid,
  ordem           integer not null default 0,
  ativo           boolean not null default true,
  atualizado_por  uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint comercial_kits_chave check (chave ~ '^[a-z0-9_]{2,60}$'),
  constraint comercial_kits_nome check (length(btrim(nome)) between 1 and 80),
  constraint comercial_kits_valores check (coalesce(taxa_conselho, 0) >= 0 and coalesce(capital_ate, 0) >= 0)
);

create table if not exists public.comercial_textos (
  id             uuid primary key default gen_random_uuid(),
  chave          text not null unique,
  titulo         text not null,
  canal          text not null default 'whatsapp',
  momento        text not null default 'outro',
  corpo          text not null default '',
  -- true = rascunho sugerido pelo portal, ainda não revisado pela equipe
  sugestao       boolean not null default false,
  ordem          integer not null default 0,
  ativo          boolean not null default true,
  atualizado_por uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint comercial_textos_titulo check (length(btrim(titulo)) between 1 and 120),
  constraint comercial_textos_canal check (canal in ('whatsapp', 'email', 'proposta')),
  constraint comercial_textos_momento check (momento in ('envio', 'retorno', 'validade', 'aceite', 'recusa', 'apresentacao', 'condicoes', 'contrato', 'diagnostico', 'outro')),
  constraint comercial_textos_corpo check (length(corpo) <= 60000)
);

create table if not exists public.comercial_cnae_pacotes (
  id             uuid primary key default gen_random_uuid(),
  titulo         text not null,
  area           text,
  -- [{ codigo, descricao, anexos[], principal, dispensa, rt, crea, obs, conferir }]
  itens          jsonb not null default '[]'::jsonb,
  observacao     text not null default '',
  origem         text not null default 'portal',
  ordem          integer not null default 0,
  ativo          boolean not null default true,
  texto_busca    text not null default '',
  criado_por     uuid references public.profiles (id) on delete set null default auth.uid(),
  atualizado_por uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint comercial_cnae_titulo check (length(btrim(titulo)) between 1 and 160),
  constraint comercial_cnae_itens check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 60),
  constraint comercial_cnae_origem check (origem in ('planilha', 'portal'))
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'comercial_kits_cnae_fkey') then
    alter table public.comercial_kits
      add constraint comercial_kits_cnae_fkey foreign key (cnae_pacote_id)
      references public.comercial_cnae_pacotes (id) on delete set null;
  end if;
end $$;

create table if not exists public.comercial_diagnostico_modelos (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null,
  segmento       text,
  descricao      text not null default '',
  -- { escala[], niveis[], situacoes, dimensoes[{ id, nome, curto, objetivo, perguntas[{ id, texto, acao }] }], reflexoes[], conclusao }
  estrutura      jsonb not null,
  origem         text not null default 'portal',
  ordem          integer not null default 0,
  ativo          boolean not null default true,
  criado_por     uuid references public.profiles (id) on delete set null default auth.uid(),
  atualizado_por uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint comercial_modelos_nome check (length(btrim(nome)) between 1 and 160),
  constraint comercial_modelos_estrutura check (jsonb_typeof(estrutura) = 'object' and jsonb_typeof(estrutura -> 'dimensoes') = 'array'),
  constraint comercial_modelos_origem check (origem in ('planilha', 'portal'))
);

/** Meta do mês (opcional): quem define é o administrador. */
create table if not exists public.comercial_metas (
  mes            text primary key,
  honorarios     numeric(12, 2),
  clientes       integer,
  atualizado_por uuid references public.profiles (id) on delete set null,
  updated_at     timestamptz not null default now(),
  constraint comercial_metas_mes check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  constraint comercial_metas_valores check (coalesce(honorarios, 0) >= 0 and coalesce(clientes, 0) >= 0)
);

-- ---------------------------------------------------------------------
-- 2. Documentos do cliente
-- ---------------------------------------------------------------------
create table if not exists public.comercial_diagnosticos (
  id                  uuid primary key default gen_random_uuid(),
  modelo_id           uuid references public.comercial_diagnostico_modelos (id) on delete set null,
  lead_id             uuid references public.prospeccao_leads (id) on delete set null,
  empresa_id          uuid references public.legalizacao_empresas (id) on delete set null,
  cliente_nome        text not null,
  segmento            text,
  participantes       text not null default '',
  data                date not null default public.hoje_brasil(),
  responsavel_id      uuid references public.profiles (id) on delete set null,
  status              text not null default 'em_andamento',
  -- cópia do questionário no dia: mudar o modelo depois não altera o resultado
  estrutura           jsonb not null,
  respostas           jsonb not null default '{}'::jsonb,
  comentarios         jsonb not null default '{}'::jsonb,
  reflexoes           jsonb not null default '{}'::jsonb,
  parecer             text not null default '',
  -- plano de ação: [{ id, dimensao, pergunta, acao, prazo, responsavel_id, tarefa_id }]
  plano               jsonb not null default '[]'::jsonb,
  -- calculado pelo banco a partir da estrutura e das respostas
  resultado           jsonb not null default '{}'::jsonb,
  pontos              integer not null default 0,
  maximo              integer not null default 0,
  respondidas         integer not null default 0,
  perguntas           integer not null default 0,
  percentual          numeric(5, 2) not null default 0,
  nivel               text,
  texto_busca         text not null default '',
  criado_por          uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome     text,
  atualizado_por      uuid references public.profiles (id) on delete set null,
  atualizado_por_nome text,
  excluida_em         timestamptz,
  excluida_por        uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint comercial_diag_cliente check (length(btrim(cliente_nome)) between 1 and 160),
  constraint comercial_diag_status check (status in ('em_andamento', 'concluido')),
  constraint comercial_diag_objetos check (jsonb_typeof(estrutura) = 'object' and jsonb_typeof(respostas) = 'object'
    and jsonb_typeof(comentarios) = 'object' and jsonb_typeof(reflexoes) = 'object'),
  constraint comercial_diag_parecer check (length(parecer) <= 20000),
  constraint comercial_diag_plano check (jsonb_typeof(plano) = 'array' and jsonb_array_length(plano) <= 100)
);

create table if not exists public.comercial_simulacoes (
  id                  uuid primary key default gen_random_uuid(),
  titulo              text not null,
  cliente_nome        text,
  lead_id             uuid references public.prospeccao_leads (id) on delete set null,
  empresa_id          uuid references public.legalizacao_empresas (id) on delete set null,
  ano                 integer not null,
  entrada             jsonb not null default '{}'::jsonb,
  resultado           jsonb not null default '{}'::jsonb,
  observacoes         text not null default '',
  texto_busca         text not null default '',
  criado_por          uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome     text,
  atualizado_por      uuid references public.profiles (id) on delete set null,
  atualizado_por_nome text,
  excluida_em         timestamptz,
  excluida_por        uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint comercial_sim_titulo check (length(btrim(titulo)) between 1 and 160),
  constraint comercial_sim_ano check (ano between 2020 and 2100),
  constraint comercial_sim_objetos check (jsonb_typeof(entrada) = 'object' and jsonb_typeof(resultado) = 'object')
);

create table if not exists public.comercial_planejamentos (
  id                  uuid primary key default gen_random_uuid(),
  titulo              text not null,
  cliente_nome        text not null,
  lead_id             uuid references public.prospeccao_leads (id) on delete set null,
  empresa_id          uuid references public.legalizacao_empresas (id) on delete set null,
  ano                 integer not null,
  -- [{ id, chave, rotulo, tipo, encargo, dedutivel, credito_ate_2026, credito_2027, valores[12], obs }]
  linhas              jsonb not null default '[]'::jsonb,
  premissas           jsonb not null default '{}'::jsonb,
  resultado           jsonb not null default '{}'::jsonb,
  parecer             text not null default '',
  texto_busca         text not null default '',
  criado_por          uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome     text,
  atualizado_por      uuid references public.profiles (id) on delete set null,
  atualizado_por_nome text,
  excluida_em         timestamptz,
  excluida_por        uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint comercial_plan_titulo check (length(btrim(titulo)) between 1 and 160),
  constraint comercial_plan_cliente check (length(btrim(cliente_nome)) between 1 and 160),
  constraint comercial_plan_ano check (ano between 2020 and 2100),
  constraint comercial_plan_linhas check (jsonb_typeof(linhas) = 'array' and jsonb_array_length(linhas) <= 120),
  constraint comercial_plan_objetos check (jsonb_typeof(premissas) = 'object' and jsonb_typeof(resultado) = 'object'),
  constraint comercial_plan_parecer check (length(parecer) <= 20000)
);

create table if not exists public.comercial_propostas (
  id                  uuid primary key default gen_random_uuid(),
  -- numeração por ano: 0001/2026
  ano                 integer not null default 0,
  numero              integer not null default 0,
  codigo              text generated always as (lpad(numero::text, greatest(4, length(numero::text)), '0') || '/' || ano::text) stored,
  -- quantas vezes foi enviada (cada envio guarda a cópia do que foi mandado)
  versao              integer not null default 0,
  -- só administradores enxergam (ex.: reajuste de cliente atual)
  restrita            boolean not null default false,

  lead_id             uuid references public.prospeccao_leads (id) on delete set null,
  empresa_id          uuid references public.legalizacao_empresas (id) on delete set null,
  cliente_nome        text not null,
  cliente_cnpj        text,
  contato             text,
  telefone            text,
  whatsapp            text,
  email               text,
  cidade              text,
  uf                  text,
  segmento            text,

  motivo              text not null default 'abertura',
  regime              text not null default 'simples',
  kit_id              uuid references public.comercial_kits (id) on delete set null,
  kit_nome            text,
  com_local           boolean not null default true,
  funcionarios        integer not null default 0,
  faturamento_mensal  numeric(14, 2),
  capital_social      numeric(14, 2),
  -- [{ codigo, descricao, anexo, principal }]
  cnaes               jsonb not null default '[]'::jsonb,
  -- [{ id, servico, grupo, natureza, descricao, detalhe, quantidade, unitario, tabela, valor, referencia, obs, opcional, processo_tipo, processo_orgao }]
  itens               jsonb not null default '[]'::jsonb,

  -- somas feitas pelo banco (opcionais ficam fora)
  mensal_tabela       numeric(14, 2) not null default 0,
  mensal              numeric(14, 2) not null default 0,
  mensal_referencia   numeric(14, 2) not null default 0,
  pontual_tabela      numeric(14, 2) not null default 0,
  pontual             numeric(14, 2) not null default 0,
  pontual_referencia  numeric(14, 2) not null default 0,
  -- parte do pontual que é taxa pública ou de terceiro (não é receita da casa)
  pontual_repasse     numeric(14, 2) not null default 0,

  apresentacao        text not null default '',
  condicoes           text not null default '',
  observacoes         text not null default '',
  nota_interna        text not null default '',
  -- o que entra na proposta impressa
  mostrar             jsonb not null default '{}'::jsonb,
  -- [{ caminho, nome, tipo, tamanho }] no bucket privado (pasta comercial/<id>)
  anexos              jsonb not null default '[]'::jsonb,

  validade            date,
  retorno_em          date,
  retorno_hora        time,
  retorno_feito       boolean not null default false,
  -- com lead, o retorno é uma ação da Prospecção (evita item em dobro na agenda)
  atividade_id        uuid references public.prospeccao_atividades (id) on delete set null,
  responsavel_id      uuid references public.profiles (id) on delete set null default auth.uid(),

  status              text not null default 'rascunho',
  enviada_em          timestamptz,
  canal_envio         text,
  respondida_em       timestamptz,
  motivo_recusa       text,

  diagnostico_id      uuid references public.comercial_diagnosticos (id) on delete set null,
  simulacao_id        uuid references public.comercial_simulacoes (id) on delete set null,
  planejamento_id     uuid references public.comercial_planejamentos (id) on delete set null,

  -- { em, por, por_nome, empresa_id, processos[], integracao_id, tarefas[], honorario }
  implantacao         jsonb not null default '{}'::jsonb,

  texto_busca         text not null default '',
  criado_por          uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome     text,
  atualizado_por      uuid references public.profiles (id) on delete set null,
  atualizado_por_nome text,
  excluida_em         timestamptz,
  excluida_por        uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint comercial_prop_numero unique (ano, numero),
  constraint comercial_prop_cliente check (length(btrim(cliente_nome)) between 1 and 160),
  constraint comercial_prop_uf check (uf is null or uf ~ '^[A-Z]{2}$'),
  constraint comercial_prop_motivo check (motivo in ('abertura', 'transferencia', 'alteracao', 'encerramento', 'avulso', 'reajuste')),
  constraint comercial_prop_regime check (regime in ('mei', 'simples', 'presumido', 'real')),
  constraint comercial_prop_status check (status in ('rascunho', 'enviada', 'em_negociacao', 'aceita', 'recusada', 'cancelada')),
  constraint comercial_prop_listas check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 80
    and jsonb_typeof(cnaes) = 'array' and jsonb_array_length(cnaes) <= 60
    and jsonb_typeof(anexos) = 'array' and jsonb_array_length(anexos) <= 40),
  constraint comercial_prop_objetos check (jsonb_typeof(mostrar) = 'object' and jsonb_typeof(implantacao) = 'object'),
  constraint comercial_prop_numeros check (funcionarios between 0 and 100000 and coalesce(faturamento_mensal, 0) >= 0 and coalesce(capital_social, 0) >= 0),
  constraint comercial_prop_textos check (length(apresentacao) <= 8000 and length(condicoes) <= 8000 and length(observacoes) <= 8000 and length(nota_interna) <= 8000)
);

/** Histórico da proposta: envios (com a cópia), contatos, respostas, implantação. */
create table if not exists public.comercial_proposta_eventos (
  id              uuid primary key default gen_random_uuid(),
  proposta_id     uuid not null references public.comercial_propostas (id) on delete cascade,
  tipo            text not null,
  descricao       text not null default '',
  dados           jsonb not null default '{}'::jsonb,
  criado_por      uuid references public.profiles (id) on delete set null default auth.uid(),
  criado_por_nome text,
  created_at      timestamptz not null default now(),
  constraint comercial_evento_tipo check (tipo in ('criada', 'alterada', 'enviada', 'contato', 'retorno', 'nota', 'aceita', 'recusada', 'cancelada', 'reaberta', 'implantacao'))
);

comment on table public.comercial_propostas is
  'Propostas comerciais. Preços vêm de comercial_precos/comercial_kits; situação, envio e implantação só mudam pelas funções comercial_*.';

create index if not exists comercial_prop_status_idx on public.comercial_propostas (status, updated_at desc) where excluida_em is null;
create index if not exists comercial_prop_lead_idx on public.comercial_propostas (lead_id) where lead_id is not null;
create index if not exists comercial_prop_empresa_idx on public.comercial_propostas (empresa_id) where empresa_id is not null;
create index if not exists comercial_prop_atividade_idx on public.comercial_propostas (atividade_id) where atividade_id is not null;
create index if not exists comercial_prop_resp_idx on public.comercial_propostas (responsavel_id);
create index if not exists comercial_eventos_idx on public.comercial_proposta_eventos (proposta_id, created_at desc);
create index if not exists comercial_diag_lead_idx on public.comercial_diagnosticos (lead_id) where lead_id is not null;
create index if not exists comercial_diag_empresa_idx on public.comercial_diagnosticos (empresa_id) where empresa_id is not null;
create index if not exists comercial_sim_lead_idx on public.comercial_simulacoes (lead_id) where lead_id is not null;
create index if not exists comercial_sim_empresa_idx on public.comercial_simulacoes (empresa_id) where empresa_id is not null;
create index if not exists comercial_plan_lead_idx on public.comercial_planejamentos (lead_id) where lead_id is not null;
create index if not exists comercial_plan_empresa_idx on public.comercial_planejamentos (empresa_id) where empresa_id is not null;

-- ---------------------------------------------------------------------
-- 3. Permissões (o administrador concede em Usuários → Permissões)
-- ---------------------------------------------------------------------
insert into public.permissoes_catalogo (chave, rotulo, descricao, grupo, rota, somente_admin, ordem) values
  ('tela.comercial',          'Comercial',                     'Propostas, simulador tributário, planejamento, diagnóstico e CNAEs.', 'telas', '/comercial', false, 6),
  ('dados.comercial.editar',  'Criar e alterar no Comercial',  'Criar e alterar propostas, simulações, planejamentos e diagnósticos; enviar, aceitar e implantar.', 'dados', null, false, 69),
  ('dados.comercial.excluir', 'Excluir no Comercial',          'Mandar propostas, simulações, planejamentos e diagnósticos para a lixeira (e restaurar).', 'dados', null, false, 70),
  ('dados.comercial.tabelas', 'Alterar tabelas do Comercial',  'Tabela de honorários, kits por profissão, textos prontos, questionários e pacotes de CNAE.', 'dados', null, false, 71)
on conflict (chave) do update
  set rotulo = excluded.rotulo, descricao = excluded.descricao, grupo = excluded.grupo,
      rota = excluded.rota, somente_admin = excluded.somente_admin, ordem = excluded.ordem, ativo = true;

-- ---------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['comercial_servicos', 'comercial_precos', 'comercial_kits', 'comercial_textos',
                           'comercial_cnae_pacotes', 'comercial_diagnostico_modelos', 'comercial_metas',
                           'comercial_diagnosticos', 'comercial_simulacoes', 'comercial_planejamentos',
                           'comercial_propostas', 'comercial_proposta_eventos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
  end loop;

  -- Catálogo: quem tem a tela lê; quem cuida das tabelas altera.
  foreach t in array array['comercial_servicos', 'comercial_precos', 'comercial_kits', 'comercial_textos',
                           'comercial_cnae_pacotes', 'comercial_diagnostico_modelos'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_select') then
      execute format('create policy %I on public.%I for select to authenticated using (public.tem_permissao(''tela.comercial''))', t || '_select', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (public.tem_permissao(''dados.comercial.tabelas''))', t || '_insert', t);
      execute format('create policy %I on public.%I for update to authenticated using (public.tem_permissao(''dados.comercial.tabelas'')) with check (public.tem_permissao(''dados.comercial.tabelas''))', t || '_update', t);
    end if;
  end loop;

  -- Metas: todos do Comercial veem; só o administrador define.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'comercial_metas') then
    create policy comercial_metas_select on public.comercial_metas for select to authenticated
      using (public.tem_permissao('tela.comercial'));
    create policy comercial_metas_admin on public.comercial_metas for all to authenticated
      using (public.is_admin()) with check (public.is_admin());
  end if;

  -- Documentos: lixeira só para quem pode excluir. Sem política de DELETE.
  foreach t in array array['comercial_diagnosticos', 'comercial_simulacoes', 'comercial_planejamentos'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_select') then
      execute format('create policy %I on public.%I for select to authenticated using (public.tem_permissao(''tela.comercial'') and (excluida_em is null or public.tem_permissao(''dados.comercial.excluir'')))', t || '_select', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (public.tem_permissao(''tela.comercial'') and public.tem_permissao(''dados.comercial.editar'') and excluida_em is null)', t || '_insert', t);
      execute format('create policy %I on public.%I for update to authenticated using (public.tem_permissao(''tela.comercial'') and (public.tem_permissao(''dados.comercial.editar'') or public.tem_permissao(''dados.comercial.excluir''))) with check (public.tem_permissao(''tela.comercial'') and (public.tem_permissao(''dados.comercial.editar'') or public.tem_permissao(''dados.comercial.excluir'')))', t || '_update', t);
    end if;
  end loop;

  -- Propostas: além disso, as restritas são só do administrador.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'comercial_propostas') then
    create policy comercial_propostas_select on public.comercial_propostas for select to authenticated
      using (public.tem_permissao('tela.comercial') and (not restrita or public.is_admin())
             and (excluida_em is null or public.tem_permissao('dados.comercial.excluir')));
    create policy comercial_propostas_insert on public.comercial_propostas for insert to authenticated
      with check (public.tem_permissao('tela.comercial') and public.tem_permissao('dados.comercial.editar')
                  and (not restrita or public.is_admin()) and excluida_em is null);
    create policy comercial_propostas_update on public.comercial_propostas for update to authenticated
      using (public.tem_permissao('tela.comercial') and (not restrita or public.is_admin())
             and (public.tem_permissao('dados.comercial.editar') or public.tem_permissao('dados.comercial.excluir')))
      with check (public.tem_permissao('tela.comercial') and (not restrita or public.is_admin())
             and (public.tem_permissao('dados.comercial.editar') or public.tem_permissao('dados.comercial.excluir')));
  end if;

  -- Histórico: vê quem vê a proposta (a subconsulta passa pela RLS dela). Só as funções gravam.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'comercial_proposta_eventos') then
    create policy comercial_eventos_select on public.comercial_proposta_eventos for select to authenticated
      using (exists (select 1 from public.comercial_propostas p where p.id = proposta_id));
  end if;

  -- As tabelas legais (Simples, INSS, IRRF…) são as mesmas das Ferramentas.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ferramentas_tabelas' and policyname = 'ferramentas_tabelas_comercial') then
    create policy ferramentas_tabelas_comercial on public.ferramentas_tabelas for select to authenticated
      using (public.tem_permissao('tela.comercial'));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 5. Carimbos e cálculos
-- ---------------------------------------------------------------------
/** Autoria, lixeira e permissão de edição dos documentos do Comercial. */
create or replace function public.comercial_carimbo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nome text := (select nome from public.profiles where id = (select auth.uid()));
  -- não contam como alteração de conteúdo
  -- (codigo é coluna gerada: ainda não tem valor em NEW neste ponto)
  v_fora text[] := array['updated_at', 'created_at', 'criado_por', 'criado_por_nome', 'atualizado_por', 'atualizado_por_nome',
                         'excluida_em', 'excluida_por', 'texto_busca', 'codigo'];
  v_antes jsonb;
  v_depois jsonb;
  k text;
begin
  if tg_op = 'INSERT' then
    if v_uid is not null then new.criado_por := v_uid; end if;
    new.criado_por_nome := coalesce((select nome from public.profiles where id = new.criado_por), new.criado_por_nome);
    new.atualizado_por := new.criado_por;
    new.atualizado_por_nome := new.criado_por_nome;
    new.excluida_em := null;
    new.excluida_por := null;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.criado_por is not null then new.criado_por := old.criado_por; end if;
  new.criado_por_nome := old.criado_por_nome;
  new.created_at := old.created_at;

  if new.excluida_em is distinct from old.excluida_em then
    if v_uid is not null and not public.tem_permissao('dados.comercial.excluir') then
      raise exception 'Você não tem permissão para excluir itens do Comercial.' using errcode = '42501';
    end if;
    new.excluida_em := case when new.excluida_em is null then null else now() end;
    new.excluida_por := case when new.excluida_em is null then null else v_uid end;
  elsif new.excluida_por is not null then
    new.excluida_por := old.excluida_por;
  end if;

  v_antes := to_jsonb(old) - v_fora;
  v_depois := to_jsonb(new) - v_fora;
  -- Vínculo desfeito porque o outro registro foi excluído (lead, empresa,
  -- pessoa…): não é edição do Comercial e não pode travar a outra tela.
  foreach k in array array['lead_id', 'empresa_id', 'responsavel_id', 'atividade_id', 'kit_id', 'modelo_id',
                           'diagnostico_id', 'simulacao_id', 'planejamento_id'] loop
    if v_depois ? k and v_depois -> k = 'null'::jsonb then
      v_antes := v_antes - k;
      v_depois := v_depois - k;
    end if;
  end loop;

  if v_antes is distinct from v_depois then
    if v_uid is not null and not public.tem_permissao('dados.comercial.editar')
       and coalesce(current_setting('portal.comercial', true), '') <> '1' then
      raise exception 'Você não tem permissão para alterar o Comercial.' using errcode = '42501';
    end if;
    if old.excluida_em is not null and new.excluida_em is not null then
      raise exception 'Restaure o item da lixeira antes de alterá-lo.' using errcode = '22023';
    end if;
    new.updated_at := now();
    new.atualizado_por := coalesce(v_uid, old.atualizado_por);
    new.atualizado_por_nome := coalesce(v_nome, old.atualizado_por_nome);
  else
    new.updated_at := old.updated_at;
    if new.atualizado_por is not null then new.atualizado_por := old.atualizado_por; end if;
    new.atualizado_por_nome := old.atualizado_por_nome;
  end if;
  return new;
end;
$$;

/** Tabelas de apoio: quem alterou e quando. */
create or replace function public.comercial_catalogo_carimbo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.updated_at := now();
  new.atualizado_por := coalesce((select auth.uid()), new.atualizado_por);
  if tg_table_name = 'comercial_cnae_pacotes' then
    new.titulo := btrim(new.titulo);
    new.texto_busca := public.texto_normalizado(concat_ws(' ', new.titulo, new.area, new.observacao,
      (select string_agg(concat_ws(' ', i ->> 'codigo', regexp_replace(coalesce(i ->> 'codigo', ''), '\D', '', 'g'), i ->> 'descricao', i ->> 'obs'), ' ')
       from jsonb_array_elements(new.itens) i)));
  end if;
  return new;
end;
$$;

/**
 * Resultado do diagnóstico, igual à aba "Dashboard" da planilha: soma por
 * dimensão, % do máximo, situação (Crítico / Atenção / Adequado) e nível.
 * Pergunta sem resposta conta 0 na soma e aparece em "respondidas".
 */
create or replace function public.comercial_diagnostico_resumo(p_estrutura jsonb, p_respostas jsonb)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  d jsonb;
  q jsonb;
  v_topo numeric := coalesce((select max((e ->> 'nota')::numeric) from jsonb_array_elements(coalesce(p_estrutura -> 'escala', '[]'::jsonb)) e), 3);
  v_critico numeric := coalesce((p_estrutura -> 'situacoes' ->> 'critico_ate')::numeric, 40);
  v_atencao numeric := coalesce((p_estrutura -> 'situacoes' ->> 'atencao_ate')::numeric, 70);
  v_lista jsonb := '[]'::jsonb;
  v_total numeric := 0; v_max numeric := 0; v_resp integer := 0; v_qtd integer := 0;
  dt numeric; dm numeric; dr integer; dq integer; v_nota numeric; v_pct numeric;
  v_nivel text; v_caract text;
begin
  for d in select * from jsonb_array_elements(coalesce(p_estrutura -> 'dimensoes', '[]'::jsonb)) loop
    dt := 0; dm := 0; dr := 0; dq := 0;
    for q in select * from jsonb_array_elements(coalesce(d -> 'perguntas', '[]'::jsonb)) loop
      dq := dq + 1;
      dm := dm + v_topo;
      if jsonb_typeof(p_respostas -> (q ->> 'id')) = 'number' then
        v_nota := least(v_topo, greatest(0, (p_respostas ->> (q ->> 'id'))::numeric));
        dt := dt + v_nota;
        dr := dr + 1;
      end if;
    end loop;
    v_pct := case when dm > 0 then round(dt * 100 / dm, 2) else 0 end;
    v_lista := v_lista || jsonb_build_object('id', d ->> 'id', 'nome', coalesce(d ->> 'curto', d ->> 'nome'), 'pontos', dt, 'maximo', dm,
      'percentual', v_pct, 'respondidas', dr, 'perguntas', dq,
      'situacao', case when dr = 0 then 'sem_resposta' when v_pct <= v_critico then 'critico' when v_pct <= v_atencao then 'atencao' else 'adequado' end);
    v_total := v_total + dt; v_max := v_max + dm; v_resp := v_resp + dr; v_qtd := v_qtd + dq;
  end loop;
  v_pct := case when v_max > 0 then round(v_total * 100 / v_max, 2) else 0 end;
  -- As faixas da planilha são em pontos (0–21, 22–42…): cada nível guarda o limite em % do máximo.
  select n ->> 'nome', n ->> 'caracteristica' into v_nivel, v_caract
  from jsonb_array_elements(coalesce(p_estrutura -> 'niveis', '[]'::jsonb)) n
  where v_pct <= (n ->> 'ate')::numeric
  order by (n ->> 'ate')::numeric limit 1;
  return jsonb_build_object('pontos', v_total, 'maximo', v_max, 'percentual', v_pct, 'respondidas', v_resp, 'perguntas', v_qtd,
    'nivel', v_nivel, 'caracteristica', v_caract, 'dimensoes', v_lista);
end;
$$;

create or replace function public.comercial_diagnostico_calculo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.cliente_nome := btrim(new.cliente_nome);
  new.segmento := nullif(btrim(coalesce(new.segmento, '')), '');
  new.resultado := public.comercial_diagnostico_resumo(new.estrutura, new.respostas);
  new.pontos := (new.resultado ->> 'pontos')::numeric::integer;
  new.maximo := (new.resultado ->> 'maximo')::numeric::integer;
  new.percentual := (new.resultado ->> 'percentual')::numeric;
  new.respondidas := (new.resultado ->> 'respondidas')::integer;
  new.perguntas := (new.resultado ->> 'perguntas')::integer;
  new.nivel := case when new.respondidas > 0 then new.resultado ->> 'nivel' end;
  new.texto_busca := public.texto_normalizado(concat_ws(' ', new.cliente_nome, new.segmento, new.participantes, new.nivel));
  return new;
end;
$$;

create or replace function public.comercial_documento_texto()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.titulo := btrim(new.titulo);
  new.cliente_nome := nullif(btrim(coalesce(new.cliente_nome, '')), '');
  new.texto_busca := public.texto_normalizado(concat_ws(' ', new.titulo, new.cliente_nome, new.ano::text));
  return new;
end;
$$;

/** Numeração, somas e proteção da situação da proposta. */
create or replace function public.comercial_proposta_calculo()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  -- As funções comercial_* ligam esta marca; pela API ninguém consegue ligá-la.
  v_rpc boolean := coalesce(current_setting('portal.comercial', true), '') = '1';
  v_livres text[] := array['nota_interna', 'anexos', 'empresa_id', 'lead_id', 'responsavel_id', 'atividade_id', 'kit_id', 'diagnostico_id',
                           'simulacao_id', 'planejamento_id', 'updated_at', 'atualizado_por', 'atualizado_por_nome', 'criado_por',
                           'excluida_em', 'excluida_por', 'texto_busca', 'codigo', 'retorno_em', 'retorno_hora', 'retorno_feito'];
begin
  new.cliente_nome := btrim(new.cliente_nome);
  new.cliente_cnpj := nullif(upper(regexp_replace(coalesce(new.cliente_cnpj, ''), '[^0-9A-Za-z]', '', 'g')), '');
  new.uf := nullif(upper(btrim(coalesce(new.uf, ''))), '');
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');

  if tg_op = 'INSERT' then
    new.ano := extract(year from public.hoje_brasil())::integer;
    perform pg_advisory_xact_lock(hashtext('comercial_propostas:' || new.ano::text));
    new.numero := coalesce((select max(p.numero) from public.comercial_propostas p where p.ano = new.ano), 0) + 1;
    new.versao := 0;
    new.status := 'rascunho';
    new.enviada_em := null;
    new.canal_envio := null;
    new.respondida_em := null;
    new.motivo_recusa := null;
    new.atividade_id := null;
    new.implantacao := '{}'::jsonb;
  else
    new.ano := old.ano;
    new.numero := old.numero;
    if not v_rpc then
      -- A ação da Prospecção que guardava o retorno foi excluída: não há mais retorno marcado.
      if new.atividade_id is null and old.atividade_id is not null then
        new.retorno_em := null;
        new.retorno_hora := null;
        new.retorno_feito := false;
      end if;
      if (new.status, new.versao, new.enviada_em, new.canal_envio, new.respondida_em, new.motivo_recusa, new.implantacao)
         is distinct from
         (old.status, old.versao, old.enviada_em, old.canal_envio, old.respondida_em, old.motivo_recusa, old.implantacao) then
        raise exception 'A situação da proposta muda pelos botões Enviar, Aceitar, Recusar, Cancelar e Implantar.' using errcode = '42501';
      end if;
      if new.atividade_id is distinct from old.atividade_id and new.atividade_id is not null then
        new.atividade_id := old.atividade_id;
      end if;
      if old.status in ('aceita', 'recusada', 'cancelada')
         and (to_jsonb(new) - v_livres) is distinct from (to_jsonb(old) - v_livres) then
        raise exception 'Esta proposta está encerrada. Reabra a proposta para alterá-la.' using errcode = '22023';
      end if;
    end if;
  end if;

  select
    coalesce(sum((i ->> 'tabela')::numeric) filter (where i ->> 'grupo' = 'mensal'), 0),
    coalesce(sum((i ->> 'valor')::numeric) filter (where i ->> 'grupo' = 'mensal'), 0),
    coalesce(sum(coalesce((i ->> 'referencia')::numeric, (i ->> 'valor')::numeric)) filter (where i ->> 'grupo' = 'mensal'), 0),
    coalesce(sum((i ->> 'tabela')::numeric) filter (where i ->> 'grupo' = 'pontual'), 0),
    coalesce(sum((i ->> 'valor')::numeric) filter (where i ->> 'grupo' = 'pontual'), 0),
    coalesce(sum(coalesce((i ->> 'referencia')::numeric, (i ->> 'valor')::numeric)) filter (where i ->> 'grupo' = 'pontual'), 0),
    coalesce(sum((i ->> 'valor')::numeric) filter (where i ->> 'grupo' = 'pontual' and i ->> 'natureza' = 'repasse'), 0)
  into new.mensal_tabela, new.mensal, new.mensal_referencia, new.pontual_tabela, new.pontual, new.pontual_referencia, new.pontual_repasse
  from jsonb_array_elements(new.itens) i
  where not coalesce((i ->> 'opcional')::boolean, false);

  -- Restrita aparece só para administradores: o responsável também precisa ser um.
  if new.restrita and new.responsavel_id is not null
     and (tg_op = 'INSERT' or (new.restrita, new.responsavel_id) is distinct from (old.restrita, old.responsavel_id))
     and not exists (select 1 from public.profiles p where p.id = new.responsavel_id and p.role = 'admin') then
    raise exception 'Uma proposta restrita só pode ficar com um administrador.' using errcode = '22023';
  end if;

  if new.mensal < 0 or new.pontual < 0 then
    raise exception 'O total da proposta não pode ser negativo.' using errcode = '22023';
  end if;

  new.texto_busca := public.texto_normalizado(concat_ws(' ', lpad(new.numero::text, 4, '0') || '/' || new.ano::text, new.numero::text,
    new.cliente_nome, new.cliente_cnpj, new.contato, new.cidade, new.segmento, new.kit_nome, new.motivo, new.regime,
    (select string_agg(concat_ws(' ', i ->> 'descricao'), ' ') from jsonb_array_elements(new.itens) i),
    (select string_agg(concat_ws(' ', c ->> 'codigo', c ->> 'descricao'), ' ') from jsonb_array_elements(new.cnaes) c)));
  return new;
end;
$$;

/** Valor em reais no padrão brasileiro (para os textos de histórico). */
create or replace function public.comercial_reais(p numeric)
returns text language sql immutable set search_path = ''
as $$
  select 'R$ ' || translate(to_char(coalesce(p, 0), 'FM999G999G999G990D00'), ',.', '.,');
$$;

/** Depois de gravar: histórico e agenda (validade e retorno). */
create or replace function public.comercial_proposta_depois()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome text := (select nome from public.profiles where id = (select auth.uid()));
  v_viva boolean := new.excluida_em is null and new.status in ('enviada', 'em_negociacao');
  v_link text := '/comercial/propostas/' || new.id::text;
  v_processos integer;
  v_tarefas integer;
begin
  if tg_op = 'INSERT' then
    insert into public.comercial_proposta_eventos (proposta_id, tipo, descricao, criado_por, criado_por_nome)
    values (new.id, 'criada', 'Proposta ' || new.codigo || ' criada.', new.criado_por, new.criado_por_nome);
  elsif new.versao > 0 and new.status in ('enviada', 'em_negociacao')
        and (new.mensal, new.pontual) is distinct from (old.mensal, old.pontual) then
    insert into public.comercial_proposta_eventos (proposta_id, tipo, descricao, criado_por, criado_por_nome, dados)
    values (new.id, 'alterada',
      concat_ws(' · ',
        case when new.mensal is distinct from old.mensal then 'Mensal de ' || public.comercial_reais(old.mensal) || ' para ' || public.comercial_reais(new.mensal) end,
        case when new.pontual is distinct from old.pontual then 'Pontual de ' || public.comercial_reais(old.pontual) || ' para ' || public.comercial_reais(new.pontual) end),
      (select auth.uid()), v_nome,
      jsonb_build_object('mensal_antes', old.mensal, 'mensal', new.mensal, 'pontual_antes', old.pontual, 'pontual', new.pontual));
  end if;

  if tg_op = 'UPDATE' and new.implantacao is distinct from old.implantacao and new.implantacao <> '{}'::jsonb then
    v_processos := jsonb_array_length(coalesce(new.implantacao -> 'processos', '[]'::jsonb)) - jsonb_array_length(coalesce(old.implantacao -> 'processos', '[]'::jsonb));
    v_tarefas := jsonb_array_length(coalesce(new.implantacao -> 'tarefas', '[]'::jsonb)) - jsonb_array_length(coalesce(old.implantacao -> 'tarefas', '[]'::jsonb));
    insert into public.comercial_proposta_eventos (proposta_id, tipo, descricao, criado_por, criado_por_nome, dados)
    values (new.id, 'implantacao', coalesce(nullif(concat_ws(' · ',
        case when new.implantacao ->> 'empresa_id' is distinct from old.implantacao ->> 'empresa_id' then
          case when coalesce((new.implantacao ->> 'empresa_nova')::boolean, false) then 'Empresa cadastrada na Legalização' else 'Empresa vinculada' end end,
        case when new.implantacao ? 'contabil' and not (old.implantacao ? 'contabil') then 'Empresa na Planilha Contábil' end,
        case when v_processos > 0 then v_processos || case when v_processos = 1 then ' processo aberto' else ' processos abertos' end end,
        case when new.implantacao ? 'integracao_id' and not (old.implantacao ? 'integracao_id') then 'Integração do cliente iniciada' end,
        case when v_tarefas > 0 then v_tarefas || case when v_tarefas = 1 then ' tarefa criada' else ' tarefas criadas' end end,
        case when new.implantacao ? 'honorario' and not (old.implantacao ? 'honorario') then 'Honorário gravado na Planilha ADM' end), ''), 'Implantação atualizada'),
      (select auth.uid()), v_nome, new.implantacao);
  end if;

  -- Proposta passada para outra pessoa: ela fica sabendo.
  if new.responsavel_id is not null and new.excluida_em is null
     and (tg_op = 'INSERT' or new.responsavel_id is distinct from old.responsavel_id) then
    perform public.notificar(new.responsavel_id, 'atribuicao', 'proposta_atribuida',
      'Proposta no seu nome: ' || new.cliente_nome,
      coalesce(v_nome, 'O portal') || ' passou a proposta ' || new.codigo || ' para você.',
      v_link, 'normal', (select auth.uid()), 'comercial_propostas', new.id::text, null,
      'comercial:proposta:' || new.id::text, '{}'::jsonb, true);
  end if;

  -- Validade na agenda enquanto a proposta espera resposta.
  perform public.agenda_publicar(
    p_modulo => 'comercial', p_tabela => 'comercial_propostas', p_id => new.id::text, p_chave => 'validade',
    p_titulo => 'Proposta ' || new.codigo || ' vence — ' || new.cliente_nome,
    p_data => case when v_viva then new.validade end,
    p_responsaveis => array[new.responsavel_id], p_status => 'pendente', p_link => v_link, p_permissao => 'tela.comercial',
    p_descricao => concat_ws(' · ', case when new.mensal > 0 and not new.restrita then public.comercial_reais(new.mensal) || '/mês' end,
                             case when new.pontual > 0 and not new.restrita then public.comercial_reais(new.pontual) || ' pontual' end, 'Contato: ' || new.contato),
    p_departamento => 'Matriz', p_categoria => 'Interna', p_empresa_id => new.empresa_id, p_empresa => new.cliente_nome,
    p_privado => new.restrita, p_avisar => false, p_status_na_origem => false);

  -- Retorno: com lead ele já está na agenda como ação da Prospecção.
  perform public.agenda_publicar(
    p_modulo => 'comercial', p_tabela => 'comercial_propostas', p_id => new.id::text, p_chave => 'retorno',
    p_titulo => 'Retorno da proposta ' || new.codigo || ' — ' || new.cliente_nome,
    p_data => case when new.excluida_em is null and new.atividade_id is null and (v_viva or new.retorno_feito) then new.retorno_em end,
    p_hora => new.retorno_hora, p_responsaveis => array[new.responsavel_id],
    p_status => case when new.retorno_feito then 'concluido' else 'pendente' end, p_link => v_link, p_permissao => 'tela.comercial',
    p_descricao => concat_ws(' · ', 'Contato: ' || new.contato, coalesce(new.whatsapp, new.telefone), new.email),
    p_departamento => 'Matriz', p_categoria => 'Interna', p_empresa_id => new.empresa_id, p_empresa => new.cliente_nome,
    p_privado => new.restrita);
  return null;
end;
$$;

/** Concluir ou remarcar o retorno na Prospecção reflete na proposta. */
create or replace function public.comercial_sinc_retorno()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.concluida, new.data, new.hora) is distinct from (old.concluida, old.data, old.hora)
     and coalesce(current_setting('portal.comercial', true), '') <> '1' then
    begin
      perform set_config('portal.comercial', '1', true);
      update public.comercial_propostas
         set retorno_feito = new.concluida, retorno_em = new.data, retorno_hora = new.hora
       where atividade_id = new.id and status in ('enviada', 'em_negociacao');
      perform set_config('portal.comercial', '', true);
    exception when others then
      -- A Prospecção nunca pode parar por causa do Comercial.
      perform set_config('portal.comercial', '', true);
      raise warning 'comercial_sinc_retorno: %', sqlerrm;
    end;
  end if;
  return null;
end;
$$;

/** O que é feito no Comercial para um lead aparece no histórico dele na Prospecção. */
create or replace function public.comercial_historico_do_lead()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_linha jsonb := to_jsonb(new);
  v_texto text;
begin
  if new.lead_id is null then return null; end if;
  if tg_table_name = 'comercial_diagnosticos' then
    if v_linha ->> 'status' = 'concluido' and (tg_op = 'INSERT' or to_jsonb(old) ->> 'status' <> 'concluido') then
      v_texto := 'Diagnóstico de maturidade concluído: ' || round((v_linha ->> 'percentual')::numeric) || '%'
                 || coalesce(' — ' || (v_linha ->> 'nivel'), '') || '.';
    end if;
  elsif tg_op = 'INSERT' then
    v_texto := case tg_table_name when 'comercial_simulacoes' then 'Simulação tributária salva: ' else 'Planejamento tributário criado: ' end
               || (v_linha ->> 'titulo') || '.';
  end if;
  if v_texto is not null then
    begin
      insert into public.prospeccao_atividades (lead_id, tipo, descricao, data, concluida, responsavel_id)
      values (new.lead_id, 'nota', v_texto, public.hoje_brasil(), true, (select auth.uid()));
    exception when others then
      raise warning 'comercial_historico_do_lead: %', sqlerrm;
    end;
  end if;
  return null;
end;
$$;

/** Lixeira e restauração na auditoria (sem copiar o conteúdo inteiro). */
create or replace function public.comercial_auditar_lixeira()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nome_doc text := coalesce(to_jsonb(new) ->> 'codigo', to_jsonb(new) ->> 'titulo', to_jsonb(new) ->> 'cliente_nome');
begin
  if new.excluida_em is distinct from old.excluida_em then
    insert into public.audit_logs (usuario_id, usuario_email, usuario_nome, acao, tabela, registro_id,
                                   dados_anteriores, dados_novos, campos_alterados, contexto)
    select v_uid, p.email, p.nome, 'UPDATE'::public.audit_acao, tg_table_name, new.id::text,
           jsonb_build_object('titulo', v_nome_doc, 'excluida_em', old.excluida_em),
           jsonb_build_object('titulo', v_nome_doc, 'excluida_em', new.excluida_em),
           array['excluida_em'],
           jsonb_build_object('origem', 'trigger', 'evento', case when new.excluida_em is null then 'restaurar' else 'lixeira' end)
    from (select 1) x left join public.profiles p on p.id = v_uid;
  end if;
  return null;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['comercial_carimbo', 'comercial_catalogo_carimbo', 'comercial_diagnostico_calculo', 'comercial_documento_texto',
                           'comercial_proposta_calculo', 'comercial_proposta_depois', 'comercial_sinc_retorno', 'comercial_auditar_lixeira',
                           'comercial_historico_do_lead'] loop
    execute format('revoke all on function public.%I() from public, anon, authenticated', f);
  end loop;
end $$;
revoke all on function public.comercial_diagnostico_resumo(jsonb, jsonb) from public, anon;
grant execute on function public.comercial_diagnostico_resumo(jsonb, jsonb) to authenticated;
revoke all on function public.comercial_reais(numeric) from public, anon;
grant execute on function public.comercial_reais(numeric) to authenticated;

-- Os gatilhos BEFORE disparam em ordem alfabética: a (autoria) antes de b (cálculo).
create or replace trigger trg_comercial_a_carimbo before insert or update on public.comercial_propostas
  for each row execute function public.comercial_carimbo();
create or replace trigger trg_comercial_b_calculo before insert or update on public.comercial_propostas
  for each row execute function public.comercial_proposta_calculo();
create or replace trigger trg_comercial_proposta_depois after insert or update on public.comercial_propostas
  for each row execute function public.comercial_proposta_depois();
create or replace trigger trg_audit_comercial_propostas after insert or update or delete on public.comercial_propostas
  for each row execute function public.registrar_auditoria();

create or replace trigger trg_comercial_a_carimbo before insert or update on public.comercial_diagnosticos
  for each row execute function public.comercial_carimbo();
create or replace trigger trg_comercial_b_calculo before insert or update on public.comercial_diagnosticos
  for each row execute function public.comercial_diagnostico_calculo();
create or replace trigger trg_audit_comercial_diagnosticos after insert or delete on public.comercial_diagnosticos
  for each row execute function public.registrar_auditoria();
create or replace trigger trg_comercial_lixeira after update on public.comercial_diagnosticos
  for each row execute function public.comercial_auditar_lixeira();

create or replace trigger trg_comercial_a_carimbo before insert or update on public.comercial_simulacoes
  for each row execute function public.comercial_carimbo();
create or replace trigger trg_comercial_b_calculo before insert or update on public.comercial_simulacoes
  for each row execute function public.comercial_documento_texto();
create or replace trigger trg_audit_comercial_simulacoes after insert or delete on public.comercial_simulacoes
  for each row execute function public.registrar_auditoria();
create or replace trigger trg_comercial_lixeira after update on public.comercial_simulacoes
  for each row execute function public.comercial_auditar_lixeira();

create or replace trigger trg_comercial_a_carimbo before insert or update on public.comercial_planejamentos
  for each row execute function public.comercial_carimbo();
create or replace trigger trg_comercial_b_calculo before insert or update on public.comercial_planejamentos
  for each row execute function public.comercial_documento_texto();
create or replace trigger trg_audit_comercial_planejamentos after insert or delete on public.comercial_planejamentos
  for each row execute function public.registrar_auditoria();
create or replace trigger trg_comercial_lixeira after update on public.comercial_planejamentos
  for each row execute function public.comercial_auditar_lixeira();

do $$
declare t text;
begin
  foreach t in array array['comercial_servicos', 'comercial_precos', 'comercial_kits', 'comercial_textos',
                           'comercial_cnae_pacotes', 'comercial_diagnostico_modelos', 'comercial_metas'] loop
    execute format('create or replace trigger trg_comercial_catalogo before insert or update on public.%I for each row execute function public.comercial_catalogo_carimbo()', t);
    -- Toda mudança de preço, kit ou texto fica na auditoria.
    execute format('create or replace trigger trg_audit_%s after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t, t);
  end loop;
end $$;

create or replace trigger trg_comercial_lead after insert or update on public.comercial_diagnosticos
  for each row execute function public.comercial_historico_do_lead();
create or replace trigger trg_comercial_lead after insert on public.comercial_simulacoes
  for each row execute function public.comercial_historico_do_lead();
create or replace trigger trg_comercial_lead after insert on public.comercial_planejamentos
  for each row execute function public.comercial_historico_do_lead();

create or replace trigger trg_comercial_sinc_retorno after update on public.prospeccao_atividades
  for each row execute function public.comercial_sinc_retorno();
