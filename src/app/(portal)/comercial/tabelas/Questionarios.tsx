'use client';

import { useMemo, useState } from 'react';

import { ArrowDown, ArrowUp, ChevronDown, ClipboardList, CopyPlus, EyeOff, FileDown, Plus, Trash2, Undo2 } from 'lucide-react';

import { AvisoCaixa, CampoInteiro, MenuMais, TituloBloco } from '@/components/comercial/Pecas';
import { AreaTexto, Botao, Campo, Cartao, EstadoVazio, Modal, Selo, cn, useAvisos } from '@/components/ui';
import { CampoOpcoes } from '@/components/ui/CampoOpcoes';
import { mensagemErro, novoId } from '@/lib/comercial/comum';
import { copiarEstrutura, notaMaxima, problemasDoModelo } from '@/lib/comercial/diagnostico';
import { htmlQuestionario } from '@/lib/comercial/impressao';
import { abrirParaImprimir, nomeDeArquivo } from '@/lib/impressao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { DimensaoDiagnostico, EstruturaDiagnostico, ModeloDiagnostico, PermissoesComercial } from '@/types/comercial';

type Rascunho = Pick<ModeloDiagnostico, 'nome' | 'segmento' | 'descricao' | 'estrutura'>;
const doModelo = (m: ModeloDiagnostico): Rascunho => ({ nome: m.nome, segmento: m.segmento, descricao: m.descricao, estrutura: m.estrutura });

