# PortalMPC

Sistema interno de gestão da **Meta Plano Contábil**: autenticação, controle de acesso
modular por permissão, base de dados no Supabase e as telas do dia a dia do escritório —
a **Legalização** (base de clientes estilo Excel e Controle Legalização), o **Calendário de
Obrigações** e a **Integração de Clientes** (trazidos do antigo Portal Meta Plano, do Apps
Script), o **Fórum da Meta** e uma **central de notificações** que junta tudo.

O administrador cria os usuários pela própria interface, define o time de cada um, marca
em checkbox quais telas ele abre e o que pode alterar, e distribui responsabilidades
recorrentes com prazo e aviso ("fulano atualiza a coluna Alvará todo mês").

O time de Legalização trabalha em duas planilhas ligadas entre si: a **base de clientes** e o
**Controle Legalização** (antigo Controle Geral), que acompanha cada processo aberto num órgão
com protocolo, prazo e responsável — e avisa na base quando uma empresa tem processo em
andamento.

Desde a evolução de novembro/2026 o portal também tem: **agenda central** (o calendário
recebe tudo que tem data — tarefas, prazos da legalização, integrações, ações de prospecção),
**Tarefas e lembretes** em Kanban, **Mensagens** internas em tempo real, **Prospecção** (CRM),
**Aprendizagem e procedimentos** (base de conhecimento) e **Ferramentas** (calculadoras com
tabelas oficiais e vigência). A carteira de empresas ganhou **ativas/inativas** e **histórico de
movimentações** permanente.

Módulos prontos: Legalização e Contábil. A arquitetura já está preparada para Fiscal e Departamento Pessoal.

---

## Sumário

