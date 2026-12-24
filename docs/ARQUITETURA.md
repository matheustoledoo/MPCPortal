# Arquitetura

## Visão geral

```
Navegador
   │  cookie de sessão (Supabase Auth)
   ▼
Next.js 15 — App Router
   ├── middleware.ts .................. renova sessão, barra rota sem login
   ├── Server Components .............. leem o Supabase já sob a sessão do usuário
   ├── Client Components .............. tabela editável, filtros, formulários
   └── /api/exportar .................. gera o Excel com permissão do servidor
   │
   ▼  PostgREST (chave pública) + RLS
Supabase / PostgreSQL
   ├── auth.users ..................... autenticação
   ├── profiles ....................... área + função + situação
   ├── legalizacao_empresas ........... base geral
   ├── legalizacao_dados_administrativos  🔒 confidencial
   ├── audit_logs ..................... trilha imutável
   └── tabelas de referência
```

O navegador nunca fala com o banco sem passar pela RLS. Não existe uma "API de confiança"
com chave privilegiada respondendo ao cliente.

---

## Decisões e o porquê

### Duas tabelas em vez de colunas escondidas

A alternativa seria manter honorários em `legalizacao_empresas` e filtrar no `select`.
Isso é frágil: qualquer `select=*` esquecido, qualquer rota nova, qualquer consulta
direta ao PostgREST vazaria o dado.

Com a tabela separada e RLS de admin, um usuário de Legalização **não tem como** alcançar
os valores. A prova está em `docs/SEGURANCA.md` §3.3.

### Catálogo de colunas como fonte única

`src/lib/colunas.ts` descreve cada campo: rótulo, tipo, largura, se é editável, se é
confidencial, opções de select e de onde veio na planilha. A tabela, o formulário lateral,
os filtros e a exportação leem daí.

Acrescentar uma coluna é uma entrada no array — não uma caçada por cinco arquivos.

### Normalização compartilhada entre ETL e aplicação

`src/lib/normalizacao.ts` é importado tanto pelo `scripts/import-planilhas.ts` quanto
pelos componentes. Um CNPJ digitado na tela passa exatamente pelo mesmo tratamento que um
CNPJ vindo da planilha — não há duas verdades sobre o que é um dado válido.

### Exportação no servidor

Gerar o Excel no navegador exigiria mandar todos os dados para o cliente e confiar nele
para omitir colunas. Gerando em `/api/exportar` (runtime Node), o servidor decide o que
entra no arquivo e ainda registra a exportação na auditoria.

### Auditoria por gatilho, não por código de aplicação

Um gatilho `AFTER INSERT/UPDATE/DELETE` em cada tabela sensível grava em `audit_logs`.
Assim, alteração feita pela tela, por script, pelo painel do Supabase ou por SQL direto
é registrada igualmente. Se dependesse do código da aplicação, bastaria um caminho
esquecido para abrir um buraco na trilha.

O gatilho compara os valores e ignora `UPDATE` que não mudou nada, para a auditoria não
encher de ruído.

---

## Como acrescentar um novo módulo

Exemplo: módulo Fiscal.

**1. Migration** — tabelas + RLS espelhando as políticas existentes:

```sql
create table public.fiscal_apuracoes ( ... );
alter table public.fiscal_apuracoes enable row level security;

create policy fiscal_select on public.fiscal_apuracoes
  for select to authenticated using (public.can_read_fiscal());
```

**2. Helpers de permissão** — em `0001_core_perfis_e_permissoes.sql`, no mesmo formato
de `can_read_legalizacao()`.

**3. Frontend**:

| Passo | Arquivo |
| --- | --- |
| Funções de permissão | `src/lib/permissoes.ts` |
| Catálogo de colunas | `src/lib/colunas-fiscal.ts` |
| Acesso a dados | `src/lib/fiscal.ts` |
| Página | `src/app/(portal)/fiscal/page.tsx` (substitui o `AreaEmConstrucao`) |
| Item de menu | `ITENS` em `src/components/layout/MenuLateral.tsx` |

O design system (`src/components/ui`) e a tabela (`src/components/planilha`) são
reaproveitados como estão.

---

## Convenções

