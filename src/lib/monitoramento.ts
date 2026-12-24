/**
 * Monitoramento de atividade — funções puras usadas pelo rastreador (navegador)
 * e pelo painel do administrador.
 *
 * O que é registrado: telas abertas, cliques em botões/links (só o rótulo,
 * nunca o que foi digitado), tempo ativo/ocioso/em segundo plano por minuto,
 * entradas e saídas, falhas de login, erros de tela e as ações gravadas pela
 * auditoria do banco. Conteúdo de mensagens, campos digitados e valores de
 * células de planilha NÃO são registrados.
 */

/* -------------------------------------------------------------------------- */
/* Estados de atividade                                                        */
/* -------------------------------------------------------------------------- */

/** 1 = aba em segundo plano, 2 = aba aberta sem interação, 3 = usando. */
export type EstadoAtividade = 1 | 2 | 3;

export const ESTADOS: Record<EstadoAtividade, { rotulo: string; descricao: string }> = {
  3: { rotulo: 'Ativo', descricao: 'Interagindo com o portal (mouse, teclado, rolagem ou toque nos últimos 2 minutos).' },
  2: { rotulo: 'Ocioso', descricao: 'Portal aberto e visível, mas sem nenhuma interação há mais de 2 minutos.' },
  1: { rotulo: 'Segundo plano', descricao: 'Portal aberto em outra aba ou com a janela minimizada.' },
};

/** Dia em que o tempo de uso passou a ser medido (migration 0038). Antes disso só há logins e auditoria. */
export const INICIO_MEDICAO = '2026-12-17';

/** Aviso para períodos que começam antes da medição existir. */
export function avisoMedicao(de: string): string | undefined {
  return de < INICIO_MEDICAO ? 'O tempo de uso é medido a partir de 17/12/2026 — antes disso há só logins e alterações de dados.' : undefined;
}

/** Sem interação por este tempo, a pessoa passa de "ativa" para "ociosa". */
export const LIMITE_OCIOSO_MS = 2 * 60 * 1000;
/** Intervalo entre pulsos do rastreador. */
export const INTERVALO_PULSO_MS = 30 * 1000;

/* -------------------------------------------------------------------------- */
/* Telas e módulos                                                             */
/* -------------------------------------------------------------------------- */

