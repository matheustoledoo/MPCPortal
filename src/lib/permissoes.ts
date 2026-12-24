/**
 * Centro único de decisões de permissão do frontend.
 *
 * IMPORTANTE: isto é conveniência de interface, não segurança. A segurança
 * real está nas políticas de RLS (`supabase/migrations/0006` e `0010`).
 * Toda regra aqui tem uma política equivalente no banco.
 *
 * O modelo é modular: o administrador marca permissões por usuário, e é
 * essa lista — e não a função (`role`) — que decide o que aparece e o que
 * pode ser feito. `admin` continua tendo tudo, sempre.
 */

import type { Area, PerfilComPermissoes, Role } from '@/types/banco';

/* -------------------------------------------------------------------------- */
/* Times e funções                                                             */
/* -------------------------------------------------------------------------- */

export const AREAS: { valor: Area; rotulo: string; rota: string }[] = [
  { valor: 'legalizacao', rotulo: 'Legalização', rota: '/legalizacao' },
  { valor: 'fiscal', rotulo: 'Fiscal', rota: '/fiscal' },
  { valor: 'contabil', rotulo: 'Contábil', rota: '/contabil' },
  { valor: 'departamento_pessoal', rotulo: 'Departamento Pessoal', rota: '/departamento-pessoal' },
  { valor: 'qualidade', rotulo: 'Qualidade', rota: '/calendario' },
  { valor: 'administracao', rotulo: 'Administração', rota: '/dashboard' },
];

export const ROLES: { valor: Role; rotulo: string; descricao: string }[] = [
  { valor: 'admin', rotulo: 'Administrador', descricao: 'Acesso total e irrestrito, inclusive aos dados financeiros.' },
  { valor: 'gestor', rotulo: 'Gestor', descricao: 'Lidera o time; costuma receber permissões de gestão.' },
  { valor: 'colaborador', rotulo: 'Colaborador', descricao: 'Trabalha na operação do time.' },
];

export function rotuloArea(area: Area | null | undefined): string {
  return AREAS.find((a) => a.valor === area)?.rotulo ?? '—';
}

export function rotuloRole(role: Role | null | undefined): string {
  return ROLES.find((r) => r.valor === role)?.rotulo ?? '—';
}

/* -------------------------------------------------------------------------- */
/* Chaves de permissão — espelham `permissoes_catalogo` no banco               */
/* -------------------------------------------------------------------------- */