- **Idioma**: código, comentários e nomes de tabela em português — o time do escritório
  lê e mantém isso.
- **Componentes**: um arquivo por responsabilidade; nada de componente com mil linhas.
- **Server vs Client**: Server Component por padrão; `'use client'` só onde há estado ou
  evento. `src/lib/cn.ts` existe separado de `components/ui` justamente porque um Server
  Component não pode importar função de módulo marcado como cliente.
- **Tipos**: `src/types/banco.ts` espelha o schema; nada de `any` na fronteira com o banco.
- **Migrations**: numeradas e imutáveis. Corrigir = nova migration.

---

## Como as telas se ligam

```
Dashboard ──(clique em cidade/regime/vencimento)──▶ Planilha Legalização ?f.campo=valor
Consultas por cidade ──(?fc.cidade=)──────────────▶ Planilha Legalização
Planilha (selo de processos) ─────────────────────▶ Controle Legalização ?empresa=
Planilha (painel da empresa) ─────────────────────▶ Processos · Integração · Calendário
Calendário (Reunião de Integração) ──(?evento=)───▶ Integração de Clientes (cria ou abre)
Integração ───────────────────────────────────────▶ evento no calendário · empresa na planilha
Notificações (sino) ──(link de cada aviso)────────▶ o item exato (?item=, ?processo=, post…)
Busca global (Ctrl+K) ────────────────────────────▶ empresa, processo, pessoa, cidade, post
Tarefas · Processos · Prospecção · Integração · Atribuições · validades da empresa
        └──(gatilho → agenda_publicar)──▶ calendario_eventos ──▶ Calendário · Início · sino
Calendário ("Abrir em…" / concluir) ──(link · agenda_concluir)──▶ o registro de origem
Prospecção · Planilha · Ficha do Contábil ──(?lead= / ?empresa=)──▶ proposta, simulador, planejamento, diagnóstico
Simulador · Planejamento · Diagnóstico ──(?simulacao= / ?planejamento= / ?diagnostico=)──▶ nova proposta
Proposta aceita ──(comercial_implantar)──▶ Legalização · Contábil · Processos · Integração · Tarefas · ADM
```

### Serviços centrais (um só de cada)

| Serviço | Onde mora | Quem usa |
| --- | --- | --- |
| **Agenda** | `calendario_eventos` + `agenda_publicar()` / `agenda_remover()` / `agenda_concluir()` | todo módulo que tem data |
| **Notificações** | `notificar()` + `sincronizar_minhas_notificacoes()` | gatilhos de todos os módulos |
| **Permissões** | `permissoes_catalogo` + `tem_permissao()` · `src/lib/permissoes.ts` | RLS, menu e guardas de página |
| **Opções** | `legalizacao_opcoes` + `opcoes_grupos` · `useOpcoes` / `CampoOpcoes` | todo campo de seleção |
| **Arquivos** | bucket privado `arquivos` + `arquivo_acesso()` · `src/lib/arquivos.ts` | chat, tarefas, conhecimento, empresas, legislação, propostas |
| **Auditoria** | gatilho `registrar_auditoria()` | tabelas de negócio |
| **Histórico da empresa** | `empresa_movimentacoes` (só inserção) | planilha e painel da empresa |

Para um módulo novo entrar no calendário basta um gatilho na tabela dele chamando
`agenda_publicar(modulo, tabela, id, título, data, …)`: a chave única
`(origem_tabela, origem_id, origem_chave)` faz o resto (cria, atualiza, não duplica). Nenhuma
tela escreve eventos de outro módulo direto no calendário — a política de RLS só aceita
escrita direta quando `modulo = 'calendario'`.

`status_na_origem` diz de quem é a situação: quando verdadeiro, concluir é assunto do módulo
de origem (o calendário chama `agenda_concluir`, que atualiza a tarefa ou a ação); quando
falso (validade de documento, por exemplo), a conclusão é marcada no próprio calendário.

### Ferramentas: regras fora do código

`src/lib/ferramentas/calculos.ts` só conhece a mecânica (funções puras, testadas com valores
conhecidos); `definicoes.ts` descreve campos, passo a passo e limitações; os números moram em
`ferramentas_tabelas`, por `chave` e `vigencia_inicio`. Atualizar uma alíquota é criar uma
vigência nova pela tela — sem deploy.

