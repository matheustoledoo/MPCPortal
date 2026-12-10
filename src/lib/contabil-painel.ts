/**
 * Contábil — indicadores do módulo (Painel, Fechamento mensal, Obrigações).
 *
 * Tudo aqui é calculado em cima do que `contabil_planilha()` já devolveu para
 * a pessoa: se uma aba, coluna ou empresa está oculta para ela, simplesmente
 * não entra na conta. Nenhuma regra tributária é inventada: os prazos vêm da
 * aba PRAZOS DE ENTREGA (calcularPrazo) e dos títulos dos grupos da planilha;
 * os limites de faturamento vêm das tabelas vigentes das Ferramentas.
 */

import {
  CATEGORIAS_ATIVAS,
  calcularPrazo,
  type ColunaContabil,
  type LinhaContabil,
  type ValorCelula,
} from '@/lib/contabil';

export const MESES_EXTENSO = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
export const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const texto = (v: ValorCelula | undefined) => String(v ?? '').trim();
const maiusculo = (v: ValorCelula | undefined) => texto(v).toUpperCase();

export const naCarteira = (l: Pick<LinhaContabil, 'categoria'>) => CATEGORIAS_ATIVAS.includes(l.categoria ?? 'ativa');

/* -------------------------------------------------------------------------- */
/* Fechamento mensal                                                           */
/* -------------------------------------------------------------------------- */

export type ClasseFechamento = 'encerrado' | 'andamento' | 'pendente' | 'fora' | 'vazio';

/**
 * Como a planilha marca a posição do fechamento de cada mês. Mesma regra de
 * `contabil_classe_fechamento()` no banco (migration 0036).
 *  - encerrado: ENCERRADO, "Sem movimento/ Encerrado";
 *  - pendente: PENDENTE;
 *  - fora do escopo: NÃO FAZER, SUSPENSO, BAIXADO, TRANSFERÊNCIA-SAÍDA, N/A;
 *  - em andamento: qualquer outra anotação (EM ANDAMENTO, nome de quem está com ela…).
 */
export function classificarFechamento(v: ValorCelula | undefined): ClasseFechamento {
  const t = maiusculo(v);
  if (!t) return 'vazio';
  if (t.startsWith('ENCERRADO') || t.startsWith('SEM MOVIMENTO')) return 'encerrado';
  if (t === 'PENDENTE') return 'pendente';
  if (['NÃO FAZER', 'NAO FAZER', 'SUSPENSO', 'SUSPENSA', 'BAIXADO', 'BAIXADA', 'NA', 'N/A'].includes(t) || t.startsWith('TRANSFER')) return 'fora';
  return 'andamento';
}

export const CLASSES_FECHAMENTO: { valor: ClasseFechamento; rotulo: string; barra: string; selo: string }[] = [
  { valor: 'encerrado', rotulo: 'Encerrado', barra: 'bg-sucesso', selo: 'bg-sucesso-suave text-sucesso' },
  { valor: 'andamento', rotulo: 'Em andamento', barra: 'bg-info', selo: 'bg-info-suave text-info' },
  { valor: 'pendente', rotulo: 'Pendente', barra: 'bg-alerta', selo: 'bg-alerta-suave text-alerta' },
  { valor: 'vazio', rotulo: 'Não iniciado', barra: 'bg-slate-300', selo: 'bg-slate-100 text-slate-600' },
  { valor: 'fora', rotulo: 'Fora do escopo', barra: 'bg-slate-200', selo: 'bg-slate-50 text-slate-500' },
];

export interface Competencia {
  /** Chave da coluna, ex.: fech_2026_09. */
  chave: string;
  ano: number;
  mes: number;
  rotulo: string;
  rotuloCurto: string;
}

