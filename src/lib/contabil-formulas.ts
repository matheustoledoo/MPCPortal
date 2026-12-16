/**
 * Fórmulas nas células da planilha do Contábil.
 *
 * Qualquer célula editável aceita uma fórmula no estilo do Excel em
 * português, começando com "=":
 *
 *   =[Faturamento] * 0,1
 *   =SE([Fechamento]="ENCERRADO"; "OK"; "PENDENTE")
 *   =SOMA([Faturamento]; [Distribuição])
 *
 * As referências são colunas da MESMA linha, pelo nome (entre colchetes) ou
 * pela chave técnica. O banco guarda {f: "=…", v: resultado}; a planilha
 * mostra o resultado e, ao editar, a fórmula. Quando uma célula muda, as
 * fórmulas da linha que dependem dela são recalculadas.
 *
 * Usa o mesmo analisador das planilhas da Legalização (sem eval).
 */

import { valorDaCelula, type ColunaContabil, type LinhaContabil, type ValorCelula } from '@/lib/contabil';
import { avaliarFormula, compilarComCache, ErroFormula, lerData, normalizarNome, type ValorFormula } from '@/lib/planilha/formulas';

export const ehFormula = (v: unknown): v is string => typeof v === 'string' && v.trim().startsWith('=') && v.trim().length > 1;

/** Nomes pelos quais uma coluna pode ser referenciada. */
function nomesDa(c: ColunaContabil): string[] {
  const nomes = [c.rotulo, c.chave];
  if (c.grupo) nomes.push(`${c.grupo} ${c.rotulo}`, `${c.grupo} — ${c.rotulo}`);
  return nomes.map(normalizarNome);
}

export function indiceDeNomes(colunas: ColunaContabil[]): Map<string, ColunaContabil> {
  const m = new Map<string, ColunaContabil>();
  // Rótulos repetidos (ex.: "Movimento" em grupos diferentes): o primeiro fica com o nome curto.
  for (const c of colunas) for (const n of nomesDa(c)) if (!m.has(n)) m.set(n, c);
  return m;
}

function paraFormula(c: ColunaContabil, v: ValorCelula): ValorFormula {
  if (v === null || v === undefined || v === '') return null;
  if (c.tipo === 'data' && typeof v === 'string') return lerData(v) ?? v;
  return v;
}

function deFormula(v: ValorFormula): ValorCelula {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 'VERDADEIRO' : 'FALSO';
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  return v;
}

export interface ResultadoCelula {
  valor: ValorCelula;
  erro: string | null;
  /** Colunas usadas pela fórmula (chaves). */
  usa: string[];
}

/** Calcula a fórmula com os valores da linha. Nunca lança: o erro volta em `erro`. */
export function calcularFormula(formula: string, linha: LinhaContabil, colunas: ColunaContabil[], propria?: string): ResultadoCelula {
  const indice = indiceDeNomes(colunas);
  const usa = new Set<string>();
  try {
    const comp = compilarComCache(formula.trim().replace(/^=/, ''));
    const v = avaliarFormula(comp, {
      hoje: new Date(),
      ref: (nome) => {
        const c = indice.get(normalizarNome(nome));
        if (!c) throw new ErroFormula('#REF!', `Coluna não encontrada: ${nome}.`);
        if (c.chave === propria) throw new ErroFormula('#CICLO!', 'A fórmula não pode usar a própria coluna.');
        usa.add(c.chave);
        return paraFormula(c, valorDaCelula(linha, c));
      },
    });
    return { valor: deFormula(v), erro: null, usa: [...usa] };
  } catch (e) {
    const msg = e instanceof ErroFormula ? `${e.codigo} ${e.message}` : String((e as Error)?.message ?? e);
    return { valor: null, erro: msg, usa: [...usa] };
  }
}

/**
 * Depois de mudar `alterada` na linha, recalcula (em cadeia, até 5 níveis) as
 * fórmulas da linha que dependem dela. Devolve só as que mudaram de valor.
 */
export function recalcularDependentes(linha: LinhaContabil, colunas: ColunaContabil[], alterada: string): { chave: string; f: string; v: ValorCelula }[] {
  const formulas = linha.formulas ?? {};
  if (!Object.keys(formulas).length) return [];
  let atual: LinhaContabil = { ...linha, dados: { ...linha.dados } };
  const mudadas = new Map<string, { chave: string; f: string; v: ValorCelula }>();
  let fila = [alterada];
  for (let nivel = 0; nivel < 5 && fila.length; nivel++) {
    const proxima: string[] = [];
    for (const [chave, f] of Object.entries(formulas)) {
      if (chave === alterada && nivel === 0) continue;
      const c = colunas.find((x) => x.chave === chave);
      if (!c) continue;
      const r = calcularFormula(f, atual, colunas, chave);
      if (!r.usa.some((u) => fila.includes(u))) continue;
      if (r.erro) continue;
      if (r.valor !== (atual.dados[chave] ?? null)) {
        atual = { ...atual, dados: { ...atual.dados, [chave]: r.valor } };
        mudadas.set(chave, { chave, f, v: r.valor });
        proxima.push(chave);
      }
    }
    fila = proxima;
  }
  return [...mudadas.values()];
}