- [Como executar](#como-executar)
- [Stack](#stack)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Banco de dados](#banco-de-dados)
- [Segurança e permissões](#segurança-e-permissões)
- [Planilha estilo Excel](#planilha-estilo-excel-legalização-e-adm)
- [Controle Legalização](#controle-legalização-a-aba-controle_geral-no-portal)
- [Calendário de Obrigações](#calendário-de-obrigações)
- [Integração de Clientes](#integração-de-clientes)
- [Fórum da Meta](#fórum-da-meta)
- [Notificações](#notificações)
- [Atribuições](#atribuições-quem-faz-o-quê-e-até-quando)
- [Módulos novos (nov/2026)](#módulos-novos-nov2026)
- [Módulo Comercial (dez/2026)](#módulo-comercial-dez2026)
- [Monitoramento (só administrador)](#monitoramento-só-administrador)
- [Novidades de dezembro/2026](#novidades-de-dezembro2026)
- [Testes](#testes)
- [Importação das planilhas](#importação-das-planilhas)
- [Usuários e acessos](#usuários-e-acessos)
- [Importar do app antigo (Portal Meta Plano)](#importar-do-app-antigo-portal-meta-plano)
- [Documentação complementar](#documentação-complementar)

---

## Como executar

### 1. Pré-requisitos

- Node.js 20 ou superior
- Um projeto Supabase — hoje o projeto **`MetaPlano`** (`moozepskoneteaszhfkz`, organização
  MetaPlanoPortal, região São Paulo)

### 2. Instalar dependências

```bash
npm install
```

### 3. Configurar variáveis de ambiente

```bash
cp .env.example .env.local
```

Preencha `.env.local`:

| Variável | Onde encontrar | Vai para o navegador? |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | sim |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API (`anon` / publishable) | sim |
| `NEXT_PUBLIC_SITE_URL` | URL do portal (ex.: `http://localhost:3000`) | sim |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API (`service_role`) | **nunca** |

> A `service_role` é usada pelos scripts de linha de comando (`scripts/`) e pela rota
> `POST /api/admin/usuarios`, que roda **no servidor** — criar conta no Supabase Auth
> exige essa chave. Ela nunca é importada por nenhum componente de cliente e não aparece
> no bundle do navegador.

### 4. Migrations

As migrations `0001` a `0023` **já estão aplicadas** no projeto `MetaPlano`, recriado do zero
em outubro/2026 a partir deste repositório. Nada a fazer para rodar contra este banco.

Para um banco novo, ou para conferir o que existe:

```bash
npm run migrations:juntar -- 0001   # gera supabase/APLICAR_NO_SQL_EDITOR.sql com tudo
```

Abra **Supabase → SQL Editor**, cole o arquivo e execute. (Pelo SQL Editor tudo roda direto.
Já pelo conector do Supabase no Claude, comandos `DROP` pedem confirmação do usuário antes de
executar; num banco vazio os `drop ... if exists` não fazem nada e podem ser omitidos.) O script é idempotente
(`create or replace`, `if not exists`, `drop policy if exists`), então rodar duas vezes não
quebra nada. A migration `0010` semeia as permissões dos usuários já existentes espelhando o
que eles podiam fazer antes — ninguém ganha nem perde acesso na virada.

### 5. Rodar

```bash
npm run dev      # desenvolvimento em http://localhost:3000
npm run build    # build de produção
npm run start    # servir o build
npm run typecheck
```

---

## Stack

| Camada | Escolha | Motivo |
| --- | --- | --- |
| Framework | **Next.js 15** (App Router) | Server Components leem o Supabase já sob a sessão do usuário |
| Linguagem | **TypeScript** estrito | Contratos claros entre ETL, banco e interface |
| Estilo | **Tailwind CSS 4** | Tokens de design em `globals.css`, sem CSS espalhado |
| Banco / Auth | **Supabase** (PostgreSQL + Auth + RLS) | Permissão aplicada no banco, não só na tela |
| Excel | **ExcelJS** | Leitura no ETL e geração da exportação no servidor |
| Importar planilhas | **SheetJS** (`xlsx`, do CDN oficial) | Lê xlsx/xls/ods/csv **no navegador**: o arquivo não sai da máquina |
| Tempo real | **Supabase Realtime** | Sino, fórum, calendário e integração atualizam sem recarregar |
| Ícones | **lucide-react** | Conjunto consistente |
| Marca | SVG em `public/` | Trocar a logo não exige mexer em código |

---

## Estrutura do projeto

```
src/
├── app/
│   ├── (portal)/                 # área autenticada (menu lateral + guarda de rota)
│   │   ├── layout.tsx            # exige sessão + perfil ativo
│   │   ├── dashboard/            # painel do administrador
│   │   ├── inicio/               # painel dos demais perfis
│   │   ├── legalizacao/          # Planilha Legalização (campos gerais)
│   │   ├── administrativo/       # Planilha ADM (inclui bloco confidencial)
│   │   ├── controle-legalizacao/ # processos nos órgãos (antigo Controle Geral), com painéis
│   │   ├── controle-geral/       # só redireciona para /controle-legalizacao (links antigos)
│   │   ├── calendario/           # Calendário de Obrigações (relatório PDF/Excel)
│   │   ├── integracao-clientes/  # lista e roteiro de cada departamento
│   │   ├── forum/                # Fórum da Meta: feed, conversa, perfis, equipe
│   │   ├── notificacoes/         # central de notificações
│   │   ├── usuarios/             # usuários, permissões e importador do app antigo
│   │   ├── atribuicoes/          # quem cuida do quê, com que frequência e até quando
│   │   ├── auditoria/            # trilha de alterações
│   │   ├── referencias/          # "Consultas por cidade": todos os municípios do Brasil
│   │   ├── perfil/
│   │   ├── configuracoes/
│   │   ├── contabil/                 # módulo Contábil (painel, planilha, fechamento, obrigações, ficha 360, acessos)
│   │   ├── comercial/                # módulo Comercial (painel, propostas, simulador, planejamento, diagnóstico, CNAEs, carteira, tabelas)
│   │   └── fiscal|departamento-pessoal/   # módulos futuros
│   ├── api/admin/usuarios/       # criação de conta e reset de senha (service_role)
│   ├── api/exportar-processos/   # .xlsx no mesmo layout do CONTROLE_GERAL
│   ├── api/exportar/             # exportação Excel com permissão no servidor
│   ├── login/ recuperar-senha/ redefinir-senha/ auth/callback/
│   └── sem-acesso/
├── components/
│   ├── ui/                       # design system (botão, campo, selo, modal, avisos)
│   ├── layout/                   # menu lateral, barra superior, busca (Ctrl+K), sino
│   ├── atribuicoes/              # bloco "minhas responsabilidades" da tela de início
│   ├── processos/                # autocomplete de empresa e painéis do Controle Legalização
│   ├── planilha/                 # tabela estilo Excel, filtros por coluna, importação, colunas
│   ├── forum/                    # post, compositor, lista, perfil, seguir
│   ├── integracao/               # selos de situação por departamento
│   └── comercial/                # abas, seletor de cliente, itens, CNAE, gráficos e prévia
├── lib/
│   ├── supabase/                 # clientes de navegador e servidor
│   ├── permissoes.ts             # ponto único de decisão de permissão no frontend
│   ├── atribuicoes.ts            # cálculo de prazo e mapa coluna → responsável
│   ├── processos.ts              # colunas, filtros e regra de prazo do Controle Geral
│   ├── colunas.ts                # catálogo de colunas (dirige tabela, form e export)
│   ├── empresas.ts               # acesso a dados da base de Legalização
│   ├── normalizacao.ts           # normalizadores compartilhados com o ETL
│   ├── mascaras.ts               # máscaras de CNPJ, telefone e data
│   ├── planilha/                 # fórmulas, filtros, importação e leitura de parâmetros
│   ├── calendario.ts             # dias úteis, feriados, Páscoa, ocorrências do mês
│   ├── integracao.ts             # roteiros por departamento (copiados do app antigo)
│   ├── portal-antigo.ts          # leitura da exportação do Portal Meta Plano
│   ├── comercial/                # contas e textos do Comercial (funções puras, testadas)
│   ├── notificacoes.ts / forum.ts / impressao.ts
├── types/banco.ts                # tipos espelhando o schema
└── middleware.ts                 # renova sessão e barra rotas sem autenticação

scripts/
├── import-planilhas.ts           # ETL de mesclagem (reproduzível)
├── import-referencias.ts         # abas auxiliares → tabelas de referência
├── import-comercial.ts           # planilhas do Comercial → supabase/seed/comercial (fora do Git)
├── gerar-cnae.ts                 # lista oficial de CNAEs do IBGE → public/dados/cnae.json
├── juntar-migrations.ts          # junta migrations para colar no SQL Editor
└── seed-usuarios.ts              # criação de usuários

supabase/
├── migrations/                   # 0001 … 0044 (todas aplicadas)
├── APLICAR_NO_SQL_EDITOR.sql     # gerado por `npm run migrations:juntar`
└── functions/importar-legalizacao/   # Edge Function usada na carga inicial
```

**Princípios adotados**

- Nenhum componente concentra a aplicação: interface, dados e permissão são camadas distintas.
- Toda decisão de permissão no frontend passa por `lib/permissoes.ts`.
- O catálogo `lib/colunas.ts` é a fonte única: acrescentar uma coluna ali a faz aparecer
  na tabela, no formulário, nos filtros e na exportação de uma vez.
- Chaves administrativas não existem no bundle do navegador.

---

## Banco de dados

| Tabela | Papel |
| --- | --- |
| `profiles` | Perfil de aplicação ligado ao Supabase Auth (nome, e-mail, time, função, ativo) |
| `permissoes_catalogo` | Catálogo do que pode ser concedido — alimenta os checkboxes |
| `usuario_permissoes` | O que cada usuário recebeu |
| `usuario_colunas` | Quais colunas cada usuário pode editar (vazio = todas) |
| `atribuicoes` | Responsabilidades recorrentes: quem cuida do quê, com que frequência |
| `atribuicao_execucoes` | Histórico de ciclos concluídos |
| `legalizacao_empresas` | Base geral consolidada — 373 empresas |
| `legalizacao_processos` | **Controle Geral**: processos em andamento nos órgãos |
| `legalizacao_dados_administrativos` | **Confidencial**: honorários, vencimento, condições contratuais |
| `audit_logs` | Trilha de criação, edição, exclusão, importação e exportação |
| `import_logs` | Uma linha por execução do ETL, com o relatório completo |
| `import_divergencias` | Conflitos entre as duas planilhas, para conferência |
| `legalizacao_cidades_links` | Portais das prefeituras por cidade (aba "Caminhos") |
| `legalizacao_documentos_necessarios` | Checklist de documentos (aba "Docs Necessários") |
| `legalizacao_opcoes` | Listas de valores dos selects (aba "Base") |
| `legalizacao_checklist_referencia` | Modelos de parecer (abas "Status" e "Conferência") |
| `planilha_colunas` | Colunas criadas pela equipe (texto, número, data, lista, fórmula) nas planilhas |
| `usuario_preferencias` | Ajustes pessoais de tela: colunas visíveis, ordem, larguras, filtros |
| `comercial_servicos` / `_precos` / `_kits` / `_textos` / `_cnae_pacotes` / `_diagnostico_modelos` / `_metas` | Tabelas do Comercial, editadas pela tela |
| `comercial_propostas` / `comercial_proposta_eventos` | Propostas e o histórico de cada uma (o histórico só o banco grava) |
| `comercial_simulacoes` / `_planejamentos` / `_diagnosticos` | Estudos do cliente, ligados ao lead e à empresa |
| `notificacoes` / `notificacao_preferencias` | Caixa de cada usuário (escrita só pelo banco) e o que cada um quer receber |
| `forum_posts`, `forum_curtidas`, `forum_salvos`, `forum_votos`, `forum_seguidores` | Fórum da Meta |
| `calendario_regras` / `calendario_eventos` / `calendario_conclusoes` | Obrigações fixas (com `fonte` e-Conet ou equipe), a **agenda central** (eventos manuais e os publicados pelos módulos) e o que foi concluído |
| `calendario_catalogo_econet` | Catálogo das 39 obrigações do calendário anual e-Conet, para sincronizar sem duplicar |
| `opcoes_grupos` (+ `legalizacao_opcoes`) | Todas as listas de seleção do portal, com opções padrão protegidas e "+ Adicionar outro" |
| `empresa_movimentacoes` / `empresa_documentos` | Histórico permanente da empresa (só inserção) e os documentos anexados |
| `tarefas`, `tarefa_comentarios`, `tarefa_anexos`, `tarefa_historico` | Quadro Kanban de tarefas e lembretes |
| `prospeccao_etapas`, `prospeccao_leads`, `prospeccao_atividades` | Funil comercial, leads e histórico de contatos |
| `chat_conversas`, `chat_participantes`, `chat_mensagens` | Mensagens internas (diretas e grupos) |
| `conhecimento_categorias`, `conhecimento_artigos`, `conhecimento_versoes`, `conhecimento_favoritos`, `conhecimento_avaliacoes`, `conhecimento_progresso` | Base de conhecimento, versões, favoritos, avaliação e checklist de cada pessoa |
| `ferramentas_tabelas` / `ferramentas_calculos` | Tabelas legais com fonte e vigência, e a memória de cálculos de cada usuário |
| `integracoes` / `integracao_departamentos` | Ficha do cliente novo e o roteiro de cada departamento |
| `brasil_estados` / `brasil_municipios` / `referencias_links` | Os 5.570 municípios e os links de consulta |

### Relacionamentos

```
auth.users 1─1 profiles
profiles   1─N legalizacao_empresas          (created_by, updated_by, responsavel_id)
legalizacao_empresas 1─1 legalizacao_dados_administrativos   (ON DELETE CASCADE)
legalizacao_empresas 1─N import_divergencias
import_logs          1─N import_divergencias
```

A separação em duas tabelas é o coração da proteção: os campos confidenciais **não estão**
na mesma tabela dos campos gerais, então nenhuma consulta de um usuário comum consegue
alcançá-los — nem por engano, nem de propósito.

---

## Segurança e permissões

RLS habilitada em **todas** as tabelas sensíveis; `legalizacao_dados_administrativos` usa
`FORCE ROW LEVEL SECURITY`.

O acesso **não** vem mais da função (`role`): vem das permissões que o administrador
marca por usuário. `admin` continua tendo tudo, sempre.

| Grupo | Chaves |
| --- | --- |
| Telas | `tela.inicio`, `tela.legalizacao`, `tela.processos`, `tela.referencias`, `tela.atribuicoes`, `tela.dashboard`, `tela.forum`, `tela.calendario`, `tela.integracao`, `tela.fiscal`, `tela.contabil`, `tela.dp` |
| Telas **exclusivas de admin** | `tela.administrativo`, `tela.auditoria`, `tela.configuracoes` |
| Dados | `dados.legalizacao.criar`, `.editar`, `.excluir`, `.exportar`, `.importar`, `dados.planilha.colunas`, `dados.referencias.editar` |
| Dados (Controle Legalização) | `dados.processos.criar`, `.editar`, `.excluir`, `dados.opcoes.gerenciar` |
| Dados (Calendário e Integração) | `dados.calendario.gerenciar` (responsável do departamento), `dados.calendario.todos` (acesso geral), `dados.integracao.excluir` |
| Dados (Fórum) | `dados.forum.moderar` |
| Dados **exclusivos de admin** | `dados.administrativo.editar`, `dados.administrativo.exportar`, `dados.administrativo.importar` |

A tela **Notificações** e o **Início** abrem para qualquer usuário ativo: cada um só vê o que é dele.
`tela.importacoes` foi desativada junto com a tela (o relatório da carga continua em `docs/`).
| Administração | `admin.usuarios.gerenciar`, `admin.usuarios.permissoes`, `admin.atribuicoes.gerenciar` |

As chaves marcadas como **exclusivas de admin** não podem ser concedidas a mais ninguém
— e isso é garantido em quatro lugares independentes:

1. O checkbox nem aparece na tela de criação para quem não é admin.
2. `pode()` (`src/lib/permissoes.ts`) recusa a chave mesmo que ela apareça na lista do
   usuário, então um dado corrompido não libera a tela.
3. A rota `POST /api/admin/usuarios` filtra as chaves antes de gravar.
4. O gatilho `proteger_permissoes_de_admin` no PostgreSQL levanta `42501` no `INSERT`.
   Rebaixar alguém de admin apaga automaticamente essas permissões
   (`limpar_permissoes_ao_rebaixar`).

Camadas de proteção, da mais externa para a mais interna:

1. **`middleware.ts`** — sem sessão, nenhuma rota do portal abre.
2. **Layout e páginas** — cada página confere a permissão exigida antes de renderizar
   (`ROTAS_PROTEGIDAS` em `src/lib/permissoes.ts` é a fonte única, compartilhada com o menu).
3. **Rota de exportação** — decide as colunas permitidas no servidor, ignorando o pedido do cliente.
4. **RLS no PostgreSQL** — a barreira que vale. Acesso direto pela URL, pelo PostgREST
   ou por SQL devolve zero linhas confidenciais para quem não é admin.
5. **Gatilho de coluna** — `aplicar_colunas_permitidas` recusa alterações fora das colunas
   atribuídas ao usuário, já que RLS não distingue coluna.

Ver [`docs/SEGURANCA.md`](docs/SEGURANCA.md) para as evidências dos testes executados.

### Planilha estilo Excel (Legalização e ADM)

As duas planilhas funcionam como no Excel, com tudo carregado de uma vez (filtrar e ordenar
é instantâneo):

- **Filtro por coluna** na setinha de cada cabeçalho: ordenar A→Z/Z→A, condição (contém,
  começa com, maior que, entre datas, vazias…) e a lista de valores com caixinhas e busca.
  O botão **Filtros** continua para montar regras combinadas.
- **Ordenar** em vários níveis; paginação e "Mostrar" também **no topo**, com uma barra de
  rolagem horizontal em cima, sincronizada com a de baixo.
- **Importar** lê qualquer planilha (xlsx, xls, ods, csv — no navegador), acha a linha do
  cabeçalho, sugere o destino de cada coluna e pergunta o que fazer com empresa repetida:
  substituir, completar só o vazio, pular ou adicionar mesmo assim.
- **Colunas**: mostrar/esconder/reordenar (pessoal) e criar colunas da equipe — texto,
  número, data, lista, sim/não ou **fórmula** (`=SE([Status]="ATIVO";"ok";"rever")`,
  `SOMA`, `DIAS`, `HOJE`, `CONCATENAR`… em português, com `;`). Fórmula nunca usa `eval`.
- Selo de **processos em aberto** ao lado da razão social, que abre o Controle Legalização
  já filtrado; no painel da empresa, atalhos para Processos, Integração e Calendário.
- Links do Dashboard abrem a planilha filtrada (`?f.cidade=Jundiaí`, `?f.tributacao=MEI`).

### Controle Legalização (a aba CONTROLE_GERAL, no portal)

Segunda planilha da Legalização: o acompanhamento de cada processo aberto num órgão —
abertura, alvará, vigilância, baixa — com protocolo, prazo e responsável. As 13 colunas, a
ordem e as listas vieram do arquivo original.

**Ligada à base de clientes.** Ao lançar um processo, digitar o nome, o CNPJ ou o código do
cliente abre o autocomplete; escolher preenche razão social e CNPJ e cria o vínculo. Se
alguém digitar só o CNPJ, o gatilho acha a empresa sozinho e corrige o nome pelo cadastro —
assim a mesma empresa não aparece escrita de dez formas diferentes.

**Avisa a planilha principal.** A base geral ganhou a coluna *Processos*: um selo com quantos
processos aquela empresa tem em aberto, vermelho se algum venceu, âmbar se vence em até três
dias. Clicar abre o Controle Geral já filtrado; do processo, a seta volta para o cadastro. No
menu lateral, o número de atrasados aparece em vermelho ao lado do item.

**Alerta de prazo automático.** As duas regras de formatação condicional do Excel viraram
`processo_situacao()`: vencido e não encerrado destaca a linha em vermelho; vencendo em até
três dias, em âmbar. Nada disso é digitado.

**Toda lista aceita valor de fora.** Status, tipo de serviço, órgão, próxima ação e indicador
têm listas — as originais, mais opções que faltavam (Habite-se não estava lá; CETESB, CRM,
AMLURB e Sefaz também não). Em qualquer uma dá para digitar um valor novo: ele vale para
aquele registro, e quem tem `dados.opcoes.gerenciar` pode guardá-lo na lista do time pelo
próprio menu.

**Painéis embutidos.** As abas DASHBOARD, DASHBOARD_ORGAO e DASHBOARD_EXECUTIVO viraram um
painel só, com números clicáveis que filtram a tabela — e um por responsável, que o arquivo
não tinha. Escolher o tipo de serviço sugere o órgão e um prazo típico, sem sobrescrever o
que já estiver preenchido.

**Exportação fiel.** O botão Exportar gera um .xlsx com a aba CONTROLE_GERAL nas mesmas
colunas, com o mesmo vermelho e o mesmo âmbar, mais as abas de painel — para quem precisar
mandar o arquivo para fora do portal.

Desde a nova versão: status, próxima ação, tipo, órgão, prazo e responsável mudam **direto na
linha**; toda lista tem "Outro…" no fim; o gráfico de vencimentos filtra o mês ao clicar; e
dá para criar **campos adicionais** da equipe além dos fixos.

### Calendário de Obrigações

O "Portal Meta Plano" (Apps Script) agora mora no portal, com o visual do portal e a mesma
lógica: obrigações fixas com vencimento calculado (n-ésimo dia útil, último dia útil, dia fixo
que antecipa ou prorroga, sábado útil da CLT, feriados nacionais, Páscoa e feriados
cadastrados), compromissos, demandas com prazo inicial e final, reuniões gerais e de
integração. Cada um conclui com um clique; a **Visão geral** mostra andamento por
departamento e por pessoa e os atrasados. **Relatório** em PDF (pela impressão do
navegador) ou Excel. Os links `?d=fiscal` do app antigo continuam valendo.

| Quem | Vê | Edita |
| --- | --- | --- |
| `tela.calendario` | o próprio departamento e o que foi marcado "também aparece para" | conclui itens |
| + `dados.calendario.gerenciar` | idem | cria e altera obrigações e compromissos do próprio departamento |
| + `dados.calendario.todos` | todos os departamentos | todos os departamentos |

O departamento vem do **time** da pessoa (Qualidade é um time novo). As datas são calculadas
igual no navegador e no banco (`calendario_ocorrencias()`), que alimenta o Início e o sino.

### Integração de Clientes

Roteiro da reunião de integração do cliente novo, copiado sem alteração do app antigo: a
Qualidade abre (a partir da **Reunião de Integração** do calendário ou pelo botão), e cada
departamento preenche o seu roteiro — itens obrigatórios ★, respostas, orientações,
anotações, prazos combinados e checklist de documentos (que muda entre abertura e
transferência). Salva sozinho; a ficha do cliente é comum e mesclada campo a campo, para
dois departamentos não se sobrescreverem. **Finalizar** trava o roteiro (só o responsável do
departamento reabre) e libera o **relatório em PDF** daquele departamento. Quem abriu a
integração é notificado a cada departamento que finaliza.

### Fórum da Meta

Uma rede interna no estilo Twitter: posts com até 4 fotos e enquete, curtir, responder,
citar, salvar, fixar (moderação), `#tags` e `@menções`. Perfil com foto, capa e bio; o
**sininho** no perfil avisa de cada post daquela pessoa. Busca por texto, pessoa ou tag, e
"Me surpreenda". Fotos ficam no Storage privado, servidas por URL assinada.

### Notificações

Sino no topo de toda tela, em tempo real, e a central **Notificações** com filtros, ações em
lote e preferências. Avisa de: prazos vencendo ou vencidos (calendário, processos,
atribuições), qualquer coisa colocada no seu nome, menções e posts de quem você segue no
fórum, roteiros de integração finalizados. Dá para **concluir a tarefa de origem** pelo
próprio aviso. As notificações são escritas só pelo banco — ninguém forja um aviso para
outra pessoa.

### Atribuições (quem faz o quê, e até quando)

Uma atribuição diz: *"fulano@metaplano.com, do time de Legalização, mantém a coluna
Alvará de todos os clientes atualizada todo mês"*. Ela guarda responsável, colunas,
periodicidade (semanal a anual, ou avulsa), próximo prazo e com quantos dias de
antecedência avisar.

- O responsável vê tudo em **Início**, com selo verde/âmbar/vermelho conforme o prazo.
- Ao concluir um ciclo, `concluir_atribuicao()` registra a competência e **adianta o prazo
  sozinho** conforme a periodicidade. Atribuição avulsa se encerra ao ser concluída.
- Quem cuida de cada coluna aparece no cabeçalho da planilha (ícone de pessoa) para
  **qualquer** usuário — saber a quem recorrer não depende de permissão.
- Criar, editar e apagar atribuições exige `admin.atribuicoes.gerenciar`.

---

## Módulos novos (nov/2026)

### Agenda central (calendário)

`calendario_eventos` é a **única** tabela de eventos. Compromissos criados no calendário têm
`modulo = 'calendario'`; os demais módulos **publicam** nela por gatilho, sempre pela mesma
função (`agenda_publicar`), com origem (`origem_tabela`, `origem_id`), link de volta,
responsáveis e situação. Um índice único pela origem impede duplicados: mudar a data na origem
atualiza o mesmo evento; cancelar ou excluir reflete no calendário.

| Origem | O que entra na agenda |
| --- | --- |
| Tarefas e lembretes | toda tarefa com prazo, para os responsáveis |
| Controle Legalização | o prazo de cada processo |
| Planilha Legalização | validades de AVCB/CLCB, Vigilância Sanitária e RT |
| Integração de Clientes | a reunião e os roteiros dos departamentos |
| Prospecção | cada ação agendada (ligação, reunião, proposta…) |
| Atribuições | o próximo vencimento de cada atribuição |

Visões de **dia, semana e mês**, lista e visão geral; filtros por departamento, pessoa, esfera,
tipo (módulo), situação e origem; "Abrir em…" leva ao registro de origem; concluir uma tarefa
ou ação pelo calendário conclui na origem (`agenda_concluir`).

**e-Conet.** No app antigo, a "integração e-Conet" não era uma API: era a tabela de obrigações
fixas, conferida contra o calendário anual do e-Conet. Aqui ela ficou explícita: cada obrigação
legal tem `fonte = 'econet'` (e `conferido_em`, quando conferida), aparece com o selo
**e-Conet** e pode ser filtrada. **Sincronizar e-Conet** (aba Obrigações fixas, quem vê todos
os departamentos) inclui o que faltar a partir do catálogo, sem duplicar. Os vencimentos são
calculados pelo portal (dia útil, feriados); não há consulta automática ao site do e-Conet —
ele não oferece API pública.

### Tarefas e lembretes (`/tarefas`)

Quadro com as colunas A fazer, Em andamento, Em revisão, Concluído e Cancelado; arrastar e
soltar; vários responsáveis, prioridade, prazo com hora, categoria, subtarefas, comentários,
anexos e histórico. Tarefa privada só aparece para quem criou e para os responsáveis.

### Mensagens (`/chat`)

Conversas individuais e em grupo (inclusive o grupo do departamento), em tempo real, com
imagens e arquivos, não lidas, busca em mensagens e nomes de arquivo, edição e exclusão da
própria mensagem. O histórico fica no banco; só os participantes leem a conversa e abrem os
arquivos.

### Prospecção (`/prospeccao`)

Funil Kanban com etapas configuráveis pelo administrador, ficha do lead, histórico de
contatos, propostas, próxima ação (que entra no calendário), motivo de perda e painel de
indicadores calculado sobre os registros reais (`prospeccao_indicadores`).

### Aprendizagem e procedimentos (`/conhecimento`)

Tutoriais em blocos (texto, destaque, imagem, vídeo, link), procedimentos com checklist
pessoal, arquivos, categorias e subcategorias, busca sem acento, favoritos, "foi útil?" e
histórico de versões com restauração.

### Ferramentas (`/ferramentas`)

Dezesseis calculadoras (INSS, IRRF, salário líquido, pró-labore, FGTS, férias, 13º, rescisão,
Simples/DAS com Fator R, DAS-MEI, Lucro Presumido, comparador de regimes, projeção de
faturamento, tributo federal em atraso, dias úteis, validador de CPF/CNPJ). Cada uma mostra o
passo a passo, a base legal com vigência e **o que não considera**. Nenhuma alíquota está no
código: tudo vem de `ferramentas_tabelas`, que o administrador atualiza em
**Tabelas e vigências** criando uma nova vigência com a fonte legal.

### Carteira ativa/inativa e histórico da empresa

Na Planilha Legalização, as abas **Ativas / Inativas / Todas** separam a carteira. **Inativar**
pede data e motivo e preserva o cadastro; **Reativar** traz a empresa de volta. Excluir de
verdade é exclusivo do administrador. O painel da empresa tem **Histórico** (linha do tempo
com movimentações automáticas — entrada, saída, mudança de regime, razão social, sócio… — e
manuais, com anexos) e **Documentos**. O histórico só aceita inserção: nem o administrador
altera ou apaga uma movimentação.

### Permissões novas

| Chave | Libera |
| --- | --- |
| `tela.tarefas`, `tela.chat`, `tela.conhecimento`, `tela.ferramentas`, `tela.prospeccao` | abrir cada módulo |
| `dados.tarefas.gerenciar` | alterar tarefas de outras pessoas (não privadas) |
| `dados.prospeccao.editar` / `.excluir` | cadastrar e mover leads / excluir |
| `dados.conhecimento.editar` / `.excluir` | publicar conteúdos / excluir |
| `dados.opcoes.gerenciar` | "+ Adicionar outro" e excluir opções personalizadas |
| `dados.planilha.colunas`, `dados.ferramentas.tabelas` | **somente administrador**: estrutura da planilha e tabelas das calculadoras |
| `dados.contabil.admin` | administrador do Contábil (com `tela.contabil`): acessos e estrutura da planilha do Contábil |

Editar registros e alterar a estrutura são coisas diferentes: quem tem
`dados.legalizacao.editar` edita células, mas só o administrador cria, renomeia, oculta ou
exclui colunas — a política de RLS de `planilha_colunas` exige `is_admin()`.

---

## Módulo Contábil (dez/2026)

A antiga planilha **CHECK_LIST_MATRIZ** virou a tela `/contabil`, com as mesmas abas:
Fechamento (matriz), Lucros e Reinf, Faturamento, Transferidas, Baixadas, Senhas — sistemas
financeiros (restrita), Patrimônios, Legendas e Prazos de entrega.

- **Matriz e cadastros ligados.** `contabil_empresas` é o cadastro principal (uma linha por
  empresa); as demais abas são `contabil_linhas` ligadas a ele. Abas *por empresa* (Lucros e
  Reinf, Faturamento, Senhas) mostram todas as empresas da matriz; abas *lista* (Transferidas,
  Baixadas, Patrimônios) têm linhas livres que podem citar uma empresa.
- **Estrutura flexível.** Abas e colunas moram em `contabil_abas` e `contabil_colunas`
  (tipos: texto, longo, número, moeda, data, mês, lista, status, senha, soma, prazo e valor da
  matriz). O administrador do Contábil cria, renomeia, reordena, oculta e exclui colunas e abas
  em **Estrutura**, sem deploy.
- **Ligação com a Legalização.** Pelo CNPJ (`contabil_empresas.empresa_id`). Empresa ativa na
  Legalização sem cadastro no Contábil vira **pendência**: alerta amarelo na planilha, com a
  lista e o botão Incluir. Quem cadastra uma empresa na Legalização e pode incluir no Contábil
  recebe o popup na hora; se fechar, ela fica no alerta. Os administradores do Contábil também
  são notificados (gatilho em `legalizacao_empresas`).
- **Prazos das baixadas.** ECD, ECF, DEFIS/DASN-SIMEI e Reinf são calculados pelas regras da
  aba Prazos de entrega (`calcularPrazo` em `src/lib/contabil.ts`, com testes).
- **Calculadora de ganho de capital** em `/ferramentas/ganho-de-capital` (porte da calculadora
  feita pelo setor), com busca na matriz do Contábil e alíquotas em `ferramentas_tabelas`
  (`ganho_capital`).

### Telas do módulo

O Contábil é um módulo completo, como a Legalização: grupo próprio no menu lateral e guias no
topo de todas as telas (`src/app/(portal)/contabil/layout.tsx` + `NavegacaoContabil`).

| Tela | Rota | O que faz |
| --- | --- | --- |
| Painel do Contábil | `/contabil/painel` | KPIs da carteira, fechamento mês a mês, mês em trabalho, carteira por responsável, conciliações, faturamento lançado, composição e o **Radar** (prazos de encerramento, próxima Reinf, limite MEI/Simples, divergências com a Legalização, empresas sem responsável, meses em aberto). Filtro "Minha carteira" / por responsável. |
| Planilha Contábil | `/contabil` | a planilha do mês escolhido, com todas as abas; barra de rolagem também no topo, fórmulas nas células, importar/exportar Excel, abas de referência (Legendas, Prazos de entrega) editáveis e confirmação de cada alteração. Antiga `/contabil/empresas` redireciona para cá. |
| Fechamento mensal | `/contabil/fechamento` | quadro (kanban) do mês escolhido: grava na coluna "Fechamento" daquele mês — o mesmo dado da planilha; mapa do ano da carteira inteira. |
| Obrigações e prazos | `/contabil/obrigacoes` | obrigações da equipe (criar/editar/concluir, ligadas à célula de origem, ao Calendário e a Tarefas), declarações de encerramento, trimestres da Reinf (prazos editáveis pelo admin) e obrigações anuais. |
| Ficha 360 | `/contabil/empresas/[id]` | tudo da empresa em todas as abas liberadas (`contabil_ficha()`), cadastro da Legalização, processos, tarefas e histórico de alterações; imprimível. |
| Ganho de capital | `/contabil/ganho-de-capital` | a calculadora dentro do módulo (tabelas via `contabil_tabelas()`). |
| Acessos do Contábil | `/contabil/acessos` | só o administrador do Contábil. |

**Integração com o resto do portal (migration 0036):**

- **Busca global (Ctrl+K):** grupo "Contábil" (`contabil_busca()`, respeita o acesso) abrindo a Ficha 360.
- **Calendário / agenda central:** cada prazo de encerramento das Baixadas vira evento do módulo
  `contabil` (gatilho `trg_contabil_agenda` → `agenda_publicar`), concluído quando a entrega é anotada.
- **Início:** cartão do Contábil (`contabil_resumo()`): % do fechamento do mês em trabalho e prazos.
- **Legalização:** o painel da empresa ganhou o atalho "Contábil" (`contabil_id_da_legalizacao()`);
  a ficha do Contábil mostra o cadastro da Legalização.

As regras de classificação ficam em `src/lib/contabil-painel.ts` (com testes) e são espelhadas em SQL
(`contabil_classe_fechamento`). Os alertas de limite e os prazos calculados são **para conferência** —
a decisão é do setor.

### Contábil por mês (migration 0037)

Cada página do Contábil trabalha num **mês** (seletor no topo, `?mes=AAAA-MM`, padrão = mês em
trabalho, `contabil_mes_em_trabalho()`). Cada coluna tem um **escopo**:

| Escopo | Onde fica o valor | Exemplos |
| --- | --- | --- |
| `cadastro` | uma vez por empresa (`contabil_empresas`/`contabil_linhas`) | código, tributação, observações |
| `mensal` | `contabil_valores` com `periodo = 'AAAA-MM'` — cada mês começa zerado | fechamento, conciliações, faturamento |
| `trimestral` | `periodo = 'AAAA-TN'` | Reinf |
| `anual` | `periodo = 'AAAA'` | ECD, ECF, livros |
| `legado` | colunas antigas `fech_AAAA_MM`, `fat_…`, `dist_…`, `reinf_Ntri` — mantidas e espelhadas em `contabil_valores` | — |

O administrador do Contábil muda o escopo de uma coluna na Estrutura (`contabil_mudar_escopo`) e
trava/destrava meses fechados (`contabil_travar_mes`): mês travado recusa gravação nas colunas por
período. Os meses anteriores continuam guardados. Painel, Fechamento e Obrigações leem a série do
ano (`contabil_serie`) e por isso batem com a planilha do mês.

**Fórmulas:** qualquer célula editável aceita `=` no estilo do Excel em português
(`=[Faturamento]*0,1`, `=SE([Fechamento]="ENCERRADO";"OK";"PENDENTE")`), referenciando colunas da
mesma linha pelo nome. O banco guarda `{f, v}`; quando uma célula muda, as fórmulas que dependem
dela são recalculadas (`src/lib/contabil-formulas.ts`, com testes).

**Importar:** botão Importar na planilha (Excel/CSV): reconhece as colunas pelo cabeçalho e as
empresas por CNPJ/código/razão social, mostra a prévia e grava no mês escolhido
(`contabil_salvar_lote`). Empresas não encontradas são listadas, não criadas.

**Responsáveis são usuários.** `contabil_empresas.responsavel_id` aponta para o usuário; quem tem
o time Contábil ou a tela do Contábil aparece sozinho no Painel, no Fechamento e nos filtros
(`contabil_pessoas()`). O Painel tem a **Conferência** planilha × usuários. Quando alguém sai,
**Acessos → Substituir funções** passa a carteira (e as obrigações pendentes) para uma pessoa,
distribui de forma equilibrada ou empresa por empresa (`contabil_transferir_carteira`).

### Acessos do Contábil

Na criação do usuário, quando o time é Contábil (ou a tela do Contábil está marcada), escolha
**Colaborador do Contábil** ou **Administrador do Contábil** (`dados.contabil.admin`). O
administrador do Contábil só ganha o Contábil: em `/contabil/acessos` ele define, para cada
pessoa com a tela do Contábil:

| O quê | Opções |
| --- | --- |
| Abas | quais abre (as restritas, como Senhas, só aparecem se marcadas) |
| Colunas | por aba: edita, só vê ou oculta |
| Empresas (linhas) | todas · só as dos responsáveis escolhidos · só empresas escolhidas |
| Ações | editar, incluir empresas/linhas, excluir linhas, exportar, ver senhas |

Quem decide é o banco: a leitura passa por `contabil_planilha()`, que já devolve só as abas,
colunas e empresas liberadas (colunas ocultas nem saem na resposta; senhas vão mascaradas e só
`contabil_revelar()` mostra, registrando na auditoria). As tabelas não são legíveis direto por
quem não é administrador do Contábil.

### Carga da planilha

```bash
# Planilha em data/planilhas/ (fora do Git). Gera a estrutura (migration 0034):
npm run import:contabil -- estrutura
# Envia estrutura e dados como administrador (recusa se a matriz já tiver empresas):
CONTABIL_EMAIL=... CONTABIL_SENHA=... npm run import:contabil -- enviar data/planilhas/CHECK_LIST_MATRIZ_2026.xlsx
```

### Incluir todas as pendências

No aviso "Empresas da Legalização sem cadastro no Contábil", o botão **Incluir todas** cadastra de
uma vez as empresas da lista (respeitando a busca digitada), com a situação e o responsável
escolhidos. Pede confirmação, mostra o progresso e lista as que falharam — usa a mesma RPC do
botão Incluir de cada linha (`contabil_incluir_empresa`).

### Preencher em lote (vários meses e várias empresas)

Na **Planilha Contábil** dá para marcar linhas (caixa à esquerda de cada linha, **Shift + clique**
marca o intervalo, a caixa do cabeçalho marca todas as da tela) e usar **Preencher em lote** — ou o
botão de mesmo nome na barra, que também oferece "todas as filtradas na tela". Na ficha de uma
empresa, **Preencher vários meses de uma vez** faz o mesmo só para ela.

O diálogo pede, em ordem: empresas, colunas (várias do mesmo tipo, com "Marcar o grupo" — ex.: todas
as conciliações), valor (as opções da coluna, um valor personalizado digitado ou "deixar em branco"),
meses (de/até, com atalhos "janeiro até este mês", "ano inteiro"…) e o que fazer se a célula já tiver
valor (substituir ou só preencher as vazias). Antes de gravar mostra quantas células serão tocadas;
depois, quantas mudaram, quantas já estavam iguais, quantas foram mantidas e o que foi recusado
(mês travado, coluna sem permissão). Colunas por trimestre ou por ano gravam uma vez por
trimestre/ano do intervalo. O administrador do Contábil pode incluir o valor personalizado nas
opções da coluna.

No **Fechamento mensal**: a caixa no título de cada seção seleciona a seção inteira; a barra de
seleção move todas para outra etapa no mês (agora numa chamada só) e tem **Em vários meses…** para
mudar a etapa num intervalo (ex.: janeiro a outubro). Cada cartão e cada linha do **Mapa do ano**
têm o mesmo atalho para uma empresa só (clicar num mês do mapa já abre o diálogo naquele mês).

Tudo passa pela RPC `contabil_preencher` (migration 0039): as mesmas regras de cada célula —
acesso às empresas, colunas só leitura, senhas, meses travados — e a auditoria de cada célula.

---

## Módulo Comercial (dez/2026)

Menu **Comercial**, rota `/comercial` (migrations 0043 e 0044). Segue a lógica das três planilhas
que o escritório usava e liga cada uma ao resto do portal:

| Planilha | Virou |
| --- | --- |
| Planilha de Propostas | **Propostas** (tabela de honorários por regime, valor cheio × praticado, taxas de terceiros à parte), **kits por profissão**, **CNAEs**, textos prontos e **Simulador** (a aba "Base Calculo") |
| Planejamento Lucro Real | **Planejamento** de 12 meses, com Lucro Real por trimestre e por ano contra Presumido e Simples |
| Diagnóstico de Maturidade | **Diagnóstico** de 0 a 3 por pergunta, níveis, radar, relatório e plano de ação que vira tarefa |

### Telas

| Tela | Rota | O que faz |
| --- | --- | --- |
| Painel | `/comercial` | o que fazer hoje (retornos, validades, implantações pendentes), honorário novo × meta, conversão, tempo até a resposta, motivos de perda; lista "Deixar o Comercial pronto" enquanto faltar algo |
| Prospecção | `/prospeccao` | a mesma tela de antes, agora na mesma faixa de abas; a ficha do lead mostra propostas, simulações e diagnósticos dele |
| Propostas | `/comercial/propostas` | lista por situação, editor com itens da tabela, prévia, PDF, contrato, envio por WhatsApp/e-mail com cópia guardada de cada versão, retorno, aceite, recusa com motivo e **implantação** |
| Simulador | `/comercial/simulador` | pessoa física × MEI × Simples (por anexo, com Fator R) × Presumido × Real, regras de 2026, 2027 e 2028, curva por faturamento e pontos de virada |
| Planejamento | `/comercial/planejamento` | grade mês a mês (cola do Excel), créditos e dedutibilidade linha a linha com a base legal |
| Diagnóstico | `/comercial/diagnosticos` | respostas com gravação automática, modo reunião (uma pergunta por vez), questionário em branco para imprimir |
| CNAEs | `/comercial/cnaes` | pacotes do escritório + lista oficial do IBGE na mesma busca, com alerta nos códigos a conferir |
| Carteira | `/comercial/carteira` | **só administrador**: honorário de hoje × tabela da casa × faturamento do Contábil, limites do MEI/Simples e simulação de reajuste |
| Tabelas | `/comercial/tabelas` | honorários por regime, kits, textos prontos e questionários, editáveis sem deploy |

### O caminho de uma proposta

```
lead (Prospecção) ou empresa (Legalização) ──▶ proposta ──▶ enviar ──▶ aceitar ──▶ implantar
                                                              │           │            │
  etapa do lead e atividade na Prospecção ◀───────────────────┤           │            ├─▶ empresa na Planilha Legalização
  retorno e validade no Calendário e no sino ◀────────────────┘           │            ├─▶ linha na Planilha Contábil
  lead convertido, administradores avisados ◀─────────────────────────────┘            ├─▶ processos no Controle Legalização
                                                                                       ├─▶ Integração de clientes com a ficha preenchida
                                                                                       ├─▶ tarefas para a equipe
                                                                                       └─▶ honorário na Planilha ADM (só administrador)
```

A implantação mostra tudo antes de gravar, grava numa transação só e respeita a permissão que a
pessoa tem em **cada** módulo de destino. Pode ser repetida: empresa, matriz e integração não se
duplicam.

Outras ligações: aba **Comercial** no painel da empresa (Planilhas Legalização e ADM) e na ficha do
Contábil; receita lançada no Contábil oferecida no Simulador e no Planejamento (para quem enxerga
essa coluna); blocos no **Início** e na Integração; propostas e diagnósticos na busca (Ctrl+K);
módulo próprio no Calendário e no Monitoramento.

### Permissões

| Chave | Libera |
| --- | --- |
| `tela.comercial` | abrir o módulo |
| `dados.comercial.editar` | criar e alterar propostas, simulações, planejamentos e diagnósticos; enviar, aceitar e implantar |
| `dados.comercial.excluir` | lixeira e restauração |
| `dados.comercial.tabelas` | preços, kits, textos, questionários e pacotes de CNAE |

Ninguém recebe por padrão: o administrador marca em **Usuários**. A Carteira
(`admin.comercial.carteira`) não está no catálogo e não pode ser concedida. Proposta marcada como
**restrita** (o reajuste de cliente nasce assim) só aparece para administradores.

### Impostos: de onde vêm e o que falta

As alíquotas vêm de `ferramentas_tabelas` (Ferramentas → Tabelas e vigências), com a fonte legal em
cada vigência; o código só tem a mecânica (`src/lib/comercial/simulador.ts` e `planejamento.ts`,
testados). A chave `reforma_tributaria` guarda a CBS e o IBS de 2027 e 2028. Cada resultado mostra
as premissas usadas. Limites conhecidos, também escritos na tela:

- CBS e IBS ficam **fora** da receita que serve de base ao IRPJ, à CSLL e ao DAS do Simples híbrido.
  Até dezembro/2026 não encontramos posição expressa da Receita sobre isso: confirme antes de decidir
  por diferença pequena.
- Enquanto as tabelas de INSS, IRRF e salário mínimo de 2027 não forem cadastradas, valem as últimas
  publicadas, com aviso.
- Retenções na fonte, substituição tributária, benefícios fiscais e o honorário contábil não entram na
  conta. O ISS é informado por município.

### Carga dos dados do escritório

Preços, taxas, textos, questionário e pacotes de CNAE são internos e **não ficam no repositório**:

```bash
# data/planilhas/Planilha_de_Propostas.xlsx e Diagnostico_Maturidade_Clinica.xlsx (fora do Git)
npm run import:comercial   # confere os totais contra as fórmulas da planilha e gera supabase/seed/comercial/*.sql (fora do Git)
npm run gerar:cnae         # atualiza public/dados/cnae.json com a lista oficial do IBGE
```

A carga só inclui o que ainda não existe: rodar de novo não desfaz o que a equipe alterou em Tabelas.

---

## Monitoramento (só administrador)

Tela `/monitoramento` (grupo Administração do menu, selo "Admin") — migration 0038. Mostra quem
está usando o portal, por quanto tempo, onde e o que fez, **por time e por pessoa**.

| Aba | O que mostra |
| --- | --- |
| Visão geral | quem está no portal agora (tela, aparelho, há quanto tempo), KPIs do período, cartões por time, uso por dia e por hora, mapa de calor dia × hora, telas mais usadas, ranking de pessoas (ordenável), o que foi alterado por módulo e os alertas recentes |
| Times e pessoas | cada time (Legalização, Contábil, Fiscal, DP, Administração…) com os totais e, dentro dele, um cartão por pessoa: status ao vivo, faixa do dia em blocos de 15 min, tempo ativo, média/dia, uso real, chegada e saída, telas onde passou mais tempo |
| Registros | linha do tempo de tudo: logins, saídas, telas abertas, cliques, criações/edições/exclusões (com o antes × depois da auditoria), exportações, acessos a dado confidencial, erros de tela e senhas erradas. Busca, filtro por time/pessoa/tipo, "carregar mais" e exportação para Excel |
| Segurança | alertas (senha errada, uso fora do expediente, aparelho ou IP novo, IPs simultâneos, muitas exclusões, exportações, dado confidencial, erros de tela), horário de expediente editável e "como o monitoramento funciona" |

Clicar numa pessoa abre `/monitoramento/pessoa/[id]`: 8 indicadores, contadores (telas, cliques,
criou, editou, excluiu, exportou…), uso dia a dia (clique num dia), **linha do tempo minuto a
minuto** do dia (ativo/ocioso/segundo plano, sessões, telas e acessos, passe o mouse), sessões do
dia (aparelho, IP, como terminou), "tudo o que fez neste dia", mapa de calor, telas, aparelhos e
IPs, alertas e exportação para Excel. O período (Hoje, Ontem, 7 dias, 30 dias, mês…) fica na URL.

**Como mede.** `RastreadorAtividade` (no layout do portal) abre uma sessão por aba
(`atividade_iniciar`) e a cada 30 s manda um pulso (`atividade_pulso`) com o estado do minuto:
**ativo** (mexeu mouse/teclado/rolagem nos últimos 2 min com a aba visível), **ocioso** (aba visível
sem interação) ou **segundo plano** (aba escondida). Junto vão as telas abertas e os cliques em
botões, links e abas. Sair encerra a sessão (`atividade_encerrar`); aba fechada sem sinal é
encerrada por inatividade.

**O que não é gravado:** nada do que se digita (campos, buscas, mensagens, senhas), nem conteúdo
do chat (a tela de Mensagens tem `data-sem-rastreio`), nem o valor das células. De um clique fica só
o rótulo do botão (e-mails e números longos mascarados; dentro de tabelas só "Item de tabela").
Parâmetros de busca são tirados do endereço das telas.

**Desde quando:** tempo de uso a partir de 17/12/2026 (quando o rastreador entrou); logins desde
10/11/2026 (sessões do Supabase Auth); alterações de dados desde 01/10/2026 (`audit_logs`).

**Quem vê:** só o administrador geral (`is_admin()`), conferido na página e no banco. A permissão
`admin.monitoramento` não está no catálogo — não pode ser concedida a ninguém pela tela de
Usuários. Detalhes e LGPD em [`docs/SEGURANCA.md`](docs/SEGURANCA.md#10-monitoramento-de-atividade-migration-0038).

---

## Novidades de dezembro/2026

### Legislação e ajuda (`/legislacao`, menu Apoio) — migrations 0041 e 0042

Central de consulta da equipe: leis, LC, decretos, IN, soluções de consulta, convênios, normas
contábeis, manuais, orientações internas e modelos. Cada item tem título, tipo, número, datas,
esfera/UF/município, órgão, situação (vigente, alterada, revogada…), ementa, **texto** (colado),
**nota da equipe** ("como aplicamos aqui"), **link oficial**, áreas, assuntos e **arquivos** —
PDF, Word, Excel, imagens e vídeo, enviados pelo botão, arrastando ou **colando um print com
Ctrl+V** (no editor e na ficha). Busca sem acento em tudo, inclusive no texto completo (vai ao
banco), filtros por tipo, esfera, UF, situação, área e assunto, **Meus salvos**, itens **fixados**
pela equipe, "procurar no texto" com destaque, copiar citação/link e **lixeira** com restauração
(nada é apagado de vez). Também aparece na busca global (Ctrl+K).

O portal guarda o que for cadastrado e **não confere a norma**: a situação é informada por quem
cadastra, e a tela lembra de conferir a redação vigente na fonte oficial.

Permissões: `tela.legislacao` (ver), `dados.legislacao.editar` (cadastrar e enviar arquivos),
`dados.legislacao.excluir` (lixeira). Quem já via, escrevia ou excluía na Central de conhecimento
recebeu o equivalente; o administrador ajusta em Usuários.

### Meu perfil (`/perfil`) — migration 0040

Foto (reduzida no navegador antes de subir, bucket privado `portal`), nome, cargo, @apelido, sobre
você, cor da capa, telefone, WhatsApp (com "usar o mesmo do telefone"), ramal e aniversário (só dia
e mês). A foto aparece no topo, no rodapé do menu e no Fórum; os contatos aparecem no perfil do
Fórum. Função, área e situação continuam só com o administrador.

---

## Testes

```bash
npm test          # calculadoras, ganho de capital, Contábil, monitoramento, legislação e Comercial: 150 casos com valores conhecidos
npm run typecheck
npm run lint
npm run build
```

Os testes de integração do banco (agenda, chat, permissões, histórico) estão descritos em
[`docs/SEGURANCA.md`](docs/SEGURANCA.md#8-evolução-de-novembro2026) e rodam em transação
desfeita no final, sem deixar dado de teste.

---

## Importação das planilhas

```bash
# Coloque os arquivos em data/planilhas/ (fora do controle de versão):
#   data/planilhas/Planilha_Saude.xlsx
#   data/planilhas/Adm.xlsx

npm run import:planilhas          # grava direto no Supabase (usa a service_role)
npm run import:planilhas:sql      # gera supabase/seed/legalizacao_import.sql
npx tsx scripts/import-referencias.ts --sql   # abas auxiliares
```

O ETL é **idempotente**: o conflito é resolvido por `chave_identificacao`
(CNPJ normalizado), então reexecutar atualiza em vez de duplicar.

Resultado da carga — idêntico na base original e no projeto `MetaPlano`, recriado do
zero e recarregado a partir das mesmas planilhas:

| Métrica | Valor |
| --- | --- |
| Empresas consolidadas | **373** |
| Presentes nas duas planilhas | 316 |
| Só na Planilha Saúde | 15 |
| Só no Adm.xlsx | 42 |
| Registros administrativos | 358 |
| Soma dos honorários da última competência | R$ 159.135,98 |
| Divergências entre fontes | 0 |
| Precisam de revisão manual | 7 |
| Links de prefeitura / documentos / checklist | 40 / 17 / 49 |

Na recarga do `MetaPlano`, cada tabela foi conferida por soma de verificação (md5 de
todas as colunas, linha a linha) contra os arquivos gerados pelo ETL: as seis bateram.

Relatório completo em [`docs/RELATORIO-IMPORTACAO.md`](docs/RELATORIO-IMPORTACAO.md).

---

## Usuários e acessos

### Criar um usuário (pela tela)

**Usuários → Novo usuário.** Preencha nome, e-mail, senha inicial, time e função; os
checkboxes já vêm sugeridos conforme o time escolhido e podem ser ajustados antes de
salvar. A conta nasce confirmada e o usuário já entra.

A criação passa por `POST /api/admin/usuarios`, que roda **no servidor** porque exige a
`service_role` — chave que nunca é enviada ao navegador. Configure
`SUPABASE_SERVICE_ROLE_KEY` no `.env.local`; sem ela a tela responde com uma mensagem
clara em vez de falhar em silêncio.

Quem pode criar: qualquer usuário com `admin.usuarios.gerenciar`. Só um **admin** cria
outro admin.

### Ajustar permissões

Na mesma tela, selecione a pessoa na lista. O painel da direita traz:

- **Time e função** — o time é o que agrupa a pessoa na operação;
- **Permissões** — checkboxes por grupo (telas / dados / administração), salvos na hora;
- **Colunas que pode editar** — deixe tudo desmarcado para liberar todas as colunas;
  marcando alguma, o usuário passa a editar somente aquelas, e as demais ficam em
  modo leitura na planilha (com cadeado no cabeçalho e explicação no tooltip).

Delegação funciona: dê `admin.usuarios.gerenciar` + `admin.usuarios.permissoes` a um
gestor e ele passa a configurar o próprio time — sem nunca alcançar as telas de admin.

### Criar usuários por script

```bash
npm run seed:usuarios
```

Ou pelo painel: **Supabase → Authentication → Users → Add user**, preenchendo
*User Metadata* com:

```json
{ "nome": "Maria Silva", "area": "legalizacao", "role": "colaborador" }
```

O gatilho `handle_new_user` cria o registro em `profiles` automaticamente. Contas criadas
assim nascem **sem permissão nenhuma** — conceda pela tela de Usuários.

**Times:** `legalizacao`, `fiscal`, `contabil`, `departamento_pessoal`, `qualidade`, `administracao`
**Funções:** `admin`, `gestor`, `colaborador`

Um usuário não consegue alterar a própria função, área ou situação — o gatilho
`protect_profile_privileges` bloqueia, mesmo por chamada direta à API.

### Contas de teste

| E-mail | Senha | Função / time | Permissões | Cai em |
| --- | --- | --- | --: | --- |
| `admin@portalmpc.local` | `PortalMPC@2026` | admin / administração | todas (26) | `/dashboard` |
| `gestor.legalizacao@portalmpc.local` | `Gestor@2026` | gestor / legalização | 15 | `/legalizacao` |
| `legalizacao@portalmpc.local` | `Legalizacao@2026` | colaborador / legalização | 12 | `/legalizacao` |
| `fiscal@portalmpc.local` | `Fiscal@2026` | colaborador / fiscal | 2 | `/fiscal` |

Conta real de administração: **`adm@metaplanocontabil.com.br`** — admin / administração, todas
as permissões. A senha foi combinada fora do repositório; troque no primeiro acesso.

As permissões foram semeadas pela migration `0010` espelhando o acesso que cada um já tinha;
a `0015` somou as do Controle Geral (admins: 26 · gestor: 15 · colaborador: 12 · fiscal: 2).
Ajuste tudo pela tela **Usuários**.

> Troque essas senhas antes de colocar o portal em uso real.

### Se o login não passar

| Sintoma | Causa provável | Correção |
| --- | --- | --- |
| Clica em Entrar e nada acontece | Versão anterior usava `router.replace` + `router.refresh`, que competiam entre si | Já corrigido: a navegação agora é um load completo |
| "O servidor de autenticação recusou a consulta" | Conta criada por SQL com colunas de token em NULL | Rode a migration `0009` ou recrie com `npm run seed:usuarios` |
| "Chave do Supabase inválida" | `NEXT_PUBLIC_SUPABASE_ANON_KEY` errada ou ausente | Confira o `.env.local` |
| "A sessão não pôde ser salva" | Navegador bloqueando cookies de `localhost` | Libere cookies para o site |
| Entra e volta para o login, com `AuthRetryableFetchError: fetch failed` no terminal | Rede corporativa com inspeção de TLS: o Node não confia no certificado da empresa | Suba com `$env:NODE_OPTIONS="--use-system-ca"` (veja abaixo) |
| `npm install` falha com `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` em `cdn.sheetjs.com` | Mesma inspeção de TLS — o `xlsx` vem do CDN oficial da SheetJS | `$env:NODE_OPTIONS="--use-system-ca"` e rode `npm install` de novo |
| Build: `Module not found: Can't resolve 'xlsx'` | Dependência nova ainda não instalada | `npm install` antes do `npm run build` |
| Build: `EINVAL: invalid argument, readlink ...\.next\...` | Projeto dentro do **OneDrive**: o OneDrive transforma os arquivos de `.next` em atalhos de nuvem | Apague a pasta `.next` e rode o build de novo; de vez: mova o projeto para fora do OneDrive (ex.: `C:\dev\MPCPortal`) |

#### Rede corporativa (proxy com inspeção de TLS)

O navegador confia no certificado da empresa porque ele está no Windows; o
Node.js usa a própria lista de autoridades e recusa a conexão. O portal abre,
o login autentica, mas o servidor não consegue validar a sessão — e o usuário
volta para a tela de login.

```powershell
# PowerShell — Node 22 ou superior (vale para npm install, build e start)
$env:NODE_OPTIONS="--use-system-ca"
npm run start

# Para não precisar repetir em cada terminal novo:
setx NODE_OPTIONS "--use-system-ca"
```

```powershell
# Alternativa: apontar o certificado raiz exportado da empresa
$env:NODE_EXTRA_CA_CERTS="C:\caminho\ca-empresa.cer"
npm run start
```

Quando isso acontece, o portal agora mostra uma tela explicando a causa e o
comando, em vez de ficar repetindo a tela de login.

### Redirecionamento após o login

| Perfil | Destino |
| --- | --- |
| `admin` | `/dashboard` |
| demais | a primeira tela que a pessoa recebeu, nesta ordem: Dashboard, Planilha Legalização, Controle Legalização, Calendário, Fiscal, Contábil, DP, Início |
| sem nenhuma tela | `/inicio` (só Início e Notificações, que são de todo mundo) |
| inativo | `/sem-acesso` |

Quem abriu um link sem estar logado (de uma notificação, por exemplo) volta **exatamente**
para ele depois do login, com os parâmetros (`?item=`, `?empresa=`, `?d=`).

---

## Importar do app antigo (Portal Meta Plano)

O app antigo guardava tudo na aba **`dados`** da planilha Google *"Calendário Contábil -
Dados"* — inclusive as pessoas, que **não** vieram no zip do código. Para trazer:

1. No Google Planilhas, aba `dados` → *Arquivo → Fazer download → Microsoft Excel (.xlsx)*.
2. No portal, **Usuários → Importar do app antigo** (só admin) e escolha o arquivo.
3. Revise: cada pessoa vira conta **colaborador sem nenhuma permissão** (ou é ligada a uma
   conta que já existe com o mesmo nome). O app antigo não tinha e-mail: o importador sugere
   `nome@metaplanocontabil.com.br`, que pode ser corrigido antes ou depois
   (**Alterar e-mail** na tela de Usuários). A senha é aleatória — use **Redefinir senha**
   ao liberar o acesso.
4. Obrigações fixas (com os ajustes que a equipe fez), compromissos, concluídos e
   integrações entram com os mesmos ids do app antigo: importar de novo atualiza sem duplicar.

Criar contas exige `SUPABASE_SERVICE_ROLE_KEY` no servidor; sem ela, o importador diz isso
e não finge que criou. Compromissos já vencidos não geram notificação.

---

## Documentação complementar

- [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) — decisões técnicas e como acrescentar um módulo
- [`docs/RELATORIO-IMPORTACAO.md`](docs/RELATORIO-IMPORTACAO.md) — análise das planilhas e resultado da mesclagem
- [`docs/SEGURANCA.md`](docs/SEGURANCA.md) — políticas de RLS e evidências dos testes