export const PERMISSOES = {
  telaInicio: 'tela.inicio',
  telaLegalizacao: 'tela.legalizacao',
  telaProcessos: 'tela.processos',
  telaReferencias: 'tela.referencias',
  telaAtribuicoes: 'tela.atribuicoes',
  telaForum: 'tela.forum',
  telaCalendario: 'tela.calendario',
  telaIntegracao: 'tela.integracao',
  telaTarefas: 'tela.tarefas',
  telaProspeccao: 'tela.prospeccao',
  telaComercial: 'tela.comercial',
  telaChat: 'tela.chat',
  telaConhecimento: 'tela.conhecimento',
  telaFerramentas: 'tela.ferramentas',
  telaLegislacao: 'tela.legislacao',
  telaFiscal: 'tela.fiscal',
  telaContabil: 'tela.contabil',
  telaDp: 'tela.dp',
  telaDashboard: 'tela.dashboard',
  telaAdministrativo: 'tela.administrativo',
  telaAuditoria: 'tela.auditoria',
  telaConfiguracoes: 'tela.configuracoes',

  criarEmpresas: 'dados.legalizacao.criar',
  editarEmpresas: 'dados.legalizacao.editar',
  excluirEmpresas: 'dados.legalizacao.excluir',
  exportarLegalizacao: 'dados.legalizacao.exportar',
  importarLegalizacao: 'dados.legalizacao.importar',
  personalizarColunas: 'dados.planilha.colunas',
  editarAdministrativo: 'dados.administrativo.editar',
  exportarAdministrativo: 'dados.administrativo.exportar',
  importarAdministrativo: 'dados.administrativo.importar',

  criarProcessos: 'dados.processos.criar',
  editarProcessos: 'dados.processos.editar',
  excluirProcessos: 'dados.processos.excluir',
  gerenciarOpcoes: 'dados.opcoes.gerenciar',
  editarReferencias: 'dados.referencias.editar',

  gerenciarCalendario: 'dados.calendario.gerenciar',
  calendarioTodos: 'dados.calendario.todos',
  excluirIntegracao: 'dados.integracao.excluir',
  moderarForum: 'dados.forum.moderar',

  gerenciarTarefas: 'dados.tarefas.gerenciar',
  editarProspeccao: 'dados.prospeccao.editar',
  excluirProspeccao: 'dados.prospeccao.excluir',
  editarComercial: 'dados.comercial.editar',
  excluirComercial: 'dados.comercial.excluir',
  /** Preços, kits, textos, questionários e pacotes de CNAE. */
  tabelasComercial: 'dados.comercial.tabelas',
  editarConhecimento: 'dados.conhecimento.editar',
  excluirConhecimento: 'dados.conhecimento.excluir',
  editarLegislacao: 'dados.legislacao.editar',
  excluirLegislacao: 'dados.legislacao.excluir',
  tabelasFerramentas: 'dados.ferramentas.tabelas',
  /** Administrador só do Contábil: define acessos e estrutura da planilha do Contábil. */
  adminContabil: 'dados.contabil.admin',

  gerenciarUsuarios: 'admin.usuarios.gerenciar',
  concederPermissoes: 'admin.usuarios.permissoes',
  gerenciarAtribuicoes: 'admin.atribuicoes.gerenciar',
  /**
   * Monitoramento de atividade: exclusivo do administrador geral. A chave não
   * existe em `permissoes_catalogo`, então nem dá para concedê-la a outra
   * pessoa — e o banco confere `is_admin()` em cada leitura.
   */
  monitoramento: 'admin.monitoramento',
  /**
   * Carteira × tabela de honorários (Comercial): lê a Planilha ADM, então é
   * exclusiva do administrador geral. Também não existe no catálogo.
   */
  carteiraComercial: 'admin.comercial.carteira',
} as const;

/** Permissões que NUNCA podem ser concedidas a quem não é admin. */
export const PERMISSOES_SOMENTE_ADMIN: string[] = [
  PERMISSOES.telaAdministrativo,
  PERMISSOES.telaAuditoria,
  PERMISSOES.telaConfiguracoes,
  PERMISSOES.editarAdministrativo,
  PERMISSOES.exportarAdministrativo,
  PERMISSOES.importarAdministrativo,
  // Estrutura da planilha (criar, renomear, ocultar ou excluir colunas) é
  // decisão do administrador — diferente de editar os registros.
  PERMISSOES.personalizarColunas,
  PERMISSOES.tabelasFerramentas,
  PERMISSOES.monitoramento,
  PERMISSOES.carteiraComercial,
];

/* -------------------------------------------------------------------------- */
/* Verificações                                                                */
/* -------------------------------------------------------------------------- */

type Usuario = PerfilComPermissoes | null | undefined;

export function ehAdmin(perfil: Usuario): boolean {
  return Boolean(perfil?.ativo && perfil.role === 'admin');
}

/** Admin tem tudo; os demais, só o que foi concedido. */
export function pode(perfil: Usuario, chave: string): boolean {
  if (!perfil?.ativo) return false;
  if (perfil.role === 'admin') return true;
  // Blindagem extra: nem um dado corrompido libera tela confidencial.
  if (PERMISSOES_SOMENTE_ADMIN.includes(chave)) return false;
  return perfil.permissoes.includes(chave);
}

export function podeLerLegalizacao(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.telaLegalizacao);
}

export function podeEditarLegalizacao(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.editarEmpresas) || pode(perfil, PERMISSOES.criarEmpresas);
}

export function podeCriarEmpresas(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.criarEmpresas);
}

export function podeExcluirLegalizacao(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.excluirEmpresas);
}

export function podeVerDadosAdministrativos(perfil: Usuario): boolean {
  return ehAdmin(perfil);
}

