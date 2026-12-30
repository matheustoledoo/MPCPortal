'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BadgeCheck, Calculator, CalendarClock, ChartNoAxesCombined, ChevronRight, CircleCheck, ClipboardCheck, Hash, Hourglass, Plus, Target, UserPlus, type LucideIcon } from 'lucide-react';

import { BarrasHorizontais, ColunasMeta } from '@/components/comercial/Graficos';
import { CampoInteiro, CampoMoeda, LinkBotao, Segmentos, TituloBloco } from '@/components/comercial/Pecas';
import { AvatarPessoa } from '@/components/equipe/Pessoas';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, Cartao, EstadoErro, Modal, Selo, cn, useAvisos } from '@/components/ui';
import { MESES, MESES_LONGOS, mensagemErro, porcento, reais, reaisCurto, rotuloMotivo, rotuloRegimeCurto } from '@/lib/comercial/comum';
import type { PessoaComercial } from '@/lib/comercial/dados';
import { PERIODOS, acoesDoDia, type AcaoDoDia, type PeriodoPainel } from '@/lib/comercial/painel';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { IndicadoresComercial, PermissoesComercial } from '@/types/comercial';

export interface PassoInicial { rotulo: string; detalhe: string; feito: boolean; href: string }
const ICONES: Record<AcaoDoDia['tipo'], { Icone: LucideIcon; cor: string }> = {
  retorno: { Icone: CalendarClock, cor: 'bg-info-suave text-info' }, validade: { Icone: Hourglass, cor: 'bg-alerta-suave text-alerta' }, implantar: { Icone: BadgeCheck, cor: 'bg-sucesso-suave text-sucesso' }, lead: { Icone: UserPlus, cor: 'bg-marca-50 text-marca-700' },
};
const CHAVE_OCULTO = 'comercial:primeiros-passos';
const nomeDoMes = (m: string) => `${MESES_LONGOS[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;

/** Entrada do Comercial: o que fazer hoje, quanto está em jogo e como vai o mês. */
export function PainelComercialApp({ dados: i, erro, periodo, pessoas, permissoes, hoje, primeiroNome, passos }: {
  dados: IndicadoresComercial | null; erro: boolean; periodo: PeriodoPainel; pessoas: PessoaComercial[]; permissoes: PermissoesComercial; hoje: string; primeiroNome: string; passos: PassoInicial[];
}) {
  const router = useRouter();
  const [trocando, trocar] = useTransition();
  const [metas, setMetas] = useState(false);
  const [oculto, setOculto] = useState(true);
  useEffect(() => setOculto(localStorage.getItem(CHAVE_OCULTO) === '1'), []);
  useEffect(() => { if (window.location.hash === '#meta') setMetas(true); }, []);
  const acoes = useMemo(() => (i ? acoesDoDia(i, hoje) : []), [i, hoje]);
  const faltam = passos.filter((p) => !p.feito);

  if (!i) return <><CabecalhoPagina titulo="Comercial" /><div className="p-5 sm:p-7"><EstadoErro mensagem={erro ? 'Não foi possível carregar o painel do Comercial.' : 'Sem dados.'} aoTentarNovamente={() => router.refresh()} /></div></>;

  const p = i.periodo; const a = i.abertas;
  const urgentes = acoes.filter((x) => x.atrasado).length;
  const desconto = i.desconto.tabela > 0 ? ((i.desconto.tabela - i.desconto.mensal) / i.desconto.tabela) * 100 : null;
  const mesAtual = i.por_mes[i.por_mes.length - 1];
  const respondidas = p.aceitas + p.recusadas;
  const temHistorico = i.total > 0;
  const ferramentas: { rotulo: string; detalhe: string; href: string; Icone: LucideIcon }[] = [
    { rotulo: 'Simulador tributário', detalhe: i.simulacoes ? `${i.simulacoes} ${i.simulacoes === 1 ? 'simulação salva' : 'simulações salvas'}` : 'Compara Simples, Presumido, Real e pessoa física', href: '/comercial/simulador', Icone: Calculator },
    { rotulo: 'Planejamento Lucro Real', detalhe: i.planejamentos ? `${i.planejamentos} ${i.planejamentos === 1 ? 'planejamento' : 'planejamentos'}` : 'Doze meses de receita, custos e despesas', href: '/comercial/planejamento', Icone: ChartNoAxesCombined },
    { rotulo: 'Diagnóstico de maturidade', detalhe: i.diagnosticos.total ? `${i.diagnosticos.total} ${i.diagnosticos.total === 1 ? 'feito' : 'feitos'}${i.diagnosticos.media !== null ? `, média ${porcento(i.diagnosticos.media, 0)}` : ''}` : 'Questionário com relatório e plano de ação', href: '/comercial/diagnosticos', Icone: ClipboardCheck },
    { rotulo: 'CNAEs', detalhe: 'Pacotes do escritório e lista do IBGE', href: '/comercial/cnaes', Icone: Hash },
  ];

  return (
    <>
      <CabecalhoPagina
        titulo="Comercial"
        descricao={urgentes ? `${primeiroNome}, ${urgentes === 1 ? 'há 1 item atrasado' : `há ${urgentes} itens atrasados`} esperando você.` : acoes.some((x) => x.tipo !== 'lead') ? 'Nada atrasado. Veja o que vem pela frente.' : 'Do primeiro contato ao cliente implantado.'}
        acoes={<>{permissoes.prospeccao && permissoes.editarProspeccao && <LinkBotao href="/prospeccao?novo=1" variante="secundario"><Target className="h-4 w-4" /> Novo lead</LinkBotao>}{permissoes.editar && <LinkBotao href="/comercial/propostas/nova"><Plus className="h-4 w-4" /> Nova proposta</LinkBotao>}</>}
      />
      <div className={cn('space-y-6 p-5 transition-opacity sm:p-7', trocando && 'opacity-60')}>
        {faltam.length > 0 && !oculto && (
          <Cartao className="p-5">
            <TituloBloco descricao={`${passos.length - faltam.length} de ${passos.length} prontos.`} acoes={temHistorico ? <Botao variante="fantasma" tamanho="sm" onClick={() => { localStorage.setItem(CHAVE_OCULTO, '1'); setOculto(true); }}>Esconder</Botao> : undefined}>Deixar o Comercial pronto</TituloBloco>
            <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {passos.map((x) => (
                <li key={x.rotulo}>
                  <Link href={x.href} onClick={(e) => { if (x.href === '#meta') { e.preventDefault(); setMetas(true); } }} className={cn('flex h-full items-start gap-3 rounded-xl border px-3.5 py-3', x.feito ? 'border-transparent bg-superficie' : 'border-borda bg-white hover:border-marca-300')}>
                    {x.feito ? <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-sucesso" /> : <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-borda-forte" />}
                    <span className="min-w-0"><span className={cn('block text-sm font-medium', x.feito ? 'text-texto-suave' : 'text-texto')}>{x.rotulo}</span>{!x.feito && <span className="block text-xs text-texto-suave">{x.detalhe}</span>}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Cartao>
        )}

        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <Cartao>
            <div className="flex items-center justify-between gap-3 border-b border-borda px-5 py-3.5"><h2 className="text-sm font-semibold text-texto">Para fazer</h2>{i.leads_sem_proposta.total > i.leads_sem_proposta.lista.length && <Link href="/prospeccao" className="text-xs font-medium text-marca-700 hover:underline">{i.leads_sem_proposta.total} leads sem proposta</Link>}</div>
            {acoes.length === 0 ? <p className="px-5 py-10 text-center text-sm text-texto-suave">Nenhum retorno, validade ou implantação pendente.</p> : (
              <ul className="divide-y divide-borda">
                {acoes.slice(0, 12).map((x) => {
                  const { Icone, cor } = ICONES[x.tipo];
                  return (
                    <li key={x.chave}>
                      <Link href={x.href} className="flex items-center gap-3 px-5 py-3 hover:bg-superficie/60">
                        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', cor)}><Icone className="h-4.5 w-4.5" /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-texto">{x.titulo}</span><span className="block truncate text-xs text-texto-suave">{x.detalhe}</span></span>
                        <span className="shrink-0 text-right"><span className={cn('block text-xs font-medium', x.atrasado ? 'text-erro' : 'text-texto-suave')}>{x.quando}</span>{x.mensal > 0 && <span className="block text-xs tabular-nums text-texto-fraco">{reais(x.mensal)}/mês</span>}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-texto-fraco" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Cartao>

          <Cartao className="p-5">
            <TituloBloco descricao="Propostas aceitas, sem reajustes." acoes={permissoes.admin ? <Botao variante="secundario" tamanho="sm" onClick={() => setMetas(true)}>{mesAtual?.meta ? 'Mudar meta' : 'Definir meta'}</Botao> : undefined}>Honorário novo</TituloBloco>
            <div className="mb-5 flex flex-wrap items-end gap-x-8 gap-y-2">
              <div><p className="text-xs text-texto-suave">Neste mês</p><p className="text-3xl font-semibold tracking-tight tabular-nums text-texto">{reais(mesAtual?.mensal ?? 0)}</p></div>
              {mesAtual?.meta ? <p className="pb-1 text-sm text-texto-suave">{porcento((mesAtual.mensal / mesAtual.meta) * 100, 0)} da meta de {reaisCurto(mesAtual.meta)}{mesAtual.meta_clientes ? `, ${mesAtual.aceitas} de ${mesAtual.meta_clientes} clientes` : ''}</p> : null}
            </div>
            {i.por_mes.every((m) => !m.mensal && !m.meta) ? <p className="rounded-lg bg-superficie px-3 py-4 text-center text-xs text-texto-suave">O gráfico aparece com a primeira proposta aceita ou a primeira meta.</p> : <ColunasMeta nome="Fechado" formatar={reaisCurto} itens={i.por_mes.map((m) => ({ chave: m.mes, rotulo: MESES[Number(m.mes.slice(5)) - 1], titulo: nomeDoMes(m.mes), valor: m.mensal, meta: m.meta, detalhe: `${m.enviadas} enviadas, ${m.aceitas} aceitas, ${m.recusadas} recusadas` }))} />}
          </Cartao>
        </div>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-base font-semibold text-texto">Números</h2><Segmentos className="w-auto" tamanho="sm" opcoes={PERIODOS} valor={periodo} aoMudar={(v) => trocar(() => router.push(v === 'mes' ? '/comercial' : `/comercial?periodo=${v}`, { scroll: false }))} /></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Numero rotulo="Esperando resposta agora" valor={a.esperando} href="/comercial/propostas?filtro=abertas" detalhe={a.esperando ? `${reaisCurto(a.mensal)} por mês e ${reaisCurto(a.pontual)} de uma vez` : a.rascunhos ? `${a.rascunhos} ${a.rascunhos === 1 ? 'rascunho' : 'rascunhos'} para enviar` : 'nenhuma proposta enviada'} />
            <Numero rotulo="Aceitas no período" valor={p.aceitas} href="/comercial/propostas?filtro=aceita" detalhe={p.aceitas ? `${reaisCurto(p.mensal)} por mês${p.pontual ? ` e ${reaisCurto(p.pontual)} de uma vez` : ''}${p.reajustes ? `, mais ${p.reajustes} ${p.reajustes === 1 ? 'reajuste' : 'reajustes'}` : ''}` : p.reajustes ? `nenhuma venda nova, ${p.reajustes} ${p.reajustes === 1 ? 'reajuste aceito' : 'reajustes aceitos'}` : 'nenhuma ainda'} />
            <Numero rotulo="Conversão" valor={p.taxa === null ? '—' : porcento(p.taxa, 0)} detalhe={respondidas ? `${p.aceitas} de ${respondidas} respondidas` : 'sem respostas no período'} />
            <Numero rotulo="Tempo até a resposta" valor={p.dias_resposta === null ? '—' : `${Math.round(p.dias_resposta)} ${Math.round(p.dias_resposta) === 1 ? 'dia' : 'dias'}`} detalhe={p.ticket ? `honorário médio de ${reais(p.ticket)}` : 'do envio ao sim ou não'} />
          </div>
          {(a.vencidas > 0 || a.sem_retorno > 0 || a.abaixo_praticado > 0 || desconto !== null) && (
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-texto-suave">
              {a.vencidas > 0 && <Link href="/comercial/propostas?filtro=vencendo" className="hover:text-texto hover:underline">{a.vencidas} com validade vencida</Link>}
              {a.sem_retorno > 0 && <Link href="/comercial/propostas?filtro=abertas" className="hover:text-texto hover:underline">{a.sem_retorno} sem retorno marcado</Link>}
              {a.abaixo_praticado > 0 && <span>{a.abaixo_praticado} abaixo do valor praticado</span>}
              {desconto !== null && <span>Desconto médio sobre o valor cheio: {porcento(desconto)}</span>}
            </p>
          )}
        </section>

        {temHistorico && (
          <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
            <Cartao className="p-5"><TituloBloco descricao="Propostas criadas no período.">Por regime</TituloBloco><BarrasHorizontais itens={i.por_regime.map((x) => ({ chave: x.chave, rotulo: rotuloRegimeCurto(x.chave), valor: x.total, detalhe: `${x.aceitas} ${x.aceitas === 1 ? 'aceita' : 'aceitas'}` }))} formatar={String} /></Cartao>
            <Cartao className="p-5"><TituloBloco descricao="Propostas criadas no período.">Por tipo de serviço</TituloBloco><BarrasHorizontais itens={i.por_motivo.map((x) => ({ chave: x.chave, rotulo: rotuloMotivo(x.chave), valor: x.total, detalhe: `${x.aceitas} ${x.aceitas === 1 ? 'aceita' : 'aceitas'}` }))} formatar={String} /></Cartao>
            <Cartao className="p-5"><TituloBloco descricao="De onde vêm as propostas.">Por segmento</TituloBloco><BarrasHorizontais itens={i.por_segmento.map((x) => ({ chave: x.chave, rotulo: x.chave, valor: x.total, detalhe: `${x.aceitas} ${x.aceitas === 1 ? 'aceita' : 'aceitas'}` }))} formatar={String} /></Cartao>
            <Cartao className="p-5 lg:col-span-2">
              <TituloBloco>Por pessoa</TituloBloco>
              <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-texto-suave"><th className="pb-2 text-left font-medium">Responsável</th><th className="pb-2 text-right font-medium">Esperando</th><th className="pb-2 text-right font-medium">Enviadas</th><th className="pb-2 text-right font-medium">Aceitas</th><th className="pb-2 text-right font-medium">Recusadas</th><th className="pb-2 text-right font-medium">Honorário novo</th></tr></thead>
                <tbody>{i.por_responsavel.map((x) => { const pessoa = pessoas.find((y) => y.id === x.id); return <tr key={x.id ?? 'sem'} className="border-t border-borda"><td className="py-2"><Link href={x.id ? `/comercial/propostas?filtro=todas&responsavel=${x.id}` : '/comercial/propostas'} className="flex items-center gap-2 text-texto hover:underline">{pessoa && <AvatarPessoa pessoa={pessoa} tamanho="xs" />}{x.nome}</Link></td>{[x.abertas, x.enviadas, x.aceitas, x.recusadas].map((v, k) => <td key={k} className="py-2 text-right tabular-nums text-texto-suave">{v || '—'}</td>)}<td className="py-2 text-right font-medium tabular-nums text-texto">{x.mensal ? reais(x.mensal) : '—'}</td></tr>; })}</tbody></table></div>
            </Cartao>
            <Cartao className="p-5"><TituloBloco descricao="Respostas negativas do período.">Por que não fechou</TituloBloco><BarrasHorizontais itens={i.motivos_recusa.map((x) => ({ chave: x.rotulo, rotulo: x.rotulo, valor: x.total }))} formatar={String} vazio="Nenhuma recusa no período." /></Cartao>
          </div>
        )}

        <section>
          <h2 className="mb-3 text-base font-semibold text-texto">Ferramentas de venda</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {ferramentas.map(({ rotulo, detalhe, href, Icone }) => <li key={href}><Link href={href} className="group flex h-full items-start gap-3 rounded-xl border border-borda bg-white p-4 shadow-sm hover:border-marca-300"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-marca-50 text-marca-700"><Icone className="h-4.5 w-4.5" /></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-texto">{rotulo}</span><span className="block text-xs text-texto-suave">{detalhe}</span></span><ArrowRight className="mt-1 h-4 w-4 shrink-0 text-texto-fraco transition-transform group-hover:translate-x-0.5" /></Link></li>)}
          </ul>
        </section>
        {oculto && faltam.length > 0 && temHistorico && <button type="button" onClick={() => { localStorage.removeItem(CHAVE_OCULTO); setOculto(false); }} className="text-xs text-texto-fraco hover:text-texto hover:underline">Mostrar o que falta para deixar o Comercial pronto ({faltam.length})</button>}
      </div>
      {metas && <Metas dados={i} hoje={hoje} aoFechar={() => { setMetas(false); if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search); }} aoSalvar={() => { setMetas(false); router.refresh(); }} />}
    </>
  );
}

function Numero({ rotulo, valor, detalhe, href }: { rotulo: string; valor: string | number; detalhe: string; href?: string }) {
  const conteudo = <><span className="block text-xs text-texto-suave">{rotulo}</span><span className="mt-1.5 block text-2xl font-semibold tabular-nums text-texto">{valor}</span><span className="mt-1 block text-xs text-texto-suave">{detalhe}</span></>;
  const classe = 'block h-full rounded-xl border border-borda bg-white p-5 shadow-sm';
  return href ? <Link href={href} className={cn(classe, 'hover:border-marca-300')}>{conteudo}</Link> : <div className={classe}>{conteudo}</div>;
}

/** Metas do mês atual e dos cinco seguintes. Só o administrador grava. */
function Metas({ dados, hoje, aoFechar, aoSalvar }: { dados: IndicadoresComercial; hoje: string; aoFechar: () => void; aoSalvar: () => void }) {
  const { avisar } = useAvisos();
  const meses = useMemo(() => { const [a, m] = hoje.split('-').map(Number); return Array.from({ length: 6 }, (_, k) => { const x = m - 1 + k; return `${a + Math.floor(x / 12)}-${String((x % 12) + 1).padStart(2, '0')}`; }); }, [hoje]);
  const [valores, setValores] = useState<Record<string, { honorarios: number | null; clientes: number | null }>>(() => Object.fromEntries(meses.map((m) => { const d = dados.por_mes.find((x) => x.mes === m); return [m, { honorarios: d?.meta ?? null, clientes: d?.meta_clientes ?? null }]; })));
  const [carregado, setCarregado] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    void criarClienteNavegador().from('comercial_metas').select('mes, honorarios, clientes').in('mes', meses).then(({ data }) => {
      if (!vivo) return;
      setValores((v) => ({ ...v, ...Object.fromEntries((data ?? []).map((d) => [d.mes, { honorarios: d.honorarios === null ? null : Number(d.honorarios), clientes: d.clientes }])) }));
      setCarregado(true);
    });
    return () => { vivo = false; };
  }, [meses]);

  async function salvar() {
    setOcupado(true);
    const { error } = await criarClienteNavegador().from('comercial_metas').upsert(meses.map((mes) => ({ mes, ...valores[mes] })), { onConflict: 'mes' });
    setOcupado(false);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', 'Metas salvas.');
    aoSalvar();
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Metas do Comercial" descricao="Honorário mensal novo e quantos clientes fechar em cada mês." rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao disabled={!carregado} onClick={() => void salvar()} carregando={ocupado}>Salvar metas</Botao></>}>
      <div className="space-y-2">
        <div className="grid grid-cols-[1fr_150px_110px_auto] gap-2 text-xs text-texto-suave"><span>Mês</span><span>Honorário novo</span><span>Clientes</span><span className="w-20" /></div>
        {meses.map((m, k) => (
          <div key={m} className="grid grid-cols-[1fr_150px_110px_auto] items-center gap-2">
            <span className="text-sm text-texto">{nomeDoMes(m)} {k === 0 && <Selo tom="marca" className="text-[10px]">atual</Selo>}</span>
            <CampoMoeda aria-label={`Meta de honorário de ${nomeDoMes(m)}`} valor={valores[m].honorarios} aoMudar={(v) => setValores((x) => ({ ...x, [m]: { ...x[m], honorarios: v } }))} />
            <CampoInteiro aria-label={`Meta de clientes de ${nomeDoMes(m)}`} valor={valores[m].clientes} aoMudar={(v) => setValores((x) => ({ ...x, [m]: { ...x[m], clientes: v } }))} />
            {k === 0 ? <button type="button" className="w-20 text-left text-xs font-medium text-marca-700 hover:underline" onClick={() => setValores((x) => Object.fromEntries(meses.map((y) => [y, { ...x[m] }])))}>repetir</button> : <span className="w-20" />}
          </div>
        ))}
      </div>
    </Modal>
  );
}
