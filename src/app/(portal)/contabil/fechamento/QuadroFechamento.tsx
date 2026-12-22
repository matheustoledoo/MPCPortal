'use client';

import { useEffect, useMemo, useState } from 'react';

import Link from 'next/link';
import { CalendarRange, CheckSquare, Eye, EyeOff, Grid3x3, KanbanSquare, Lock, MinusSquare, RefreshCw, Search, Square, X } from 'lucide-react';

import { Anel } from '@/components/contabil/Graficos';
import { FiltroResponsavel } from '@/components/contabil/FiltroResponsavel';
import { useContabil } from '@/components/contabil/MesContabil';
import { DialogoPreencherLote, liberarMesTravado, type GrupoAlvos } from '@/components/contabil/PreencherLote';
import { usePlanilhasContabil } from '@/components/contabil/useContabil';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, Carregando, Cartao, EstadoErro, EstadoVazio, cn, useAvisos } from '@/components/ui';
import { categoriaDe, normalizar, tomDoStatus, type LinhaContabil } from '@/lib/contabil';
import {
  CLASSES_FECHAMENTO,
  MESES_CURTOS,
  classificarFechamento,
  competencias,
  entraNoMes,
  naCarteira,
  resumirMes,
  type ClasseFechamento,
} from '@/lib/contabil-painel';
import { chaveFech, rotuloMes } from '@/lib/contabil-mes';
import { criarClienteNavegador } from '@/lib/supabase/client';

/** Valor gravado na planilha quando a empresa é solta numa coluna do quadro. */
const VALOR_DA_CLASSE: Record<ClasseFechamento, string | null> = {
  vazio: null,
  andamento: 'EM ANDAMENTO',
  pendente: 'PENDENTE',
  encerrado: 'ENCERRADO',
  fora: 'NÃO FAZER',
};

const ORDEM_QUADRO: ClasseFechamento[] = ['vazio', 'andamento', 'pendente', 'encerrado', 'fora'];
const CABECALHO_COLUNA: Record<ClasseFechamento, string> = {
  vazio: 'border-t-slate-300',
  andamento: 'border-t-info',
  pendente: 'border-t-alerta',
  encerrado: 'border-t-sucesso',
  fora: 'border-t-slate-200',
};