Os avisos nascem no banco (gatilhos + `sincronizar_minhas_notificacoes()`), então qualquer
tela que grava algo no nome de alguém já notifica, sem código extra no front.

### Contábil: planilha descrita por dados

A estrutura da CHECK_LIST_MATRIZ não está no código: `contabil_abas` e `contabil_colunas`
descrevem abas, colunas, tipos, grupos e fórmulas (soma de colunas, prazo por regra, valor
puxado da matriz). Os valores ficam em `dados jsonb` (`contabil_empresas` para a matriz,
`contabil_linhas` para as demais abas), então mudar a planilha é editar linhas dessas tabelas.

Toda leitura passa por `contabil_planilha(aba)` (SECURITY DEFINER), que aplica o acesso da
pessoa (`contabil_acesso_efetivo()`) — abas, colunas ocultas ou só leitura, empresas visíveis —
e toda escrita por `contabil_salvar`, que confere as mesmas regras. A tela não decide nada de
permissão; só desenha o que veio.

A ligação com a Legalização é pelo CNPJ (`contabil_empresas.empresa_id`); códigos internos dos
dois setores são diferentes. `contabil_pendencias()` lista o que falta, e o gatilho
`contabil_avisar_nova_empresa` (que nunca bloqueia o cadastro na Legalização) notifica os
administradores do Contábil.

As telas do módulo (`/contabil/painel`, `/fechamento`, `/obrigacoes`, `/empresas/[id]`) carregam as abas pelo mesmo `contabil_planilha` (hook `usePlanilhasContabil`) e
calculam os indicadores no navegador com funções puras de `src/lib/contabil-painel.ts`
(testadas). Quando o número precisa existir fora do módulo (Início, agenda), a mesma regra está
em SQL (`contabil_classe_fechamento`, `contabil_prazos_baixada`, `contabil_resumo`). Os prazos de
encerramento viram eventos da agenda central pelo gatilho `trg_contabil_agenda`, no mesmo padrão
dos outros módulos (`agenda_publicar`, módulo `contabil`).

**Por mês (migration 0037).** O mês vem da URL (`?mes=AAAA-MM`) e é distribuído pelo
`ProvedorContabil` (`src/components/contabil/MesContabil.tsx`) a todas as telas do módulo. Cada
coluna tem um escopo (cadastro, mensal, trimestral, anual, legado); valores por período moram em
`contabil_valores (aba, empresa, periodo)`. `contabil_planilha(aba, mes)` devolve a planilha
daquele mês já com o valor do período de cada coluna. Para não reescrever os indicadores,
`aplicarSerie()` (`src/lib/contabil-mes.ts`) monta, a partir de `contabil_serie`, as colunas no
formato antigo (`fech_AAAA_MM`, `fat_…`, `dist_…`, `reinf_Ntri`) e as funções de
`contabil-painel.ts` continuam as mesmas — por isso Painel, Fechamento e Obrigações batem com a
planilha do mês. Fórmulas de célula usam o analisador da Legalização (`src/lib/planilha/formulas`)
por meio de `src/lib/contabil-formulas.ts`.

Responsáveis são usuários (`contabil_empresas.responsavel_id`); um gatilho mantém o texto antigo
`responsavel` sincronizado com o nome. Obrigações (`contabil_obrigacoes`) publicam na agenda,
criam tarefas e, ao concluir, gravam o valor combinado na célula de origem; concluir a tarefa
conclui a obrigação e vice-versa.

### Monitoramento: coleta leve, cálculo no banco

```
RastreadorAtividade (layout do portal, 1 por aba)
  ├─ abre a aba ─────────▶ atividade_iniciar()  → atividade_sessoes + evento login/abriu
  ├─ a cada 30 s ────────▶ atividade_pulso()    → atividade_minutos (estado do minuto)
  │                                              + atividade_eventos (telas, cliques, erros)
  ├─ pagehide ───────────▶ pulso com keepalive
  └─ Sair ───────────────▶ atividade_encerrar('logout')
Login com senha errada ──▶ atividade_login_falhou()  (anon, com limite)
Alterações de dados ─────▶ audit_logs (gatilho já existente)

/monitoramento ──▶ monitor_resumo · monitor_agora · monitor_registros · monitor_alertas
/monitoramento/pessoa/[id] ──▶ monitor_pessoa_dia · monitor_pessoa_aparelhos · os mesmos acima
```

