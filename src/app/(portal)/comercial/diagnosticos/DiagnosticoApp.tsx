'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight, Calculator, CircleCheck, ClipboardList, FileDown, FileSignature, FileText, FileUp, History, Lightbulb, MessageCircle, MessageSquareText, Plus, Presentation, RotateCcw, Trash2, WandSparkles,
} from 'lucide-react';

import { ModoReuniao } from '@/app/(portal)/comercial/diagnosticos/ModoReuniao';
import { PlanoDeAcao } from '@/app/(portal)/comercial/diagnosticos/PlanoDeAcao';
import { CampoMensagem, useMensagem } from '@/components/comercial/EnvioMensagem';
import { Radar } from '@/components/comercial/Graficos';
import { AvisoCaixa, MenuMais, Segmentos, TituloBloco } from '@/components/comercial/Pecas';
import { AvisoGravacao, EstadoSalvo, useGravacao } from '@/components/comercial/useGravacao';
import { Anel } from '@/components/contabil/Graficos';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { AreaTexto, Botao, Campo, Cartao, Modal, ModalConfirmacao, Selo, cn, useAvisos } from '@/components/ui';
import { SITUACOES_DIMENSAO, dataCurta, hojeIso, mensagemErro, pontos, porcento } from '@/lib/comercial/comum';
import type { ClienteComercial, PessoaComercial } from '@/lib/comercial/dados';
import { areasPrioritarias, calcularDiagnostico, lerPlanilhaDiagnostico, pontosFortes, prioridades, rascunhoParecer, type LeituraDiagnostico } from '@/lib/comercial/diagnostico';
import { htmlDiagnostico, htmlQuestionario } from '@/lib/comercial/impressao';
import { primeiroNome } from '@/lib/comercial/textos';
import { abrirParaImprimir, nomeDeArquivo } from '@/lib/impressao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { AcaoPlano, Diagnostico, PermissoesComercial, SituacaoDimensao, TextoComercial } from '@/types/comercial';

type Aba = 'questionario' | 'resultado' | 'plano' | 'parecer';
export type DiagnosticoAnterior = Pick<Diagnostico, 'id' | 'data' | 'estrutura' | 'respostas' | 'percentual' | 'nivel'>;

const COR_BARRA: Record<SituacaoDimensao, string> = { critico: 'bg-erro', atencao: 'bg-alerta', adequado: 'bg-sucesso', sem_resposta: 'bg-slate-300' };

