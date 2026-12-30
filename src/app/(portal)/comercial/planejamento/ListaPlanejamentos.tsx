'use client';

import { useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChartNoAxesCombined, Plus, Search, Trash2, Undo2, X } from 'lucide-react';

import { MenuMais, Segmentos } from '@/components/comercial/Pecas';
import { SeletorCliente } from '@/components/comercial/SeletorCliente';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, Campo, Cartao, EstadoErro, EstadoVazio, Modal, Selo, useAvisos } from '@/components/ui';
import { chaveTexto, dataCurta, mensagemErro, porcento, reais } from '@/lib/comercial/comum';
import { CLIENTE_VAZIO, type ClienteComercial } from '@/lib/comercial/dados';
import { PREMISSAS_PADRAO, linhasIniciais } from '@/lib/comercial/planejamento';
import { ANO_LIMITE, atividadeDe, atividadeDoSegmento } from '@/lib/comercial/simulador';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { PermissoesComercial, Planejamento } from '@/types/comercial';

export type PlanejamentoLista = Pick<Planejamento, 'id' | 'titulo' | 'cliente_nome' | 'ano' | 'lead_id' | 'empresa_id' | 'resultado' | 'criado_por_nome' | 'atualizado_por_nome' | 'updated_at'>;
type Resumo = { melhor?: string | null; receita?: number; margem?: number; economia?: number };

