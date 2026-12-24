'use client';

import { useMemo, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ClipboardCheck, FileDown, Plus, Search, Tags, Trash2, Undo2, X } from 'lucide-react';

import { BarrasHorizontais } from '@/components/comercial/Graficos';
import { MenuMais, TituloBloco } from '@/components/comercial/Pecas';
import { SeletorCliente } from '@/components/comercial/SeletorCliente';
import { Anel } from '@/components/contabil/Graficos';
import { AvatarPessoa } from '@/components/equipe/Pessoas';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { AreaTexto, Botao, Campo, Cartao, EstadoErro, EstadoVazio, Modal, Selo, cn, useAvisos } from '@/components/ui';
import { chaveTexto, dataCurta, mensagemErro, porcento } from '@/lib/comercial/comum';
import { sugerirModelo } from '@/lib/comercial/diagnostico';
import { CLIENTE_VAZIO, type ClienteComercial, type PessoaComercial } from '@/lib/comercial/dados';
import { htmlQuestionario } from '@/lib/comercial/impressao';
import { abrirParaImprimir, nomeDeArquivo } from '@/lib/impressao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { Diagnostico, ModeloDiagnostico, PermissoesComercial } from '@/types/comercial';

export type DiagnosticoLista = Pick<
  Diagnostico,
  'id' | 'modelo_id' | 'cliente_nome' | 'segmento' | 'data' | 'status' | 'responsavel_id' | 'pontos' | 'maximo' | 'percentual' | 'nivel' | 'respondidas' | 'perguntas' | 'resultado' | 'lead_id' | 'empresa_id' | 'updated_at'
>;
const CAMPOS = 'id, modelo_id, cliente_nome, segmento, data, status, responsavel_id, pontos, maximo, percentual, nivel, respondidas, perguntas, resultado, lead_id, empresa_id, updated_at';
const cor = (p: number) => (p <= 40 ? 'text-erro' : p <= 70 ? 'text-alerta' : 'text-sucesso');