- **O navegador manda pouco.** O estado do minuto é decidido no navegador (aba escondida →
  segundo plano; interação nos últimos 2 min → ativo; senão ocioso) e vai num pulso só. O banco
  guarda um registro por pessoa por minuto (`atividade_minutos`, chave `(usuario_id, minuto)`): duas
  abas abertas no mesmo minuto não contam em dobro — fica o estado "mais ativo".
- **O banco agrega.** As `monitor_*` devolvem o período já somado por pessoa, dia, hora e tela,
  no fuso `America/Sao_Paulo`; o navegador só soma por time e desenha
  (`src/lib/monitoramento-painel.ts`, funções puras testadas). Os gráficos são HTML/SVG simples,
  sem biblioteca.
- **Uma sessão por aba**, guardada em `sessionStorage`. Se o banco responder `{"nova": true}`
  (sessão encerrada, de outra pessoa ou parada há mais de 30 min), o rastreador abre outra.
- **Rótulos seguros.** `rotuloSeguro`, `limparRota` e `limparTitulo` (`src/lib/monitoramento.ts`)
  cortam o texto, mascaram e-mails e números longos e tiram parâmetros de busca antes de enviar.
  Qualquer área marcada com `data-sem-rastreio` é ignorada.
- **Rotas e módulos** vêm de uma tabela única (`TELAS` em `src/lib/monitoramento.ts`): tela nova
  aparece com nome próprio no painel acrescentando uma linha ali; sem isso aparece pelo endereço.

### Preencher em lote (Contábil)

```
Planilha (seleção / filtradas / uma empresa) ─┐
Fechamento mensal (seção, cartão, mapa) ──────┤
                                              ▼
            DialogoPreencherLote (src/components/contabil/PreencherLote.tsx)
                                              │ planejarLote(): um mês por chamada
                                              │ (trimestral/anual: 1º mês do período)
                                              ▼
            contabil_preencher(aba, mês, ids ≤3000, {coluna: valor}, só_vazias)
              • mesmas regras de contabil_salvar (acesso, colunas, senhas, mês travado)
              • valores por período: insert … on conflict, numa instrução por coluna
              • cadastro/lista: contabil_salvar linha a linha (mesma validação)
              • devolve alteradas / iguais / mantidas / sem_acesso / erros / fórmulas
```

`src/lib/contabil-lote.ts` (testado) faz o plano e soma os resultados; se o banco avisar que há
fórmulas nas linhas tocadas, a tela recalcula as dependentes daquele mês e grava com
`contabil_salvar_lote`.

### Comercial: tabela no banco, conta no navegador, regra no banco

```
comercial_servicos + comercial_precos + comercial_kits          ferramentas_tabelas (alíquotas)
              │ montarItens()                                          │ simular() · planejar
              ▼                                                        ▼
        Editor da proposta ◀──────── anexa ──────── Simulador · Planejamento · Diagnóstico
              │ insert / update (RLS)                                  │ insert / update (RLS)
              ▼                                                        ▼
        comercial_propostas ── gatilhos ──▶ totais, código, agenda, histórico do lead, auditoria
              │ enviar · contato · retorno · aceitar · recusar · situação (RPCs)
              ▼
        comercial_proposta_eventos (cópia do que foi enviado; ninguém altera)
              │ comercial_implantar(id, plano)  ← roda com a permissão da pessoa em cada módulo
              ▼
        Legalização · Contábil · Controle Legalização · Integração · Tarefas · ADM
```

- **Nenhum preço, texto ou alíquota no código.** Preços e textos vêm das tabelas `comercial_*`;
  impostos, de `ferramentas_tabelas` (chaves em `TABELAS_LEGAIS`, `src/lib/comercial/comum.ts`). O
  Comercial lê as mesmas vigências das Ferramentas, inclusive quando a pessoa não tem aquela tela.
