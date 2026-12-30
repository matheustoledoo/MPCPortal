# Segurança e permissões

A regra do PortalMPC: **a permissão vive no banco de dados**. A interface apenas reflete
o que o PostgreSQL já decidiu. Esconder um botão não é segurança.

---

## 1. Camadas

| Camada | Arquivo | O que impede |
| --- | --- | --- |
| 1. Middleware | `src/middleware.ts` | Navegar no portal sem sessão |
| 2. Layout do portal | `src/app/(portal)/layout.tsx` | Entrar com perfil inexistente ou inativo |
| 3. Guarda de página | cada `page.tsx` | Abrir uma tela sem a permissão exigida |
| 4. Rota de exportação | `src/app/api/exportar/route.ts` | Pedir colunas confidenciais no corpo da requisição |
| 5. Rota de criação de usuário | `src/app/api/admin/usuarios/route.ts` | Criar admin sem ser admin; conceder permissão confidencial |
| 6. **RLS no PostgreSQL** | `supabase/migrations/0006`, `0010`, `0011` | **Tudo o mais** — inclusive acesso direto à API |
| 7. Gatilhos | `0010`, `0012` e `0013` | Conceder permissão de admin a quem não é; promover-se a admin; alterar coluna fora da atribuição |

As camadas 1 a 5 existem para dar boa experiência (redirecionar, avisar). As camadas 6 e 7
são as que valem: se todas as outras falhassem, o banco continuaria devolvendo zero linhas
confidenciais e recusando as gravações indevidas.

### Permissões modulares (migration 0010)

O acesso deixou de vir da função (`role`) e passa a vir de permissões concedidas por
usuário, marcadas em checkbox pelo administrador. `admin` continua tendo tudo.

Três permissões de tela e duas de dados são **exclusivas de admin**:
`tela.administrativo`, `tela.auditoria`, `tela.configuracoes`,
`dados.administrativo.editar` e `dados.administrativo.exportar`.

Nenhum caminho concede essas chaves a outra função:

| Tentativa | O que acontece |
| --- | --- |
| Marcar o checkbox na tela | O item vem desabilitado para quem não é admin; não aparece no formulário de criação |
| `POST /api/admin/usuarios` com a chave no corpo | A rota filtra a chave antes de gravar (`PERMISSOES_SOMENTE_ADMIN`) |
| `INSERT` direto em `usuario_permissoes` pela API | Gatilho `proteger_permissoes_de_admin` levanta `42501` |
| Linha gravada por engano no banco | `pode()` no frontend recusa a chave mesmo estando na lista do usuário |
| Rebaixar um admin para gestor | Gatilho `limpar_permissoes_ao_rebaixar` apaga as chaves confidenciais |
| Promover-se a admin com `admin.usuarios.gerenciar` | `protect_profile_privileges` levanta `42501` — só admin promove admin |

E, mesmo que uma dessas barreiras caísse, `legalizacao_dados_administrativos` continua com
`FORCE ROW LEVEL SECURITY` e política exclusiva de `is_admin()`: a tela abriria vazia.

### Restrição por coluna (migration 0012)

RLS decide **linha**, não coluna. Para que "fulano só edita a coluna Alvará" fosse regra de
banco e não só de tela, o gatilho `aplicar_colunas_permitidas` compara `old` e `new` a cada
`UPDATE` em `legalizacao_empresas` e levanta `42501` citando exatamente quais colunas foram
recusadas. Lista de colunas vazia = sem restrição, para que o time inteiro siga podendo
editar a planilha.

---

## 2. Políticas de RLS

RLS habilitada em: `profiles`, `legalizacao_empresas`, `legalizacao_dados_administrativos`,
`audit_logs`, `import_logs`, `import_divergencias` e nas quatro tabelas de referência.
`legalizacao_dados_administrativos` usa ainda `FORCE ROW LEVEL SECURITY`, para que nem o
dono da tabela escape.

### `legalizacao_dados_administrativos` — a tabela confidencial

```sql
create policy dados_administrativos_admin_select on legalizacao_dados_administrativos
  for select to authenticated using (public.is_admin());
-- políticas equivalentes para insert, update e delete
```

Não existe nenhuma política que conceda acesso a não-admin. Em RLS, ausência de política
permissiva significa **negado**.

### `legalizacao_empresas` — a base geral

| Operação | Condição |
| --- | --- |
| `select` | `can_read_legalizacao()` — admin, área `legalizacao` ou `administracao` |
| `insert` / `update` | `can_write_legalizacao()` — admin ou área `legalizacao` |
| `delete` | `can_delete_legalizacao()` — admin ou **gestor** de `legalizacao` |

### `audit_logs`

`select` apenas para admin. **Não há política de insert, update ou delete** — a trilha é
imutável para qualquer cliente. As gravações acontecem por gatilhos `SECURITY DEFINER`.

### `profiles`

Cada usuário lê o próprio registro; gestores leem a própria área; admin lê todos.
O gatilho `protect_profile_privileges` levanta exceção se um não-admin tentar mudar
`role`, `area` ou `ativo` — inclusive por chamada direta à API.

### Funções auxiliares

`is_admin()`, `can_read_legalizacao()` e as demais são `SECURITY DEFINER` para poderem
ler `profiles` sem disparar recursão infinita nas políticas da própria tabela. Todas usam
`set search_path = ''` para evitar sequestro de resolução de nomes.

---

## 3. Evidências dos testes executados

Testes rodados no banco real, assumindo a identidade de cada usuário
(`set local role authenticated` + claims de JWT reais).

### 3.1 Leitura

| Usuário | Função / área | Empresas | **Dados adm.** | **Soma honorários** | Auditoria | Perfis |
| --- | --- | --: | --: | --: | --: | --: |
| `admin@portalmpc.local` | admin / administracao | 373 | **358** | **R$ 159.135,98** | 735 | 4 |
| `gestor.legalizacao@…` | gestor / legalizacao | 373 | **0** | **R$ 0,00** | 0 | 2 |
| `legalizacao@…` | colaborador / legalizacao | 373 | **0** | **R$ 0,00** | 0 | 1 |
| `fiscal@…` | colaborador / fiscal | **0** | **0** | **R$ 0,00** | 0 | 1 |

