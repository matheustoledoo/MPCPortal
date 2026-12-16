/**
 * Contábil — tipos e regras de tela.
 *
 * Quem decide o que cada pessoa vê é o banco (`contabil_planilha()` já entrega
 * as colunas e as linhas filtradas). Aqui ficam só a apresentação e os
 * cálculos feitos na tela: soma de colunas e prazos das baixadas.
 */

import { criarCalendarioFeriados } from '@/lib/calendario';

export type TipoColunaContabil =
  | 'texto' | 'longo' | 'numero' | 'moeda' | 'data' | 'mes' | 'lista' | 'status' | 'segredo' | 'soma' | 'prazo' | 'referencia' | 'acumulado';

/** Onde a coluna guarda o valor: fixo (cadastro) ou um por mês, trimestre ou ano. 'legado' = coluna antiga mantida só para consulta. */
export type EscopoColuna = 'cadastro' | 'mensal' | 'trimestral' | 'anual' | 'legado';

export type TipoAba = 'matriz' | 'empresas' | 'lista' | 'referencia';

export type CategoriaContabil = 'ativa' | 'demandas_mensais' | 'suspensa' | 'baixada' | 'mei' | 'nao_fazemos' | 'transferida';

export interface AbaContabil {
  id: string;
  nome: string;
  tipo: TipoAba;
  restrita: boolean;
  descricao: string | null;
  conteudo?: unknown[];
  ordem?: number;
  ativa?: boolean;
  /** Abas de lista: 'mes' = cada mês tem as próprias linhas; 'acumulado' = mostra as linhas até o mês escolhido. */
  lista_modo?: 'mes' | 'acumulado';
  config?: { prazos_trimestre?: Record<string, string> } & Record<string, unknown>;
}

export interface ColunaContabil {
  id: string;
  aba_id: string;
  chave: string;
  rotulo: string;
  tipo: TipoColunaContabil;
  grupo: string | null;
  descricao: string | null;
  opcoes: string[];
  largura: number;
  ordem: number;
  fixa: boolean;
  campo_empresa: 'codigo' | 'razao_social' | 'cnpj' | 'responsavel' | 'categoria' | null;
  referencia: string | null;
  formula: { colunas?: string[]; regra?: string; data?: string; tributacao?: string; coluna?: string } | null;
  visivel_padrao: boolean;
  oculta: boolean;
  somente_leitura?: boolean;
  escopo?: EscopoColuna;
  /** Período do valor no mês escolhido (AAAA-MM, AAAA-TN ou AAAA); null nas colunas de cadastro. */
  periodo?: string | null;
}

export type ValorCelula = string | number | null;

export interface LinhaContabil {
  /** Id da linha (ou da empresa, na matriz e nas abas por empresa ainda sem linha). */
  id: string;
  linha_id: string | null;
  empresa_id: string | null;
  legalizacao_id: string | null;
  codigo?: string | null;
  razao_social?: string | null;
  cnpj?: string | null;
  responsavel?: string | null;
  responsavel_id?: string | null;
  categoria: CategoriaContabil | null;
  cor: string | null;
  dados: Record<string, ValorCelula>;
  /** Células com fórmula: chave → "=…" (o valor calculado fica em `dados`). */
  formulas?: Record<string, string>;
  notas: Record<string, string>;
  /** Abas de lista: mês (AAAA-MM) a que a linha pertence. */
  competencia?: string | null;
  updated_at: string;
  legalizacao?: { situacao: string | null; razao_social: string; tributacao: string | null; status: string | null } | null;
}

export interface AcessoContabil {
  ativo: boolean;
  admin: boolean;
  abas: string[] | null;
  colunas_ocultas: Record<string, string[]>;
  colunas_leitura: Record<string, string[]>;
  linhas_modo: 'todas' | 'responsavel' | 'selecionadas';
  linhas_responsaveis: string[];
  linhas_empresas: string[];
  pode_editar: boolean;
  pode_criar: boolean;
  pode_excluir: boolean;
  pode_exportar: boolean;
  ver_segredos: boolean;
}

export interface PlanilhaContabil {
  aba: AbaContabil;
  colunas: ColunaContabil[];
  linhas: LinhaContabil[];
  acesso: AcessoContabil;
  /** Mês da planilha (AAAA-MM). Ausente no formato antigo, sem mês. */
  competencia?: string;
  /** Mês travado pelo administrador: só leitura nas colunas por período. */
  travada?: boolean;
}

/** Valor gravado numa célula com fórmula. */
export interface CelulaFormula {
  f: string;
  v: ValorCelula;
}

export interface PessoaContabil {
  id: string;
  nome: string;
  area: string | null;
  ativo: boolean;
  admin_contabil: boolean;
  /** Empresas na matriz com esta pessoa como responsável. */
  empresas: number;
  /** Dessas, as que estão em andamento (ativa, demandas mensais, MEI). */
  carteira: number;
}