- **A proposta guarda o preço do dia.** Os itens são copiados para `itens jsonb` com valor cheio,
  praticado e cobrado; mudar a tabela depois não altera proposta feita.
- **O que vale é o que o banco calcula.** Totais da proposta e pontuação do diagnóstico são refeitos
  em gatilho ao salvar; a mesma conta existe no navegador só para mostrar o efeito na hora.
- **A situação só muda por função.** O gatilho recusa `update` direto em `status`: enviar, aceitar,
  recusar, cancelar e reabrir passam pelas RPCs, que também cuidam do lead, do retorno e dos avisos.
- **Prospecção e Comercial em sincronia sem laço.** O retorno da proposta é uma atividade do lead;
  concluir de um lado conclui do outro. A variável de sessão `portal.comercial` evita que um gatilho
  chame o outro, e uma falha no Comercial nunca impede gravar na Prospecção.
- **Regime do cadastro.** `regimeDePartida()` traduz a coluna Tributação. "Não optante" só diz que a
  empresa está fora do Simples: a conta parte do Presumido e a tela pede para confirmar.
- **Documentos.** Proposta, contrato, diagnóstico, simulação e planejamento são HTML montado no
  navegador (`src/lib/comercial/impressao.ts`) e impresso pelo próprio navegador, sem serviço externo.
- **CNAEs.** `public/dados/cnae.json` é gerado por `scripts/gerar-cnae.ts` a partir da API do IBGE e só
  é baixado nas telas que têm a busca de CNAE.

### Legislação e ajuda

`/legislacao` carrega a lista sem o texto completo (só os campos de resumo) e procura localmente;
com 3+ letras também consulta `texto_busca` no banco (que inclui o texto). A ficha carrega o item
inteiro ao abrir. Arquivos vão para `arquivos/legislacao/<item>/…`: o item novo já nasce com id
no navegador para que os arquivos possam subir antes de salvar (e são apagados se o cadastro for
descartado). Excluir é lógico (`excluida_em`), com gatilho que só deixa quem tem
`dados.legislacao.excluir` mexer na lixeira.

---

## Fluxo de autenticação

```
/login
  └─ signInWithPassword
       ├─ credenciais inválidas → mensagem específica em português (+ atividade_login_falhou)
       ├─ perfil inexistente    → signOut + "procure o administrador"
       ├─ perfil inativo        → signOut + "acesso desativado"
       └─ sucesso → grava ultimo_acesso
                      ├─ veio de um link (?proximo=/rota?parametros) → volta para ele
                      └─ senão "/" → rotaInicial(perfil)
                                       ├─ admin  → /dashboard
                                       └─ demais → 1ª tela concedida (Dashboard, Planilha
                                                   Legalização, Controle Legalização,
                                                   Calendário, Fiscal, Contábil, DP) ou /inicio
```

Recuperação de senha: `/recuperar-senha` → e-mail → `/auth/callback` (troca o código por
sessão) → `/redefinir-senha`. A resposta é idêntica para e-mail existente ou não, para não
revelar quem tem conta no portal.

---

## Desempenho

- As planilhas carregam a base inteira (lotes de 1.000, sob a RLS) e filtram, ordenam,
  paginam e calculam fórmulas **no navegador** — é o que permite o filtro por coluna com a
  lista de valores, como no Excel, sem ida ao servidor a cada clique. Para a base atual
  (centenas de empresas) é instantâneo; se ela passar de dezenas de milhares de linhas, o
  caminho é voltar a paginar no banco só na carga inicial.
- A exportação refaz a consulta no servidor, sob a RLS, a partir dos ids filtrados — o
  navegador nunca decide quais colunas confidenciais saem no arquivo.
- Índices GIN `pg_trgm` em `razao_social` e `cnpj` para busca por trecho; índices comuns
  em `cidade`, `status`, `origem`, `codigo`.
- A busca global tem *debounce* de 350 ms.
- Edição de célula é otimista: a tela atualiza na hora e reverte se o banco recusar.
- `!inner` no join com a tabela administrativa só entra quando há filtro por campo
  confidencial — do contrário as 15 empresas sem bloco financeiro sumiriam do resultado.
