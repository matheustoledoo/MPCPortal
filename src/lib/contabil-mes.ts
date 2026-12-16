/**
 * Contábil — o mês de trabalho.
 *
 * Cada tela do Contábil mostra um mês (competência AAAA-MM). As colunas
 * "por período" da planilha (fechamento, conciliações, faturamento,
 * distribuição, Reinf…) guardam um valor por mês, trimestre ou ano no banco
 * (`contabil_valores`); as de cadastro (código, razão social, tributação…)
 * valem para todos os meses.
 *
 * Os indicadores antigos (Painel, Fechamento, Ficha) foram escritos sobre as
 * colunas fech_AAAA_MM / fat_AAAA_MM / reinf_Ntri da planilha original.
 * `aplicarSerie()` remonta essas colunas a partir da série do ano, para que
 * o mesmo cálculo continue valendo — e bata 100% com a planilha do mês.
 */

import type { ColunaContabil, PlanilhaContabil, ValorCelula } from '@/lib/contabil';

export const MESES_EXTENSO_CAP = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export const mesValido = (m: string | null | undefined): m is string => !!m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** Aceita AAAA-MM ou a chave antiga fech_AAAA_MM; devolve AAAA-MM ou null. */
export function lerMes(m: string | null | undefined): string | null {
  if (!m) return null;
  const antigo = m.match(/^fech_(\d{4})_(\d{2})$/);
  const v = antigo ? `${antigo[1]}-${antigo[2]}` : m;
  return mesValido(v) ? v : null;
}