export interface PendenciaContabil {
  id: string;
  razao_social: string;
  cnpj: string | null;
  cidade: string | null;
  tributacao: string | null;
  data_inicio: string | null;
  created_at: string;
}

/* -------------------------------------------------------------------------- */
/* Situação na carteira (as cores da aba LEGENDAS)                             */
/* -------------------------------------------------------------------------- */

export const CATEGORIAS: { valor: CategoriaContabil; rotulo: string; cor: string; fundo: string }[] = [
  { valor: 'ativa', rotulo: 'Ativa', cor: '#15803d', fundo: 'transparent' },
  { valor: 'demandas_mensais', rotulo: 'Demandas mensais', cor: '#00B0F0', fundo: '#e6f7fd' },
  { valor: 'mei', rotulo: 'MEI', cor: '#5b8fd6', fundo: '#eef4fb' },
  { valor: 'suspensa', rotulo: 'Serviços suspensos', cor: '#7030A0', fundo: '#f3ecf8' },
  { valor: 'nao_fazemos', rotulo: 'Não fazemos a contabilidade', cor: '#E0A100', fundo: '#fff7e0' },
  { valor: 'transferida', rotulo: 'Transferida', cor: '#8a8686', fundo: '#f2f1f1' },
  { valor: 'baixada', rotulo: 'Baixada', cor: '#dc2626', fundo: '#fdecec' },
];

export const categoriaDe = (c: string | null | undefined) => CATEGORIAS.find((x) => x.valor === c) ?? CATEGORIAS[0];

/** Situações que contam como carteira em andamento. */
export const CATEGORIAS_ATIVAS: CategoriaContabil[] = ['ativa', 'demandas_mensais', 'mei'];

/* -------------------------------------------------------------------------- */
/* Cores dos valores de status                                                 */
/* -------------------------------------------------------------------------- */

const TONS: [RegExp, string][] = [
  [/^(OK|ENCERRADO|SIM|CONCLUIDO|CONCLUÍDO|COM MOVIMENTO|ENTREGUE.*)$/i, 'bg-sucesso-suave text-sucesso'],
  [/^(PENDENTE|VERIFICAR|FAZER|RETIFICAR|AGUARDANDO.*|P1|ALTA)$/i, 'bg-alerta-suave text-alerta'],
  [/^(EM ANDAMENTO|P2|MEDIO|MÉDIO)$/i, 'bg-info-suave text-info'],
  [/^(NÃO|NAO|BAIXADO|BAIXADA|P0)$/i, 'bg-erro-suave text-erro'],
  [/^(SUSPENS[OA])$/i, 'bg-violet-50 text-violet-700'],
  [/^(NA|N\/A|SM|S\/M|NÃO FAZER|SEM MOVIMENTO|TRANSFER.*|P3|P4|BAIXO)$/i, 'bg-slate-100 text-slate-600'],
];

export function tomDoStatus(valor: ValorCelula): string {
  const v = String(valor ?? '').trim();
  if (!v) return '';
  return TONS.find(([re]) => re.test(v))?.[1] ?? 'bg-marca-50 text-marca-800';
}

/* -------------------------------------------------------------------------- */
/* Formatação                                                                  */
/* -------------------------------------------------------------------------- */

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatarCnpjContabil(v: string | null | undefined): string {
  const d = String(v ?? '');
  return /^[0-9A-Z]{14}$/.test(d) ? d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5') : d;
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function textoDoValor(c: Pick<ColunaContabil, 'tipo' | 'campo_empresa'>, v: ValorCelula): string {
  if (v === null || v === undefined || v === '') return '';
  if (c.campo_empresa === 'cnpj') return formatarCnpjContabil(String(v));
  switch (c.tipo) {
    case 'moeda':
    case 'soma':
    case 'acumulado':
      return typeof v === 'number' ? brl(v) : String(v);
    case 'numero':
      return typeof v === 'number' ? v.toLocaleString('pt-BR') : String(v);
    case 'data':
      return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v).split('-').reverse().join('/') : String(v);
    case 'mes': {
      const m = String(v).match(/^(\d{4})-(\d{2})$/);
      return m ? `${MESES_CURTOS[Number(m[2]) - 1]}/${m[1].slice(2)}` : String(v);
    }
    default:
      return String(v);
  }
}