export function ListaDiagnosticos({ iniciais, erro, modelos, pessoas, permissoes, abrirNovo, cliente, nomeSugerido, proposta, hoje, meuId, rodape }: {
  iniciais: DiagnosticoLista[]; erro: boolean; modelos: ModeloDiagnostico[]; pessoas: PessoaComercial[]; permissoes: PermissoesComercial; abrirNovo: boolean; cliente: ClienteComercial | null; nomeSugerido: string;
  proposta: { id: string; codigo: string } | null; hoje: string; meuId: string; rodape: string;
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const [lista, setLista] = useState(iniciais);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<'todos' | 'em_andamento' | 'concluido'>('todos');
  const [novo, setNovo] = useState(abrirNovo);
  const [lixeira, setLixeira] = useState<DiagnosticoLista[] | null>(null);

  const termo = chaveTexto(busca);
  const fonte = lixeira ?? lista;
  const visiveis = fonte.filter((d) => (lixeira || filtro === 'todos' || d.status === filtro) && (!termo || chaveTexto(`${d.cliente_nome} ${d.segmento ?? ''} ${d.nivel ?? ''}`).includes(termo)));
  const contagem = { todos: lista.length, em_andamento: lista.filter((d) => d.status === 'em_andamento').length, concluido: lista.filter((d) => d.status === 'concluido').length };
  const nomes = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);

  // Média por área entre os concluídos: onde os clientes mais precisam de ajuda.
  const areas = useMemo(() => {
    const soma = new Map<string, { total: number; n: number }>();
    for (const d of lista.filter((x) => x.status === 'concluido')) for (const a of d.resultado?.dimensoes ?? []) { const s = soma.get(a.nome) ?? { total: 0, n: 0 }; s.total += Number(a.percentual); s.n += 1; soma.set(a.nome, s); }
    return [...soma].map(([nome, s]) => ({ chave: nome, rotulo: nome, valor: s.total / s.n, detalhe: `${s.n} ${s.n === 1 ? 'diagnóstico' : 'diagnósticos'}` })).sort((a, b) => a.valor - b.valor);
  }, [lista]);

  async function abrirLixeira() {
    const { data, error } = await criarClienteNavegador().from('comercial_diagnosticos').select(CAMPOS).not('excluida_em', 'is', null).order('excluida_em', { ascending: false }).limit(200);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    setLixeira(((data ?? []) as DiagnosticoLista[]).map((d) => ({ ...d, percentual: Number(d.percentual) })));
  }
  async function restaurar(d: DiagnosticoLista) {
    const { error } = await criarClienteNavegador().from('comercial_diagnosticos').update({ excluida_em: null }).eq('id', d.id);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', 'Diagnóstico restaurado.');
    setLixeira((l) => (l ?? []).filter((x) => x.id !== d.id));
    setLista((l) => [d, ...l]);
  }

  return (
    <>
      <CabecalhoPagina
        titulo="Diagnóstico de maturidade"
        descricao="O questionário do escritório para conhecer o cliente antes de propor: resultado na hora, relatório e plano de ação."
        acoes={
          <>
            <MenuMais itens={[
              ...modelos.map((m) => ({ rotulo: `Imprimir: ${m.nome}`, icone: FileDown, aoClicar: () => { if (!abrirParaImprimir(nomeDeArquivo(`Questionário - ${m.nome}`), htmlQuestionario(m.nome, m.estrutura, rodape))) avisar('alerta', 'O navegador bloqueou a aba da impressão.'); } })),
              ...(permissoes.tabelas ? [{ rotulo: 'Editar questionários', icone: Tags, href: '/comercial/tabelas?aba=questionarios', separar: true }] : []),
              ...(permissoes.excluir ? [{ rotulo: 'Ver a lixeira', icone: Trash2, aoClicar: () => void abrirLixeira() }] : []),
            ]} />
            {permissoes.editar && <Botao onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Novo diagnóstico</Botao>}
          </>
        }
      />
      <div className="p-5 sm:p-7">
        {erro && <EstadoErro mensagem="Não foi possível carregar os diagnósticos." aoTentarNovamente={() => router.refresh()} />}
        {lixeira && <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold text-texto">Lixeira</h2><Botao tamanho="sm" variante="secundario" onClick={() => setLixeira(null)}><X className="h-3.5 w-3.5" /> Fechar lixeira</Botao></div>}
        {fonte.length === 0 && !erro ? (
          <Cartao className="p-8">
            {lixeira ? <p className="text-center text-sm text-texto-suave">A lixeira está vazia.</p>
              : <EstadoVazio icone={<ClipboardCheck className="h-6 w-6" />} titulo="Nenhum diagnóstico ainda" descricao={modelos.length ? `Escolha o cliente e responda junto com ele. ${modelos.length === 1 ? 'O questionário' : `São ${modelos.length} questionários`} já ${modelos.length === 1 ? 'está pronto' : 'estão prontos'}.` : 'Cadastre um questionário em Tabelas para começar.'} acao={permissoes.editar && modelos.length ? <Botao onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Fazer diagnóstico</Botao> : undefined} />}
          </Cartao>
        ) : fonte.length > 0 && (
          <div className={cn('grid items-start gap-5', areas.length > 0 && !lixeira && 'xl:grid-cols-[minmax(0,1fr)_320px]')}>
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative w-full max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
                  <input value={busca} onChange={(ev) => setBusca(ev.target.value)} placeholder="Cliente ou segmento" aria-label="Procurar diagnóstico" className="h-10 w-full rounded-lg border border-borda-forte bg-white pl-9.5 pr-3 text-sm placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500" />
                </div>
                {!lixeira && ([['todos', 'Todos'], ['em_andamento', 'Em andamento'], ['concluido', 'Concluídos']] as const).map(([v, rot]) => (
                  <button key={v} type="button" aria-pressed={filtro === v} onClick={() => setFiltro(v)} className={cn('rounded-full border px-3 py-1 text-xs font-medium', filtro === v ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda bg-white text-texto-suave hover:border-marca-300')}>{rot} <span className="tabular-nums opacity-70">{contagem[v]}</span></button>
                ))}
              </div>
              {visiveis.length === 0 && <p className="py-10 text-center text-sm text-texto-suave">Nada encontrado.</p>}
              <ul className="grid gap-3 md:grid-cols-2">
                {visiveis.map((d) => {
                  const dono = nomes.get(d.responsavel_id ?? '');
                  const conteudo = (
                    <div className="flex items-center gap-4">
                      <Anel valor={d.percentual / 100} tamanho={60} espessura={6} cor={cor(d.percentual)}><span className="text-sm font-semibold tabular-nums text-texto">{porcento(d.percentual, 0)}</span></Anel>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-texto">{d.cliente_nome}</p>
                        <p className="truncate text-xs text-texto-suave">{[d.nivel, d.segmento].filter(Boolean).join(' · ') || 'Sem respostas'}</p>
                        <p className="mt-1 flex items-center gap-2 text-[11px] text-texto-fraco">{dataCurta(d.data)} {d.status === 'em_andamento' ? <Selo tom="info" className="text-[10px]">{d.respondidas}/{d.perguntas} respondidas</Selo> : <Selo tom="sucesso" className="text-[10px]">Concluído</Selo>}</p>
                      </div>
                      {dono && <AvatarPessoa pessoa={dono} tamanho="sm" />}
                    </div>
                  );
                  return (
                    <li key={d.id}>
                      {lixeira ? <Cartao className="p-4">{conteudo}<Botao tamanho="sm" variante="secundario" className="mt-3" onClick={() => void restaurar(d)}><Undo2 className="h-3.5 w-3.5" /> Restaurar</Botao></Cartao>
                        : <Link href={`/comercial/diagnosticos/${d.id}`} className="block rounded-xl border border-borda bg-white p-4 shadow-sm transition-colors hover:border-marca-300">{conteudo}</Link>}
                    </li>
                  );
                })}
              </ul>
            </div>
            {areas.length > 0 && !lixeira && <Cartao className="p-5"><TituloBloco descricao="Média dos diagnósticos concluídos, da área mais fraca para a mais forte.">Onde os clientes mais precisam</TituloBloco><BarrasHorizontais itens={areas} formatar={(v) => porcento(v, 0)} maximo={100} /></Cartao>}
          </div>
        )}
      </div>
      {novo && <NovoDiagnostico modelos={modelos} permissoes={permissoes} inicial={cliente ?? { ...CLIENTE_VAZIO, nome: nomeSugerido }} proposta={proposta} hoje={hoje} meuId={meuId} aoFechar={() => setNovo(false)} />}
    </>
  );
}

function NovoDiagnostico({ modelos, permissoes, inicial, proposta, hoje, meuId, aoFechar }: {
  modelos: ModeloDiagnostico[]; permissoes: PermissoesComercial; inicial: ClienteComercial; proposta: { id: string; codigo: string } | null; hoje: string; meuId: string; aoFechar: () => void;
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const [cliente, setCliente] = useState(inicial);
  const [modelo, setModelo] = useState(sugerirModelo(modelos, inicial.segmento)?.id ?? '');
  const [escolheu, setEscolheu] = useState(false);
  const [data, setData] = useState(hoje);
  const [participantes, setParticipantes] = useState(inicial.contato ?? '');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function criar() {
    const m = modelos.find((x) => x.id === modelo);
    if (!cliente.nome.trim()) { setErro('Informe o cliente.'); return; }
    if (!m) { avisar('alerta', 'Escolha o questionário.'); return; }
    setOcupado(true);
    const s = criarClienteNavegador();
    const { data: criado, error } = await s.from('comercial_diagnosticos').insert({
      modelo_id: m.id, lead_id: cliente.lead_id, empresa_id: cliente.empresa_id, cliente_nome: cliente.nome.trim().slice(0, 160), segmento: cliente.segmento ?? m.segmento, participantes: participantes.trim(), data, responsavel_id: meuId, estrutura: m.estrutura,
    }).select('id').single();
    if (error || !criado) { setOcupado(false); avisar('erro', mensagemErro(error)); return; }
    const id = (criado as { id: string }).id;
    if (proposta) await s.from('comercial_propostas').update({ diagnostico_id: id }).eq('id', proposta.id);
    router.push(`/comercial/diagnosticos/${id}`);
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Novo diagnóstico" descricao={proposta ? `Fica ligado à proposta ${proposta.codigo}.` : undefined} rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao onClick={() => void criar()} carregando={ocupado}>Começar</Botao></>}>
      <div className="min-h-80 space-y-4">
        <SeletorCliente cliente={cliente} aoMudar={(c) => { setCliente(c); setErro(''); if (!escolheu) setModelo(sugerirModelo(modelos, c.segmento)?.id ?? ''); if (c.contato && !participantes) setParticipantes(c.contato); }} permissoes={permissoes} erro={erro} autoFocus={!cliente.nome} />
        <div>
          <span className="mb-1.5 block text-sm font-medium text-texto-suave">Questionário</span>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Questionário">
            {modelos.map((m) => {
              const perguntas = m.estrutura.dimensoes.reduce((t, d) => t + d.perguntas.length, 0);
              return (
                <button key={m.id} type="button" role="radio" aria-checked={modelo === m.id} onClick={() => { setModelo(m.id); setEscolheu(true); }} className={cn('rounded-xl border p-3 text-left', modelo === m.id ? 'border-marca-500 bg-marca-50 ring-1 ring-marca-200' : 'border-borda hover:border-marca-300')}>
                  <span className="block text-sm font-semibold text-texto">{m.nome}</span>
                  <span className="mt-0.5 block text-xs text-texto-suave">{m.estrutura.dimensoes.length} áreas, {perguntas} perguntas{m.origem === 'portal' ? ' · sugestão do portal' : ''}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
          <Campo rotulo="Data" type="date" value={data} onChange={(ev) => setData(ev.target.value || hoje)} />
          <AreaTexto rotulo="Participantes" rows={1} maxLength={400} value={participantes} onChange={(ev) => setParticipantes(ev.target.value)} />
        </div>
      </div>
    </Modal>
  );
}