/** Questionários do diagnóstico: áreas, perguntas, o que fazer em cada uma e os níveis. */
export function Questionarios({ modelos, permissoes, rodape, aoMudar }: { modelos: ModeloDiagnostico[]; permissoes: PermissoesComercial; rodape: string; aoMudar: (m: ModeloDiagnostico[]) => void }) {
  const { avisar } = useAvisos();
  const pode = permissoes.tabelas;
  const ativos = modelos.filter((m) => m.ativo);
  const inativos = modelos.filter((m) => !m.ativo);
  const [id, setId] = useState<string | null>(ativos[0]?.id ?? null);
  const atual = modelos.find((m) => m.id === id) ?? null;
  const [r, setR] = useState<Rascunho | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [trocar, setTrocar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const v = r ?? (atual ? doModelo(atual) : null);
  const mudou = r !== null;
  const problemas = useMemo(() => (v ? problemasDoModelo(v.estrutura) : []), [v]);

  const mudarE = (patch: Partial<EstruturaDiagnostico>) => { if (v) setR({ ...v, estrutura: { ...v.estrutura, ...patch } }); };
  const mudarArea = (k: number, patch: Partial<DimensaoDiagnostico>) => { if (v) mudarE({ dimensoes: v.estrutura.dimensoes.map((d, i) => (i === k ? { ...d, ...patch } : d)) }); };
  const moverNa = <T,>(l: T[], k: number, d: -1 | 1) => { const n = [...l]; if (n[k + d] === undefined) return l; [n[k], n[k + d]] = [n[k + d], n[k]]; return n; };

  async function salvar() {
    if (!atual || !v) return;
    if (!v.nome.trim()) { avisar('alerta', 'Dê um nome ao questionário.'); return; }
    if (problemas.length) { avisar('alerta', problemas[0]); return; }
    setOcupado(true);
    const e = v.estrutura;
    const estrutura: EstruturaDiagnostico = {
      ...e, reflexoes: e.reflexoes.map((x) => x.trim()).filter(Boolean),
      dimensoes: e.dimensoes.map((d) => ({ ...d, nome: d.nome.trim(), curto: d.curto?.trim() || undefined, objetivo: d.objetivo?.trim() || undefined, perguntas: d.perguntas.map((q) => ({ ...q, texto: q.texto.trim(), acao: q.acao?.trim() || undefined })) })),
    };
    const { data, error } = await criarClienteNavegador().from('comercial_diagnostico_modelos').update({ nome: v.nome.trim(), segmento: v.segmento, descricao: v.descricao.trim(), estrutura }).eq('id', atual.id).eq('updated_at', atual.updated_at).select('*').maybeSingle();
    setOcupado(false);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    if (!data) { avisar('erro', 'Outra pessoa alterou este questionário. Recarregue a página.'); return; }
    aoMudar(modelos.map((m) => (m.id === atual.id ? (data as ModeloDiagnostico) : m)));
    setR(null);
    avisar('sucesso', 'Questionário salvo. Vale para os próximos diagnósticos.');
  }
  async function duplicar(m: ModeloDiagnostico) {
    const { data, error } = await criarClienteNavegador().from('comercial_diagnostico_modelos').insert({ nome: `${m.nome} (cópia)`.slice(0, 160), segmento: null, descricao: m.descricao, estrutura: copiarEstrutura(m.estrutura), origem: 'portal', ordem: Math.max(0, ...modelos.map((x) => x.ordem)) + 1 }).select('*').single();
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    aoMudar([...modelos, data as ModeloDiagnostico]);
    setR(null); setId((data as ModeloDiagnostico).id);
    avisar('sucesso', 'Cópia criada. Troque o nome e as perguntas para o novo segmento.');
  }
  async function ligar(m: ModeloDiagnostico, ativo: boolean) {
    const { data, error } = await criarClienteNavegador().from('comercial_diagnostico_modelos').update({ ativo }).eq('id', m.id).select('*').single();
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    aoMudar(modelos.map((x) => (x.id === m.id ? (data as ModeloDiagnostico) : x)));
    if (!ativo) { setR(null); setId(ativos.find((x) => x.id !== m.id)?.id ?? null); }
    avisar('sucesso', ativo ? 'Questionário de volta.' : 'Questionário desativado. Os diagnósticos já feitos continuam.');
  }

  if (!modelos.length) return <Cartao className="p-8"><EstadoVazio icone={<ClipboardList className="h-6 w-6" />} titulo="Nenhum questionário" /></Cartao>;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
      <nav aria-label="Questionários" className="space-y-1.5">
        {ativos.map((m) => <button key={m.id} type="button" aria-current={m.id === id} onClick={() => { if (mudou && m.id !== id) setTrocar(m.id); else setId(m.id); }} className={cn('w-full rounded-xl border px-3.5 py-3 text-left', m.id === id ? 'border-marca-300 bg-marca-50' : 'border-borda bg-white hover:border-marca-300')}><span className="block text-sm font-medium text-texto">{m.nome}</span><span className="mt-0.5 block text-xs text-texto-suave">{m.estrutura.dimensoes.length} áreas, {m.estrutura.dimensoes.reduce((t, d) => t + d.perguntas.length, 0)} perguntas</span>{m.origem === 'portal' && <Selo className="mt-1.5 text-[10px]">sugestão do portal</Selo>}</button>)}
        {pode && inativos.length > 0 && <div className="pt-2 text-xs text-texto-suave"><p className="mb-1">Desativados</p>{inativos.map((m) => <button key={m.id} type="button" onClick={() => void ligar(m, true)} className="mb-1 mr-1 inline-flex items-center gap-1 rounded-full border border-borda bg-white px-2.5 py-1 hover:border-marca-300"><Undo2 className="h-3 w-3" /> {m.nome}</button>)}</div>}
      </nav>

      {atual && v ? (
        <div className="min-w-0 space-y-4">
          <Cartao className="p-5">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_240px_auto]">
              <Campo rotulo="Nome" value={v.nome} maxLength={160} disabled={!pode} onChange={(e) => setR({ ...v, nome: e.target.value })} />
              <CampoOpcoes grupo="lead_segmento" rotulo="Segmento" valor={v.segmento} podeGerenciar={permissoes.opcoes} placeholder="Qualquer um" desabilitado={!pode} aoMudar={(segmento) => setR({ ...v, segmento })} />
              <div className="flex items-end"><MenuMais itens={[
                { rotulo: 'Imprimir em branco', icone: FileDown, aoClicar: () => { if (!abrirParaImprimir(nomeDeArquivo(`Questionário - ${v.nome}`), htmlQuestionario(v.nome, v.estrutura, rodape))) avisar('alerta', 'O navegador bloqueou a aba da impressão.'); } },
                ...(pode ? [{ rotulo: 'Duplicar para outro segmento', icone: CopyPlus, aoClicar: () => void duplicar(atual) }, { rotulo: 'Desativar', icone: EyeOff, aoClicar: () => void ligar(atual, false), separar: true }] : []),
              ]} /></div>
            </div>
            <p className="mt-3 text-xs text-texto-fraco">Quando o cliente é do segmento escolhido, este questionário já vem marcado. Diagnósticos feitos guardam as perguntas da época e não mudam.</p>
          </Cartao>

          {v.estrutura.dimensoes.map((d, k) => {
            const ver = aberta === d.id;
            return (
              <Cartao key={d.id}>
                <div className="flex items-center gap-2 px-4 py-3">
                  <button type="button" aria-expanded={ver} onClick={() => setAberta(ver ? null : d.id)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left"><ChevronDown className={cn('h-4 w-4 shrink-0 text-texto-fraco transition-transform', !ver && '-rotate-90')} /><span className="truncate text-sm font-semibold text-texto">{d.nome || 'Área sem nome'}</span><span className="shrink-0 text-xs text-texto-suave">{d.perguntas.length} {d.perguntas.length === 1 ? 'pergunta' : 'perguntas'}</span></button>
                  {pode && <><BotaoIcone rotulo="Subir área" icone={ArrowUp} desligado={k === 0} aoClicar={() => mudarE({ dimensoes: moverNa(v.estrutura.dimensoes, k, -1) })} /><BotaoIcone rotulo="Descer área" icone={ArrowDown} desligado={k === v.estrutura.dimensoes.length - 1} aoClicar={() => mudarE({ dimensoes: moverNa(v.estrutura.dimensoes, k, 1) })} /><BotaoIcone rotulo="Tirar área" icone={Trash2} perigo aoClicar={() => mudarE({ dimensoes: v.estrutura.dimensoes.filter((_, i) => i !== k) })} /></>}
                </div>
                {ver && (
                  <div className="space-y-4 border-t border-borda p-4">
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]"><Campo rotulo="Nome da área" value={d.nome} maxLength={120} disabled={!pode} onChange={(e) => mudarArea(k, { nome: e.target.value })} /><Campo rotulo="Nome curto" value={d.curto ?? ''} maxLength={24} disabled={!pode} placeholder="Para o gráfico" onChange={(e) => mudarArea(k, { curto: e.target.value })} /></div>
                    <Campo rotulo="Objetivo" value={d.objetivo ?? ''} maxLength={300} disabled={!pode} onChange={(e) => mudarArea(k, { objetivo: e.target.value })} />
                    <ol className="space-y-2.5">
                      {d.perguntas.map((q, j) => (
                        <li key={q.id} className="rounded-xl border border-borda p-3">
                          <div className="flex items-start gap-2">
                            <span className="mt-2.5 w-5 shrink-0 text-right text-xs tabular-nums text-texto-fraco">{j + 1}</span>
                            <div className="min-w-0 flex-1 space-y-2">
                              <AreaTexto aria-label={`Pergunta ${j + 1}`} rows={2} maxLength={400} disabled={!pode} value={q.texto} placeholder="Pergunta" onChange={(e) => mudarArea(k, { perguntas: d.perguntas.map((x, i) => (i === j ? { ...x, texto: e.target.value } : x)) })} />
                              <AreaTexto aria-label={`O que fazer quando a nota da pergunta ${j + 1} é baixa`} rows={1} maxLength={400} disabled={!pode} value={q.acao ?? ''} placeholder="O que fazer quando a nota é baixa (vai para o plano de ação)" className="bg-superficie text-xs" onChange={(e) => mudarArea(k, { perguntas: d.perguntas.map((x, i) => (i === j ? { ...x, acao: e.target.value } : x)) })} />
                            </div>
                            {pode && <div className="flex flex-col"><BotaoIcone rotulo="Subir pergunta" icone={ArrowUp} desligado={j === 0} aoClicar={() => mudarArea(k, { perguntas: moverNa(d.perguntas, j, -1) })} /><BotaoIcone rotulo="Descer pergunta" icone={ArrowDown} desligado={j === d.perguntas.length - 1} aoClicar={() => mudarArea(k, { perguntas: moverNa(d.perguntas, j, 1) })} /><BotaoIcone rotulo="Tirar pergunta" icone={Trash2} perigo aoClicar={() => mudarArea(k, { perguntas: d.perguntas.filter((_, i) => i !== j) })} /></div>}
                          </div>
                        </li>
                      ))}
                    </ol>
                    {pode && <Botao tamanho="sm" variante="secundario" onClick={() => mudarArea(k, { perguntas: [...d.perguntas, { id: novoId(), texto: '' }] })}><Plus className="h-3.5 w-3.5" /> Nova pergunta</Botao>}
                  </div>
                )}
              </Cartao>
            );
          })}
          {pode && <Botao variante="secundario" onClick={() => { const nova = { id: novoId(), nome: '', perguntas: [{ id: novoId(), texto: '' }] }; mudarE({ dimensoes: [...v.estrutura.dimensoes, nova] }); setAberta(nova.id); }}><Plus className="h-4 w-4" /> Nova área</Botao>}

          <Cartao className="space-y-5 p-5">
            <div>
              <TituloBloco descricao="O que cada nota quer dizer.">Escala</TituloBloco>
              <div className="grid gap-2 sm:grid-cols-2">{v.estrutura.escala.map((x, k) => <div key={x.nota} className="flex items-center gap-2"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-superficie text-sm font-semibold tabular-nums text-texto">{x.nota}</span><Campo aria-label={`Nota ${x.nota}`} value={x.texto} maxLength={80} disabled={!pode} onChange={(e) => mudarE({ escala: v.estrutura.escala.map((y, i) => (i === k ? { ...y, texto: e.target.value } : y)) })} /></div>)}</div>
            </div>
            <div>
              <TituloBloco descricao={`Faixas em % do total de pontos (${v.estrutura.dimensoes.reduce((t, d) => t + d.perguntas.length, 0) * notaMaxima(v.estrutura)} pontos).`}>Níveis de maturidade</TituloBloco>
              <div className="space-y-2">{v.estrutura.niveis.map((n, k) => <div key={k} className="grid items-center gap-2 sm:grid-cols-[180px_minmax(0,1fr)_120px]"><Campo aria-label="Nível" value={n.nome} maxLength={40} disabled={!pode} onChange={(e) => mudarE({ niveis: v.estrutura.niveis.map((y, i) => (i === k ? { ...y, nome: e.target.value } : y)) })} /><Campo aria-label="Característica" value={n.caracteristica} maxLength={200} disabled={!pode} onChange={(e) => mudarE({ niveis: v.estrutura.niveis.map((y, i) => (i === k ? { ...y, caracteristica: e.target.value } : y)) })} /><CampoInteiro aria-label="Até" prefixo="até" sufixo="%" valor={n.ate} disabled={!pode} aoMudar={(ate) => mudarE({ niveis: v.estrutura.niveis.map((y, i) => (i === k ? { ...y, ate: Math.min(100, ate ?? 0) } : y)) })} /></div>)}</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <CampoInteiro rotulo="Área crítica até" sufixo="%" valor={v.estrutura.situacoes.critico_ate} disabled={!pode} aoMudar={(x) => mudarE({ situacoes: { ...v.estrutura.situacoes, critico_ate: Math.min(100, x ?? 0) } })} />
              <CampoInteiro rotulo="Área em atenção até" sufixo="%" valor={v.estrutura.situacoes.atencao_ate} disabled={!pode} aoMudar={(x) => mudarE({ situacoes: { ...v.estrutura.situacoes, atencao_ate: Math.min(100, x ?? 0) } })} />
            </div>
            <AreaTexto rotulo="Perguntas para reflexão (uma por linha)" rows={Math.max(3, v.estrutura.reflexoes.length + 1)} disabled={!pode} value={v.estrutura.reflexoes.join('\n')} onChange={(e) => mudarE({ reflexoes: e.target.value.split('\n') })} />
          </Cartao>
          {pode && mudou && (
            <div className="sticky bottom-0 z-20 -mx-1 flex flex-wrap items-center justify-end gap-3 rounded-t-xl border border-borda bg-white/95 px-4 py-3 shadow-[0_-6px_20px_rgb(15_23_42/0.08)] backdrop-blur">
              {problemas.length > 0 && <span className="mr-auto text-sm text-alerta">{problemas[0]}</span>}
              <Botao variante="secundario" onClick={() => setR(null)}>Descartar</Botao><Botao onClick={() => void salvar()} carregando={ocupado}>Salvar questionário</Botao>
            </div>
          )}
          {!pode && <AvisoCaixa tom="neutro">Para mudar as perguntas é preciso a permissão de alterar as tabelas do Comercial.</AvisoCaixa>}
        </div>
      ) : <Cartao className="p-8 text-center text-sm text-texto-suave">Escolha um questionário ao lado.</Cartao>}
      <Modal aberto={trocar !== null} largura="sm" aoFechar={() => setTrocar(null)} titulo="Descartar as mudanças?" rodape={<><Botao variante="secundario" onClick={() => setTrocar(null)}>Continuar editando</Botao><Botao variante="perigo" onClick={() => { setR(null); setId(trocar); setTrocar(null); }}>Descartar</Botao></>}><p className="text-sm text-texto-suave">O questionário tem mudanças que não foram salvas.</p></Modal>
    </div>
  );
}

function BotaoIcone({ rotulo, icone: Icone, aoClicar, desligado, perigo }: { rotulo: string; icone: typeof ArrowUp; aoClicar: () => void; desligado?: boolean; perigo?: boolean }) {
  return <button type="button" aria-label={rotulo} title={rotulo} disabled={desligado} onClick={aoClicar} className={cn('rounded p-1.5 text-texto-fraco disabled:opacity-30', perigo ? 'hover:text-erro' : 'hover:text-texto')}><Icone className="h-3.5 w-3.5" /></button>;
}
