'use client';

import { useCallback, useEffect, useState } from 'react';

import Link from 'next/link';
import { Calculator, ChartNoAxesCombined, ClipboardCheck, FileSignature, Plus, type LucideIcon } from 'lucide-react';

import { LinkBotao, SeloProposta, Trilha, type PassoTrilha } from '@/components/comercial/Pecas';
import { Botao, cn } from '@/components/ui';
import { dataCurta, porcento, reais, rotuloMotivo, rotuloRegimeCurto } from '@/lib/comercial/comum';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { VinculosComercial } from '@/types/comercial';

/** Passos do caminho comercial a partir do que já existe para o cliente. */
export function passosDoCliente(v: VinculosComercial, parametros: string, podeCriar: boolean): PassoTrilha[] {
  const diag = v.diagnosticos[0];
  const sim = v.simulacoes[0];
  // A aceita conta mais que uma recusada mais nova; depois vale a mais recente.
  const prop = v.propostas.find((p) => p.status === 'aceita') ?? v.propostas.find((p) => p.status !== 'recusada' && p.status !== 'cancelada') ?? v.propostas[0];
  const criar = (href: string) => (podeCriar ? { detalhe: 'Fazer agora', href } : { detalhe: 'Não feito' });
  return [
    diag
      ? { rotulo: 'Diagnóstico', estado: diag.status === 'concluido' ? 'feito' : 'atual', detalhe: `${porcento(diag.percentual, 0)}${diag.nivel ? ` · ${diag.nivel}` : ''}`, href: `/comercial/diagnosticos/${diag.id}` }
      : { rotulo: 'Diagnóstico', estado: 'futuro', ...criar(`/comercial/diagnosticos?novo=1&${parametros}`) },
    sim
      ? { rotulo: 'Simulação', estado: 'feito', detalhe: sim.melhor ?? 'Ver', href: `/comercial/simulador?simulacao=${sim.id}` }
      : { rotulo: 'Simulação', estado: 'futuro', ...criar(`/comercial/simulador?${parametros}`) },
    prop
      ? { rotulo: 'Proposta', estado: prop.status === 'rascunho' ? 'atual' : 'feito', detalhe: prop.status === 'rascunho' ? 'Em montagem' : prop.codigo, href: `/comercial/propostas/${prop.id}` }
      : { rotulo: 'Proposta', estado: 'futuro', ...criar(`/comercial/propostas/nova?${parametros}`) },
    { rotulo: 'Resposta', estado: prop?.status === 'aceita' ? 'feito' : prop?.status === 'enviada' || prop?.status === 'em_negociacao' ? 'atual' : 'futuro', detalhe: prop?.status === 'aceita' ? 'Aceita' : prop?.status === 'recusada' ? 'Recusada' : prop && prop.status !== 'rascunho' ? 'Aguardando' : '' },
    { rotulo: 'Implantação', estado: prop?.implantada ? 'feito' : prop?.status === 'aceita' ? 'atual' : 'futuro', detalhe: prop?.implantada ? 'Pronta' : prop?.status === 'aceita' ? 'Falta fazer' : '', ...(podeCriar && prop?.status === 'aceita' && !prop.implantada ? { href: `/comercial/propostas/${prop.id}?implantar=1` } : {}) },
  ];
}

/**
 * O que o Comercial tem deste lead ou desta empresa, dentro da ficha da
 * Prospecção e da Planilha Legalização. O banco devolve só o que a pessoa
 * pode ver: sem acesso ao Comercial, a função responde vazia.
 */
