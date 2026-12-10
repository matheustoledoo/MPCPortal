'use client';

import { useMemo, useState } from 'react';

import Link from 'next/link';
import { CalendarDays, CheckCircle2, ChevronDown, Clock, FileCheck2, Info, RefreshCw, TriangleAlert } from 'lucide-react';

import { usePlanilhasContabil } from '@/components/contabil/useContabil';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, CabecalhoCartao, Carregando, Cartao, EstadoErro, cn, useAvisos } from '@/components/ui';
import { tomDoStatus } from '@/lib/contabil';
import {
  MESES_EXTENSO,
  contarPor,
  hojeIso,
  naCarteira,
  obrigacoesReinf,
  prazosDeEncerramento,
  type PrazoEncerramento,
  type SituacaoPrazo,
} from '@/lib/contabil-painel';
import { criarClienteNavegador } from '@/lib/supabase/client';

const SITUACOES: Record<SituacaoPrazo, { rotulo: string; selo: string; icone: typeof Clock }> = {
  vencido: { rotulo: 'Vencido', selo: 'bg-erro-suave text-erro', icone: TriangleAlert },
  proximo: { rotulo: 'Vence em até 30 dias', selo: 'bg-alerta-suave text-alerta', icone: Clock },
  futuro: { rotulo: 'No prazo', selo: 'bg-info-suave text-info', icone: CalendarDays },
  entregue: { rotulo: 'Entregue / resolvido', selo: 'bg-sucesso-suave text-sucesso', icone: CheckCircle2 },
};

const COLUNA_ENTREGA = { defis: 'defis_entregue', ecd: 'ecd_entregue', ecf: 'ecf_entregue' } as const;
const dataBr = (iso: string) => iso.split('-').reverse().join('/');