export function somarMes(m: string, n: number): string {
  const [a, b] = m.split('-').map(Number);
  const t = a * 12 + (b - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export const anoDe = (m: string) => Number(m.slice(0, 4));
export const numMes = (m: string) => Number(m.slice(5, 7));
export const trimestreDe = (m: string) => Math.ceil(numMes(m) / 3);

/** "setembro de 2026" / "Setembro de 2026" / "set/26". */
export const rotuloMes = (m: string, maiuscula = false) =>
  `${(maiuscula ? MESES_EXTENSO_CAP : MESES_EXTENSO_CAP.map((x) => x.toLowerCase()))[numMes(m) - 1]} de ${anoDe(m)}`;
export const rotuloMesCurto = (m: string) => `${CURTOS[numMes(m) - 1]}/${String(anoDe(m)).slice(2)}`;

export const chaveFech = (m: string) => `fech_${m.replace('-', '_')}`;

/** Período em que a coluna guarda o valor no mês escolhido (mesma regra de contabil_periodo() no banco). */
export function periodoDe(escopo: string | undefined, m: string): string | null {
  if (escopo === 'mensal') return m;
  if (escopo === 'trimestral') return `${anoDe(m)}-T${trimestreDe(m)}`;
  if (escopo === 'anual') return String(anoDe(m));
  return null;
}

export function rotuloPeriodo(escopo: string | undefined, m: string): string {
  if (escopo === 'mensal') return rotuloMesCurto(m);
  if (escopo === 'trimestral') return `${trimestreDe(m)}º tri/${String(anoDe(m)).slice(2)}`;
  if (escopo === 'anual') return String(anoDe(m));
  return '';
}

export const ESCOPOS: { valor: string; rotulo: string; descricao: string }[] = [
  { valor: 'cadastro', rotulo: 'Fixa (cadastro)', descricao: 'O mesmo valor em todos os meses (código, tributação, observações…).' },
  { valor: 'mensal', rotulo: 'Por mês', descricao: 'Cada mês começa vazio e guarda o próprio valor.' },
  { valor: 'trimestral', rotulo: 'Por trimestre', descricao: 'Um valor por trimestre (Reinf, faturamento do trimestre…).' },
  { valor: 'anual', rotulo: 'Por ano', descricao: 'Um valor por ano (ECD, ECF, livros…).' },
];

/* -------------------------------------------------------------------------- */
/* Série do ano → colunas no formato da planilha original                       */
/* -------------------------------------------------------------------------- */

export interface PontoSerie {
  empresa_id: string;
  periodo: string;
  dados: Record<string, ValorCelula>;
}

export interface MoldeSerie {
  /** Coluna do mês (ex.: 'fechamento'). */
  coluna: string;
  escopo: 'mensal' | 'trimestral';
  /** Chave sintética no formato antigo para cada período (ex.: fech_2026_09). */
  chave: (periodo: string) => string;
  rotulo: (periodo: string) => string;
  grupo: (periodo: string) => string | null;
  tipo: ColunaContabil['tipo'];
}

const molde = (m: Partial<MoldeSerie> & Pick<MoldeSerie, 'coluna' | 'chave'>): MoldeSerie => ({
  escopo: 'mensal',
  rotulo: rotuloMesCurto,
  grupo: () => null,
  tipo: 'status',
  ...m,
});

export const MOLDES = {
  fechamento: molde({ coluna: 'fechamento', chave: (p) => `fech_${p.replace('-', '_')}`, grupo: () => 'Fechamento', tipo: 'status' }),
  faturamento: molde({ coluna: 'faturamento', chave: (p) => `fat_${p.replace('-', '_')}`, grupo: () => 'Faturamento', tipo: 'moeda' }),
  distribuicao: molde({ coluna: 'distribuicao', chave: (p) => `dist_${p.replace('-', '_')}`, grupo: () => 'Distribuição de lucros', tipo: 'moeda' }),
  reinf: (prazos: Record<string, string> = {}) =>
    molde({
      coluna: 'reinf',
      escopo: 'trimestral',
      chave: (p) => `reinf_${p.slice(-1)}tri`,
      rotulo: (p) => `Reinf ${p.slice(-1)}º tri`,
      // O Painel lê o prazo do título do grupo ("… entrega até dd/mm/aaaa"), como na planilha original.
      grupo: (p) => (prazos[p] ? `EFD-Reinf ${p.slice(-1)}º trimestre — entrega até ${prazos[p].split('-').reverse().join('/')}` : `EFD-Reinf ${p.slice(-1)}º trimestre`),
      tipo: 'status',
    }),
};

export function periodosDoAno(escopo: 'mensal' | 'trimestral', ano: number): string[] {
  return escopo === 'mensal'
    ? Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`)
    : [1, 2, 3, 4].map((t) => `${ano}-T${t}`);
}

/**
 * Acrescenta à planilha (sem mexer nas colunas reais) uma coluna sintética por
 * período do ano para cada molde, com os valores da série. Só monta colunas
 * cuja coluna de origem a pessoa vê — se a coluna está oculta para ela, a
 * série também não vem do banco.
 */
export function aplicarSerie(planilha: PlanilhaContabil, serie: PontoSerie[], ano: number, moldes: MoldeSerie[]): PlanilhaContabil {
  const visiveis = moldes.filter((m) => planilha.colunas.some((c) => c.chave === m.coluna));
  if (!visiveis.length) return planilha;
  const porEmpresa = new Map<string, Record<string, ValorCelula>>();
  for (const p of serie) {
    for (const m of visiveis) {
      const v = p.dados[m.coluna];
      if (v === undefined || v === null || v === '') continue;
      if (m.escopo === 'mensal' ? !/^\d{4}-\d{2}$/.test(p.periodo) : !/^\d{4}-T\d$/.test(p.periodo)) continue;
      const d = porEmpresa.get(p.empresa_id) ?? {};
      d[m.chave(p.periodo)] = v;
      porEmpresa.set(p.empresa_id, d);
    }
  }
  const base = planilha.colunas.find((c) => visiveis.some((m) => m.coluna === c.chave)) ?? planilha.colunas[0];
  const sinteticas: ColunaContabil[] = visiveis.flatMap((m) =>
    periodosDoAno(m.escopo, ano).map((p, i) => ({
      ...base,
      id: `serie:${m.chave(p)}`,
      chave: m.chave(p),
      rotulo: m.rotulo(p),
      grupo: m.grupo(p),
      tipo: m.tipo,
      ordem: 10_000 + i,
      fixa: false,
      campo_empresa: null,
      formula: null,
      visivel_padrao: false,
      oculta: true,
      somente_leitura: true,
      escopo: 'legado',
      periodo: p,
    })),
  );
  const chavesSinteticas = new Set(sinteticas.map((c) => c.chave));
  return {
    ...planilha,
    colunas: [...planilha.colunas.filter((c) => !chavesSinteticas.has(c.chave)), ...sinteticas],
    linhas: planilha.linhas.map((l) => {
      const extra = (l.empresa_id && porEmpresa.get(l.empresa_id)) || {};
      const limpo = Object.fromEntries(Object.entries(l.dados).filter(([k]) => !chavesSinteticas.has(k)));
      return { ...l, dados: { ...limpo, ...extra } };
    }),
  };
}