export function BlocoComercial({ lead = null, empresa = null, podeEditar, trilha = false, className }: {
  lead?: string | null;
  empresa?: string | null;
  podeEditar: boolean;
  /** Mostra os cinco passos (ficha do lead). */
  trilha?: boolean;
  className?: string;
}) {
  const [dados, setDados] = useState<VinculosComercial | null>(null);
  const [falhou, setFalhou] = useState(false);

  const carregar = useCallback(async () => {
    setFalhou(false);
    const { data, error } = await criarClienteNavegador().rpc('comercial_vinculos', { p_lead: lead, p_empresa: empresa });
    if (error) { setFalhou(true); return; }
    setDados((data as VinculosComercial | null) ?? { propostas: [], diagnosticos: [], simulacoes: [], planejamentos: [] });
  }, [lead, empresa]);
  useEffect(() => { void carregar(); }, [carregar]);

  const parametros = lead ? `lead=${lead}` : `empresa=${empresa}`;
  const titulo = <h3 className="text-xs font-semibold uppercase tracking-wide text-texto-suave">Comercial</h3>;

  if (falhou) return <section className={className}><div className="mb-2">{titulo}</div><p className="flex flex-wrap items-center gap-2 text-xs text-texto-suave">Não foi possível carregar o Comercial. <Botao variante="secundario" tamanho="sm" onClick={() => void carregar()}>Tentar de novo</Botao></p></section>;
  if (!dados) return <section className={className} aria-busy="true"><div className="mb-2">{titulo}</div><div className="h-16 animate-pulse rounded-lg bg-superficie" /></section>;

  const outros: { chave: string; Icone: LucideIcon; rotulo: string; detalhe: string; href: string }[] = [
    ...dados.diagnosticos.map((d) => ({ chave: `d-${d.id}`, Icone: ClipboardCheck, rotulo: 'Diagnóstico', detalhe: `${dataCurta(d.data)} · ${porcento(d.percentual, 0)}${d.nivel ? ` · ${d.nivel}` : ''}`, href: `/comercial/diagnosticos/${d.id}` })),
    ...dados.simulacoes.map((s) => ({ chave: `s-${s.id}`, Icone: Calculator, rotulo: `Simulação ${s.ano}`, detalhe: s.melhor ? `menor carga: ${s.melhor}` : dataCurta(s.data), href: `/comercial/simulador?simulacao=${s.id}` })),
    ...dados.planejamentos.map((p) => ({ chave: `p-${p.id}`, Icone: ChartNoAxesCombined, rotulo: `Planejamento ${p.ano}`, detalhe: p.melhor ? `menor carga: ${p.melhor}` : dataCurta(p.data), href: `/comercial/planejamento/${p.id}` })),
  ];
  const vazio = dados.propostas.length === 0 && outros.length === 0;

  return (
    <section className={cn('bordas-coloridas rounded-xl border border-borda bg-white p-3', className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        {titulo}
        {podeEditar && <LinkBotao href={`/comercial/propostas/nova?${parametros}`} tamanho="sm"><Plus className="h-3.5 w-3.5" /> {dados.propostas.length ? 'Nova proposta' : 'Criar proposta'}</LinkBotao>}
      </div>
      {trilha && <Trilha className="mb-2" passos={passosDoCliente(dados, parametros, podeEditar)} />}

      {dados.propostas.length > 0 && (
        <ul className="divide-y divide-borda">
          {dados.propostas.map((p) => (
            <li key={p.id}>
              <Link href={`/comercial/propostas/${p.id}`} className="-mx-1.5 flex items-center gap-3 rounded-lg px-1.5 py-2 hover:bg-superficie">
                <FileSignature className="h-4 w-4 shrink-0 text-marca-600" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-texto"><span className="tabular-nums">{p.codigo}</span> · {rotuloMotivo(p.motivo)}</span>
                  <span className="block truncate text-xs text-texto-suave">{rotuloRegimeCurto(p.regime)} · {[p.mensal > 0 && `${reais(p.mensal)}/mês`, p.pontual > 0 && `${reais(p.pontual)} de uma vez`].filter(Boolean).join(' + ') || 'sem valores'}</span>
                </span>
                <SeloProposta status={p.status} validade={p.validade} implantada={p.implantada} className="shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {outros.length > 0 && (
        <ul className={cn('space-y-0.5', dados.propostas.length > 0 && 'mt-1 border-t border-borda pt-1.5')}>
          {outros.map((o) => (
            <li key={o.chave}><Link href={o.href} className="-mx-1.5 flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-xs text-texto-suave hover:bg-superficie hover:text-texto"><o.Icone className="h-3.5 w-3.5 shrink-0 text-texto-fraco" /><span className="font-medium text-texto">{o.rotulo}</span><span className="truncate">{o.detalhe}</span></Link></li>
          ))}
        </ul>
      )}
      {vazio && !trilha && <p className="text-xs text-texto-suave">Nenhuma proposta, simulação ou diagnóstico para esta empresa.</p>}
      {podeEditar && (
        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-borda pt-2.5">
          <Atalho href={`/comercial/simulador?${parametros}`} Icone={Calculator}>Simular tributos</Atalho>
          <Atalho href={`/comercial/diagnosticos?novo=1&${parametros}`} Icone={ClipboardCheck}>Diagnóstico</Atalho>
          <Atalho href={`/comercial/planejamento?novo=1&${parametros}`} Icone={ChartNoAxesCombined}>Planejamento</Atalho>
        </div>
      )}
    </section>
  );
}

function Atalho({ href, Icone, children }: { href: string; Icone: LucideIcon; children: string }) {
  return <Link href={href} className="inline-flex items-center gap-1.5 rounded-lg border border-borda-forte bg-white px-2.5 py-1 text-xs font-medium text-texto hover:border-marca-300"><Icone className="h-3.5 w-3.5 text-marca-600" /> {children}</Link>;
}