export function DiagnosticoApp({ inicial, anteriores, propostas, cliente, textos, pessoas, permissoes, meuId, meuNome, rodape }: {
  inicial: Diagnostico; anteriores: DiagnosticoAnterior[]; propostas: { id: string; codigo: string }[]; cliente: ClienteComercial | null; textos: TextoComercial[]; pessoas: PessoaComercial[]; permissoes: PermissoesComercial;
  meuId: string; meuNome: string; rodape: string;
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const pode = permissoes.editar && !inicial.excluida_em;
  const g = useGravacao({ tabela: 'comercial_diagnosticos', id: inicial.id, atualizadoEm: inicial.updated_at, ativo: pode });
  const [d, setD] = useState(inicial);
  const [aba, setAba] = useState<Aba>(inicial.respondidas > 0 && inicial.respondidas === inicial.perguntas ? 'resultado' : 'questionario');
  const [reuniao, setReuniao] = useState<{ inicio: string | null } | null>(null);
  const [anotando, setAnotando] = useState<Set<string>>(() => new Set(Object.keys(inicial.comentarios).filter((k) => inicial.comentarios[k]?.trim())));
  const [importada, setImportada] = useState<(LeituraDiagnostico & { nome: string }) | null>(null);
  const [convite, setConvite] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [trocarTexto, setTrocarTexto] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);

  const e = d.estrutura;
  const r = useMemo(() => calcularDiagnostico(e, d.respostas), [e, d.respostas]);
  const anterior = anteriores[0] ?? null;
  const rAntes = useMemo(() => (anterior ? calcularDiagnostico(anterior.estrutura, anterior.respostas) : null), [anterior]);
  const urgentes = useMemo(() => prioridades(e, d.respostas, 12), [e, d.respostas]);
  const escala = useMemo(() => [...e.escala].sort((a, b) => a.nota - b.nota), [e]);
  const niveis = useMemo(() => [...e.niveis].sort((a, b) => a.ate - b.ate), [e]);
  const responsavel = pessoas.find((p) => p.id === d.responsavel_id)?.nome ?? '';

  const mudar = useCallback((patch: Partial<Diagnostico>) => { setD((x) => ({ ...x, ...patch })); g.mudar(patch); }, [g]);
  const escreverRascunho = () => mudar({ parecer: rascunhoParecer(d.cliente_nome, r) });
  const responder = useCallback((id: string, nota: number | null) => {
    setD((x) => {
      const respostas = { ...x.respostas };
      if (nota === null) delete respostas[id]; else respostas[id] = nota;
      return { ...x, respostas };
    });
  }, []);
  const comentar = useCallback((id: string, texto: string) => setD((x) => ({ ...x, comentarios: { ...x.comentarios, [id]: texto } })), []);

  // Respostas e anotações mudam por vários caminhos (cliques, reunião, planilha): a gravação observa o resultado.
  const ultimo = useRef({ respostas: inicial.respostas, comentarios: inicial.comentarios });
  useEffect(() => {
    const patch: Record<string, unknown> = {};
    if (ultimo.current.respostas !== d.respostas) patch.respostas = d.respostas;
    if (ultimo.current.comentarios !== d.comentarios) patch.comentarios = Object.fromEntries(Object.entries(d.comentarios).filter(([, v]) => v.trim()));
    if (Object.keys(patch).length === 0) return;
    ultimo.current = { respostas: d.respostas, comentarios: d.comentarios };
    g.mudar(patch);
  }, [d.respostas, d.comentarios, g]);

  function imprimir(completo: boolean) {
    const html = htmlDiagnostico({ ...d, resultado: r } as Diagnostico, { responsavel, anterior: anterior ? { data: anterior.data, respostas: anterior.respostas, estrutura: anterior.estrutura } : null, pessoas: Object.fromEntries(pessoas.map((p) => [p.id, p.nome])), completo, rodape });
    if (!abrirParaImprimir(nomeDeArquivo(`Diagnóstico - ${d.cliente_nome} - ${dataCurta(d.data).replace(/\//g, '-')}`), html)) avisar('alerta', 'O navegador bloqueou a aba da impressão. Libere pop-ups para o portal.');
  }

  async function lerArquivo(f: File | undefined) {
    if (arquivo.current) arquivo.current.value = '';
    if (!f) return;
    if (f.size > 10_000_000) { avisar('erro', 'Arquivo grande demais (máximo de 10 MB).'); return; }
    try {
      const XLSX = await import('xlsx');
      const livro = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      let ultimoErro = 'A planilha está vazia.';
      for (const nome of livro.SheetNames) {
        const lido = lerPlanilhaDiagnostico(XLSX.utils.sheet_to_json(livro.Sheets[nome], { header: 1, raw: true, defval: null }) as unknown[][], e);
        if ('erro' in lido) { ultimoErro = lido.erro; continue; }
        setImportada({ ...lido, nome: f.name });
        return;
      }
      avisar('erro', ultimoErro);
    } catch {
      avisar('erro', 'Não foi possível ler o arquivo. Envie a planilha do diagnóstico em .xlsx.');
    }
  }

  async function concluir() {
    if (r.respondidas === 0) { avisar('alerta', 'Responda ao menos uma pergunta.'); return; }
    mudar({ status: 'concluido' });
    await g.gravar();
    setAba('resultado');
    avisar('sucesso', r.respondidas < r.perguntas ? `Concluído com ${r.perguntas - r.respondidas} sem resposta (contam como zero).` : 'Diagnóstico concluído.');
  }

  async function refazer() {
    await g.gravar();
    const { data, error } = await criarClienteNavegador().from('comercial_diagnosticos').insert({
      modelo_id: d.modelo_id, lead_id: d.lead_id, empresa_id: d.empresa_id, cliente_nome: d.cliente_nome, segmento: d.segmento, participantes: d.participantes, data: hojeIso(), responsavel_id: meuId, estrutura: d.estrutura,
    }).select('id').single();
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', 'Novo diagnóstico criado. O resultado vai mostrar a evolução.');
    router.push(`/comercial/diagnosticos/${(data as { id: string }).id}`);
  }

  async function mandarParaLixeira() {
    setExcluir(false);
    await g.gravar();
    const { error } = await criarClienteNavegador().from('comercial_diagnosticos').update({ excluida_em: new Date().toISOString() }).eq('id', inicial.id);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', 'Diagnóstico excluído.');
    router.push('/comercial/diagnosticos');
  }

  const emPlano = new Set(d.plano.map((a) => a.pergunta).filter(Boolean));
  const incluirNoPlano = (dimensao: string, pergunta: string, acao: string) => mudar({ plano: [...d.plano, { id: crypto.randomUUID(), dimensao, pergunta, acao, prazo: null, responsavel_id: null, tarefa_id: null } satisfies AcaoPlano].slice(0, 100) });
  const eixos = r.dimensoes.map((x) => ({ rotulo: x.nome, valor: x.percentual, anterior: rAntes ? rAntes.dimensoes.find((y) => y.id === x.id)?.percentual ?? null : undefined }));
  const posNivel = niveis.findIndex((n) => n.nome === r.nivel);

  return (
    <>
      <CabecalhoPagina
        titulo={d.cliente_nome}
        descricao={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">Diagnóstico de {dataCurta(d.data)}{d.segmento ? ` · ${d.segmento}` : ''} <Selo tom={d.status === 'concluido' ? 'sucesso' : 'info'}>{d.status === 'concluido' ? 'Concluído' : 'Em andamento'}</Selo>{pode && <EstadoSalvo g={g} />}{propostas.map((p) => <Link key={p.id} href={`/comercial/propostas/${p.id}`} className="inline-flex items-center gap-0.5 text-marca-700 hover:underline">Proposta {p.codigo} <ArrowUpRight className="h-3 w-3" /></Link>)}</span>}
        acoes={
          <>
            {pode && r.respondidas < r.perguntas && <Botao variante={r.respondidas === 0 ? 'primario' : 'secundario'} onClick={() => setReuniao({ inicio: null })}><Presentation className="h-4 w-4" /> Modo reunião</Botao>}
            {r.respondidas > 0 && <Botao variante="secundario" onClick={() => imprimir(false)}><FileDown className="h-4 w-4" /> Relatório</Botao>}
            {pode && r.respondidas > 0 && d.status !== 'concluido' && <Botao onClick={() => void concluir()}><CircleCheck className="h-4 w-4" /> Concluir</Botao>}
            {pode && d.status === 'concluido' && <Botao onClick={async () => { if (await g.gravar()) router.push(`/comercial/propostas/nova?diagnostico=${d.id}`); }}><FileSignature className="h-4 w-4" /> Gerar proposta</Botao>}
            <MenuMais itens={[
              ...(r.respondidas > 0 ? [{ rotulo: 'Relatório com as respostas', icone: FileText, aoClicar: () => imprimir(true) }] : []),
              { rotulo: 'Questionário em branco', icone: FileDown, aoClicar: () => { if (!abrirParaImprimir(nomeDeArquivo(`Questionário de diagnóstico - ${d.cliente_nome}`), htmlQuestionario(d.segmento ?? '', e, rodape))) avisar('alerta', 'O navegador bloqueou a aba da impressão.'); } },
              ...(pode ? [
                { rotulo: 'Importar planilha preenchida', icone: FileUp, aoClicar: () => arquivo.current?.click() },
                { rotulo: 'Convidar por WhatsApp', icone: MessageCircle, aoClicar: () => setConvite(true) },
                { rotulo: 'Simular tributos', icone: Calculator, href: `/comercial/simulador${d.lead_id ? `?lead=${d.lead_id}` : d.empresa_id ? `?empresa=${d.empresa_id}` : ''}` },
                { rotulo: 'Refazer com a data de hoje', icone: History, aoClicar: () => void refazer() },
                ...(d.status === 'concluido' ? [{ rotulo: 'Reabrir respostas', icone: RotateCcw, aoClicar: () => { mudar({ status: 'em_andamento' }); setAba('questionario'); } }] : []),
              ] : []),
              ...(permissoes.excluir && !inicial.excluida_em ? [{ rotulo: 'Excluir diagnóstico', icone: Trash2, aoClicar: () => setExcluir(true), perigoso: true, separar: true }] : []),
            ]} />
            <input ref={arquivo} type="file" accept=".xlsx,.xls" className="hidden" onChange={(ev) => void lerArquivo(ev.target.files?.[0])} />
          </>
        }
      />
      <div className="space-y-5 p-5 sm:p-7">
        <AvisoGravacao g={g} />
        {inicial.excluida_em && <AvisoCaixa tom="alerta">Este diagnóstico está na lixeira. Restaure pela lista para voltar a editar.</AvisoCaixa>}

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-4">
            <Segmentos
              opcoes={[
                { valor: 'questionario' as const, rotulo: `Questionário ${r.respondidas}/${r.perguntas}` }, { valor: 'resultado' as const, rotulo: 'Resultado' },
                { valor: 'plano' as const, rotulo: `Plano de ação${d.plano.length ? ` (${d.plano.length})` : ''}` }, { valor: 'parecer' as const, rotulo: 'Parecer' },
              ]}
              valor={aba} aoMudar={setAba}
            />

            {aba === 'questionario' && e.dimensoes.map((dim) => {
              const res = r.dimensoes.find((x) => x.id === dim.id)!;
              return (
                <Cartao key={dim.id}>
                  <div id={`area-${dim.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-borda px-5 py-3.5">
                    <div className="min-w-0"><h2 className="text-sm font-semibold text-texto">{dim.nome}</h2>{dim.objetivo && <p className="text-xs text-texto-suave">{dim.objetivo}</p>}</div>
                    <span className="text-xs tabular-nums text-texto-suave">{res.respondidas}/{res.perguntas} · {res.pontos} de {res.maximo} pontos</span>
                  </div>
                  <ul className="divide-y divide-borda">
                    {dim.perguntas.map((q) => {
                      const nota = d.respostas[q.id];
                      const aberta = anotando.has(q.id);
                      return (
                        <li key={q.id} className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                            <p className="min-w-0 flex-1 basis-72 text-sm text-texto">{q.texto}</p>
                            <div className="flex items-center gap-1" role="radiogroup" aria-label={q.texto}>
                              {escala.map((x) => {
                                const marcada = nota === x.nota;
                                return (
                                  <button key={x.nota} type="button" role="radio" aria-checked={marcada} disabled={!pode} title={`${x.nota}: ${x.texto}`} onClick={() => responder(q.id, marcada ? null : x.nota)}
                                    className={cn('h-9 w-10 rounded-lg border text-sm font-semibold tabular-nums transition-colors disabled:cursor-default', marcada ? 'border-marca-700 bg-marca-700 text-white' : 'border-borda-forte bg-white text-texto-suave hover:border-marca-400 hover:text-texto')}>
                                    {x.nota}
                                  </button>
                                );
                              })}
                              <button type="button" disabled={!pode && !d.comentarios[q.id]} onClick={() => setAnotando((s) => { const n = new Set(s); if (n.has(q.id)) n.delete(q.id); else n.add(q.id); return n; })} aria-label="Anotação" aria-expanded={aberta} title="Anotação" className={cn('ml-1 rounded-lg p-2 hover:bg-superficie', d.comentarios[q.id]?.trim() ? 'text-marca-700' : 'text-texto-fraco')}><MessageSquareText className="h-4 w-4" /></button>
                            </div>
                          </div>
                          {typeof nota === 'number' && <p className="mt-1 text-xs text-texto-fraco">{escala.find((x) => x.nota === nota)?.texto}</p>}
                          {aberta && <AreaTexto rows={2} maxLength={1000} className="mt-2" disabled={!pode} value={d.comentarios[q.id] ?? ''} aria-label="Anotação" placeholder="O que o cliente contou" onChange={(ev) => comentar(q.id, ev.target.value)} />}
                        </li>
                      );
                    })}
                  </ul>
                </Cartao>
              );
            })}

            {aba === 'resultado' && (r.respondidas === 0 ? <Cartao className="p-8 text-center text-sm text-texto-suave">Responda o questionário para ver o resultado.</Cartao> : (
              <>
                <Cartao className="p-5">
                  <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                    <Radar eixos={eixos} />
                    <div>
                      <p className="text-xs text-texto-suave">Nível de maturidade</p>
                      <p className="text-3xl font-semibold tracking-tight text-texto">{r.nivel ?? '—'}</p>
                      <p className="mt-1 text-sm text-texto-suave">{r.caracteristica}</p>
                      {rAntes && anterior && (
                        <p className="mt-5 rounded-lg bg-superficie px-3 py-2 text-sm text-texto-suave">
                          Em <Link href={`/comercial/diagnosticos/${anterior.id}`} className="font-medium text-marca-700 hover:underline">{dataCurta(anterior.data)}</Link> era {porcento(rAntes.percentual)}. {r.percentual >= rAntes.percentual ? 'Evoluiu' : 'Caiu'} <b className="text-texto">{pontos(Math.abs(r.percentual - rAntes.percentual))}</b>.
                        </p>
                      )}
                    </div>
                  </div>
                  <ol className="mt-6 flex gap-1" aria-label="Níveis">
                    {niveis.map((n, i) => (
                      <li key={n.nome} className="min-w-0 flex-1" title={n.caracteristica}>
                        <span className={cn('block h-2 rounded-full', i === posNivel ? 'bg-marca-700' : i < posNivel ? 'bg-marca-300' : 'bg-slate-200')} />
                        <span className={cn('mt-1 block text-[11px] leading-tight', i === posNivel ? 'font-semibold text-texto' : 'text-texto-fraco')}>{n.nome}</span>
                      </li>
                    ))}
                  </ol>
                </Cartao>
                <Cartao className="p-5">
                  <TituloBloco>Aproveitamento por área</TituloBloco>
                  <ul className="space-y-3">
                    {[...r.dimensoes].sort((a, b) => a.percentual - b.percentual).map((x) => (
                      <li key={x.id}>
                        <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-medium text-texto">{x.nome}</span><span className="flex items-center gap-2"><Selo tom={SITUACOES_DIMENSAO[x.situacao].tom}>{SITUACOES_DIMENSAO[x.situacao].rotulo}</Selo><b className="w-12 text-right tabular-nums text-texto">{porcento(x.percentual, 0)}</b></span></div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn('h-full rounded-full', COR_BARRA[x.situacao])} style={{ width: `${Math.max(x.percentual > 0 ? 1.5 : 0, x.percentual)}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                </Cartao>
                {urgentes.length > 0 && (
                  <Cartao className="p-5">
                    <TituloBloco icone={<Lightbulb className="h-4 w-4" />} descricao="Notas 0 e 1, começando pelas áreas mais fracas.">O que atacar primeiro</TituloBloco>
                    <ul className="divide-y divide-borda">
                      {urgentes.map((x) => (
                        <li key={x.pergunta.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-superficie text-sm font-semibold tabular-nums text-texto">{x.nota}</span>
                          <div className="min-w-0 flex-1 basis-64"><p className="text-sm text-texto">{x.pergunta.texto}</p><p className="mt-0.5 text-xs text-texto-suave">{x.dimensao.curto || x.dimensao.nome}{x.pergunta.acao ? ` · ${x.pergunta.acao}` : ''}</p></div>
                          {pode && (emPlano.has(x.pergunta.id) ? <span className="text-xs font-medium text-sucesso">No plano</span> : <Botao tamanho="sm" variante="secundario" onClick={() => incluirNoPlano(x.dimensao.id, x.pergunta.id, x.pergunta.acao?.trim() || x.pergunta.texto)}><Plus className="h-3.5 w-3.5" /> Plano</Botao>)}
                        </li>
                      ))}
                    </ul>
                  </Cartao>
                )}
                <div className="grid gap-4 md:grid-cols-2">
                  <Cartao className="p-5"><TituloBloco>Áreas que pedem prioridade</TituloBloco>{areasPrioritarias(r).length ? <ul className="space-y-1 text-sm text-texto">{areasPrioritarias(r).map((x) => <li key={x.id} className="flex justify-between"><span>{x.nome}</span><span className="tabular-nums text-texto-suave">{porcento(x.percentual, 0)}</span></li>)}</ul> : <p className="text-sm text-texto-suave">Todas as áreas estão no nível adequado.</p>}</Cartao>
                  <Cartao className="p-5"><TituloBloco>Pontos fortes</TituloBloco>{pontosFortes(r).length ? <ul className="space-y-1 text-sm text-texto">{pontosFortes(r).map((x) => <li key={x.id} className="flex justify-between"><span>{x.nome}</span><span className="tabular-nums text-texto-suave">{porcento(x.percentual, 0)}</span></li>)}</ul> : <p className="text-sm text-texto-suave">Nenhuma área chegou ao nível adequado ainda.</p>}</Cartao>
                </div>
              </>
            ))}

            {aba === 'plano' && <PlanoDeAcao plano={d.plano} estrutura={e} respostas={d.respostas} pessoas={pessoas} permissoes={permissoes} cliente={d.cliente_nome} empresaId={d.empresa_id} meuId={meuId} meuNome={meuNome} disabled={!pode} aoMudar={(plano) => mudar({ plano })} />}

            {aba === 'parecer' && (
              <Cartao className="space-y-5 p-5">
                <div>
                  <TituloBloco descricao="Abre o relatório do cliente." acoes={pode && r.respondidas > 0 ? <Botao tamanho="sm" variante="secundario" onClick={() => (d.parecer.trim() ? setTrocarTexto(true) : escreverRascunho())}><WandSparkles className="h-3.5 w-3.5" /> Escrever rascunho</Botao> : undefined}>Parecer</TituloBloco>
                  <AreaTexto rows={8} maxLength={20000} disabled={!pode} value={d.parecer} aria-label="Parecer" onChange={(ev) => mudar({ parecer: ev.target.value })} />
                </div>
                {e.reflexoes.length > 0 && (
                  <div>
                    <TituloBloco descricao="Perguntas abertas do questionário. O que for preenchido sai no relatório.">Reflexões do cliente</TituloBloco>
                    <div className="space-y-3">{e.reflexoes.map((q, i) => <AreaTexto key={q} rotulo={q} rows={2} maxLength={2000} disabled={!pode} value={d.reflexoes[String(i)] ?? ''} onChange={(ev) => mudar({ reflexoes: { ...d.reflexoes, [String(i)]: ev.target.value } })} />)}</div>
                  </div>
                )}
              </Cartao>
            )}
          </div>

          <aside className="min-w-0 space-y-4 xl:sticky xl:top-5">
            <Cartao className="p-5">
              <div className="flex items-center gap-4">
                <Anel valor={r.percentual / 100} tamanho={84} espessura={8} cor="text-marca-600"><span className="text-lg font-semibold tabular-nums text-texto">{porcento(r.percentual, 0)}</span></Anel>
                <div className="min-w-0"><p className="text-2xl font-semibold tabular-nums text-texto">{r.pontos}<span className="text-sm font-normal text-texto-fraco"> de {r.maximo}</span></p><p className="text-sm font-medium text-texto">{r.nivel ?? 'Sem respostas'}</p><p className="text-xs text-texto-suave">{r.respondidas} de {r.perguntas} respondidas</p></div>
              </div>
              <ul className="mt-4 space-y-1.5 border-t border-borda pt-3">
                {r.dimensoes.map((x) => (
                  <li key={x.id}><button type="button" onClick={() => { setAba('questionario'); setTimeout(() => document.getElementById(`area-${x.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); }} className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-superficie"><span className={cn('h-2 w-2 shrink-0 rounded-full', COR_BARRA[x.situacao])} title={SITUACOES_DIMENSAO[x.situacao].rotulo} /><span className="min-w-0 flex-1 truncate text-texto-suave">{x.nome}</span><span className="tabular-nums text-texto-fraco">{x.respondidas}/{x.perguntas}</span><span className="w-9 text-right font-semibold tabular-nums text-texto">{porcento(x.percentual, 0)}</span></button></li>
                ))}
              </ul>
              {r.respondidas === 0 && pode && <Botao className="mt-4 w-full justify-center" onClick={() => setReuniao({ inicio: null })}><Presentation className="h-4 w-4" /> Começar em modo reunião</Botao>}
            </Cartao>
            <Cartao className="space-y-3 p-5">
              <Campo rotulo="Data" type="date" value={d.data} disabled={!pode} onChange={(ev) => { if (ev.target.value) mudar({ data: ev.target.value }); }} />
              <Campo rotulo="Participantes" value={d.participantes} maxLength={400} disabled={!pode} placeholder="Quem respondeu" onChange={(ev) => mudar({ participantes: ev.target.value })} />
              {(d.lead_id && permissoes.prospeccao || d.empresa_id && permissoes.legalizacao) && (
                <div className="space-y-1.5 border-t border-borda pt-3 text-sm">
                  {d.lead_id && permissoes.prospeccao && <Link href={`/prospeccao?lead=${d.lead_id}`} className="inline-flex items-center gap-1 text-marca-700 hover:underline">Lead na Prospecção <ArrowUpRight className="h-3 w-3" /></Link>}
                  {d.empresa_id && permissoes.legalizacao && <Link href={`/legalizacao?empresa=${d.empresa_id}`} className="flex items-center gap-1 text-marca-700 hover:underline">Empresa na Planilha Legalização <ArrowUpRight className="h-3 w-3" /></Link>}
                </div>
              )}
            </Cartao>
            {anteriores.length > 0 && (
              <Cartao className="p-5">
                <TituloBloco icone={<History className="h-4 w-4" />}>Outros diagnósticos</TituloBloco>
                <ul className="space-y-1">{anteriores.map((x) => <li key={x.id}><Link href={`/comercial/diagnosticos/${x.id}`} className="flex items-center justify-between rounded px-1 py-1 text-sm hover:bg-superficie"><span className="text-texto-suave">{dataCurta(x.data)}</span><span className="font-medium tabular-nums text-texto">{porcento(x.percentual, 0)}{x.nivel ? ` · ${x.nivel}` : ''}</span></Link></li>)}</ul>
              </Cartao>
            )}
          </aside>
        </div>
      </div>

      {reuniao && <ModoReuniao cliente={d.cliente_nome} estrutura={e} respostas={d.respostas} comentarios={d.comentarios} inicio={reuniao.inicio} aoResponder={responder} aoComentar={comentar} aoFechar={(terminou) => { setReuniao(null); if (terminou) setAba('resultado'); void g.gravar(); }} />}
      {importada && (
        <Modal aberto aoFechar={() => setImportada(null)} titulo="Importar respostas" descricao={importada.nome}
          rodape={<><Botao variante="secundario" onClick={() => setImportada(null)}>Cancelar</Botao><Botao disabled={importada.lidas === 0} onClick={() => { setD((x) => ({ ...x, respostas: { ...x.respostas, ...importada.respostas } })); if (importada.data) mudar({ data: importada.data }); setImportada(null); setAba('resultado'); avisar('sucesso', 'Respostas importadas.'); }}>Usar {importada.lidas} {importada.lidas === 1 ? 'resposta' : 'respostas'}</Botao></>}>
          <p className="text-sm text-texto-suave">{importada.lidas} de {r.perguntas} perguntas com nota{importada.cliente ? `, na planilha de “${importada.cliente}”` : ''}{importada.data ? `, de ${dataCurta(importada.data)}` : ''}.{r.respondidas > 0 ? ' As notas atuais dessas perguntas serão trocadas.' : ''}</p>
          {importada.cliente && importada.cliente.toLowerCase() !== d.cliente_nome.toLowerCase() && <AvisoCaixa tom="alerta" className="mt-3">O nome na planilha é diferente do cliente deste diagnóstico ({d.cliente_nome}). Confira se é o arquivo certo.</AvisoCaixa>}
          {importada.naoReconhecidas.length > 0 && <AvisoCaixa tom="info" className="mt-3">{importada.naoReconhecidas.length} {importada.naoReconhecidas.length === 1 ? 'pergunta da planilha não existe' : 'perguntas da planilha não existem'} neste questionário e ficaram de fora.</AvisoCaixa>}
        </Modal>
      )}
      {convite && <Convite cliente={d.cliente_nome} contato={cliente} textos={textos} responsavel={meuNome} aoFechar={() => setConvite(false)} />}
      <ModalConfirmacao aberto={trocarTexto} aoFechar={() => setTrocarTexto(false)} aoConfirmar={() => { setTrocarTexto(false); escreverRascunho(); }} titulo="Trocar o parecer pelo rascunho?" mensagem="O texto que está escrito agora será substituído." rotuloConfirmar="Trocar" />
      <ModalConfirmacao aberto={excluir} aoFechar={() => setExcluir(false)} aoConfirmar={() => void mandarParaLixeira()} titulo="Excluir diagnóstico" mensagem="Ele sai da lista e da ficha do cliente. Quem pode excluir consegue restaurar." rotuloConfirmar="Excluir" />
      {!pode && !inicial.excluida_em && <p className="flex items-center gap-2 px-7 pb-6 text-xs text-texto-fraco"><ClipboardList className="h-3.5 w-3.5" /> Você pode consultar e imprimir. Para responder, peça a permissão de editar o Comercial.</p>}
    </>
  );
}

function Convite({ cliente, contato, textos, responsavel, aoFechar }: { cliente: string; contato: ClienteComercial | null; textos: TextoComercial[]; responsavel: string; aoFechar: () => void }) {
  const m = useMensagem({ textos, canal: 'whatsapp', momentos: ['diagnostico'], valores: { contato: primeiroNome(contato?.contato), empresa: cliente, responsavel } });
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Convidar para o diagnóstico" descricao={cliente} rodape={<Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>}>
      <CampoMensagem m={m} canal="whatsapp" telefone={contato?.whatsapp ?? contato?.telefone ?? null} email={null} />
    </Modal>
  );
}
