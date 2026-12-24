/** Períodos e lista "para hoje" do painel do Comercial (funções puras). */

import { diasEntre, quando, somarDias } from './comum';
import type { IndicadoresComercial } from '@/types/comercial';

export type PeriodoPainel = 'mes' | 'trimestre' | 'ano' | '12m';
export const PERIODOS: { valor: PeriodoPainel; rotulo: string }[] = [
  { valor: 'mes', rotulo: 'Este mês' }, { valor: 'trimestre', rotulo: 'Trimestre' }, { valor: 'ano', rotulo: 'Este ano' }, { valor: '12m', rotulo: '12 meses' },
];

export function intervaloDoPainel(p: PeriodoPainel, hoje: string): { inicio: string; fim: string } {
  const [a, m] = hoje.split('-').map(Number);
  const mes = (x: number) => `${a}-${String(x).padStart(2, '0')}-01`;
  if (p === 'mes') return { inicio: mes(m), fim: hoje };
  if (p === 'trimestre') return { inicio: mes(Math.floor((m - 1) / 3) * 3 + 1), fim: hoje };
  if (p === 'ano') return { inicio: `${a}-01-01`, fim: hoje };
  return { inicio: somarDias(`${a - 1}-${hoje.slice(5) === '02-29' ? '02-28' : hoje.slice(5)}`, 1), fim: hoje };
}

export interface AcaoDoDia {
  chave: string;
  tipo: 'retorno' | 'validade' | 'implantar' | 'lead';
  titulo: string;
  detalhe: string;
  /** Menor número = mais urgente. */
  peso: number;
  atrasado: boolean;
  quando: string;
  href: string;
  mensal: number;
}

/**
 * Junta o que pede ação: retornos vencidos e de hoje, propostas perto de
 * vencer, aceites sem implantação e leads sem proposta. A mesma proposta não
 * aparece duas vezes: o retorno marcado vale mais que a validade.
 */
export function acoesDoDia(i: IndicadoresComercial, hoje: string, horizonte = 3): AcaoDoDia[] {
  const lista: AcaoDoDia[] = [];
  const vistas = new Set<string>();
  for (const r of i.agenda) {
    const dias = diasEntre(hoje, r.data);
    if (dias > horizonte) continue;
    vistas.add(r.id);
    lista.push({ chave: `r-${r.id}`, tipo: 'retorno', titulo: r.cliente, detalhe: `Retorno da proposta ${r.codigo}${r.contato ? ` com ${r.contato}` : ''}`, peso: dias, atrasado: dias < 0, quando: `${quando(r.data, hoje)}${r.hora ? `, ${r.hora.slice(0, 5)}` : ''}`, href: `/comercial/propostas/${r.id}`, mensal: r.mensal });
  }
  for (const p of i.implantar) lista.push({ chave: `i-${p.id}`, tipo: 'implantar', titulo: p.cliente, detalhe: `Proposta ${p.codigo} aceita: falta implantar`, peso: -0.5, atrasado: false, quando: p.aceita_em ? `aceita ${quando(p.aceita_em, hoje)}` : 'aceita', href: `/comercial/propostas/${p.id}?implantar=1`, mensal: p.mensal });
  for (const v of i.vencendo) {
    if (vistas.has(v.id)) continue;
    const dias = diasEntre(hoje, v.validade);
    lista.push({ chave: `v-${v.id}`, tipo: 'validade', titulo: v.cliente, detalhe: dias < 0 ? `Proposta ${v.codigo} venceu sem resposta` : `Proposta ${v.codigo} perto do fim da validade`, peso: dias < 0 ? dias + 0.1 : dias + 0.2, atrasado: dias < 0, quando: `${dias < 0 ? 'venceu' : 'vence'} ${quando(v.validade, hoje)}`, href: `/comercial/propostas/${v.id}`, mensal: v.mensal });
  }
  for (const l of i.leads_sem_proposta.lista) lista.push({ chave: `l-${l.id}`, tipo: 'lead', titulo: l.empresa, detalhe: `Lead em “${l.etapa}”, ainda sem proposta`, peso: 50, atrasado: false, quando: '', href: `/prospeccao?lead=${l.id}`, mensal: 0 });
  return lista.sort((a, b) => a.peso - b.peso || b.mensal - a.mensal);
}