/** Prefixo de rota → nome da tela. A mais específica vence. */
const TELAS: { rota: string; rotulo: string; modulo: string }[] = [
  { rota: '/inicio', rotulo: 'Início', modulo: 'Início' },
  { rota: '/notificacoes', rotulo: 'Notificações', modulo: 'Início' },
  { rota: '/dashboard', rotulo: 'Dashboard', modulo: 'Início' },
  { rota: '/perfil', rotulo: 'Meu perfil', modulo: 'Início' },
  { rota: '/chat', rotulo: 'Mensagens', modulo: 'Comunicação' },
  { rota: '/forum', rotulo: 'Fórum da Meta', modulo: 'Comunicação' },
  { rota: '/forum/post', rotulo: 'Post do fórum', modulo: 'Comunicação' },
  { rota: '/forum/pessoas', rotulo: 'Equipe do fórum', modulo: 'Comunicação' },
  { rota: '/forum/perfil', rotulo: 'Perfil no fórum', modulo: 'Comunicação' },
  { rota: '/legalizacao', rotulo: 'Planilha Legalização', modulo: 'Legalização' },
  { rota: '/controle-legalizacao', rotulo: 'Controle Legalização', modulo: 'Legalização' },
  { rota: '/controle-geral', rotulo: 'Controle Legalização', modulo: 'Legalização' },
  { rota: '/administrativo', rotulo: 'Planilha ADM', modulo: 'Legalização' },
  { rota: '/referencias', rotulo: 'Consultas por cidade', modulo: 'Legalização' },
  { rota: '/contabil', rotulo: 'Planilha Contábil', modulo: 'Contábil' },
  { rota: '/contabil/painel', rotulo: 'Painel do Contábil', modulo: 'Contábil' },
  { rota: '/contabil/fechamento', rotulo: 'Fechamento mensal', modulo: 'Contábil' },
  { rota: '/contabil/obrigacoes', rotulo: 'Obrigações e prazos', modulo: 'Contábil' },
  { rota: '/contabil/ganho-de-capital', rotulo: 'Ganho de capital (Contábil)', modulo: 'Contábil' },
  { rota: '/contabil/acessos', rotulo: 'Acessos do Contábil', modulo: 'Contábil' },
  { rota: '/contabil/empresas', rotulo: 'Ficha da empresa (Contábil)', modulo: 'Contábil' },
  { rota: '/calendario', rotulo: 'Calendário', modulo: 'Rotina' },
  { rota: '/tarefas', rotulo: 'Tarefas e lembretes', modulo: 'Rotina' },
  { rota: '/integracao-clientes', rotulo: 'Integração de Clientes', modulo: 'Rotina' },
  { rota: '/atribuicoes', rotulo: 'Atribuições', modulo: 'Rotina' },
  { rota: '/comercial', rotulo: 'Painel comercial', modulo: 'Comercial' },
  { rota: '/prospeccao', rotulo: 'Prospecção', modulo: 'Comercial' },
  { rota: '/comercial/propostas', rotulo: 'Propostas', modulo: 'Comercial' },
  { rota: '/comercial/simulador', rotulo: 'Simulador tributário', modulo: 'Comercial' },
  { rota: '/comercial/planejamento', rotulo: 'Planejamento Lucro Real', modulo: 'Comercial' },
  { rota: '/comercial/diagnosticos', rotulo: 'Diagnóstico de maturidade', modulo: 'Comercial' },
  { rota: '/comercial/cnaes', rotulo: 'CNAEs', modulo: 'Comercial' },
  { rota: '/comercial/carteira', rotulo: 'Carteira × tabela', modulo: 'Comercial' },
  { rota: '/comercial/tabelas', rotulo: 'Tabelas do Comercial', modulo: 'Comercial' },
  { rota: '/conhecimento', rotulo: 'Aprendizagem e procedimentos', modulo: 'Apoio' },
  { rota: '/ferramentas', rotulo: 'Ferramentas', modulo: 'Apoio' },
  { rota: '/ferramentas/ganho-de-capital', rotulo: 'Ganho de capital', modulo: 'Apoio' },
  { rota: '/ferramentas/tabelas', rotulo: 'Tabelas das ferramentas', modulo: 'Apoio' },
  { rota: '/legislacao', rotulo: 'Legislação e ajuda', modulo: 'Apoio' },
  { rota: '/fiscal', rotulo: 'Fiscal', modulo: 'Áreas' },
  { rota: '/departamento-pessoal', rotulo: 'Departamento Pessoal', modulo: 'Áreas' },
  { rota: '/usuarios', rotulo: 'Usuários', modulo: 'Administração' },
  { rota: '/auditoria', rotulo: 'Auditoria', modulo: 'Administração' },
  { rota: '/configuracoes', rotulo: 'Configurações', modulo: 'Administração' },
  { rota: '/monitoramento', rotulo: 'Monitoramento', modulo: 'Administração' },
];

function telaDa(rota: string | null | undefined) {
  const caminho = (rota ?? '').split('?')[0].split('#')[0] || '/';
  let melhor: (typeof TELAS)[number] | null = null;
  for (const t of TELAS) {
    if (caminho === t.rota || caminho.startsWith(`${t.rota}/`)) {
      if (!melhor || t.rota.length > melhor.rota.length) melhor = t;
    }
  }
  return { caminho, tela: melhor };
}

/** "/contabil/painel?mes=2026-12" → "Painel do Contábil". */
export function rotuloRota(rota: string | null | undefined): string {
  const { caminho, tela } = telaDa(rota);
  if (tela) return tela.rotulo;
  if (caminho === '/') return 'Início';
  return caminho;
}