/** Lê o que foi digitado conforme o tipo da coluna (valor guardado no banco). */
export function lerEntrada(c: Pick<ColunaContabil, 'tipo'>, texto: string): ValorCelula {
  const t = texto.trim();
  if (!t) return null;
  if (c.tipo === 'moeda' || c.tipo === 'numero') {
    const limpo = t.replace(/^R\$\s*/, '');
    if (/^-?[\d.,]+$/.test(limpo)) {
      const n = Number(limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo);
      if (Number.isFinite(n)) return Math.round(n * 100) / 100;
    }
    return t; // "PREJUIZO", "N/A"… valem como texto, como na planilha
  }
  if (c.tipo === 'data') {
    const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return t;
}

/* -------------------------------------------------------------------------- */
/* Colunas calculadas                                                          */
/* -------------------------------------------------------------------------- */

export function somar(dados: Record<string, ValorCelula>, colunas: string[]): number | null {
  let total = 0;
  let algum = false;
  for (const c of colunas) {
    const v = dados[c];
    if (typeof v === 'number') {
      total += v;
      algum = true;
    }
  }
  return algum ? Math.round(total * 100) / 100 : null;
}

const { ehUtil } = criarCalendarioFeriados([]);

function ultimoDiaUtil(ano: number, mes: number): Date {
  const d = new Date(ano, mes, 0);
  while (!ehUtil(d)) d.setDate(d.getDate() - 1);
  return d;
}

const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dataBr = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

export interface Prazo {
  data: string | null;
  texto: string;
  regra: string;
}

/**
 * Prazos das declarações de encerramento (aba PRAZOS DE ENTREGA da planilha):
 *  - DEFIS (Simples) e DASN-SIMEI (MEI): baixa de jan a abr → 30/06; depois, último dia do mês seguinte;
 *  - ECD (Presumido/Real): baixa de jan a mai → último dia útil de junho; depois, último dia útil do mês seguinte;
 *  - ECF (Presumido/Real): baixa de jan a abr → último dia útil de julho; depois, último dia útil do 3º mês seguinte;
 *  - Reinf (distribuição de lucros): o mês da baixa, como na planilha original.
 */
export function calcularPrazo(regra: string | undefined, dataBaixa: ValorCelula, tributacao: ValorCelula): Prazo | null {
  const m = String(dataBaixa ?? '').match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!m || !regra) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const trib = String(tributacao ?? '').toUpperCase().trim();
  const presumidoOuReal = trib === 'LP' || trib === 'LR';

  if (regra === 'defis') {
    if (trib !== 'SN' && trib !== 'MEI') return null;
    const d = mes <= 4 ? new Date(ano, 6, 0) : new Date(ano, mes + 1, 0);
    return { data: isoLocal(d), texto: dataBr(d), regra: `${trib === 'MEI' ? 'DASN-SIMEI' : 'DEFIS'}: ${mes <= 4 ? 'baixa no 1º quadrimestre → 30/06' : 'último dia do mês seguinte à baixa'}` };
  }
  if (regra === 'ecd') {
    if (!presumidoOuReal) return null;
    const d = mes <= 5 ? ultimoDiaUtil(ano, 6) : ultimoDiaUtil(mes === 12 ? ano + 1 : ano, mes === 12 ? 1 : mes + 1);
    return { data: isoLocal(d), texto: dataBr(d), regra: `ECD: ${mes <= 5 ? 'baixa de janeiro a maio → último dia útil de junho' : 'último dia útil do mês seguinte à baixa'} (IN RFB 2.003/2021)` };
  }
  if (regra === 'ecf') {
    if (!presumidoOuReal) return null;
    const alvo = mes <= 4 ? new Date(ano, 6, 1) : new Date(ano, mes - 1 + 3, 1);
    const d = ultimoDiaUtil(alvo.getFullYear(), alvo.getMonth() + 1);
    return { data: isoLocal(d), texto: dataBr(d), regra: `ECF: ${mes <= 4 ? 'baixa de janeiro a abril → último dia útil de julho' : 'último dia útil do 3º mês seguinte à baixa'} (IN RFB 2.004/2021)` };
  }
  if (regra === 'reinf_lucros') {
    if (!presumidoOuReal && trib !== 'SN') return null;
    return { data: null, texto: `${String(mes).padStart(2, '0')}/${ano}`, regra: 'Reinf — distribuição de lucros: mês da baixa (referência da planilha original)' };
  }
  return null;
}

/** Valor exibido numa célula, já com as colunas calculadas. */
export function valorDaCelula(linha: LinhaContabil, c: ColunaContabil): ValorCelula {
  if (c.campo_empresa) {
    const v = linha[c.campo_empresa as 'codigo' | 'razao_social' | 'cnpj' | 'responsavel'];
    return v === undefined ? (linha.dados[c.chave] ?? null) : (v ?? null);
  }
  if (c.tipo === 'soma') return somar(linha.dados, c.formula?.colunas ?? []);
  if (c.tipo === 'acumulado') return linha.dados[c.chave] ?? null;
  if (c.tipo === 'prazo') {
    const p = calcularPrazo(c.formula?.regra, linha.dados[c.formula?.data ?? 'data_baixa'], linha.dados[c.formula?.tributacao ?? 'tributacao']);
    return p?.texto ?? null;
  }
  return linha.dados[c.chave] ?? null;
}

/** Ordena sem diferenciar acentos e com números em ordem numérica. */
export function comparar(a: ValorCelula, b: ValorCelula): number {
  if (a === null || a === '') return b === null || b === '' ? 0 : 1;
  if (b === null || b === '') return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'pt-BR', { numeric: true, sensitivity: 'base' });
}

export const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