export function podeGerenciarUsuarios(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.gerenciarUsuarios);
}

export function podeConcederPermissoes(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.concederPermissoes);
}

export function podeGerenciarAtribuicoes(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.gerenciarAtribuicoes);
}

export function podeVerAuditoria(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.telaAuditoria);
}

/** Estrutura da planilha: só o administrador (o banco exige o mesmo). */
export function podeAlterarEstruturaDaPlanilha(perfil: Usuario): boolean {
  return ehAdmin(perfil);
}

/** Administrador do Contábil (ou administrador geral). O banco confere o mesmo em `contabil_sou_admin()`. */
export function ehAdminContabil(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.telaContabil) && pode(perfil, PERMISSOES.adminContabil);
}

/* --- Controle Geral (processos) ------------------------------------------ */

export function podeLerProcessos(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.telaProcessos);
}

export function podeCriarProcessos(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.criarProcessos);
}

export function podeEditarProcessos(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.editarProcessos);
}

export function podeExcluirProcessos(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.excluirProcessos);
}

/** Promover um valor digitado a opção permanente das listas do time. */
export function podeGerenciarOpcoes(perfil: Usuario): boolean {
  return pode(perfil, PERMISSOES.gerenciarOpcoes);
}

/**
 * Uma coluna é editável quando o usuário pode editar a base E a coluna está
 * na lista pessoal dele. Lista vazia significa "sem restrição de coluna".
 */
export function podeEditarColuna(perfil: Usuario, campo: string, confidencial = false): boolean {
  if (!perfil?.ativo) return false;
  if (confidencial) return ehAdmin(perfil) && pode(perfil, PERMISSOES.editarAdministrativo);
  if (!podeEditarLegalizacao(perfil)) return false;
  if (perfil.colunasEditaveis.length === 0) return true;
  return perfil.colunasEditaveis.includes(campo);
}

/* -------------------------------------------------------------------------- */
/* Rotas                                                                       */
/* -------------------------------------------------------------------------- */

/** Rota → permissão exigida. Fonte única para menu e guardas de página. */
export const ROTAS_PROTEGIDAS: { rota: string; permissao: string }[] = [
  { rota: '/dashboard', permissao: PERMISSOES.telaDashboard },
  { rota: '/legalizacao', permissao: PERMISSOES.telaLegalizacao },
  { rota: '/controle-legalizacao', permissao: PERMISSOES.telaProcessos },
  // Endereço antigo: continua protegido enquanto redireciona.
  { rota: '/controle-geral', permissao: PERMISSOES.telaProcessos },
  { rota: '/administrativo', permissao: PERMISSOES.telaAdministrativo },
  { rota: '/referencias', permissao: PERMISSOES.telaReferencias },
  { rota: '/atribuicoes', permissao: PERMISSOES.telaAtribuicoes },
  { rota: '/forum', permissao: PERMISSOES.telaForum },
  { rota: '/calendario', permissao: PERMISSOES.telaCalendario },
  { rota: '/integracao-clientes', permissao: PERMISSOES.telaIntegracao },
  { rota: '/tarefas', permissao: PERMISSOES.telaTarefas },
  { rota: '/prospeccao', permissao: PERMISSOES.telaProspeccao },
  // A carteira cruza com a Planilha ADM: só o administrador geral.
  { rota: '/comercial/carteira', permissao: PERMISSOES.carteiraComercial },
  { rota: '/comercial', permissao: PERMISSOES.telaComercial },
  { rota: '/chat', permissao: PERMISSOES.telaChat },
  { rota: '/conhecimento', permissao: PERMISSOES.telaConhecimento },
  { rota: '/ferramentas', permissao: PERMISSOES.telaFerramentas },
  { rota: '/legislacao', permissao: PERMISSOES.telaLegislacao },
  { rota: '/usuarios', permissao: PERMISSOES.gerenciarUsuarios },
  { rota: '/auditoria', permissao: PERMISSOES.telaAuditoria },
  { rota: '/configuracoes', permissao: PERMISSOES.telaConfiguracoes },
  { rota: '/monitoramento', permissao: PERMISSOES.monitoramento },
  { rota: '/fiscal', permissao: PERMISSOES.telaFiscal },
  // Acessos do Contábil: só o administrador do Contábil (a página confere também a tela).
  { rota: '/contabil/acessos', permissao: PERMISSOES.adminContabil },
  { rota: '/contabil', permissao: PERMISSOES.telaContabil },
  { rota: '/departamento-pessoal', permissao: PERMISSOES.telaDp },
  { rota: '/inicio', permissao: PERMISSOES.telaInicio },
];