### 3.2 Escrita

| Tentativa | Admin | Gestor Legal. | Colab. Legal. | Fiscal |
| --- | --- | --- | --- | --- |
| Inserir dados administrativos | permitido | **bloqueado (RLS)** | **bloqueado (RLS)** | **bloqueado (RLS)** |
| Alterar honorário existente | permitido | **bloqueado (0 linhas)** | **bloqueado (0 linhas)** | **bloqueado (0 linhas)** |
| Editar campo geral | permitido | permitido | permitido | **bloqueado (0 linhas)** |
| Excluir empresa | permitido | permitido | **bloqueado (0 linhas)** | **bloqueado (0 linhas)** |
| Autopromover-se a admin | permitido (já é) | **exceção do gatilho** | **exceção do gatilho** | **exceção do gatilho** |
| RPC `admin_estatisticas_financeiras` | retorna dados | **"Acesso restrito a administradores."** | idem | idem |

> "bloqueado (0 linhas)" é o comportamento correto da RLS em `UPDATE`/`DELETE`: a linha
> simplesmente não existe para aquele usuário, então nada é afetado.

### 3.3 Prova do isolamento na resposta da API

Mesma empresa, mesma consulta aninhada que o PostgREST executa para
`legalizacao_empresas?select=*,legalizacao_dados_administrativos(*)`:

**Como `admin@portalmpc.local`:**

```json
{
  "razao_social": "2AF SERVICOS ADMINISTRATIVOS LTDA",
  "cnpj": "61409208000153",
  "cidade": "Jundiaí",
  "legalizacao_dados_administrativos": [{
    "valor_honorario": 350,
    "dia_vencimento": 30,
    "competencia_label": "jul/26",
    "observacoes_honorarios": "Até 3 func. Após R$ 35,00",
    "honorarios_historico": [{ "label": "jul/26", "valor": 350, "competencia": "2026-07-01" }]
  }]
}
```

**Como `legalizacao@portalmpc.local`:**

```json
{
  "razao_social": "2AF SERVICOS ADMINISTRATIVOS LTDA",
  "cnpj": "61409208000153",
  "cidade": "Jundiaí",
  "legalizacao_dados_administrativos": []
}
```

O array volta **vazio**. O usuário de Legalização não recebe os campos administrativos em
nenhuma resposta da API — não é uma coluna escondida na tela, é o banco recusando a linha.

### 3.4 Auditoria

Com valores distintos por usuário (para não cair na proteção "nada mudou → não registra"):

| Usuário | UPDATE afetou linha | Registros de auditoria criados | Atribuído a |
| --- | --- | --: | --- |
| admin | sim | 1 | `admin@portalmpc.local` |
| legalizacao | sim | 1 | `legalizacao@portalmpc.local` |
| fiscal | não | 0 | — |

Todos os testes de escrita rodaram dentro de transações revertidas. Verificação posterior
confirmou **0 registros com resíduo de teste** e os totais intactos
(373 empresas / 358 blocos administrativos / R$ 159.135,98).

---

## 4. Exportação para Excel

`POST /api/exportar` monta o universo de colunas permitidas **no servidor**:

```ts
const permitidas = administrador ? TODAS_COLUNAS : COLUNAS_GERAIS;
const pedidas = permitidas.filter((c) => corpo.colunas.includes(c.campo));
```

O cliente escolhe apenas **dentro** do que já lhe é permitido. Um usuário comum que
forjasse `{"colunas": ["valor_honorario"]}` receberia uma planilha sem essa coluna — e,
mesmo se passasse, a RLS devolveria nulo no join.

Filtros por campo confidencial também são descartados para não-admin, evitando inferir
valores por tentativa e erro.

Cada exportação grava um registro `EXPORT` em `audit_logs` com usuário, quantidade de
registros, colunas e se incluiu dados administrativos. O arquivo gerado traz uma aba
**Informações** com essa mesma procedência.

---

## 5. Chaves e segredos

- A `service_role` **nunca** aparece no navegador. Ela é usada em dois lugares, ambos fora do
  alcance do cliente: os `scripts/` de linha de comando e a rota `POST /api/admin/usuarios`,
  que roda no servidor Node porque criar conta no Supabase Auth exige essa chave.