export function ObrigacoesContabil({ podeCalendario }: { podeCalendario: boolean }) {
  const { dados, setDados, carregando, erro, recarregar } = usePlanilhasContabil(['baixadas', 'lucros_reinf', 'fechamento']);
  const { avisar } = useAvisos();
  const [filtro, setFiltro] = useState<SituacaoPrazo | 'abertos'>('abertos');
  const [reinfAberto, setReinfAberto] = useState<string | null>(null);
  const hoje = hojeIso();

  const prazos = useMemo(() => prazosDeEncerramento(dados.baixadas?.linhas ?? [], hoje), [dados.baixadas, hoje]);
  const contagem = (s: SituacaoPrazo) => prazos.filter((p) => p.situacao === s).length;
  const visiveis = prazos.filter((p) => (filtro === 'abertos' ? p.situacao !== 'entregue' : p.situacao === filtro));
  const porMes = useMemo(() => {
    const m = new Map<string, PrazoEncerramento[]>();
    for (const p of visiveis) {
      const k = p.data.slice(0, 7);
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()];
  }, [visiveis]);

  const reinf = useMemo(() => obrigacoesReinf(dados.lucros_reinf?.linhas ?? [], dados.lucros_reinf?.colunas ?? []), [dados.lucros_reinf]);
  const anuais = useMemo(() => {
    const m = dados.fechamento;
    if (!m) return [];
    const carteira = m.linhas.filter(naCarteira);
    return m.colunas
      .filter((c) => (c.grupo ?? '').toLowerCase().startsWith('anuais'))
      .map((c) => ({ coluna: c, valores: contarPor(carteira, (l) => String(l.dados[c.chave] ?? ''), 'Sem marcação') }));
  }, [dados.fechamento]);

  const colunasBaixadas = dados.baixadas?.colunas ?? [];
  const podeMarcar = (regra: keyof typeof COLUNA_ENTREGA) => {
    const c = colunasBaixadas.find((x) => x.chave === COLUNA_ENTREGA[regra]);
    return !!c && !c.somente_leitura;
  };

  async function marcarEntregue(p: PrazoEncerramento) {
    const coluna = COLUNA_ENTREGA[p.regra];
    const valor = `ENTREGUE EM ${dataBr(hoje)}`;
    const { error } = await criarClienteNavegador().rpc('contabil_salvar', { p_aba: 'baixadas', p_alvo: 'linha', p_id: p.linha.id, p_coluna: coluna, p_valor: valor });
    if (error) {
      avisar('erro', error.message);
      return;
    }
    setDados((d) => {
      const b = d.baixadas;
      if (!b) return d;
      return { ...d, baixadas: { ...b, linhas: b.linhas.map((l) => (l.id === p.linha.id ? { ...l, dados: { ...l.dados, [coluna]: valor } } : l)) } };
    });
    avisar('sucesso', `${p.declaracao} marcada como entregue. O Calendário foi atualizado.`);
  }

  if (erro && !dados.baixadas && !dados.lucros_reinf) return <div className="p-7"><EstadoErro mensagem={erro} aoTentarNovamente={() => void recarregar()} /></div>;

  return (
    <>
      <CabecalhoPagina
        titulo="Obrigações e prazos"
        descricao="Declarações de encerramento das empresas baixadas, Reinf trimestral e a posição das obrigações anuais — tudo calculado a partir da planilha."
        acoes={
          <>
            <Botao variante="fantasma" tamanho="icone" onClick={() => void recarregar()} aria-label="Atualizar" title="Atualizar">
              <RefreshCw className={cn('h-4 w-4', carregando && 'animate-spin')} />
            </Botao>
            {podeCalendario && (
              <Link href="/calendario" className="inline-flex items-center gap-1.5 rounded-lg border border-borda bg-white px-3 py-2 text-sm font-medium text-texto hover:bg-slate-50">
                <CalendarDays className="h-4 w-4" /> Ver no Calendário
              </Link>
            )}
          </>
        }
      />

      {carregando && !dados.baixadas && !dados.lucros_reinf ? (
        <div className="p-7"><Carregando texto="Calculando os prazos…" /></div>
      ) : (
        <div className="space-y-5 p-5 sm:p-7">
          {dados.baixadas && (
            <Cartao>
              <CabecalhoCartao
                titulo="Declarações de encerramento — empresas baixadas"
                descricao="DEFIS (Simples) e DASN-SIMEI (MEI), ECD e ECF (Presumido e Real), calculadas pela data da baixa conforme a aba Prazos de entrega. Os mesmos prazos aparecem no Calendário."
              />
              <div className="flex flex-wrap gap-2 border-b border-borda px-5 py-3">
                {(
                  [
                    ['abertos', 'Em aberto', prazos.length - contagem('entregue'), 'bg-marca-50 text-marca-800'],
                    ['vencido', SITUACOES.vencido.rotulo, contagem('vencido'), SITUACOES.vencido.selo],
                    ['proximo', SITUACOES.proximo.rotulo, contagem('proximo'), SITUACOES.proximo.selo],
                    ['futuro', SITUACOES.futuro.rotulo, contagem('futuro'), SITUACOES.futuro.selo],
                    ['entregue', SITUACOES.entregue.rotulo, contagem('entregue'), SITUACOES.entregue.selo],
                  ] as const
                ).map(([v, r, n, cor]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setFiltro(v)}
                    className={cn('inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition', filtro === v ? `${cor} ring-current` : 'bg-white text-texto-suave ring-borda hover:text-texto')}
                  >
                    {r} <span className="font-semibold tabular-nums">{n}</span>
                  </button>
                ))}
              </div>
              {porMes.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-texto-suave">Nenhum prazo nesta situação.</p>
              ) : (
                <ol className="divide-y divide-borda">
                  {porMes.map(([mes, itens]) => {
                    const [a, m] = mes.split('-').map(Number);
                    return (
                      <li key={mes} className="px-5 py-4">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-texto-fraco">
                          {MESES_EXTENSO[m - 1]} de {a}
                        </p>
                        <ul className="space-y-2">
                          {itens.map((p) => {
                            const s = SITUACOES[p.situacao];
                            const Icone = s.icone;
                            return (
                              <li key={`${p.linha.id}-${p.regra}`} className="flex flex-wrap items-center gap-3 rounded-lg border border-borda bg-white px-3 py-2.5">
                                <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-superficie py-1">
                                  <span className="text-lg font-semibold leading-none tabular-nums text-texto">{p.data.slice(8, 10)}</span>
                                  <span className="text-[10px] uppercase text-texto-fraco">{MESES_EXTENSO[Number(p.data.slice(5, 7)) - 1].slice(0, 3)}</span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-texto">
                                    <span className="rounded bg-marca-50 px-1.5 py-0.5 text-[11px] font-semibold text-marca-800">{p.declaracao}</span>
                                    {p.linha.empresa_id ? (
                                      <Link href={`/contabil/empresas/${p.linha.empresa_id}`} className="truncate hover:text-marca-700">{String(p.linha.dados.razao_social ?? '')}</Link>
                                    ) : (
                                      <span className="truncate">{String(p.linha.dados.razao_social ?? '')}</span>
                                    )}
                                  </p>
                                  <p className="mt-0.5 text-xs text-texto-suave">
                                    Baixa em {dataBr(String(p.linha.dados.data_baixa))} · {String(p.linha.dados.tributacao ?? '')} · <span title={p.fundamento}>{p.fundamento}</span>
                                  </p>
                                  {p.entregue && <p className="mt-0.5 text-xs font-medium text-sucesso">{p.entregue}</p>}
                                </div>
                                <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', s.selo)}>
                                  <Icone className="h-3.5 w-3.5" />
                                  {p.situacao === 'vencido' ? `Vencido há ${-p.dias}d` : p.situacao === 'proximo' ? (p.dias === 0 ? 'Vence hoje' : `Vence em ${p.dias}d`) : s.rotulo}
                                </span>
                                {p.situacao !== 'entregue' && podeMarcar(p.regra) && (
                                  <Botao tamanho="sm" variante="secundario" onClick={() => void marcarEntregue(p)}>
                                    <FileCheck2 className="h-4 w-4" /> Marcar entregue
                                  </Botao>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    );
                  })}
                </ol>
              )}
              <p className="flex items-start gap-1.5 border-t border-borda px-5 py-3 text-[11px] text-texto-fraco">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Prazos calculados pelo portal com a regra transcrita na aba Prazos de entrega (feriados nacionais considerados). Confira no manual da declaração antes da entrega; “NÃO É OBRIGADA” e outras anotações na coluna de entrega contam como resolvido.
              </p>
            </Cartao>
          )}

          {reinf.length > 0 && (
            <Cartao>
              <div id="reinf" className="scroll-mt-20" />
              <CabecalhoCartao titulo="EFD-Reinf — distribuição de lucros, por trimestre" descricao="Carteira em andamento. O prazo é o que está no título de cada grupo da aba Lucros e Reinf." />
              <div className="grid gap-px bg-borda sm:grid-cols-2 xl:grid-cols-4">
                {reinf.map((r) => {
                  const total = r.entregue + r.pendente + r.naoSeAplica + r.semMarcacao;
                  const vencido = r.prazo && r.prazo < hoje;
                  const abertos = r.pendente + r.semMarcacao;
                  return (
                    <div key={r.chave} className="bg-white p-5">
                      <p className="text-sm font-semibold text-texto">{r.rotulo}</p>
                      <p className={cn('text-xs', vencido && abertos ? 'font-medium text-erro' : 'text-texto-suave')}>
                        {r.prazo ? `Entrega até ${dataBr(r.prazo)}${vencido ? ' (prazo passado)' : ''}` : 'Prazo não informado'}
                      </p>
                      <div className="mt-3 flex h-2 gap-[2px] overflow-hidden rounded-full bg-slate-100">
                        {[
                          [r.entregue, 'bg-sucesso'],
                          [r.naoSeAplica, 'bg-slate-300'],
                          [r.pendente, 'bg-alerta'],
                        ].map(([n, cor]) =>
                          Number(n) > 0 ? <div key={String(cor)} className={String(cor)} style={{ width: `${(Number(n) / Math.max(1, total)) * 100}%` }} /> : null,
                        )}
                      </div>
                      <ul className="mt-3 space-y-1 text-xs text-texto-suave">
                        <li className="flex justify-between"><span>Entregue (SIM)</span><strong className="tabular-nums text-texto">{r.entregue}</strong></li>
                        <li className="flex justify-between"><span>Não se aplica (NÃO)</span><strong className="tabular-nums text-texto">{r.naoSeAplica}</strong></li>
                        <li className="flex justify-between"><span>A fazer / verificar</span><strong className="tabular-nums text-alerta">{r.pendente}</strong></li>
                        <li className="flex justify-between"><span>Sem marcação</span><strong className="tabular-nums text-texto">{r.semMarcacao}</strong></li>
                      </ul>
                      {r.pendentes.length > 0 && (
                        <>
                          <button type="button" onClick={() => setReinfAberto(reinfAberto === r.chave ? null : r.chave)} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-marca-700 hover:underline">
                            Ver as {r.pendentes.length} pendentes <ChevronDown className={cn('h-3.5 w-3.5 transition', reinfAberto === r.chave && 'rotate-180')} />
                          </button>
                          {reinfAberto === r.chave && (
                            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                              {r.pendentes.map((l) => (
                                <li key={l.id} className="flex items-center justify-between gap-2 text-xs">
                                  <Link href={`/contabil/empresas/${l.empresa_id}`} className="truncate text-texto hover:text-marca-700">{l.razao_social}</Link>
                                  <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold', tomDoStatus(l.dados[r.chave]))}>{String(l.dados[r.chave])}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </Cartao>
          )}

          {anuais.length > 0 && (
            <Cartao>
              <CabecalhoCartao titulo="Obrigações anuais da carteira" descricao="Como a matriz marca ECD, ECF, livros e declaração de responsabilidade (grupo “Anuais — vide manual”). Prazos anuais: consulte o manual de cada obrigação." />
              <div className="grid gap-px bg-borda sm:grid-cols-2 xl:grid-cols-4">
                {anuais.map(({ coluna, valores }) => (
                  <div key={coluna.chave} className="bg-white p-5">
                    <p className="text-sm font-semibold text-texto">{coluna.rotulo}</p>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {valores.map((v) => (
                        <li key={v.rotulo} className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', tomDoStatus(v.rotulo === 'Sem marcação' ? '' : v.rotulo) || 'bg-slate-100 text-texto-suave')}>
                          {v.rotulo} <strong className="tabular-nums">{v.total}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Cartao>
          )}
        </div>
      )}
    </>
  );
}