/** Módulo do portal a que a rota pertence (Legalização, Contábil, Rotina…). */
export function moduloDaRota(rota: string | null | undefined): string {
  return telaDa(rota).tela?.modulo ?? 'Outros';
}

/** Tabela da auditoria → módulo, para "o que a pessoa mexeu". */
const MODULOS_TABELA: { prefixo: string; modulo: string }[] = [
  { prefixo: 'legalizacao_dados_administrativos', modulo: 'Planilha ADM (confidencial)' },
  { prefixo: 'legalizacao_processos', modulo: 'Controle Legalização' },
  { prefixo: 'legalizacao_', modulo: 'Legalização' },
  { prefixo: 'empresa_', modulo: 'Legalização' },
  { prefixo: 'referencias_', modulo: 'Consultas por cidade' },
  { prefixo: 'planilha_colunas', modulo: 'Estrutura das planilhas' },
  { prefixo: 'usuario_colunas', modulo: 'Estrutura das planilhas' },
  { prefixo: 'contabil_', modulo: 'Contábil' },
  { prefixo: 'tarefa', modulo: 'Tarefas' },
  { prefixo: 'calendario_', modulo: 'Calendário' },
  { prefixo: 'atribuic', modulo: 'Atribuições' },
  { prefixo: 'integrac', modulo: 'Integração de Clientes' },
  { prefixo: 'prospeccao_', modulo: 'Prospecção' },
  { prefixo: 'comercial_', modulo: 'Comercial' },
  { prefixo: 'conhecimento_', modulo: 'Aprendizagem' },
  { prefixo: 'ferramentas_', modulo: 'Ferramentas' },
  { prefixo: 'legislacao_', modulo: 'Legislação e ajuda' },
  { prefixo: 'forum_', modulo: 'Fórum' },
  { prefixo: 'chat_', modulo: 'Mensagens' },
  { prefixo: 'profiles', modulo: 'Usuários' },
  { prefixo: 'usuario_', modulo: 'Usuários e permissões' },
  { prefixo: 'opcoes_', modulo: 'Opções das listas' },
  { prefixo: 'import_', modulo: 'Importações' },
  { prefixo: 'notificac', modulo: 'Notificações' },
  { prefixo: 'monitoramento_', modulo: 'Monitoramento' },
];

export function moduloDaTabela(tabela: string | null | undefined): string {
  const t = (tabela ?? '').toLowerCase();
  if (!t) return 'Outros';
  return MODULOS_TABELA.find((m) => t.startsWith(m.prefixo))?.modulo ?? t;
}

/** Ação da auditoria → verbo para o feed. */
export function rotuloAcaoAuditoria(acao: string | null | undefined): string {
  switch ((acao ?? '').toUpperCase()) {
    case 'INSERT':
      return 'criou';
    case 'UPDATE':
      return 'editou';
    case 'DELETE':
      return 'excluiu';
    case 'EXPORT':
      return 'exportou';
    case 'IMPORT':
      return 'importou';
    case 'ADMIN_READ':
      return 'abriu dado confidencial';
    case 'ADMIN_UPDATE':
      return 'editou dado confidencial';
    default:
      return (acao ?? '').toLowerCase() || 'alterou';
  }
}