- O cliente do navegador usa apenas `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- `protect_profile_privileges` deixa passar escritas **sem sessão** (`auth.uid()` nulo), que é
  como a `service_role` opera — quem tem essa chave já contorna a RLS inteira, então o gatilho
  não estava protegendo nada nesse caminho, só quebrando a criação de usuário (migration `0013`).
  Para qualquer sessão de usuário as regras seguem idênticas: veja 7.2.
- `.env.local` está no `.gitignore`.
- As planilhas de origem (`data/planilhas/*.xlsx`) e os SQL gerados a partir delas estão
  no `.gitignore`: contêm dados reais de clientes e honorários.

### Edge Function `importar-legalizacao`

Usada apenas na carga inicial, para que a `service_role` permanecesse dentro do Supabase
em vez de trafegar pelo ambiente de execução. **Após a importação a função foi desativada**:
foi redeployada com `verify_jwt = true` e corpo que responde `410 Gone`. Verificado:
requisição de escrita agora retorna **401** no gateway.

O código-fonte da versão funcional está em
`supabase/functions/importar-legalizacao/index.ts` e exige o segredo `IMPORT_TOKEN`
configurado no projeto — sem ele, a função recusa toda requisição.

---

## 6. Pendências de segurança

| Item | Situação | Ação recomendada |
| --- | --- | --- |
| **Proteção contra senhas vazadas** | Desligada | Ativar em Supabase → Authentication → Policies (checagem no HaveIBeenPwned) |
| **Senhas dos usuários de teste** | Senhas iniciais conhecidas | Trocar no primeiro acesso ou remover as contas `@portalmpc.local` antes de produção |
| Helpers `SECURITY DEFINER` expostos a `authenticated` | Por design | Cada um devolve apenas o status do próprio chamador; `authenticated` precisa de `EXECUTE` para a RLS funcionar. Nenhuma função é executável por `anon`. |
| MFA para administradores | Não configurado | Avaliar TOTP no Supabase Auth quando o portal for para produção |
| **`service_role` exposta em conversa** | A chave foi colada em texto durante o desenvolvimento | **Rotacionar** em Supabase → Project Settings → API e atualizar o `.env.local` |
| **Senha do admin real compartilhada em conversa** | A senha de `adm@metaplanocontabil.com.br` circulou em texto | Trocar pelo próprio portal (Perfil) no primeiro acesso |
| Contas importadas do app antigo | Nascem sem permissão, com senha aleatória e e-mail sugerido | Conferir o e-mail (Usuários → Alterar e-mail) e usar "Redefinir senha" só ao liberar o acesso |

O linter de segurança do Supabase não aponta nenhuma tabela sem RLS nem nenhuma função
executável por `anon`. As migrations `0001`–`0023` estão aplicadas.

---

## 6.1 Recriação no projeto MetaPlano (outubro/2026)

O banco foi recriado do zero no projeto `MetaPlano` a partir das migrations deste repositório.
Os controles críticos foram verificados de novo no banco novo, por impersonação e revertidos:

| Verificação | Resultado |
| --- | --- |
| Login real (`/auth/v1/token`) das 5 contas | HTTP 200 nas cinco; senha errada → HTTP 400 |
| Gestor recebe `tela.administrativo` por INSERT direto | `42501` |
| Colaborador muda o próprio papel para admin | `42501` |
| Colaborador tenta rebaixar o admin | 0 linhas afetadas — a RLS esconde a linha |
| Rebaixar `adm@metaplanocontabil.com.br` por manutenção | permissões confidenciais 5 → 0 |
| Funções executáveis por `anon` | 0 |

Depois da recarga das planilhas (373 empresas, 358 registros administrativos), o
isolamento dos dados confidenciais foi conferido de novo, agora com os dados reais:

| Quem consulta | Empresas | Dados administrativos |
| --- | --- | --- |
| Colaborador da Legalização | 373 | **0** |
| Admin (`adm@metaplanocontabil.com.br`) | 373 | 358 (R$ 159.135,98) |
| Sem login (`anon`) | `42501` — sem privilégio na tabela | `42501` |

As demais evidências das seções 3 e 7 foram colhidas no projeto anterior, com o mesmo
schema e os mesmos dados.

## 7. Evidências do modelo modular (migrations 0010–0014)

Testes executados por impersonação (`request.jwt.claims` com o `sub` de cada usuário),
todos revertidos ao final — o banco ficou no estado anterior.

### 7.1 Permissões exclusivas de admin

`INSERT` direto em `usuario_permissoes`, sem passar pela interface:

| Tentativa | Resultado |
| --- | --- |
| gestor → `tela.administrativo` | `42501` A permissão "tela.administrativo" é exclusiva de administradores. |
| gestor → `tela.auditoria` | `42501` idem |
| gestor → `tela.configuracoes` | `42501` idem |
| colaborador → `dados.administrativo.editar` | `42501` idem |
| colaborador → `dados.administrativo.exportar` | `42501` idem |
| colaborador → `tela.dashboard` (não confidencial) | concedida, como esperado |

Rebaixar um admin para gestor apagou **5 de 5** permissões confidenciais dele
(`limpar_permissoes_ao_rebaixar`).

### 7.2 Escalada de privilégio

| Tentativa | Resultado |
| --- | --- |
| Colaborador muda o próprio `role` para `admin` | `42501` Apenas administradores podem alterar função, área ou status. |
| Delegado (`admin.usuarios.gerenciar`) promove outro a admin | `42501` Apenas administradores podem promover outro usuário a administrador. |
| Delegado promove a si mesmo a admin | `42501` idem |
| Delegado troca o **time** de alguém | permitido — é justamente o que a delegação existe para fazer |

### 7.3 Visibilidade por usuário

Contagens obtidas com a sessão de cada um:

| Usuário | Empresas | Registros ADM | Colegas | Atribuições |
| --- | --: | --: | --: | --: |
| `admin@portalmpc.local` | 373 | **358** | 4 | 0 |
| `gestor.legalizacao@portalmpc.local` | 373 | **0** | 4 | 0 |
| `legalizacao@portalmpc.local` | 373 | **0** | 4 | 0 |
| `fiscal@portalmpc.local` | **0** | **0** | 4 | 0 |

O bloco financeiro continua invisível para todo mundo que não é admin, e o time Fiscal não
alcança nem a base geral. Os quatro enxergam os colegas — necessário para exibir de quem é
cada responsabilidade.

### 7.4 Restrição por coluna

Colaborador com a coluna `alvara` atribuída:

| Ação | Resultado |
| --- | --- |
| `update ... set alvara = 'SIM'` | permitido |
| `update ... set cidade = '...'` | `42501` Você não tem atribuição para alterar: cidade. Suas colunas são: alvara. |
| Mesma coluna, sem nenhuma restrição cadastrada | permitido |

### 7.5 Ciclo de vida de uma atribuição

Atribuição mensal com prazo em 3 dias e alerta de 5:

- `minhas_atribuicoes()` devolveu `situacao: "proxima"`, `dias_restantes: 3`.
- `concluir_atribuicao()` moveu o prazo de `2026-08-09` para `2026-09-09` — exatamente um mês.
- Usuário de outro time tentando concluir: `42501` Somente o responsável pode concluir esta atribuição.
- Usuário sem `admin.atribuicoes.gerenciar` tentando criar: recusado pela RLS.

### 7.6 Controle Geral (migration 0015)

`legalizacao_processos` tem RLS com permissão própria por operação: `tela.processos` para
ler, `dados.processos.criar` / `.editar` / `.excluir` para escrever. A semeadura espelhou o
acesso que cada um já tinha na base de Legalização.

| Verificação | Resultado |
| --- | --- |
| Colaborador de Legalização cria processo | permitido |
| Fiscal (sem `tela.processos`) lista processos | **0 linhas** |
| Fiscal tenta criar processo | `42501` recusado pela RLS |
| Valor fora de toda lista (`Habite-se`, `Secretaria de Obras`) | aceito e gravado |
| Promover valor digitado a opção do time | permitido com `dados.opcoes.gerenciar` |
| Lançar informando só o CNPJ pontuado | vínculo com a empresa criado pelo gatilho, razão social corrigida pelo cadastro |
| Contador na base principal após criar / concluir | `1 → 0`, com o prazo mais próximo acompanhando |
| Situação do prazo | `atrasado` / `atencao` conforme as duas regras do Excel |

`buscar_empresas_para_processo` e `processos_estatisticas` são `SECURITY DEFINER` e checam
`can_read_legalizacao()` / `pode_ler_processos()` na primeira linha do corpo — um usuário sem
acesso recebe lista e painel vazios, não um erro que revele a existência dos dados.

### 7.7 Fórum, notificações e planilha personalizável (migrations 0016, 0018, 0019)

Impersonação com dois colaboradores temporários, revertida ao final (outubro/2026):

| Verificação | Resultado |
| --- | --- |
| Sem `tela.forum`: lista posts / publica | **0 linhas** / recusado pela RLS |
| Com `tela.forum`, publica informando outro autor | gravado com o **próprio** `autor_id` (gatilho `forum_posts_preparar`) |
| Edita post de outra pessoa | **0 linhas** afetadas |
| Troca o autor do próprio post | ignorado — o gatilho mantém o autor original |
| Fixa post sem `dados.forum.moderar` | ignorado |
| Lê notificações de outra pessoa | **0 linhas** |
| Cria notificação direto na tabela | recusado — só o banco escreve (gatilhos e funções `SECURITY DEFINER`) |
| Cria coluna da equipe sem `dados.planilha.colunas` | recusado |
| Grava preferências de tela de outra pessoa | recusado |
| `anon` em `forum_posts`, `calendario_regras`, `integracoes` | **0 linhas** |

Colunas da equipe na Planilha ADM (`tabela = 'legalizacao_dados_administrativos'`) só são
vistas e criadas por admin — a mesma barreira dos dados confidenciais.

### 7.8 Calendário e Integração de Clientes (migrations 0017, 0022, 0023)

| Verificação | Resultado |
| --- | --- |
| Sem nenhuma permissão: obrigações / integrações | **0** / **0** linhas; `integracao_atualizar_ficha()` devolve nulo (RLS) |
| Só `tela.calendario` (time Fiscal) | vê as 16 obrigações do Fiscal e **0** dos outros departamentos |
| Só `tela.calendario`: cria obrigação | recusado |
| Conclui item em nome próprio / em nome de outra pessoa | permitido / recusado |
| `dados.calendario.gerenciar`: cria no próprio departamento / em outro | permitido / recusado |
| Integração: grava o roteiro do próprio departamento / de outro | permitido / recusado |
| Ficha comum: dois departamentos salvando campos diferentes | mesclada (`ficha || campos`), ninguém sobrescreve ninguém |
| Finalizar | `finalizado_em` e `finalizado_por` carimbados pelo gatilho |
| Colaborador sem `gerenciar` reabre ou altera roteiro finalizado | `42501` (gatilho `integracao_proteger_finalizado`) |
| Departamentos que a pessoa não vê | só a situação, por `integracoes_resumo()` — nunca o conteúdo |

A partir da `0023`, compromisso com data no passado (e que não se repete) não gera aviso de
"designado para você" — a importação do histórico do app antigo não inunda o sino de ninguém.

### 7.9 Rotas

`middleware.ts` + `podeAcessarRota()`: sem sessão, toda rota do portal redireciona para o
login (conferido em `/calendario`, `/integracao-clientes`, `/forum`, `/notificacoes`,
`/controle-legalizacao`, `/usuarios`, `/referencias`, `/inicio`, `/dashboard`); o destino
volta inteiro depois do login. As telas exclusivas de admin continuam barradas no servidor
por `ehAdmin()` antes de qualquer consulta.

---

## 8. Evolução de novembro/2026

### 8.1 O que cada tabela nova exige

| Tabela | Ler | Escrever |
| --- | --- | --- |
| `calendario_eventos` (módulos) | o próprio (responsável/participante) sempre; os demais com `tela.calendario` **e** a permissão do módulo de origem, se não for privado | só pelos gatilhos dos módulos; escrita direta apenas para `modulo = 'calendario'` |
| `tarefas` e filhos | responsável, quem criou, ou `tela.tarefas` se não for privada | responsável, quem criou, ou `dados.tarefas.gerenciar` (não privada); histórico só por gatilho |
| `prospeccao_*` | `tela.prospeccao` | `dados.prospeccao.editar`; excluir lead com `dados.prospeccao.excluir`; etapas só admin |
| `chat_*` | só participantes ativos da conversa | mensagem: `tela.chat` + participar; conversas e participantes só pelas funções |
| `conhecimento_*` | `tela.conhecimento` (rascunho: autor e editores) | `dados.conhecimento.editar` / `.excluir`; favoritos, avaliação e progresso são de cada um |
| `ferramentas_tabelas` | `tela.ferramentas` | **só administrador** |
| `ferramentas_calculos` | o próprio usuário | o próprio usuário |
| `empresa_movimentacoes` | quem lê a Legalização | só **inserção**; sem política de UPDATE/DELETE e com gatilho que recusa alteração |
| `empresa_documentos` | quem lê a Legalização | quem edita; remove quem enviou ou o admin |
| `planilha_colunas` | — | **só administrador** (`is_admin()`), independentemente de `dados.legalizacao.editar` |
| `legalizacao_empresas` (DELETE) | — | **só administrador**; os demais inativam |
| `storage.objects` (bucket `arquivos`) | `arquivo_acesso(nome, false)`: decide pela pasta (`chat/<conversa>`, `tarefas/<tarefa>`, `conhecimento/<artigo>`, `empresas/<empresa>`) | `arquivo_acesso(nome, true)`; lista de MIME e 25 MB por arquivo no próprio bucket |

Conteúdo da base de conhecimento é guardado como dado estruturado (blocos), nunca HTML;
links passam por validação de protocolo (`http/https`) e vídeos externos só são incorporados
de YouTube/Vimeo.

### 8.2 Testes executados (11/11/2026)

Rodados no banco de produção dentro de uma transação desfeita ao final (`raise exception`),
personificando usuários reais por `request.jwt.claims` + `set local role authenticated`.
Nenhum dado de teste ficou gravado.

| Cenário | Resultado |
| --- | --- |
| Gestor cria tarefa com prazo para um colaborador | 1 evento em `calendario_eventos` (`modulo = tarefas`), na data do prazo |
| A tarefa na agenda do colaborador atribuído | aparece em `agenda_periodo()` chamada por ele; 1 notificação gerada |
| Alterar o prazo da tarefa | o **mesmo** evento muda de data (continua 1, sem duplicar) |
| Colaborador conclui pelo calendário (`agenda_concluir`) | tarefa `concluido`, evento `concluido`, 3 linhas no histórico da tarefa |
| Processo de legalização com prazo | 1 evento (`modulo = processos`) na data do prazo |
| Ação de prospecção agendada | 1 evento (`modulo = prospeccao`) com link `/prospeccao?lead=…`; `proxima_acao_em` do lead atualizada |
| Usuário sem `tela.prospeccao` consulta leads | 0 linhas |
| Mensagem com arquivo entre dois usuários | o destinatário lê a mensagem e passa em `arquivo_acesso`; não lidas = 2 após duas mensagens, 0 depois de ler |
| Terceiro usuário na mesma conversa | lê 0 mensagens, não abre o arquivo e é barrado ao escrever (RLS) |
| Histórico do chat | as mensagens permanecem; a apagada pelo autor fica como registro sem texto; a busca encontra a resposta |
| Participante removido tenta voltar ao grupo ou virar admin por UPDATE direto | sem efeito (gatilho `chat_participante_proteger`, migration 0032); marcar como lida continua funcionando |
| Gestor (não admin) cria coluna em `planilha_colunas` | **recusado** pela RLS |
| Administrador cria coluna | permitido |
| Colaborador muda a tributação para HÍBRIDO | movimentação automática "Alteração de regime tributário" (de → para), em nome de quem alterou |
| Administrador tenta alterar uma movimentação | nenhuma linha alterada |
| Inativar empresa | `situacao = inativa`, `status = INATIVO`, data e motivo gravados, cadastro preservado, movimentação "Saída de empresa" |
| Reativar | volta a `ativa`/`ATIVO`, movimentação "Reativação"; a saída anterior continua no histórico |
| Calculadoras | 30 testes com valores conhecidos (`npm test`) |

No navegador (Chromium, build de produção), login e as telas `/inicio`, `/tarefas`,
`/prospeccao`, `/chat`, `/conhecimento`, `/ferramentas` (INSS de R$ 3.000,00 = R$ 248,60; DAS
do Anexo I com RBT12 de R$ 300.000,00 e receita de R$ 25.000,00 = R$ 1.330,00),
`/ferramentas/tabelas`, `/calendario` (mês, semana, dia), `/legalizacao` (abas da carteira),
`/controle-legalizacao` e `/usuarios` abriram sem erro de console, também na largura de
celular.

### 8.3 Avisos do Supabase que continuam abertos

- **Funções `SECURITY DEFINER` chamáveis por usuários logados** (aviso, não erro): é
  intencional — cada uma confere a permissão antes de agir (`tem_permissao`, `is_admin`,
  `chat_participa`…) e `anon` não tem `EXECUTE`.
- **Proteção contra senhas vazadas desligada**: ligue em *Authentication → Policies* no painel
  do Supabase (não é configurável por migration).

## 9. Módulo Contábil (dezembro/2026 — migrations 0033 a 0036)

### 9.1 Regras

| Tabela | Leitura direta | Escrita direta |
| --- | --- | --- |
| `contabil_abas`, `contabil_colunas` | quem tem `tela.contabil` | só administrador do Contábil |
| `contabil_empresas`, `contabil_linhas` | só administrador do Contábil | só administrador do Contábil |
| `contabil_acessos` | a própria linha ou o administrador do Contábil | via `contabil_definir_acesso` |

Os demais usam as RPCs (`contabil_planilha`, `contabil_salvar`, `contabil_anotar`,
`contabil_incluir_empresa`, `contabil_incluir_linha`, `contabil_excluir`,
`contabil_definir_categoria`, `contabil_revelar`), todas com `anon` sem `EXECUTE`.
Administrador do Contábil = `is_admin()` ou (`tela.contabil` e `dados.contabil.admin`). Ele
não pode restringir outro administrador, e só o administrador geral concede a tela do
Contábil ou o perfil de administrador do Contábil (tela Usuários).

A aba **Senhas — sistemas financeiros** é restrita: só aparece para quem a recebe em Acessos.
Mesmo assim, login e senha saem mascarados em `contabil_planilha`; o valor só é devolvido por
`contabil_revelar`, que exige "ver senhas" e grava `ADMIN_READ` na auditoria. Todas as tabelas
do Contábil têm o gatilho `registrar_auditoria`.

### 9.2 Testes executados (10/12/2026)

`supabase/testes/contabil_acessos.sql`, em transação desfeita, simulando o JWT de dois
usuários reais:

- acesso padrão: vê 8 abas (sem Senhas), não lê as tabelas direto (0 linhas), não define
  acessos, não inclui empresa, não cria coluna;
- administrador do Contábil: `contabil_sou_admin()` verdadeiro, lista membros, define acesso;
- membro restrito (3 abas, responsável LUZIA, RBT12 oculta, ECD só leitura): recebe 97 empresas,
  todas da LUZIA; a coluna oculta não vem nem nos dados; gravar ECD ou RBT12 é recusado; gravar
  OBS funciona; abrir aba não liberada é recusado; nenhuma senha em claro; revelar é recusado;
- empresa nova na Legalização: 1 notificação criada, aparece nas pendências, sai delas ao
  incluir, a notificação é concluída e o cadastro fica ligado.

Depois do teste: nenhum acesso, permissão ou empresa de teste ficou no banco.

### 9.3 Telas do módulo e integração (migration 0036)

As telas novas (Painel, Fechamento, Obrigações, Empresas, Ficha 360, cartão do Início, busca
global) não leem tabelas: usam `contabil_planilha`, `contabil_ficha`, `contabil_resumo`,
`contabil_busca`, `contabil_id_da_legalizacao` e `contabil_tabelas`, todas SECURITY DEFINER com
`anon` sem `EXECUTE` e aplicando `contabil_acesso_efetivo()` (abas, colunas ocultas, empresas
visíveis). Colunas do tipo senha **nunca** saem na Ficha 360, nem para administradores — elas
continuam só em `contabil_revelar`. O histórico da ficha mostra só alterações de colunas que a
pessoa pode ver. O bloco da Legalização na ficha só vem para quem tem `tela.legalizacao`.

Os eventos que o Contábil publica na agenda central (prazos de encerramento) levam
`permissao = 'tela.contabil'`. Gravações do quadro de fechamento e do "Marcar entregue" passam
por `contabil_salvar`, com as mesmas regras de coluna só leitura.

`supabase/testes/contabil_modulo.sql` (10/12/2026, transação desfeita):

- sem a tela do Contábil: ficha recusada; resumo `null`; busca vazia; atalho da Legalização `null`;
- membro restrito (só matriz, só LUZIA, RBT12 oculta): ficha com 1 aba; RBT12 não aparece nos
  dados, nas colunas nem no histórico; ficha de empresa de outra carteira recusada; atalho da
  Legalização para empresa de outra carteira `null`; nenhum resultado da busca fora da LUZIA;
  resumo calculado só sobre a carteira dele (92 empresas).

### 9.4 Contábil por mês, responsáveis e obrigações (migration 0037)

| Tabela | Leitura direta | Escrita direta |
| --- | --- | --- |
| `contabil_valores` (valor de cada coluna por mês/trimestre/ano) | só administrador do Contábil | só administrador do Contábil |
| `contabil_competencias` (meses travados) | quem tem `tela.contabil` | via `contabil_travar_mes` (administrador) |
| `contabil_obrigacoes` | `tela.contabil` + empresa visível no acesso da pessoa | administrador; demais via `contabil_salvar_obrigacao` / `contabil_concluir_obrigacao` (responsável, quem criou ou quem edita a planilha) |

- Todos os valores por período passam por `contabil_planilha(aba, competencia)`,
  `contabil_salvar` / `contabil_salvar_lote` (até 5000 itens) e `contabil_serie`, com as mesmas
  regras de abas, colunas e empresas do acesso de cada pessoa. Mês travado recusa gravação nas
  colunas por período.
- Só o administrador do Contábil muda escopo de coluna, trava meses, altera os prazos da Reinf
  (`contabil_salvar_config`) e substitui funções (`contabil_transferir_carteira`). O destino da
  carteira precisa ser usuário ativo com o time ou a tela do Contábil.
- Funções internas (carimbo, resolvedor de responsável, propagação de nome, gravação na célula de
  origem) não têm `EXECUTE` para `authenticated`; as RPCs não têm para `anon`.
- Backup das colunas antes da conversão: `contabil_backup_0037` (RLS ligado, sem política: só o
  banco lê).

Teste `supabase/testes/contabil_periodos.sql` (16/12/2026, transação desfeita), com uma
colaboradora e o administrador reais: a colaboradora lê 0 linhas de `contabil_valores` direto, não
trava mês nem substitui funções; o valor gravado em 2030-01 não aparece em 2030-02 (mês novo
começa zerado); fórmula gravada volta com valor e fórmula; mês travado recusa gravação; a
substituição total moveu as 97 empresas da colaboradora para a outra pessoa. Conferido depois que
nada ficou no banco.

## 10. Monitoramento de atividade (migration 0038)

### 10.1 Quem vê e quem grava

| Tabela | Leitura direta | Escrita direta |
| --- | --- | --- |
| `atividade_sessoes` (uma por aba: início, fim, IP, navegador, aparelho, segundos por estado) | só administrador geral (`is_admin()`) | ninguém — só pelas RPCs `atividade_*` |
| `atividade_minutos` (estado de cada minuto por pessoa: ativo, ocioso, segundo plano) | só administrador geral | ninguém — só por `atividade_pulso` |
| `atividade_eventos` (login, logout, abriu, tela, clique, erro, login falhou) | só administrador geral | ninguém — só pelas RPCs |
| `monitoramento_config` (expediente) | só administrador geral | via `monitor_salvar_expediente` (administrador geral) |

- **Coleta:** `atividade_iniciar`, `atividade_pulso` e `atividade_encerrar` são `SECURITY DEFINER`
  com `auth.uid()`: cada pessoa só grava sobre ela mesma. Pulso numa sessão de outra pessoa, encerrada
  ou parada há mais de 30 min responde `{"nova": true}` e não grava nada. Pelo pulso só entram os
  tipos `pagina`, `clique` e `erro`, com tamanho limitado. `anon` não executa essas funções.
- **Senha errada:** `atividade_login_falhou` é a única chamável por `anon` (a pessoa ainda não
  entrou). Grava só o e-mail digitado, o IP e o navegador — nunca a senha — e tem limite (30 por
  e-mail e 300 no total por hora).
- **Painel:** todas as `monitor_*` começam por `monitor_exigir_admin()` e recusam quem não é
  administrador geral. A página `/monitoramento` também confere `ehAdmin` e manda para `/sem-acesso`.
  A permissão `admin.monitoramento` está em `PERMISSOES_SOMENTE_ADMIN` e **não** está no catálogo:
  não aparece na tela de Usuários e não pode ser concedida a ninguém.
- **Nenhuma chave administrativa no navegador:** o rastreador e o painel usam o cliente comum
  (chave publicável + sessão do usuário); a decisão é do banco.

### 10.2 O que é registrado e o que não é

| Registrado | Não registrado |
| --- | --- |
| login, saída, abertura de aba, aparelho, navegador, resolução, IP | o que se digita em qualquer campo, busca ou senha |
| estado de cada minuto (ativo, ocioso, segundo plano) | conteúdo de mensagens (a tela de Mensagens tem `data-sem-rastreio`) |
| tela aberta (endereço sem parâmetros de busca, título da página) | valores de células, documentos ou arquivos |
| rótulo do botão/link/aba clicado (e-mails e números com 5+ dígitos mascarados; dentro de tabelas, só "Item de tabela") | movimento do mouse, teclas, capturas de tela |
| erros de tela (até 5 por página) | nada fora do portal |

As alterações de dados (criou, editou, excluiu, com antes × depois) vêm de `audit_logs`, que já
existia (migration 0004). A gravação de `profiles.ultimo_acesso` em cada login não conta como
"edição" nos totais.

**Retenção:** cliques são apagados depois de ~13 meses (400 dias); sessões, minutos e os demais
eventos ficam. Se a empresa definir outro prazo, basta ajustar o intervalo em `atividade_iniciar`.

**Alertas** (`monitor_alertas`, só leitura): senha errada, uso fora do expediente (padrão
08:00–18:00, seg a sex, editável na aba Segurança), aparelho novo, IP novo, IPs diferentes ao mesmo
tempo, muitas exclusões, exportações, acesso a dado confidencial e erros de tela. São sinais para
conferir, não conclusões.

### 10.3 LGPD e transparência

O monitoramento trata dados pessoais de quem trabalha no escritório (IP, horários, aparelho, o que
fez no sistema). A finalidade é a segurança e a gestão do próprio sistema da empresa, e o que se
coleta foi reduzido ao necessário (nada do que é digitado). Recomendação: **informar a equipe** —
por exemplo no regulamento interno ou num comunicado — de que o uso do portal é registrado, o que é
registrado e por quanto tempo, e limitar o acesso ao painel ao administrador geral (como está).

### 10.4 Testes executados (17/12/2026)

`supabase/testes/monitoramento.sql`, em transação desfeita no final, com usuários reais simulados
pelo JWT: a colaboradora grava o próprio pulso, lê 0 linhas das tabelas direto, não insere direto,
não abre o resumo nem os registros (recusado), e o pulso na sessão de outra pessoa volta
`{"nova": true}`; `anon` não inicia sessão; o administrador vê o resumo (1 login, 1 tela, 1 clique),
a pessoa online, o IP do dia (primeiro IP do `x-forwarded-for`), a senha errada, os registros e os
alertas. Conferido depois que nada ficou no banco.

Os testes de tela rodaram com o rastreador interceptado (as chamadas `atividade_*` respondidas
pelo próprio teste), para não gravar atividade de teste no banco.

Os avisos do Supabase para as funções novas são os mesmos `SECURITY DEFINER` das demais RPCs do
portal; `atividade_login_falhou` liberada para `anon` é intencional (ver 10.1).

---

## 11. Dezembro/2026 — lote do Contábil, Meu perfil e Legislação (migrations 0039 a 0042)

### 11.1 Preencher em lote (`contabil_preencher`, 0039)

- `SECURITY DEFINER`, mas refaz as checagens de `contabil_salvar`: aba visível, `pode_editar`,
  coluna visível e fora de `colunas_leitura`, nada de `segredo`, `soma`, `prazo`, `referencia` ou
  `acumulado`, fórmulas recusadas, mês travado recusado, empresas fora da carteira da pessoa
  ignoradas (contadas em `sem_acesso`). Limites: 3.000 empresas e 60 colunas por chamada.
- Cada célula alterada entra em `audit_logs` pelo gatilho já existente.
- `contabil_valor_atual` (interna) não é executável por `authenticated`.
- Teste: `supabase/testes/contabil_lote.sql` (resultado de 22/12/2026 no cabeçalho), em transação
  desfeita: colaboradora só alcança as empresas dela, mês travado recusado, aba Senhas recusada,
  pessoa sem a tela recusada, 12 registros de auditoria.

### 11.2 Meu perfil (0040)

- Nenhuma permissão nova: a política `profiles_update_proprio` e o gatilho
  `protect_profile_privileges` continuam valendo (ninguém muda a própria função, área ou situação).
- Regras de formato no banco: telefone e WhatsApp só dígitos, ramal até 8 dígitos, aniversário
  `MM-DD` (o ano não é guardado), cargo até 80, cor da capa `#RRGGBB` e **a foto precisa estar em
  `avatares/<o próprio id>/`** — ninguém aponta a foto de outra pessoa.
- Os contatos ficam visíveis para quem está ativo no portal (a mesma regra de leitura de
  `profiles` desde a 0010); a tela avisa isso.

### 11.3 Legislação e ajuda (0041, 0042)

| Tabela | Ler | Gravar |
|---|---|---|
| `legislacao_normas` | `tela.legislacao` (itens na lixeira: só quem tem `dados.legislacao.excluir`) | inserir/alterar: `dados.legislacao.editar`; lixeira e restauração: `dados.legislacao.excluir`; **sem DELETE** |
| `legislacao_favoritos` | a própria pessoa | a própria pessoa, com a tela |
| arquivos `legislacao/<item>/…` | `tela.legislacao` | `dados.legislacao.editar` |

- O gatilho `legislacao_carimbo` grava autor e data, normaliza campos, monta o índice de busca e
  impede: quem só edita mexer na lixeira, quem só exclui alterar o conteúdo, e alterar item que
  está na lixeira. Inclusão entra em `audit_logs`; lixeira e restauração também (sem copiar o
  texto, que pode ser longo).
- `link_oficial` só aceita `http(s)://` (no banco e na tela).
- `arquivo_acesso` ganhou o ramo `legislacao`; os demais ramos ficaram idênticos.
- A busca global continua sem `SECURITY DEFINER`: a Legislação só aparece para quem tem a tela.
- Teste: `supabase/testes/legislacao.sql` (resultado de 22/12/2026 no cabeçalho) — leitor não
  cadastra nem altera, editor não manda para a lixeira, ninguém apaga de vez, lixeira some para
  quem não pode excluir, link `javascript:` recusado, arquivos com leitura/escrita certas e a pasta
  `conhecimento` intacta, sem a tela não vê nada; 3 registros de auditoria.

Testes de tela (22/12/2026) com dados reais e **toda escrita interceptada** no navegador: seleção
com Shift, lote jan–out na planilha e no Fechamento (seção inteira, 365 empresas × 10 meses),
mapa do ano, ficha, perfil e Legislação (editor aberto e descartado). Nenhuma gravação chegou ao
banco além do `ultimo_acesso` do login, também bloqueado no teste.

---

## 12. Comercial (dezembro/2026 — migrations 0043 e 0044)

### 12.1 Quem vê e quem grava

| Dado | Ler | Gravar |
|---|---|---|
| Preços, kits, textos, questionários, pacotes de CNAE | `tela.comercial` | `dados.comercial.tabelas`; **sem DELETE** |
| Metas | `tela.comercial` | só administrador |
| Simulações, planejamentos, diagnósticos | `tela.comercial` (na lixeira: só `dados.comercial.excluir`) | `dados.comercial.editar`; lixeira: `dados.comercial.excluir`; **sem DELETE** |
| `comercial_propostas` | idem; as **restritas**, só administrador | idem; a situação, só pelas funções |
| `comercial_proposta_eventos` | quem vê a proposta | ninguém pela API (só as funções) |
| Carteira (`comercial_carteira()`) | só administrador (`is_admin()`), na página e no banco | não grava |
| Arquivos `comercial/<proposta>/…` | quem vê a proposta | quem vê a proposta e tem `dados.comercial.editar` |

- Nenhuma das quatro permissões é concedida por padrão. `admin.comercial.carteira` não está no
  catálogo: não pode ser marcada para ninguém na tela de Usuários.
- **O honorário atual do cliente continua confidencial.** Ele aparece só na Carteira e no aviso da
  proposta de reajuste, ambos lidos com a sessão de um administrador. A proposta de reajuste nasce
  **restrita**, não copia o honorário de hoje e só pode ficar com um administrador como responsável.
- **Implantar não aumenta o poder de ninguém.** `comercial_implantar` roda com a permissão de quem
  clicou (sem `SECURITY DEFINER`): sem a permissão de criar empresa, processo, tarefa ou de incluir
  no Contábil, aquela parte é recusada e nada é gravado. O honorário na Planilha ADM só entra pela
  mão de um administrador, e a proposta registra apenas que foi gravado, sem o valor.
- **Receita do Contábil** (`comercial_faturamento`): só responde a quem também enxerga a coluna
  Faturamento no Contábil; para os demais devolve `permitido: false`.
- **Situação protegida.** `update` direto em situação, versão, datas de envio e resposta, motivo ou
  implantação é recusado por gatilho; proposta encerrada só aceita nota interna, vínculos e anexos.
- **Falha isolada.** Os gatilhos que ligam Prospecção e Comercial registram aviso e deixam a outra
  tela gravar: um erro no Comercial não derruba a Prospecção.
- Objetos que já existiam e foram estendidos, sem mudar os ramos antigos: `agenda_rotulo_modulo`,
  `agenda_concluir`, `busca_global`, `arquivo_acesso`, uma política **a mais** de leitura em
  `ferramentas_tabelas` (quem tem o Comercial lê as alíquotas) e um gatilho em
  `prospeccao_atividades`.

### 12.2 O que não está no repositório

O repositório é público. Preços, honorários, textos do escritório, questionário e pacotes de CNAE
ficam só no banco e em arquivos ignorados pelo Git (`data/planilhas/`, `data/comercial/`,
`supabase/seed/comercial/`). Testes e exemplos usam valores inventados.

### 12.3 Consulta externa

O botão "Preencher com os dados da Receita" envia **apenas o CNPJ digitado** à BrasilAPI, quando a
pessoa clica (a mesma consulta já usada em Ganho de capital). Mensagens de WhatsApp e e-mail abrem no
aplicativo da pessoa: o portal não envia nada sozinho. Os documentos são montados no navegador, com
todo texto digitado escapado antes de virar HTML.

### 12.4 Testes executados (24/12/2026)

`supabase/testes/comercial.sql`, no banco de produção, em transação desfeita (resultado no cabeçalho
do arquivo). As contagens das tabelas envolvidas ficaram idênticas antes e depois.

| Situação | Resultado |
|---|---|
| Sem `tela.comercial` | não vê serviço, proposta nem painel; não cria |
| Só leitura | não cria proposta, não altera preço |
| Mudar a situação por `update` | recusado |
| Retorno no passado, recusa sem motivo, alterar proposta encerrada | recusados |
| Implantar sem permissão da Legalização, do Contábil ou de ADM | recusado em cada módulo |
| Implantar duas vezes | não repete empresa nem integração |
| Proposta restrita | invisível para quem não é administrador, inclusive o arquivo anexado |
| Carteira e faturamento sem acesso | recusados |
| Excluir o lead | a proposta continua, sem o vínculo |

Avisos do Supabase depois das migrations: nenhum tipo novo. As 9 funções `SECURITY DEFINER` do
Comercial liberadas para `authenticated` conferem a permissão por dentro, antes de ler ou gravar.

Testes de tela com dados reais e **toda escrita bloqueada** (no navegador e no servidor): as telas do
Comercial, as telas do portal que ganharam ligação com ele e 13 telas em 390 px, sem erro no
navegador e sem gravação no banco (fora a sessão do login).
