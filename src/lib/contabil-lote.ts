/**
 * Contábil — preencher em lote.
 *
 * O mesmo valor em várias empresas, várias colunas e vários meses de uma vez
 * ("OK de janeiro a outubro", "ENCERRADO para a seção inteira"…). A tela
 * planeja uma chamada por mês do intervalo e o banco (`contabil_preencher`,
 * migration 0039) aplica as regras de acesso, de mês travado e de auditoria
 * de cada célula.
 *
 * Cada coluna grava conforme o escopo:
 *   mensal     → todos os meses do intervalo;
 *   trimestral → uma vez por trimestre tocado pelo intervalo;
 *   anual      → uma vez por ano tocado pelo intervalo;
 *   cadastro   → uma vez só (vale para todos os meses).
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import type { ColunaContabil, EscopoColuna, ValorCelula } from '@/lib/contabil';
import { anoDe, mesValido, somarMes, trimestreDe } from '@/lib/contabil-mes';

/** Até 5 anos por vez — mais que isso é engano de digitação. */
export const MAXIMO_MESES = 60;

export interface ChamadaLote {
  /** Mês enviado ao banco (AAAA-MM). */
  competencia: string;
  /** Colunas que gravam nesta chamada. */
  colunas: string[];
}

export interface ErroLote {
  competencia: string;
  coluna: string;
  erro: string;
  id?: string;
}

export interface ResultadoLote {
  alteradas: number;
  iguais: number;
  mantidas: number;
  semAcesso: number;
  erros: ErroLote[];
  /** Meses em que alguma linha atingida tem fórmula (a tela recalcula). */
  formulasEm: string[];
}

/** Meses de `de` até `ate`, inclusive (aceita a ordem trocada). Vazio se inválido ou longo demais. */
export function mesesDoIntervalo(de: string, ate: string): string[] {
  if (!mesValido(de) || !mesValido(ate)) return [];
  const [ini, fim] = de <= ate ? [de, ate] : [ate, de];
  const lista: string[] = [];
  for (let m = ini; m <= fim && lista.length <= MAXIMO_MESES; m = somarMes(m, 1)) lista.push(m);
  return lista.length > MAXIMO_MESES ? [] : lista;
}

const porPeriodo = (escopo: EscopoColuna | undefined): 'mensal' | 'trimestral' | 'anual' | null =>
  escopo === 'mensal' || escopo === 'trimestral' || escopo === 'anual' ? escopo : null;

export const ehPorPeriodo = (c: Pick<ColunaContabil, 'escopo'>) => porPeriodo(c.escopo) !== null;

/**
 * Uma chamada por mês do intervalo, cada uma só com as colunas que gravam
 * naquele mês. Meses sem nenhuma coluna ficam de fora.
 */
export function planejarLote(colunas: Pick<ColunaContabil, 'chave' | 'escopo'>[], de: string, ate: string): ChamadaLote[] {
  const meses = mesesDoIntervalo(de, ate);
  if (!meses.length || !colunas.length) return [];
  const vistos = new Set<string>();
  const plano: ChamadaLote[] = [];
  meses.forEach((m, i) => {
    const doMes: string[] = [];
    for (const c of colunas) {
      const escopo = porPeriodo(c.escopo);
      let chave: string;
      if (escopo === 'mensal') chave = `${c.chave}|${m}`;
      else if (escopo === 'trimestral') chave = `${c.chave}|${anoDe(m)}-T${trimestreDe(m)}`;
      else if (escopo === 'anual') chave = `${c.chave}|${anoDe(m)}`;
      else {
        if (i > 0) continue;
        chave = `${c.chave}|cadastro`;
      }
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      doMes.push(c.chave);
    }
    if (doMes.length) plano.push({ competencia: m, colunas: doMes });
  });
  return plano;
}

/** Quantas células o plano toca para `linhas` linhas. */
export function celulasDoPlano(plano: ChamadaLote[], linhas: number): number {
  return plano.reduce((s, p) => s + p.colunas.length, 0) * linhas;
}

const TAMANHO_PEDACO = 1000;

/**
 * Executa o plano, mês a mês (e em pedaços de 1.000 linhas). Não para no
 * primeiro erro: o que o banco recusar volta em `erros`.
 */
export async function executarLote(
  supabase: SupabaseClient,
  pedido: {
    aba: string;
    ids: string[];
    valores: Record<string, ValorCelula>;
    plano: ChamadaLote[];
    somenteVazias: boolean;
  },
  aoProgresso?: (feitas: number, total: number, competencia: string) => void,
): Promise<ResultadoLote> {
  const r: ResultadoLote = { alteradas: 0, iguais: 0, mantidas: 0, semAcesso: 0, erros: [], formulasEm: [] };
  const pedacos: string[][] = [];
  for (let i = 0; i < pedido.ids.length; i += TAMANHO_PEDACO) pedacos.push(pedido.ids.slice(i, i + TAMANHO_PEDACO));
  const total = pedido.plano.length * pedacos.length;
  let feitas = 0;
  for (const chamada of pedido.plano) {
    const valores = Object.fromEntries(chamada.colunas.map((c) => [c, pedido.valores[c] ?? null]));
    for (const ids of pedacos) {
      aoProgresso?.(feitas, total, chamada.competencia);
      const { data, error } = await supabase.rpc('contabil_preencher', {
        p_aba: pedido.aba,
        p_competencia: chamada.competencia,
        p_ids: ids,
        p_valores: valores,
        p_somente_vazias: pedido.somenteVazias,
      });
      feitas += 1;
      if (error) {
        r.erros.push({ competencia: chamada.competencia, coluna: '', erro: error.message });
        continue;
      }
      const d = data as { alteradas: number; iguais: number; mantidas: number; sem_acesso: number; formulas: boolean; erros: { coluna: string; erro: string; id?: string }[] };
      r.alteradas += d.alteradas ?? 0;
      r.iguais += d.iguais ?? 0;
      r.mantidas += d.mantidas ?? 0;
      r.semAcesso = Math.max(r.semAcesso, d.sem_acesso ?? 0);
      for (const e of d.erros ?? []) r.erros.push({ competencia: chamada.competencia, ...e });
      if (d.formulas && !r.formulasEm.includes(chamada.competencia)) r.formulasEm.push(chamada.competencia);
    }
  }
  aoProgresso?.(total, total, pedido.plano[pedido.plano.length - 1]?.competencia ?? '');
  return r;
}

/** Erros iguais em vários meses viram uma linha só ("mês travado" em 3 meses…). */
export function agruparErros(erros: ErroLote[]): { erro: string; coluna: string; meses: string[] }[] {
  const m = new Map<string, { erro: string; coluna: string; meses: string[] }>();
  for (const e of erros) {
    const chave = `${e.coluna}|${e.erro.replace(/\d{2}\/\d{4}/, '')}`;
    const item = m.get(chave) ?? { erro: e.erro, coluna: e.coluna, meses: [] };
    if (!item.meses.includes(e.competencia)) item.meses.push(e.competencia);
    m.set(chave, item);
  }
  return [...m.values()];
}