/**
 * Sempre acessíveis a quem tem sessão ativa.
 *
 * `/inicio` está aqui porque é o pouso de quem ainda não recebeu permissão
 * nenhuma — sem isso, um usuário recém-criado ficaria preso em `/sem-acesso`.
 * A tela em si não mostra dado de negócio: só o nome da pessoa, as atribuições
 * dela e atalhos para o que ela pode abrir.
 *
 * `/notificacoes` é a caixa de entrada pessoal: cada um só vê as próprias
 * notificações (RLS por `usuario_id`), então não depende de permissão.
 */
const ROTAS_LIVRES = ['/perfil', '/sem-acesso', '/inicio', '/notificacoes'];

export function podeAcessarRota(perfil: Usuario, rota: string): boolean {
  if (!perfil?.ativo) return false;
  if (ROTAS_LIVRES.some((r) => rota.startsWith(r))) return true;

  const protegida = ROTAS_PROTEGIDAS.find((r) => rota === r.rota || rota.startsWith(`${r.rota}/`));
  if (!protegida) return ehAdmin(perfil);
  return pode(perfil, protegida.permissao);
}

/**
 * Para onde o usuário vai logo após autenticar: a primeira tela que ele
 * realmente pode abrir, na ordem em que fazem sentido para o dia a dia.
 */
export function rotaInicial(perfil: Usuario): string {
  if (!perfil?.ativo) return '/sem-acesso';

  const preferencia = [
    { rota: '/dashboard', permissao: PERMISSOES.telaDashboard },
    { rota: '/legalizacao', permissao: PERMISSOES.telaLegalizacao },
    { rota: '/controle-legalizacao', permissao: PERMISSOES.telaProcessos },
    { rota: '/calendario', permissao: PERMISSOES.telaCalendario },
    { rota: '/fiscal', permissao: PERMISSOES.telaFiscal },
    // Acessos do Contábil: só o administrador do Contábil (a página confere também a tela).
  { rota: '/contabil/acessos', permissao: PERMISSOES.adminContabil },
  { rota: '/contabil', permissao: PERMISSOES.telaContabil },
    { rota: '/departamento-pessoal', permissao: PERMISSOES.telaDp },
    { rota: '/inicio', permissao: PERMISSOES.telaInicio },
  ];

  // Admin vai direto ao painel; os demais, à primeira tela concedida.
  if (ehAdmin(perfil)) return '/dashboard';

  const encontrada = preferencia.find((p) => pode(perfil, p.permissao));
  return encontrada?.rota ?? '/inicio';
}

/* -------------------------------------------------------------------------- */
/* Periodicidade das atribuições                                               */
/* -------------------------------------------------------------------------- */

export const PERIODICIDADES: { valor: string; rotulo: string }[] = [
  { valor: 'semanal', rotulo: 'Toda semana' },
  { valor: 'quinzenal', rotulo: 'A cada 15 dias' },
  { valor: 'mensal', rotulo: 'Todo mês' },
  { valor: 'bimestral', rotulo: 'A cada 2 meses' },
  { valor: 'trimestral', rotulo: 'A cada 3 meses' },
  { valor: 'semestral', rotulo: 'A cada 6 meses' },
  { valor: 'anual', rotulo: 'Uma vez por ano' },
  { valor: 'avulsa', rotulo: 'Uma vez só (avulsa)' },
];

export function rotuloPeriodicidade(valor: string | null | undefined): string {
  return PERIODICIDADES.find((p) => p.valor === valor)?.rotulo ?? '—';
}