/** Competências que a pessoa vê: as colunas fech_AAAA_MM da matriz, em ordem. */
export function competencias(colunas: Pick<ColunaContabil, 'chave'>[]): Competencia[] {
  return colunas
    .map((c) => c.chave.match(/^fech_(\d{4})_(\d{2})$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => {
      const ano = Number(m[1]);
      const mes = Number(m[2]);
      return { chave: m[0], ano, mes, rotulo: `${MESES_EXTENSO[mes - 1]} de ${ano}`, rotuloCurto: `${MESES_CURTOS[mes - 1]}/${String(ano).slice(2)}` };
    })
    .sort((a, b) => a.chave.localeCompare(b.chave));
}

/** AAAA-MM da competência (fech_2026_09 → 2026-09). */
const mesDaChave = (chave: string) => chave.replace(/^fech_(\d{4})_(\d{2})$/, '$1-$2');

/** O mês está dentro do período da empresa no escritório (colunas Início e Saída da matriz, AAAA-MM)? */
export function noPeriodo(l: LinhaContabil, chave: string): boolean {
  const mes = mesDaChave(chave);
  const inicio = String(l.dados.inicio ?? '').slice(0, 7);
  const saida = String(l.dados.saida ?? '').slice(0, 7);
  if (/^\d{4}-\d{2}$/.test(inicio) && mes < inicio) return false;
  if (/^\d{4}-\d{2}$/.test(saida) && mes > saida) return false;
  return true;
}

/**
 * A empresa entra na conta do mês? Fora do escopo nunca; sem marcação, só se
 * está na carteira e o mês está entre o início e a saída dela no escritório.
 */
export function entraNoMes(l: LinhaContabil, chave: string): boolean {
  const c = classificarFechamento(l.dados[chave]);
  if (c === 'fora') return false;
  if (c === 'vazio') return naCarteira(l) && noPeriodo(l, chave);
  return true;
}

export interface ResumoMes {
  competencia: Competencia;
  base: number;
  encerrado: number;
  andamento: number;
  pendente: number;
  vazio: number;
  fora: number;
  /** Encerradas ÷ base, de 0 a 1. */
  progresso: number;
}

export function resumirMes(linhas: LinhaContabil[], comp: Competencia): ResumoMes {
  const r: ResumoMes = { competencia: comp, base: 0, encerrado: 0, andamento: 0, pendente: 0, vazio: 0, fora: 0, progresso: 0 };
  for (const l of linhas) {
    const c = classificarFechamento(l.dados[comp.chave]);
    if (c === 'fora') {
      r.fora++;
      continue;
    }
    if (c === 'vazio' && !entraNoMes(l, comp.chave)) continue;
    r[c]++;
    r.base++;
  }
  r.progresso = r.base ? r.encerrado / r.base : 0;
  return r;
}

/** Mês em trabalho: o mais recente com alguma empresa encerrada, pendente ou em andamento. */
export function competenciaEmTrabalho(resumos: ResumoMes[]): Competencia | null {
  for (let i = resumos.length - 1; i >= 0; i--) {
    const r = resumos[i];
    if (r.encerrado + r.andamento + r.pendente > 0) return r.competencia;
  }
  return resumos[0]?.competencia ?? null;
}

/**
 * Empresas com fechamento PENDENTE ou sem marcação em meses anteriores ao mês
 * em trabalho — o "atraso" da carteira, com a lista dos meses em aberto.
 */
export function atrasosDeFechamento(linhas: LinhaContabil[], comps: Competencia[], atual: Competencia | null) {
  if (!atual) return [];
  const anteriores = comps.filter((c) => c.chave < atual.chave);
  return linhas
    .filter(naCarteira)
    .map((l) => ({
      linha: l,
      meses: anteriores.filter((c) => {
        const k = classificarFechamento(l.dados[c.chave]);
        return k === 'pendente' || k === 'andamento';
      }),
    }))
    .filter((x) => x.meses.length > 0)
    .sort((a, b) => b.meses.length - a.meses.length || String(a.linha.razao_social).localeCompare(String(b.linha.razao_social)));
}

/* -------------------------------------------------------------------------- */
/* Conciliações e anuais                                                       */
/* -------------------------------------------------------------------------- */

export type ClasseConciliacao = 'ok' | 'na' | 'pendente' | 'atencao' | 'vazio';

/** OK/SIM = conciliado · NA, N/A, SM, S/M = não se aplica ou sem movimento · PENDENTE · demais anotações pedem atenção. */
export function classificarConciliacao(v: ValorCelula | undefined): ClasseConciliacao {
  const t = maiusculo(v);
  if (!t) return 'vazio';
  if (t === 'OK' || t === 'SIM') return 'ok';
  if (['NA', 'N/A', 'SM', 'S/M', 'NÃO', 'NAO'].includes(t)) return 'na';
  if (t === 'PENDENTE' || t === 'FAZER' || t === 'VERIFICAR') return 'pendente';
  return 'atencao';
}

export interface ResumoConciliacao {
  chave: string;
  rotulo: string;
  ok: number;
  na: number;
  pendente: number;
  atencao: number;
  vazio: number;
  /** OK ÷ (total − não se aplica). */
  taxa: number;
}

export function resumirConciliacoes(linhas: LinhaContabil[], colunas: ColunaContabil[]): ResumoConciliacao[] {
  const carteira = linhas.filter(naCarteira);
  return colunas
    .filter((c) => c.chave.startsWith('conc_'))
    .map((c) => {
      const r: ResumoConciliacao = { chave: c.chave, rotulo: c.rotulo, ok: 0, na: 0, pendente: 0, atencao: 0, vazio: 0, taxa: 0 };
      for (const l of carteira) r[classificarConciliacao(l.dados[c.chave])]++;
      const aplicavel = carteira.length - r.na;
      r.taxa = aplicavel > 0 ? r.ok / aplicavel : 0;
      return r;
    });
}

/* -------------------------------------------------------------------------- */
/* Contagens simples                                                           */
/* -------------------------------------------------------------------------- */

export function contarPor<T>(itens: T[], chave: (i: T) => string | null | undefined, vazio = 'Não informado') {
  const mapa = new Map<string, number>();
  for (const i of itens) {
    const k = String(chave(i) ?? '').trim() || vazio;
    mapa.set(k, (mapa.get(k) ?? 0) + 1);
  }
  return [...mapa.entries()].map(([rotulo, total]) => ({ rotulo, total })).sort((a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo));
}

export interface CargaResponsavel {
  responsavel: string;
  carteira: number;
  encerrado: number;
  pendente: number;
  andamento: number;
  vazio: number;
  base: number;
  prioritarias: number;
}

/** Carteira de cada responsável e como está o fechamento do mês escolhido. */
export function cargaPorResponsavel(linhas: LinhaContabil[], comp: Competencia | null): CargaResponsavel[] {
  const mapa = new Map<string, CargaResponsavel>();
  for (const l of linhas.filter(naCarteira)) {
    const nome = texto(l.responsavel).toUpperCase() || 'SEM RESPONSÁVEL';
    const r = mapa.get(nome) ?? { responsavel: nome, carteira: 0, encerrado: 0, pendente: 0, andamento: 0, vazio: 0, base: 0, prioritarias: 0 };
    r.carteira++;
    if (/^P[01]$/.test(maiusculo(l.dados.prioridade))) r.prioritarias++;
    if (comp) {
      const c = classificarFechamento(l.dados[comp.chave]);
      if (c !== 'fora' && entraNoMes(l, comp.chave)) {
        r.base++;
        r[c]++;
      }
    }
    mapa.set(nome, r);
  }
  return [...mapa.values()].sort((a, b) => b.carteira - a.carteira);
}

/* -------------------------------------------------------------------------- */
/* Faturamento                                                                 */
/* -------------------------------------------------------------------------- */

export interface FaturamentoMes {
  chave: string;
  mes: number;
  ano: number;
  total: number;
  empresas: number;
}

export function faturamentoPorMes(linhas: LinhaContabil[], colunas: Pick<ColunaContabil, 'chave'>[]): FaturamentoMes[] {
  return colunas
    .map((c) => c.chave.match(/^fat_(\d{4})_(\d{2})$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => {
      let total = 0;
      let empresas = 0;
      for (const l of linhas) {
        const v = l.dados[m[0]];
        if (typeof v === 'number' && Number.isFinite(v)) {
          total += v;
          if (v !== 0) empresas++;
        }
      }
      return { chave: m[0], ano: Number(m[1]), mes: Number(m[2]), total: Math.round(total * 100) / 100, empresas };
    })
    .sort((a, b) => a.chave.localeCompare(b.chave));
}

/** Soma do ano por empresa (colunas fat_AAAA_MM numéricas). */
export function faturamentoDoAno(l: LinhaContabil, ano: number): number {
  let total = 0;
  for (const [k, v] of Object.entries(l.dados)) {
    if (typeof v === 'number' && k.startsWith(`fat_${ano}_`)) total += v;
  }
  return Math.round(total * 100) / 100;
}

export interface LimitesFaturamento {
  /** Limite anual do MEI (tabela "mei" das Ferramentas). */
  mei: number | null;
  /** Teto da última faixa do Simples Nacional (tabela "simples_nacional"). */
  simples: number | null;
}

export interface AlertaLimite {
  linha: LinhaContabil;
  regime: 'MEI' | 'SN';
  faturado: number;
  limite: number;
  percentual: number;
}

/**
 * Empresas do MEI e do Simples cujo faturamento lançado no ano já passa de
 * 80% do limite anual das tabelas vigentes. É um alerta para conferência —
 * não considera limite proporcional de início de atividade, excesso de até
 * 20% nem receitas de exportação; quem conclui é a equipe.
 */
export function alertasDeLimite(linhas: LinhaContabil[], ano: number, limites: LimitesFaturamento, limiar = 0.8): AlertaLimite[] {
  const out: AlertaLimite[] = [];
  for (const l of linhas) {
    const trib = maiusculo(l.dados.tributacao);
    const regime = trib === 'MEI' ? 'MEI' : trib === 'SN' ? 'SN' : null;
    if (!regime) continue;
    const limite = regime === 'MEI' ? limites.mei : limites.simples;
    if (!limite) continue;
    const faturado = faturamentoDoAno(l, ano);
    const percentual = faturado / limite;
    if (percentual >= limiar) out.push({ linha: l, regime, faturado, limite, percentual });
  }
  return out.sort((a, b) => b.percentual - a.percentual);
}

/* -------------------------------------------------------------------------- */
/* Reinf trimestral (aba Lucros e Reinf)                                       */
/* -------------------------------------------------------------------------- */

export interface ObrigacaoTrimestral {
  chave: string;
  rotulo: string;
  /** Prazo lido do título do grupo da planilha ("… entrega até 15/05/2026"). */
  prazo: string | null;
  entregue: number;
  pendente: number;
  naoSeAplica: number;
  semMarcacao: number;
  pendentes: LinhaContabil[];
}

/** Lê "dd/mm/aaaa" do título do grupo da coluna. */
export function prazoDoGrupo(grupo: string | null | undefined): string | null {
  const m = String(grupo ?? '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function obrigacoesReinf(linhas: LinhaContabil[], colunas: ColunaContabil[]): ObrigacaoTrimestral[] {
  return colunas
    .filter((c) => /^reinf_\dtri$/.test(c.chave))
    .map((c) => {
      const r: ObrigacaoTrimestral = {
        chave: c.chave,
        rotulo: `EFD-Reinf ${c.chave.match(/\d/)?.[0]}º trimestre`,
        prazo: prazoDoGrupo(c.grupo),
        entregue: 0,
        pendente: 0,
        naoSeAplica: 0,
        semMarcacao: 0,
        pendentes: [],
      };
      for (const l of linhas.filter(naCarteira)) {
        const t = maiusculo(l.dados[c.chave]);
        if (!t) r.semMarcacao++;
        else if (t === 'SIM' || t.startsWith('ENTREGUE')) r.entregue++;
        else if (t === 'NÃO' || t === 'NAO' || t === 'NA' || t === 'N/A') r.naoSeAplica++;
        else {
          r.pendente++;
          r.pendentes.push(l);
        }
      }
      return r;
    });
}

/* -------------------------------------------------------------------------- */
/* Prazos de encerramento (aba Baixadas)                                       */
/* -------------------------------------------------------------------------- */

export type SituacaoPrazo = 'entregue' | 'vencido' | 'proximo' | 'futuro';

export interface PrazoEncerramento {
  linha: LinhaContabil;
  regra: 'defis' | 'ecd' | 'ecf';
  declaracao: string;
  data: string;
  texto: string;
  fundamento: string;
  entregue: string | null;
  situacao: SituacaoPrazo;
  dias: number;
}

const COLUNA_ENTREGA: Record<'defis' | 'ecd' | 'ecf', string> = { defis: 'defis_entregue', ecd: 'ecd_entregue', ecf: 'ecf_entregue' };

function diasEntre(deIso: string, ateIso: string): number {
  const [a, b] = [deIso, ateIso].map((s) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / 86_400_000);
}

export function prazosDeEncerramento(linhas: LinhaContabil[], hojeIso: string, janela = 30): PrazoEncerramento[] {
  const out: PrazoEncerramento[] = [];
  for (const l of linhas) {
    for (const regra of ['defis', 'ecd', 'ecf'] as const) {
      const p = calcularPrazo(regra, l.dados.data_baixa ?? null, l.dados.tributacao ?? null);
      if (!p?.data) continue;
      const entregue = texto(l.dados[COLUNA_ENTREGA[regra]]) || null;
      const dias = diasEntre(hojeIso, p.data);
      const trib = maiusculo(l.dados.tributacao);
      out.push({
        linha: l,
        regra,
        declaracao: regra === 'defis' ? (trib === 'MEI' ? 'DASN-SIMEI' : 'DEFIS') : regra.toUpperCase(),
        data: p.data,
        texto: p.texto,
        fundamento: p.regra,
        entregue,
        situacao: entregue ? 'entregue' : dias < 0 ? 'vencido' : dias <= janela ? 'proximo' : 'futuro',
        dias,
      });
    }
  }
  return out.sort((a, b) => a.data.localeCompare(b.data));
}

export function hojeIso(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* -------------------------------------------------------------------------- */
/* Divergências com a Legalização                                              */
/* -------------------------------------------------------------------------- */

/** Empresas em andamento no Contábil que a Legalização já marcou como inativas (ou o contrário). */
export function divergenciasLegalizacao(linhas: LinhaContabil[]) {
  return linhas.filter((l) => {
    const sit = l.legalizacao?.situacao ?? null;
    if (!sit) return false;
    const ativaLeg = sit === 'ativa';
    return naCarteira(l) !== ativaLeg;
  });
}