export function ListaPlanejamentos({ iniciais, erro, permissoes, abrirNovo, cliente, nomeSugerido, proposta, hoje }: {
  iniciais: PlanejamentoLista[]; erro: boolean; permissoes: PermissoesComercial; abrirNovo: boolean; cliente: ClienteComercial | null; nomeSugerido: string; proposta: { id: string; codigo: string } | null; hoje: string;
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const [lista, setLista] = useState(iniciais);
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState(abrirNovo);
  const [lixeira, setLixeira] = useState<PlanejamentoLista[] | null>(null);

  const termo = chaveTexto(busca);
  const fonte = lixeira ?? lista;
  const visiveis = fonte.filter((p) => !termo || chaveTexto(`${p.titulo} ${p.cliente_nome} ${p.ano}`).includes(termo));

  async function abrirLixeira() {
    const { data, error } = await criarClienteNavegador().from('comercial_planejamentos').select('id, titulo, cliente_nome, ano, lead_id, empresa_id, resultado, criado_por_nome, atualizado_por_nome, updated_at').not('excluida_em', 'is', null).order('excluida_em', { ascending: false }).limit(200);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    setLixeira((data ?? []) as PlanejamentoLista[]);
  }
  async function restaurar(p: PlanejamentoLista) {
    const { error } = await criarClienteNavegador().from('comercial_planejamentos').update({ excluida_em: null }).eq('id', p.id);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', 'Planejamento restaurado.');
    setLixeira((l) => (l ?? []).filter((x) => x.id !== p.id));
    setLista((l) => [p, ...l]);
  }

  return (
    <>
      <CabecalhoPagina
        titulo="Planejamento Lucro Real"
        descricao="Doze meses de receita, custos e despesas, com o Lucro Real comparado ao Presumido e ao Simples."
        acoes={<>{permissoes.excluir && <MenuMais itens={[{ rotulo: 'Ver a lixeira', icone: Trash2, aoClicar: () => void abrirLixeira() }]} />}{permissoes.editar && <Botao onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Novo planejamento</Botao>}</>}
      />
      <div className="space-y-4 p-5 sm:p-7">
        {erro && <EstadoErro mensagem="Não foi possível carregar os planejamentos." aoTentarNovamente={() => router.refresh()} />}
        {lixeira && <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-texto">Lixeira</h2><Botao tamanho="sm" variante="secundario" onClick={() => setLixeira(null)}><X className="h-3.5 w-3.5" /> Fechar lixeira</Botao></div>}
        {fonte.length === 0 && !erro ? (
          <Cartao className="p-8">
            {lixeira ? <p className="text-center text-sm text-texto-suave">A lixeira está vazia.</p>
              : <EstadoVazio icone={<ChartNoAxesCombined className="h-6 w-6" />} titulo="Nenhum planejamento ainda" descricao="A mesma planilha do escritório, com os cálculos prontos: digite, cole do Excel ou importe a que o cliente preencheu." acao={permissoes.editar ? <Botao onClick={() => setNovo(true)}><Plus className="h-4 w-4" /> Começar um planejamento</Botao> : undefined} />}
          </Cartao>
        ) : fonte.length > 0 && (
          <>
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Cliente ou título" aria-label="Procurar planejamento" className="h-10 w-full rounded-lg border border-borda-forte bg-white pl-9.5 pr-3 text-sm placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500" />
            </div>
            {visiveis.length === 0 && <p className="py-10 text-center text-sm text-texto-suave">Nada encontrado.</p>}
            <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {visiveis.map((p) => {
                const r = p.resultado as Resumo;
                const conteudo = (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><p className="truncate text-sm font-semibold text-texto">{p.cliente_nome}</p><p className="truncate text-xs text-texto-suave">{p.titulo}</p></div>
                      <Selo tom="neutro">{p.ano}</Selo>
                    </div>
                    {r.melhor && r.receita ? (
                      <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-borda pt-3 text-xs">
                        <div><dt className="text-texto-fraco">Menor carga</dt><dd className="font-semibold text-texto">{r.melhor}</dd></div>
                        <div><dt className="text-texto-fraco">Receita</dt><dd className="font-medium tabular-nums text-texto">{reais(r.receita)}</dd></div>
                        <div><dt className="text-texto-fraco">Margem</dt><dd className="font-medium tabular-nums text-texto">{porcento(r.margem ?? 0)}</dd></div>
                      </dl>
                    ) : <p className="mt-3 border-t border-borda pt-3 text-xs text-texto-fraco">Ainda sem valores.</p>}
                    <p className="mt-2 text-[11px] text-texto-fraco">Alterado em {dataCurta(p.updated_at)}{p.atualizado_por_nome || p.criado_por_nome ? ` por ${p.atualizado_por_nome ?? p.criado_por_nome}` : ''}</p>
                  </>
                );
                return (
                  <li key={p.id}>
                    {lixeira ? <Cartao className="p-4">{conteudo}<Botao tamanho="sm" variante="secundario" className="mt-3" onClick={() => void restaurar(p)}><Undo2 className="h-3.5 w-3.5" /> Restaurar</Botao></Cartao>
                      : <Link href={`/comercial/planejamento/${p.id}`} className="block rounded-xl border border-borda bg-white p-4 shadow-sm transition-colors hover:border-marca-300">{conteudo}</Link>}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      {novo && <NovoPlanejamento permissoes={permissoes} inicial={cliente ?? { ...CLIENTE_VAZIO, nome: nomeSugerido }} proposta={proposta} hoje={hoje} aoFechar={() => setNovo(false)} />}
    </>
  );
}

function NovoPlanejamento({ permissoes, inicial, proposta, hoje, aoFechar }: { permissoes: PermissoesComercial; inicial: ClienteComercial; proposta: { id: string; codigo: string } | null; hoje: string; aoFechar: () => void }) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const [cliente, setCliente] = useState(inicial);
  const anoHoje = Number(hoje.slice(0, 4));
  // Planejamento feito no fim do ano é para o ano seguinte.
  const [ano, setAno] = useState(String(Math.min(ANO_LIMITE, Number(hoje.slice(5, 7)) >= 9 ? anoHoje + 1 : anoHoje)));
  const [titulo, setTitulo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function criar() {
    if (!cliente.nome.trim()) { setErro('Informe o cliente.'); return; }
    setOcupado(true);
    const s = criarClienteNavegador();
    const atividade = atividadeDoSegmento(cliente.segmento) ?? PREMISSAS_PADRAO.atividade;
    const a = atividadeDe(atividade);
    const { data, error } = await s.from('comercial_planejamentos').insert({
      titulo: titulo.trim() || `Planejamento ${ano}`, cliente_nome: cliente.nome.trim().slice(0, 160), lead_id: cliente.lead_id, empresa_id: cliente.empresa_id, ano: Number(ano), linhas: linhasIniciais(),
      premissas: { ...PREMISSAS_PADRAO, atividade, reducao: a.reducao === 'saude' ? 60 : a.reducao === 'profissoes_regulamentadas' ? 30 : 0, iss: a.imposto === 'iss' ? PREMISSAS_PADRAO.iss : 0 },
    }).select('id').single();
    if (error || !data) { setOcupado(false); avisar('erro', mensagemErro(error)); return; }
    const id = (data as { id: string }).id;
    if (proposta) await s.from('comercial_propostas').update({ planejamento_id: id }).eq('id', proposta.id);
    router.push(`/comercial/planejamento/${id}`);
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Novo planejamento" descricao={proposta ? `Fica ligado à proposta ${proposta.codigo}.` : undefined} rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao onClick={() => void criar()} carregando={ocupado}>Criar e preencher</Botao></>}>
      <div className="min-h-72 space-y-4">
        <SeletorCliente cliente={cliente} aoMudar={(c) => { setCliente(c); setErro(''); }} permissoes={permissoes} erro={erro} autoFocus={!cliente.nome} />
        <Segmentos rotulo="Ano" opcoes={Array.from({ length: ANO_LIMITE - anoHoje + 1 }, (_, i) => String(anoHoje + i)).map((x) => ({ valor: x, rotulo: x }))} valor={ano} aoMudar={setAno} />
        <Campo rotulo="Título" value={titulo} maxLength={160} placeholder={`Planejamento ${ano}`} onChange={(e) => setTitulo(e.target.value)} />
      </div>
    </Modal>
  );
}