/** Tipos de registro do feed e o rótulo de cada um. */
export const TIPOS_REGISTRO: { valor: string; rotulo: string; grupo: 'acesso' | 'navegacao' | 'dados' | 'seguranca' }[] = [
  { valor: 'login', rotulo: 'Entrou (login)', grupo: 'acesso' },
  { valor: 'logout', rotulo: 'Saiu (logout)', grupo: 'acesso' },
  { valor: 'abriu', rotulo: 'Abriu o portal', grupo: 'acesso' },
  { valor: 'pagina', rotulo: 'Abriu tela', grupo: 'navegacao' },
  { valor: 'clique', rotulo: 'Clicou', grupo: 'navegacao' },
  { valor: 'criou', rotulo: 'Criou registro', grupo: 'dados' },
  { valor: 'editou', rotulo: 'Editou registro', grupo: 'dados' },
  { valor: 'excluiu', rotulo: 'Excluiu registro', grupo: 'dados' },
  { valor: 'importou', rotulo: 'Importou', grupo: 'dados' },
  { valor: 'exportou', rotulo: 'Exportou', grupo: 'dados' },
  { valor: 'confidencial', rotulo: 'Dado confidencial', grupo: 'seguranca' },
  { valor: 'login_falhou', rotulo: 'Login falhou', grupo: 'seguranca' },
  { valor: 'erro', rotulo: 'Erro na tela', grupo: 'seguranca' },
];

export function rotuloTipoRegistro(tipo: string, acao?: string | null): string {
  if (tipo === 'dados') return rotuloAcaoAuditoria(acao);
  return TIPOS_REGISTRO.find((t) => t.valor === tipo)?.rotulo ?? tipo;
}

/* -------------------------------------------------------------------------- */
/* Privacidade dos rótulos                                                     */
/* -------------------------------------------------------------------------- */

/** Parâmetros de URL que carregam texto digitado (busca) — nunca registrados. */
const PARAMETROS_LIVRES = new Set(['q', 'busca', 'termo', 'pesquisa', 'search', 'texto', 'filtro']);

/** Rota + query sem os parâmetros de texto livre. */
export function limparRota(caminho: string, busca: string): string {
  const params = new URLSearchParams(busca.startsWith('?') ? busca.slice(1) : busca);
  for (const chave of [...params.keys()]) {
    if (PARAMETROS_LIVRES.has(chave.toLowerCase())) params.delete(chave);
  }
  const resto = params.toString();
  return (resto ? `${caminho}?${resto}` : caminho).slice(0, 300);
}

/**
 * Rótulo seguro para um clique: uma linha, no máximo 80 caracteres, com
 * e-mails e sequências longas de números (CPF, CNPJ, telefone, senhas
 * numéricas) mascarados.
 */
export function rotuloSeguro(texto: string | null | undefined): string {
  const linha = (texto ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  return linha
    .replace(/\s+/g, ' ')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '•••@•••')
    .replace(/\d[\d.\-/ ]{3,}\d/g, (m) => (m.replace(/\D/g, '').length >= 5 ? '•••' : m))
    .slice(0, 80)
    .trim();
}

/** "Planilha Contábil · PortalMPC" → "Planilha Contábil". */
export function limparTitulo(titulo: string | null | undefined): string {
  return (titulo ?? '').replace(/\s*·\s*PortalMPC\s*$/, '').trim().slice(0, 160);
}

/* -------------------------------------------------------------------------- */
/* Navegador e aparelho                                                        */
/* -------------------------------------------------------------------------- */

export interface Aparelho {
  navegador: string;
  sistema: string;
  dispositivo: 'computador' | 'celular' | 'tablet';
}

