/**
 * Carteira de clientes vista pelo Comercial (funções puras, só para o
 * administrador): honorário de hoje contra a tabela da casa, peso sobre o
 * faturamento e quem está chegando no limite do regime.
 */

import { centavos, foraDoSimples, regimeDaTributacao, regimeDePartida } from './comum';
import { montarItens, somarItens, type TabelaComercial } from './propostas';
import type { ClienteCarteira, RegimeComercial } from '@/types/comercial';

export interface LimitesRegime { simples: number; sublimite: number; mei: number }
export type AlertaCarteira = 'mei_acima' | 'mei_perto' | 'simples_acima' | 'simples_perto' | 'sublimite' | 'sublimite_perto';

export interface LinhaCarteira extends ClienteCarteira {
  regime: RegimeComercial | null;
  /** "NÃO OPTANTE" não diz se é Presumido ou Real: compara com o Presumido e avisa. */
  regimeAConfirmar: boolean;
  /** Honorário mensal praticado na tabela para o regime (nulo quando não há como comparar). */
  tabela: number | null;
  /** Quanto falta para a tabela (negativo quando o cliente paga acima). */
  diferenca: number | null;
  /** Honorário ÷ tabela, em %. */
  proporcao: number | null;
  /** Doze meses de faturamento; com menos de 12 lançados, projetado pela média. */
  faturamentoAnual: number | null;
  projetado: boolean;
  /** Honorário anual ÷ faturamento anual, em %. */
  peso: number | null;
  alerta: AlertaCarteira | null;
}

export const ROTULO_ALERTA: Record<AlertaCarteira, { rotulo: string; tom: 'erro' | 'alerta'; explicacao: string }> = {
  mei_acima: { rotulo: 'Passou do limite do MEI', tom: 'erro', explicacao: 'O faturamento de 12 meses supera o limite anual do MEI.' },
  mei_perto: { rotulo: 'Perto do limite do MEI', tom: 'alerta', explicacao: 'O faturamento de 12 meses passa de 80% do limite do MEI.' },
  simples_acima: { rotulo: 'Passou do limite do Simples', tom: 'erro', explicacao: 'O faturamento de 12 meses supera o limite do Simples Nacional.' },
  simples_perto: { rotulo: 'Perto do limite do Simples', tom: 'alerta', explicacao: 'O faturamento de 12 meses passa de 80% do limite do Simples.' },
  sublimite: { rotulo: 'Acima do sublimite', tom: 'alerta', explicacao: 'ICMS e ISS saem do DAS quando a receita passa do sublimite estadual.' },
  sublimite_perto: { rotulo: 'Perto do sublimite', tom: 'alerta', explicacao: 'O faturamento de 12 meses passa de 80% do sublimite. Acima dele, ICMS e ISS são pagos fora do DAS.' },
};
/** Meses mínimos para projetar um ano: com menos que isso a média engana. */
export const MESES_MINIMOS = 3;
const PERTO = 0.8;

function alertaDe(regime: RegimeComercial | null, anual: number | null, l: LimitesRegime): AlertaCarteira | null {
  if (anual === null) return null;
  if (regime === 'mei' && l.mei > 0) return anual > l.mei ? 'mei_acima' : anual >= l.mei * PERTO ? 'mei_perto' : null;
  if (regime === 'simples' && l.simples > 0) {
    if (anual > l.simples) return 'simples_acima';
    if (anual >= l.simples * PERTO) return 'simples_perto';
    if (l.sublimite > 0 && anual > l.sublimite) return 'sublimite';
    if (l.sublimite > 0 && anual >= l.sublimite * PERTO) return 'sublimite_perto';
  }
  return null;
}

/** Honorário mensal da tabela para um cliente que já está na casa, por regime. */
export function mensalDaTabela(t: TabelaComercial, regime: RegimeComercial): number | null {
  const v = somarItens(montarItens(t, { motivo: 'transferencia', regime, kit: null, comLocal: true, funcionarios: 0 })).mensal;
  return v > 0 ? v : null;
}

export function analisarCarteira(clientes: ClienteCarteira[], t: TabelaComercial, limites: LimitesRegime): LinhaCarteira[] {
  const precos = new Map<RegimeComercial, number | null>((['mei', 'simples', 'presumido', 'real'] as const).map((r) => [r, mensalDaTabela(t, r)]));
  return clientes.map((c) => {
    const regime = regimeDePartida(c.tributacao);
    const tabela = regime ? precos.get(regime) ?? null : null;
    const honorario = c.honorario && c.honorario > 0 ? c.honorario : null;
    const temAno = c.faturamento !== null && c.faturamento_meses >= MESES_MINIMOS;
    const faturamentoAnual = temAno ? centavos(c.faturamento_meses >= 12 ? c.faturamento! : (c.faturamento! / c.faturamento_meses) * 12) : null;
    return {
      ...c, honorario, regime, regimeAConfirmar: foraDoSimples(c.tributacao), tabela,
      diferenca: honorario !== null && tabela !== null ? centavos(tabela - honorario) : null,
      proporcao: honorario !== null && tabela !== null ? (honorario / tabela) * 100 : null,
      faturamentoAnual, projetado: temAno && c.faturamento_meses < 12,
      peso: honorario !== null && faturamentoAnual ? ((honorario * 12) / faturamentoAnual) * 100 : null,
      alerta: alertaDe(regimeDaTributacao(c.tributacao), faturamentoAnual, limites),
    };
  });
}

export interface RegraReajuste {
  modo: 'percentual' | 'tabela';
  /** Percentual aplicado a todos (modo "percentual"). */
  percentual: number;
  /** Quanto da tabela alcançar, em % (modo "tabela"). */
  alvo: number;
  /** Aumento máximo de uma vez, em % (0 = sem limite). */
  teto: number;
  /** Múltiplo do arredondamento, em reais. */
  passo: number;
}

/**
 * Honorário novo pela regra. No modo "tabela" ninguém tem redução e o aumento
 * respeita o teto. Devolve nulo quando a regra não se aplica ao cliente.
 */
export function honorarioReajustado(l: Pick<LinhaCarteira, 'honorario' | 'tabela'>, r: RegraReajuste): number | null {
  if (l.honorario === null) return null;
  let novo: number;
  if (r.modo === 'percentual') {
    if (!r.percentual) return null;
    novo = l.honorario * (1 + r.percentual / 100);
  } else {
    if (l.tabela === null) return null;
    novo = (l.tabela * r.alvo) / 100;
    if (r.teto > 0) novo = Math.min(novo, l.honorario * (1 + r.teto / 100));
    if (novo <= l.honorario) return null;
  }
  const passo = r.passo > 0 ? r.passo : 0.01;
  const arredondado = centavos(Math.round(novo / passo) * passo);
  // O arredondamento não pode anular nem inverter o aumento.
  if (arredondado <= l.honorario && novo > l.honorario) return centavos(l.honorario + passo);
  return arredondado === l.honorario ? null : arredondado;
}

export function resumirReajuste(linhas: Pick<LinhaCarteira, 'id' | 'honorario' | 'tabela'>[], r: RegraReajuste) {
  const novos = new Map<string, number>();
  let antes = 0; let depois = 0;
  for (const l of linhas) {
    if (l.honorario === null) continue;
    const n = honorarioReajustado(l, r);
    antes += l.honorario;
    depois += n ?? l.honorario;
    if (n !== null) novos.set(l.id, n);
  }
  return { novos, antes: centavos(antes), depois: centavos(depois), ganho: centavos(depois - antes) };
}

export const mediana = (v: number[]) => {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b); const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : centavos((o[m - 1] + o[m]) / 2);
};