export function QuadroFechamento({ nome, responsavelInicial }: { nome: string; responsavelInicial: string | null }) {
  // O mês é o do topo do Contábil (o mesmo da planilha): o quadro grava na coluna "Fechamento" daquele mês.
  const { mes: mesEscolhido, emTrabalho: mesEmTrabalho, mudarMes, admin } = useContabil();
  const { dados, setDados, carregando, erro, recarregar } = usePlanilhasContabil(['fechamento'], { competencia: mesEscolhido, serie: true });
  const { avisar } = useAvisos();
  const matriz = dados.fechamento;
  const todas = useMemo(() => matriz?.linhas ?? [], [matriz]);
  const comps = useMemo(() => competencias(matriz?.colunas ?? []), [matriz]);
  const emTrabalho = comps.find((c) => c.chave === chaveFech(mesEmTrabalho)) ?? null;
  const mes = chaveFech(mesEscolhido);
  const setMes = (chave: string) => mudarMes(chave.replace(/^fech_(\d{4})_(\d{2})$/, '$1-$2'));
  const [responsavel, setResponsavel] = useState<string | null>(responsavelInicial);
  const [busca, setBusca] = useState('');
  const [vista, setVista] = useState<'quadro' | 'mapa'>('quadro');
  const [verFora, setVerFora] = useState(false);
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<ClasseFechamento | null>(null);
  const [salvando, setSalvando] = useState(false);
  // "Mudar a etapa em vários meses" (seleção, um cartão ou uma linha do mapa do ano).
  const [variosMeses, setVariosMeses] = useState<{ grupos: GrupoAlvos[]; titulo: string; intervalo?: [string, string] } | null>(null);

  useEffect(() => setSelecao(new Set()), [mes]);

  const comp = comps.find((c) => c.chave === mes) ?? null;
  const coluna = matriz?.colunas.find((c) => c.chave === 'fechamento');
  const podeEditar = !!coluna && !coluna.somente_leitura;
  // Vários meses: vale mesmo com o mês da tela travado (o banco recusa só os travados).
  const colunasLote = useMemo(() => (matriz ? liberarMesTravado(matriz) : []), [matriz]);
  const podeVariosMeses = colunasLote.some((c) => c.chave === 'fechamento' && !c.somente_leitura);
  const nomeEmpresa = (l: LinhaContabil) => String(l.razao_social ?? l.codigo ?? 'Empresa');

  function abrirVariosMeses(lista: LinhaContabil[], intervalo?: [string, string]) {
    if (!lista.length) return;
    setVariosMeses({
      intervalo,
      titulo: (lista.length === 1 ? `Mudar a etapa em vários meses — ${nomeEmpresa(lista[0])}` : `Mudar a etapa de ${lista.length} empresas em vários meses`),
      grupos: [{ chave: 'empresas', rotulo: lista.length === 1 ? 'Só esta empresa' : 'Empresas selecionadas', alvos: lista.map((l) => ({ id: l.empresa_id ?? l.id, nome: nomeEmpresa(l) })) }],
    });
  }

  const termo = normalizar(busca.trim());
  const linhas = useMemo(
    () =>
      todas.filter(
        (l) =>
          (!responsavel || String(l.responsavel ?? '').trim().toUpperCase() === responsavel) &&
          (!termo || normalizar(`${l.razao_social ?? ''} ${l.codigo ?? ''} ${l.cnpj ?? ''}`).includes(termo)),
      ),
    [todas, responsavel, termo],
  );

  const porClasse = useMemo(() => {
    const m: Record<ClasseFechamento, LinhaContabil[]> = { vazio: [], andamento: [], pendente: [], encerrado: [], fora: [] };
    if (!comp) return m;
    for (const l of linhas) {
      const c = classificarFechamento(l.dados[comp.chave]);
      if (c === 'vazio' && !entraNoMes(l, comp.chave)) continue;
      m[c].push(l);
    }
    for (const k of ORDEM_QUADRO) m[k].sort((a, b) => prioridade(a) - prioridade(b) || String(a.razao_social).localeCompare(String(b.razao_social)));
    return m;
  }, [linhas, comp]);

  async function mover(ids: string[], classe: ClasseFechamento) {
    if (!comp || !podeEditar || !ids.length) return;
    const valor = VALOR_DA_CLASSE[classe];
    const alvo = ids.filter((id) => {
      const l = todas.find((x) => x.id === id);
      return l && classificarFechamento(l.dados[comp.chave]) !== classe;
    });
    if (!alvo.length) return;
    const antes = matriz;
    // Otimista: a tela muda na hora; se o banco recusar, volta.
    setDados((d) => {
      const m = d.fechamento;
      if (!m) return d;
      return {
        ...d,
        fechamento: {
          ...m,
          linhas: m.linhas.map((l) => {
            if (!alvo.includes(l.id)) return l;
            const dadosNovos = { ...l.dados };
            if (valor === null) {
              delete dadosNovos[comp.chave];
              delete dadosNovos.fechamento;
            } else {
              dadosNovos[comp.chave] = valor;
              dadosNovos.fechamento = valor;
            }
            return { ...l, dados: dadosNovos };
          }),
        },
      };
    });
    setSalvando(true);
    // Uma chamada só, para a seção inteira (mesmas regras de cada célula, no banco).
    const { data, error } = await criarClienteNavegador().rpc('contabil_preencher', {
      p_aba: 'fechamento',
      p_competencia: mesEscolhido,
      p_ids: alvo,
      p_valores: { fechamento: valor },
      p_somente_vazias: false,
    });
    setSalvando(false);
    const erroLote = error?.message ?? (data as { erros?: { erro: string }[] } | null)?.erros?.[0]?.erro;
    if (erroLote) {
      setDados((d) => ({ ...d, fechamento: antes ?? null }));
      avisar('erro', erroLote);
      return;
    }
    setSelecao(new Set());
    avisar('sucesso', alvo.length === 1 ? `Movida para "${CLASSES_FECHAMENTO.find((c) => c.valor === classe)?.rotulo}".` : `${alvo.length} empresas movidas para "${CLASSES_FECHAMENTO.find((c) => c.valor === classe)?.rotulo}".`);
  }

  if (erro && !matriz) return <div className="p-7"><EstadoErro mensagem={erro} aoTentarNovamente={() => void recarregar()} /></div>;

  return (
    <>
      <CabecalhoPagina
        titulo="Fechamento mensal"
        descricao={`Arraste cada empresa para a situação do fechamento de ${rotuloMes(mesEscolhido)} — grava na coluna “Fechamento” da planilha desse mês (é a mesma informação, nos dois lugares). O mapa do ano mostra a carteira inteira de uma vez.`}
        acoes={
          <Botao variante="fantasma" tamanho="icone" onClick={() => void recarregar()} aria-label="Atualizar" title="Atualizar">
            <RefreshCw className={cn('h-4 w-4', (carregando || salvando) && 'animate-spin')} />
          </Botao>
        }
      />

      {!matriz ? (
        carregando ? <div className="p-7"><Carregando texto="Carregando o fechamento…" /></div> : <div className="p-7 text-sm text-texto-suave">A matriz não está liberada para você.</div>
      ) : comps.length === 0 ? (
        <div className="p-7"><EstadoVazio titulo="Sem a coluna Fechamento" descricao="A coluna “Fechamento” da matriz não está visível para você." /></div>
      ) : (
        <div className="space-y-4 p-5 sm:p-7">
          {/* Competências */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {comps.map((c) => {
              const r = resumirMes(linhas, c);
              const ativo = c.chave === comp?.chave;
              return (
                <button
                  key={c.chave}
                  type="button"
                  ref={ativo ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'center' }) : undefined}
                  onClick={() => setMes(c.chave)}
                  className={cn(
                    'flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition',
                    ativo ? 'border-marca-300 bg-marca-50 shadow-sm ring-1 ring-marca-200' : 'border-borda bg-white hover:border-borda-forte',
                  )}
                >
                  <Anel valor={r.progresso} tamanho={34} espessura={4} cor={r.progresso >= 0.999 ? 'text-sucesso' : 'text-marca-600'}>
                    <span className="text-[9px] font-semibold tabular-nums text-texto">{Math.round(r.progresso * 100)}</span>
                  </Anel>
                  <span>
                    <span className={cn('block text-sm font-semibold capitalize', ativo ? 'text-marca-800' : 'text-texto')}>{c.rotuloCurto}</span>
                    <span className="block text-[10px] text-texto-fraco">
                      {r.encerrado}/{r.base}
                      {c.chave === emTrabalho?.chave ? ' · em trabalho' : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Filtros */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <FiltroResponsavel linhas={todas.filter(naCarteira)} valor={responsavel} aoMudar={setResponsavel} nomePerfil={nome} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
                <input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Empresa, código ou CNPJ…"
                  className="h-9 w-full rounded-lg border border-borda bg-white pl-8 pr-3 text-sm outline-none focus:border-marca-400 focus:ring-2 focus:ring-marca-100"
                />
              </div>
              <div className="inline-flex rounded-lg border border-borda bg-white p-0.5">
                {(
                  [
                    ['quadro', 'Quadro', KanbanSquare],
                    ['mapa', 'Mapa do ano', Grid3x3],
                  ] as const
                ).map(([v, r, I]) => (
                  <button key={v} type="button" onClick={() => setVista(v)} className={cn('inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium', vista === v ? 'bg-marca-700 text-white' : 'text-texto-suave hover:text-texto')}>
                    <I className="h-3.5 w-3.5" /> {r}
                  </button>
                ))}
              </div>
              {vista === 'quadro' && (
                <Botao variante="sutil" tamanho="sm" onClick={() => setVerFora((v) => !v)}>
                  {verFora ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {verFora ? 'Ocultar' : 'Mostrar'} fora do escopo ({porClasse.fora.length})
                </Botao>
              )}
            </div>
          </div>

          {!podeEditar && vista === 'quadro' && (
            <p className="inline-flex items-center gap-1.5 rounded-lg bg-superficie px-3 py-1.5 text-xs text-texto-suave">
              <Lock className="h-3.5 w-3.5" /> {matriz.travada ? `${rotuloMes(mesEscolhido, true)} está travado pelo administrador do Contábil` : 'A coluna Fechamento está só para leitura para você'} — o quadro mostra, mas não move.
            </p>
          )}

          {vista === 'quadro' ? (
            <>
              {selecao.size > 0 && podeEditar && (
                <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-marca-200 bg-white px-4 py-2.5 shadow-lg">
                  <span className="text-sm font-medium text-texto">{selecao.size} selecionada(s) — mover para:</span>
                  {ORDEM_QUADRO.map((k) => {
                    const c = CLASSES_FECHAMENTO.find((x) => x.valor === k)!;
                    return (
                      <button key={k} type="button" onClick={() => void mover([...selecao], k)} className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', c.selo)}>
                        {c.rotulo}
                      </button>
                    );
                  })}
                  {podeVariosMeses && (
                    <Botao variante="secundario" tamanho="sm" onClick={() => abrirVariosMeses(todas.filter((l) => selecao.has(l.id)))} title="Mudar a etapa dessas empresas num intervalo de meses (ex.: janeiro a outubro)">
                      <CalendarRange className="h-4 w-4" /> Em vários meses…
                    </Botao>
                  )}
                  <button type="button" onClick={() => setSelecao(new Set())} className="ml-auto text-texto-fraco hover:text-texto" aria-label="Limpar seleção">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
              <div className={cn('grid gap-3', verFora ? 'md:grid-cols-2 xl:grid-cols-5' : 'md:grid-cols-2 xl:grid-cols-4')}>
                {ORDEM_QUADRO.filter((k) => k !== 'fora' || verFora).map((k) => {
                  const info = CLASSES_FECHAMENTO.find((c) => c.valor === k)!;
                  const itens = porClasse[k];
                  return (
                    <section
                      key={k}
                      onDragOver={(e) => {
                        if (!podeEditar || !arrastando) return;
                        e.preventDefault();
                        setSobre(k);
                      }}
                      onDragLeave={() => setSobre((s) => (s === k ? null : s))}
                      onDrop={(e) => {
                        e.preventDefault();
                        setSobre(null);
                        const id = e.dataTransfer.getData('text/plain') || arrastando;
                        setArrastando(null);
                        if (id) void mover(selecao.has(id) ? [...selecao] : [id], k);
                      }}
                      className={cn(
                        'flex max-h-[calc(100dvh-20rem)] min-h-64 flex-col rounded-xl border border-t-4 bg-superficie transition-colors',
                        CABECALHO_COLUNA[k],
                        sobre === k ? 'border-marca-300 bg-marca-50/60 ring-2 ring-marca-200' : 'border-borda',
                      )}
                      aria-label={info.rotulo}
                    >
                      <header className="flex items-center justify-between gap-2 px-3 py-2.5">
                        <span className="flex min-w-0 items-center gap-2">
                          {podeEditar && itens.length > 0 && (() => {
                            const marcados = itens.filter((l) => selecao.has(l.id)).length;
                            const todos = marcados === itens.length;
                            const Icone = todos ? CheckSquare : marcados ? MinusSquare : Square;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelecao((s) => {
                                    const n = new Set(s);
                                    for (const l of itens) {
                                      if (todos) n.delete(l.id);
                                      else n.add(l.id);
                                    }
                                    return n;
                                  })
                                }
                                className={cn('shrink-0 hover:text-marca-700', marcados ? 'text-marca-700' : 'text-texto-fraco')}
                                aria-label={todos ? `Desmarcar a seção ${info.rotulo}` : `Selecionar a seção ${info.rotulo} inteira`}
                                title={todos ? 'Desmarcar a seção' : 'Selecionar a seção inteira'}
                              >
                                <Icone className="h-4 w-4" />
                              </button>
                            );
                          })()}
                          <span className="truncate text-sm font-semibold text-texto">{info.rotulo}</span>
                        </span>
                        <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', info.selo)}>{itens.length}</span>
                      </header>
                      <ul className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                        {itens.length === 0 && <li className="rounded-lg border border-dashed border-borda px-3 py-6 text-center text-xs text-texto-fraco">{podeEditar ? 'Solte uma empresa aqui' : 'Nenhuma empresa'}</li>}
                        {itens.map((l) => (
                          <CartaoEmpresa
                            key={l.id}
                            linha={l}
                            valor={comp ? String(l.dados[comp.chave] ?? '') : ''}
                            selecionada={selecao.has(l.id)}
                            podeEditar={podeEditar}
                            aoSelecionar={() =>
                              setSelecao((s) => {
                                const n = new Set(s);
                                if (n.has(l.id)) n.delete(l.id);
                                else n.add(l.id);
                                return n;
                              })
                            }
                            aoArrastar={(ativo) => setArrastando(ativo ? l.id : null)}
                            aoVariosMeses={podeVariosMeses ? () => abrirVariosMeses([l]) : undefined}
                          />
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </>
          ) : (
            <MapaDoAno
              linhas={linhas}
              comps={comps}
              atual={comp?.chave ?? null}
              aoEscolherMes={(c) => { setMes(c); setVista('quadro'); }}
              aoVariosMeses={podeVariosMeses ? (l, m) => abrirVariosMeses([l], m ? [m, m] : undefined) : undefined}
            />
          )}
        </div>
      )}

      {variosMeses && matriz && (
        <DialogoPreencherLote
          aberto
          aoFechar={() => setVariosMeses(null)}
          abaId="fechamento"
          colunas={colunasLote}
          grupos={variosMeses.grupos}
          admin={admin}
          titulo={variosMeses.titulo}
          intervaloInicial={variosMeses.intervalo}
          colunasIniciais={['fechamento']}
          somenteColunas={['fechamento']}
          aoConcluir={(r) => {
            setSelecao(new Set());
            void recarregar();
            if (r.alteradas > 0) avisar('sucesso', `Etapa mudada em ${r.alteradas.toLocaleString('pt-BR')} ${r.alteradas === 1 ? 'mês' : 'meses de empresa'}.`);
          }}
        />
      )}
    </>
  );
}

function prioridade(l: LinhaContabil): number {
  const m = String(l.dados.prioridade ?? '').match(/^P(\d)$/i);
  return m ? Number(m[1]) : 9;
}

function CartaoEmpresa({
  linha,
  valor,
  selecionada,
  podeEditar,
  aoSelecionar,
  aoArrastar,
  aoVariosMeses,
}: {
  linha: LinhaContabil;
  valor: string;
  selecionada: boolean;
  podeEditar: boolean;
  aoSelecionar: () => void;
  aoArrastar: (ativo: boolean) => void;
  aoVariosMeses?: () => void;
}) {
  const cat = categoriaDe(linha.categoria);
  const trib = String(linha.dados.tributacao ?? '');
  const prio = String(linha.dados.prioridade ?? '');
  const valorPadrao = ['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', ''].includes(valor.toUpperCase());
  return (
    <li
      draggable={podeEditar}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', linha.id);
        e.dataTransfer.effectAllowed = 'move';
        aoArrastar(true);
      }}
      onDragEnd={() => aoArrastar(false)}
      className={cn(
        'group rounded-lg border bg-white px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition',
        podeEditar && 'cursor-grab active:cursor-grabbing',
        selecionada ? 'border-marca-400 ring-2 ring-marca-100' : 'border-borda hover:border-borda-forte hover:shadow-sm',
      )}
      style={linha.categoria && linha.categoria !== 'ativa' ? { borderLeft: `3px solid ${cat.cor}` } : undefined}
    >
      <div className="flex items-start gap-2">
        {podeEditar && (
          <button type="button" onClick={aoSelecionar} className="mt-0.5 shrink-0 text-texto-fraco hover:text-marca-700" aria-label={selecionada ? 'Desmarcar' : 'Selecionar'}>
            {selecionada ? <CheckSquare className="h-4 w-4 text-marca-700" /> : <Square className="h-4 w-4" />}
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1">
            <Link href={`/contabil/empresas/${linha.empresa_id}`} className="line-clamp-2 min-w-0 flex-1 text-[13px] font-medium leading-snug text-texto hover:text-marca-700" title="Abrir a ficha da empresa">
              {linha.razao_social}
            </Link>
            {aoVariosMeses && (
              <button
                type="button"
                onClick={aoVariosMeses}
                className="shrink-0 rounded p-0.5 text-texto-fraco opacity-0 transition hover:bg-marca-50 hover:text-marca-700 focus:opacity-100 group-hover:opacity-100"
                aria-label={`Mudar a etapa de ${linha.razao_social ?? 'empresa'} em vários meses`}
                title="Mudar a etapa em vários meses"
              >
                <CalendarRange className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {linha.codigo && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-texto-suave">#{linha.codigo}</span>}
            {trib && <span className="rounded bg-info-suave px-1.5 py-0.5 text-[10px] font-semibold text-info">{trib}</span>}
            {prio && /^P\d$/.test(prio) && <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', tomDoStatus(prio) || 'bg-slate-100')}>{prio}</span>}
            {!valorPadrao && <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', tomDoStatus(valor))} title="Anotação na planilha">{valor}</span>}
            {linha.responsavel && <span className="ml-auto text-[10px] font-medium text-texto-fraco">{linha.responsavel}</span>}
          </div>
        </div>
      </div>
    </li>
  );
}

function MapaDoAno({
  linhas,
  comps,
  atual,
  aoEscolherMes,
  aoVariosMeses,
}: {
  linhas: LinhaContabil[];
  comps: ReturnType<typeof competencias>;
  atual: string | null;
  aoEscolherMes: (chave: string) => void;
  aoVariosMeses?: (l: LinhaContabil, mes?: string) => void;
}) {
  const [ordem, setOrdem] = useState<'nome' | 'abertos'>('abertos');
  const lista = useMemo(() => {
    const base = linhas.filter((l) => naCarteira(l) || comps.some((c) => classificarFechamento(l.dados[c.chave]) !== 'vazio'));
    const abertos = (l: LinhaContabil) => comps.filter((c) => entraNoMes(l, c.chave) && classificarFechamento(l.dados[c.chave]) !== 'encerrado' && (!atual || c.chave <= atual)).length;
    return base
      .map((l) => ({ l, abertos: abertos(l) }))
      .sort((a, b) => (ordem === 'abertos' ? b.abertos - a.abertos : 0) || String(a.l.razao_social).localeCompare(String(b.l.razao_social)));
  }, [linhas, comps, atual, ordem]);

  const cor: Record<ClasseFechamento, string> = {
    encerrado: 'bg-sucesso',
    andamento: 'bg-info',
    pendente: 'bg-alerta',
    vazio: 'bg-slate-100',
    fora: 'bg-[repeating-linear-gradient(135deg,#e2e8f0_0,#e2e8f0_2px,#f8fafc_2px,#f8fafc_5px)]',
  };

  return (
    <Cartao className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borda px-5 py-3">
        <div className="flex flex-wrap gap-3 text-[11px] text-texto-suave">
          {CLASSES_FECHAMENTO.map((c) => (
            <span key={c.valor} className="inline-flex items-center gap-1.5">
              <span className={cn('h-3 w-3 rounded-sm', cor[c.valor])} /> {c.rotulo}
            </span>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-texto-suave">
          Ordenar por
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as 'nome' | 'abertos')} className="h-8 rounded-lg border border-borda bg-white px-2 text-xs">
            <option value="abertos">Mais meses em aberto</option>
            <option value="nome">Razão social</option>
          </select>
        </label>
      </div>
      <div className="max-h-[calc(100dvh-22rem)] overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-10 bg-white">
            <tr>
              <th className="sticky left-0 z-10 border-b border-borda bg-white px-4 py-2 text-left font-semibold text-texto-suave">Empresa ({lista.length})</th>
              {comps.map((c) => (
                <th key={c.chave} className="border-b border-borda px-0.5 py-2 text-center font-medium">
                  <button type="button" onClick={() => aoEscolherMes(c.chave)} className={cn('rounded px-1 hover:bg-superficie', c.chave === atual ? 'font-semibold text-marca-700' : 'text-texto-fraco')}>
                    {MESES_CURTOS[c.mes - 1]}
                  </button>
                </th>
              ))}
              <th className="border-b border-borda px-3 py-2 text-right font-semibold text-texto-suave">Em aberto</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(({ l, abertos }) => (
              <tr key={l.id} className="hover:bg-superficie">
                <td className="sticky left-0 max-w-72 truncate border-b border-borda bg-white px-4 py-1.5">
                  {aoVariosMeses && (
                    <button
                      type="button"
                      onClick={() => aoVariosMeses(l)}
                      className="mr-1.5 rounded p-0.5 align-middle text-texto-fraco hover:bg-marca-50 hover:text-marca-700"
                      aria-label={`Mudar a etapa de ${l.razao_social ?? 'empresa'} em vários meses`}
                      title="Mudar a etapa em vários meses"
                    >
                      <CalendarRange className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <Link href={`/contabil/empresas/${l.empresa_id}`} className="font-medium text-texto hover:text-marca-700">{l.razao_social}</Link>
                  {l.responsavel && <span className="ml-2 text-[10px] text-texto-fraco">{l.responsavel}</span>}
                </td>
                {comps.map((c) => {
                  const v = String(l.dados[c.chave] ?? '');
                  const k = classificarFechamento(v);
                  const celula = <div className={cn('mx-auto h-5 w-full min-w-6 max-w-10 rounded', cor[k], c.chave === atual && 'ring-2 ring-marca-300 ring-offset-1')} />;
                  return (
                    <td key={c.chave} className="border-b border-borda px-0.5 py-1.5">
                      {aoVariosMeses ? (
                        <button type="button" onClick={() => aoVariosMeses(l, `${c.ano}-${String(c.mes).padStart(2, '0')}`)} className="block w-full" title={`${c.rotuloCurto}: ${v || 'sem marcação'} — clique para mudar vários meses`}>
                          {celula}
                        </button>
                      ) : (
                        <div title={`${c.rotuloCurto}: ${v || 'sem marcação'}`}>{celula}</div>
                      )}
                    </td>
                  );
                })}
                <td className={cn('border-b border-borda px-3 py-1.5 text-right font-semibold tabular-nums', abertos ? 'text-alerta' : 'text-sucesso')}>{abertos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Cartao>
  );
}