/** Leitura simples do user agent — suficiente para reconhecer um aparelho novo. */
export function analisarNavegador(ua: string | null | undefined): Aparelho {
  const s = ua ?? '';
  const versao = (re: RegExp) => s.match(re)?.[1]?.split('.')[0] ?? '';

  let navegador = 'Outro';
  if (/Edg(?:A|iOS)?\//.test(s)) navegador = `Edge ${versao(/Edg(?:A|iOS)?\/([\d.]+)/)}`;
  else if (/OPR\/|Opera/.test(s)) navegador = `Opera ${versao(/OPR\/([\d.]+)/)}`;
  else if (/SamsungBrowser\//.test(s)) navegador = `Samsung Internet ${versao(/SamsungBrowser\/([\d.]+)/)}`;
  else if (/Firefox\/|FxiOS\//.test(s)) navegador = `Firefox ${versao(/(?:Firefox|FxiOS)\/([\d.]+)/)}`;
  else if (/Chrome\/|CriOS\//.test(s)) navegador = `Chrome ${versao(/(?:Chrome|CriOS)\/([\d.]+)/)}`;
  else if (/Safari\//.test(s) && /Version\//.test(s)) navegador = `Safari ${versao(/Version\/([\d.]+)/)}`;
  navegador = navegador.trim();

  let sistema = 'Outro';
  if (/Windows NT/.test(s)) sistema = 'Windows';
  else if (/iPhone|iPad|iPod/.test(s)) sistema = 'iOS';
  else if (/Android/.test(s)) sistema = 'Android';
  else if (/Mac OS X|Macintosh/.test(s)) sistema = 'macOS';
  else if (/CrOS/.test(s)) sistema = 'ChromeOS';
  else if (/Linux/.test(s)) sistema = 'Linux';

  let dispositivo: Aparelho['dispositivo'] = 'computador';
  if (/iPad|Tablet/.test(s) || (/Android/.test(s) && !/Mobile/.test(s))) dispositivo = 'tablet';
  else if (/Mobi|iPhone|iPod|Android/.test(s)) dispositivo = 'celular';

  return { navegador, sistema, dispositivo };
}

/* -------------------------------------------------------------------------- */
/* Formatação                                                                  */
/* -------------------------------------------------------------------------- */

/** Segundos → "3h 12min", "45min", "30s". */
export function formatarDuracao(segundos: number | null | undefined): string {
  const s = Math.max(0, Math.round(Number(segundos) || 0));
  if (s < 60) return s === 0 ? '0min' : `${s}s`;
  const min = Math.floor(s / 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}min`;
}

/** Minutos → "3,2 h" (para eixos e totais compactos). */
export function formatarHoras(minutos: number | null | undefined): string {
  const h = (Number(minutos) || 0) / 60;
  if (h === 0) return '0 h';
  if (h < 10) return `${h.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  return `${Math.round(h).toLocaleString('pt-BR')} h`;
}

/** Segundos desde a meia-noite → "08:12". */
export function formatarHoraDoDia(segundos: number | null | undefined): string {
  if (segundos == null || Number.isNaN(Number(segundos))) return '—';
  const s = Math.max(0, Math.round(Number(segundos)));
  const h = Math.floor(s / 3600) % 24;
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** "há 3 min", "há 2 h", "ontem", "12/12". */
export function formatarHaQuanto(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return 'nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const seg = Math.round((agora.getTime() - d.getTime()) / 1000);
  if (seg < 60) return 'agora';
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`;
  if (seg < 172800) return 'ontem';
  if (seg < 30 * 86400) return `há ${Math.floor(seg / 86400)} dias`;
  return d.toLocaleDateString('pt-BR', { timeZone: FUSO });
}

export const FUSO = 'America/Sao_Paulo';

/** Data de hoje no fuso do escritório, "AAAA-MM-DD". */
export function hojeNoFuso(agora: Date = new Date()): string {
  return agora.toLocaleDateString('en-CA', { timeZone: FUSO });
}

/** Soma dias a "AAAA-MM-DD" (sem depender do fuso da máquina). */
export function somarDias(dia: string, dias: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  const data = new Date(Date.UTC(a, m - 1, d + dias));
  return data.toISOString().slice(0, 10);
}

/** Quantidade de dias de `de` até `ate`, inclusive. */
export function diasNoPeriodo(de: string, ate: string): number {
  const [a1, m1, d1] = de.split('-').map(Number);
  const [a2, m2, d2] = ate.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000) + 1;
}

/** Todos os dias de `de` a `ate`, inclusive. */
export function listarDias(de: string, ate: string): string[] {
  const n = Math.max(0, Math.min(400, diasNoPeriodo(de, ate)));
  return Array.from({ length: n }, (_, i) => somarDias(de, i));
}

/** Dia da semana ISO (1 = segunda … 7 = domingo) de "AAAA-MM-DD". */
export function diaDaSemana(dia: string): number {
  const [a, m, d] = dia.split('-').map(Number);
  const w = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

export const DIAS_SEMANA = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

/** "2026-12-17" → "17/12". Com `ano`, "17/12/2026". */
export function formatarDia(dia: string, ano = false): string {
  const [a, m, d] = dia.split('-');
  return ano ? `${d}/${m}/${a}` : `${d}/${m}`;
}

/* -------------------------------------------------------------------------- */
/* Períodos do painel                                                          */
/* -------------------------------------------------------------------------- */

export type PresetPeriodo = 'hoje' | 'ontem' | '7d' | '30d' | 'mes' | 'mes_passado';

export const PRESETS: { valor: PresetPeriodo; rotulo: string }[] = [
  { valor: 'hoje', rotulo: 'Hoje' },
  { valor: 'ontem', rotulo: 'Ontem' },
  { valor: '7d', rotulo: '7 dias' },
  { valor: '30d', rotulo: '30 dias' },
  { valor: 'mes', rotulo: 'Este mês' },
  { valor: 'mes_passado', rotulo: 'Mês passado' },
];

export function periodoDoPreset(preset: PresetPeriodo, hoje: string): { de: string; ate: string } {
  switch (preset) {
    case 'hoje':
      return { de: hoje, ate: hoje };
    case 'ontem': {
      const d = somarDias(hoje, -1);
      return { de: d, ate: d };
    }
    case '7d':
      return { de: somarDias(hoje, -6), ate: hoje };
    case '30d':
      return { de: somarDias(hoje, -29), ate: hoje };
    case 'mes':
      return { de: `${hoje.slice(0, 7)}-01`, ate: hoje };
    case 'mes_passado': {
      const primeiro = `${hoje.slice(0, 7)}-01`;
      const ultimo = somarDias(primeiro, -1);
      return { de: `${ultimo.slice(0, 7)}-01`, ate: ultimo };
    }
  }
}

/** Identifica qual preset corresponde ao período (ou null se for personalizado). */
export function presetDoPeriodo(de: string, ate: string, hoje: string): PresetPeriodo | null {
  for (const p of PRESETS) {
    const r = periodoDoPreset(p.valor, hoje);
    if (r.de === de && r.ate === ate) return p.valor;
  }
  return null;
}

const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Lê ?de&ate da URL com segurança: padrão "hoje", no máximo 366 dias, nunca no futuro. */
export function lerPeriodo(de: string | null | undefined, ate: string | null | undefined, hoje: string): { de: string; ate: string } {
  let d = de && RE_DIA.test(de) ? de : hoje;
  let a = ate && RE_DIA.test(ate) ? ate : d;
  if (a > hoje) a = hoje;
  if (d > a) d = a;
  if (diasNoPeriodo(d, a) > 366) d = somarDias(a, -365);
  return { de: d, ate: a };
}

/* -------------------------------------------------------------------------- */
/* Expediente                                                                  */
/* -------------------------------------------------------------------------- */

export interface Expediente {
  inicio: string;
  fim: string;
  dias: number[];
}

export const EXPEDIENTE_PADRAO: Expediente = { inicio: '08:00', fim: '18:00', dias: [1, 2, 3, 4, 5] };

/** "08:30" → 510 (minutos). */
export function minutosDoHorario(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** A hora (0–23) do dia `isodow` está dentro do expediente? */
export function dentroDoExpediente(exp: Expediente, isodow: number, hora: number): boolean {
  if (!exp.dias.includes(isodow)) return false;
  const ini = minutosDoHorario(exp.inicio);
  const fim = minutosDoHorario(exp.fim);
  const meio = hora * 60 + 30;
  return meio >= ini && meio < fim;
}
