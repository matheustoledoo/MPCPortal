'use client';

import { useMemo, useState } from 'react';

import { useRouter } from 'next/navigation';
import {
  AlarmClock, ArrowDown, ArrowUp, CalendarClock, FileSignature, FileSpreadsheet, KanbanSquare, List, Lock, Plus, Search, Trash2, Undo2, WalletCards, X,
} from 'lucide-react';

import { LinkBotao, MenuMais, SeloProposta } from '@/components/comercial/Pecas';
import { AvatarPessoa } from '@/components/equipe/Pessoas';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, Cartao, EstadoErro, EstadoVazio, Selecao, cn, useAvisos } from '@/components/ui';
import { MOTIVOS, REGIMES, chaveTexto, dataCurta, diaDe, hojeIso, mascararDocumento, mensagemErro, quando, reais, reaisCurto, rotuloMotivo, rotuloRegime, rotuloRegimeCurto, somarDias } from '@/lib/comercial/comum';
import { carregarPropostas, type PessoaComercial, type PropostaLista } from '@/lib/comercial/dados';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { PermissoesComercial } from '@/types/comercial';

type Situacao = 'todas' | 'abertas' | 'rascunho' | 'retorno' | 'enviada' | 'negociacao' | 'vencendo' | 'aceita' | 'implantar' | 'recusada' | 'cancelada';
type Ordem = 'recente' | 'cliente' | 'mensal' | 'validade' | 'retorno';

const FILTROS: { valor: Situacao; rotulo: string }[] = [
  { valor: 'abertas', rotulo: 'Em aberto' },
  { valor: 'retorno', rotulo: 'Retorno hoje ou atrasado' },
  { valor: 'rascunho', rotulo: 'Rascunhos' },
  { valor: 'enviada', rotulo: 'Enviadas' },
  { valor: 'negociacao', rotulo: 'Em negociação' },
  { valor: 'vencendo', rotulo: 'Vencidas ou vencendo' },
  { valor: 'implantar', rotulo: 'Falta implantar' },
  { valor: 'aceita', rotulo: 'Aceitas' },
  { valor: 'recusada', rotulo: 'Recusadas' },
  { valor: 'cancelada', rotulo: 'Canceladas' },
  { valor: 'todas', rotulo: 'Todas' },
];

const esperando = (p: PropostaLista) => p.status === 'enviada' || p.status === 'em_negociacao';
const implantada = (p: PropostaLista) => Object.keys(p.implantacao ?? {}).length > 0;

function cabe(p: PropostaLista, f: Situacao, hoje: string): boolean {
  switch (f) {
    case 'todas': return true;
    case 'abertas': return p.status === 'rascunho' || esperando(p);
    case 'rascunho': return p.status === 'rascunho';
    case 'enviada': return p.status === 'enviada';
    case 'negociacao': return p.status === 'em_negociacao';
    case 'retorno': return esperando(p) && !p.retorno_feito && Boolean(p.retorno_em && p.retorno_em <= hoje);
    case 'vencendo': return esperando(p) && Boolean(p.validade && p.validade <= somarDias(hoje, 3));
    case 'aceita': return p.status === 'aceita';
    case 'implantar': return p.status === 'aceita' && !implantada(p);
    case 'recusada': return p.status === 'recusada';
    case 'cancelada': return p.status === 'cancelada';
  }
}

const COLUNAS: { chave: string; rotulo: string; cor: string; tem: (p: PropostaLista) => boolean }[] = [
  { chave: 'rascunho', rotulo: 'Rascunho', cor: 'bg-slate-400', tem: (p) => p.status === 'rascunho' },
  { chave: 'enviada', rotulo: 'Enviada', cor: 'bg-info', tem: (p) => p.status === 'enviada' },
  { chave: 'negociacao', rotulo: 'Em negociação', cor: 'bg-alerta', tem: (p) => p.status === 'em_negociacao' },
  { chave: 'implantar', rotulo: 'Aceita · falta implantar', cor: 'bg-marca-600', tem: (p) => p.status === 'aceita' && !implantada(p) },
  { chave: 'implantada', rotulo: 'Implantada', cor: 'bg-sucesso', tem: (p) => p.status === 'aceita' && implantada(p) },
];

export function ListaPropostas({ iniciais, erroInicial, pessoas, permissoes, meuId, filtroInicial, responsavelInicial }: {
  iniciais: PropostaLista[]; erroInicial: string | null; pessoas: PessoaComercial[]; permissoes: PermissoesComercial; meuId: string; filtroInicial: string; responsavelInicial: string;
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const hoje = hojeIso();
  const [linhas, setLinhas] = useState(iniciais);
  const [erro, setErro] = useState(erroInicial);
  const [naLixeira, setNaLixeira] = useState<PropostaLista[] | null>(null);
  const [visao, setVisao] = useState<'lista' | 'quadro'>('lista');
  const [filtro, setFiltro] = useState<Situacao>(() => (FILTROS.some((f) => f.valor === filtroInicial) ? (filtroInicial as Situacao) : iniciais.some((p) => cabe(p, 'abertas', hoje)) ? 'abertas' : 'todas'));
  const [busca, setBusca] = useState('');
  const [motivo, setMotivo] = useState('');
  const [regime, setRegime] = useState('');
  const [responsavel, setResponsavel] = useState(responsavelInicial);
  const [ano, setAno] = useState('');
  const [ordem, setOrdem] = useState<{ por: Ordem; desc: boolean }>({ por: 'recente', desc: true });

  // Os filtros de cima valem para a lista, o quadro, as contagens e os totais.
  const base = useMemo(() => {
    const termo = chaveTexto(busca);
    const digitos = busca.replace(/\D/g, '');
    return linhas.filter((p) =>
      (!motivo || p.motivo === motivo) && (!regime || p.regime === regime) && (!ano || String(p.ano) === ano)
      && (!responsavel || (responsavel === 'sem' ? !p.responsavel_id : p.responsavel_id === responsavel))
      && (!termo || chaveTexto(`${p.codigo} ${p.numero} ${p.cliente_nome} ${p.contato ?? ''} ${p.cidade ?? ''} ${p.segmento ?? ''} ${p.kit_nome ?? ''} ${rotuloMotivo(p.motivo)}`).includes(termo) || (digitos.length >= 4 && (p.cliente_cnpj ?? '').includes(digitos))),
    );
  }, [linhas, busca, motivo, regime, ano, responsavel]);

  const contagens = useMemo(() => Object.fromEntries(FILTROS.map((f) => [f.valor, base.filter((p) => cabe(p, f.valor, hoje)).length])) as Record<Situacao, number>, [base, hoje]);
  const visiveis = useMemo(() => {
    const chave = (p: PropostaLista): string | number => ordem.por === 'cliente' ? chaveTexto(p.cliente_nome) : ordem.por === 'mensal' ? p.mensal : ordem.por === 'validade' ? p.validade ?? '9999' : ordem.por === 'retorno' ? (p.retorno_feito ? '9999' : p.retorno_em ?? '9999') : p.created_at;
    return base.filter((p) => cabe(p, filtro, hoje)).sort((a, b) => { const x = chave(a); const y = chave(b); return (x < y ? -1 : x > y ? 1 : 0) * (ordem.desc ? -1 : 1); });
  }, [base, filtro, ordem, hoje]);

  const abertas = base.filter(esperando);
  const mesAtual = hoje.slice(0, 7);
  const aceitasNoMes = base.filter((p) => p.status === 'aceita' && p.respondida_em !== null && diaDe(p.respondida_em).slice(0, 7) === mesAtual);
  const fechadas = aceitasNoMes.filter((p) => p.motivo !== 'reajuste');
  const reajustes = aceitasNoMes.length - fechadas.length;
  const anos = [...new Set(linhas.map((p) => String(p.ano)))].sort().reverse();
  const nomes = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);

  async function recarregar() {
    const r = await carregarPropostas(criarClienteNavegador());
    setErro(r.erro);
    if (!r.erro) setLinhas(r.linhas);
  }

  async function abrirLixeira() {
    const r = await carregarPropostas(criarClienteNavegador(), true);
    if (r.erro) { avisar('erro', 'Não foi possível abrir a lixeira.'); return; }
    setNaLixeira(r.linhas);
  }

  async function restaurar(p: PropostaLista) {
    const { error } = await criarClienteNavegador().from('comercial_propostas').update({ excluida_em: null }).eq('id', p.id);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', `Proposta ${p.codigo} restaurada.`);
    setNaLixeira((l) => (l ?? []).filter((x) => x.id !== p.id));
    void recarregar();
  }

  async function exportar() {
    const XLSX = await import('xlsx');
    const dados = visiveis.map((p) => ({
      Número: p.codigo, Cliente: p.cliente_nome, 'CNPJ/CPF': mascararDocumento(p.cliente_cnpj), Contato: p.contato ?? '', Cidade: p.cidade ?? '', UF: p.uf ?? '', Segmento: p.segmento ?? '',
      Motivo: rotuloMotivo(p.motivo), Regime: rotuloRegime(p.regime), Situação: FILTROS.find((f) => f.valor === (p.status === 'em_negociacao' ? 'negociacao' : p.status))?.rotulo.replace(/s$/, '') ?? p.status,
      'Tabela mensal': p.mensal_tabela, 'Honorário mensal': p.mensal, 'Valores de uma vez': p.pontual, 'Taxas de terceiros': p.pontual_repasse,
      Validade: p.validade ? dataCurta(p.validade) : '', Enviada: p.enviada_em ? dataCurta(p.enviada_em) : '', Resposta: p.respondida_em ? dataCurta(p.respondida_em) : '', Retorno: p.retorno_em ? dataCurta(p.retorno_em) : '',
      'Motivo da recusa': p.motivo_recusa ?? '', Responsável: nomes.get(p.responsavel_id ?? '')?.nome ?? '',
    }));
    const livro = XLSX.utils.book_new();
    const aba = XLSX.utils.json_to_sheet(dados);
    aba['!cols'] = Object.keys(dados[0] ?? {}).map((k) => ({ wch: Math.max(12, Math.min(40, k.length + 4)) }));
    XLSX.utils.book_append_sheet(livro, aba, 'Propostas');
    XLSX.writeFile(livro, `propostas-${hoje}.xlsx`);
  }

  const cabecalho = (por: Ordem, rotulo: string, direita = false) => (
    <th scope="col" aria-sort={ordem.por === por ? (ordem.desc ? 'descending' : 'ascending') : 'none'} className={cn('whitespace-nowrap px-3 py-2.5 text-xs font-semibold text-texto-suave', direita ? 'text-right' : 'text-left')}>
      <button type="button" onClick={() => setOrdem((o) => ({ por, desc: o.por === por ? !o.desc : por === 'mensal' || por === 'recente' }))} className="inline-flex items-center gap-1 hover:text-texto">
        {rotulo}{ordem.por === por && (ordem.desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
      </button>
    </th>
  );
  const temFiltro = Boolean(busca || motivo || regime || responsavel || ano);

  return (
    <>
      <CabecalhoPagina
        titulo="Propostas"
        descricao="Do rascunho ao cliente implantado, com retorno marcado e cópia de cada envio."
        acoes={
          <>
            <MenuMais itens={[
              { rotulo: 'Exportar para Excel', icone: FileSpreadsheet, aoClicar: () => void exportar() },
              ...(permissoes.tabelas ? [{ rotulo: 'Tabela de honorários', icone: WalletCards, href: '/comercial/tabelas' }] : []),
              ...(permissoes.excluir ? [{ rotulo: 'Ver a lixeira', icone: Trash2, aoClicar: () => void abrirLixeira(), separar: true }] : []),
            ]} />
            {permissoes.editar && <LinkBotao href="/comercial/propostas/nova"><Plus className="h-4 w-4" /> Nova proposta</LinkBotao>}
          </>
        }
      />
      <div className="space-y-5 p-5 sm:p-7">
        {erro && <EstadoErro mensagem="Não foi possível carregar as propostas." aoTentarNovamente={() => void recarregar()} />}

        {naLixeira ? (
          <Cartao className="p-4">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold text-texto">Lixeira</h2><Botao variante="secundario" tamanho="sm" onClick={() => setNaLixeira(null)}><X className="h-3.5 w-3.5" /> Fechar lixeira</Botao></div>
            {naLixeira.length === 0 ? <p className="py-6 text-center text-sm text-texto-suave">A lixeira está vazia.</p> : (
              <ul className="divide-y divide-borda">
                {naLixeira.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                    <span className="font-medium text-texto">{p.codigo}</span><span className="min-w-0 flex-1 truncate text-texto-suave">{p.cliente_nome}</span>
                    <span className="text-xs text-texto-fraco">excluída em {dataCurta(p.excluida_em)}</span>
                    <Botao variante="secundario" tamanho="sm" onClick={() => void restaurar(p)}><Undo2 className="h-3.5 w-3.5" /> Restaurar</Botao>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        ) : linhas.length === 0 && !erro ? (
          <Cartao className="p-8">
            <EstadoVazio
              icone={<FileSignature className="h-6 w-6" />} titulo="Nenhuma proposta ainda"
              descricao="Escolha um lead ou cliente, o motivo e o regime. Os valores vêm da tabela de honorários do escritório."
              acao={permissoes.editar ? <LinkBotao href="/comercial/propostas/nova"><Plus className="h-4 w-4" /> Montar proposta</LinkBotao> : undefined}
            />
          </Cartao>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {([
                ['Aguardando resposta', String(abertas.length), `${reaisCurto(Math.round(abertas.reduce((s, p) => s + p.mensal, 0)))}/mês em jogo`, 'abertas'],
                ['Retorno hoje ou atrasado', String(contagens.retorno), contagens.retorno ? 'Fale com estes clientes primeiro' : 'Nada pendente', 'retorno'],
                ['Fechadas neste mês', String(fechadas.length), `${reaisCurto(Math.round(fechadas.reduce((s, p) => s + p.mensal, 0)))}/mês de honorário novo${reajustes ? `, mais ${reajustes} ${reajustes === 1 ? 'reajuste' : 'reajustes'}` : ''}`, 'aceita'],
                ['Falta implantar', String(contagens.implantar), contagens.implantar ? 'Clientes aceitos sem processo aberto' : 'Tudo implantado', 'implantar'],
              ] as [string, string, string, Situacao][]).map(([r, v, d, f]) => (
                <button key={r} type="button" onClick={() => { setFiltro(f); setVisao('lista'); }} className={cn('rounded-xl border bg-white p-4 text-left transition-colors hover:border-marca-300', filtro === f ? 'border-marca-300' : 'border-borda')}>
                  <p className="text-xs text-texto-suave">{r}</p>
                  <p className={cn('mt-1 text-2xl font-semibold tabular-nums', f === 'retorno' && Number(v) > 0 ? 'text-erro' : 'text-texto')}>{v}</p>
                  <p className="mt-0.5 text-xs text-texto-fraco">{d}</p>
                </button>
              ))}
            </div>

            <Cartao>
              <div className="flex flex-wrap items-end gap-3 border-b border-borda p-4">
                <div className="relative min-w-56 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Cliente, número, CNPJ, cidade…" aria-label="Buscar proposta" className="h-10 w-full rounded-lg border border-borda-forte bg-white pl-9.5 pr-3 text-sm placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500" />
                </div>
                <div className="w-52"><Selecao aria-label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)}><option value="">Todos os motivos</option>{MOTIVOS.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}</Selecao></div>
                <div className="w-48"><Selecao aria-label="Regime" value={regime} onChange={(e) => setRegime(e.target.value)}><option value="">Todos os regimes</option>{REGIMES.map((r) => <option key={r.valor} value={r.valor}>{r.rotulo}</option>)}</Selecao></div>
                <div className="w-44"><Selecao aria-label="Responsável" value={responsavel} onChange={(e) => setResponsavel(e.target.value)}><option value="">Toda a equipe</option><option value={meuId}>Minhas propostas</option><option value="sem">Sem responsável</option>{pessoas.filter((p) => p.id !== meuId && linhas.some((l) => l.responsavel_id === p.id)).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Selecao></div>
                {anos.length > 1 && <div className="w-28"><Selecao aria-label="Ano" value={ano} onChange={(e) => setAno(e.target.value)}><option value="">Todos os anos</option>{anos.map((a) => <option key={a} value={a}>{a}</option>)}</Selecao></div>}
                {temFiltro && <Botao variante="fantasma" tamanho="sm" onClick={() => { setBusca(''); setMotivo(''); setRegime(''); setResponsavel(''); setAno(''); }}><X className="h-3.5 w-3.5" /> Limpar</Botao>}
                <div className="ml-auto inline-flex rounded-lg bg-superficie p-0.5 ring-1 ring-inset ring-borda" role="radiogroup" aria-label="Visão">
                  {([['lista', List, 'Lista'], ['quadro', KanbanSquare, 'Quadro']] as const).map(([v, Icone, r]) => (
                    <button key={v} type="button" role="radio" aria-checked={visao === v} onClick={() => setVisao(v)} className={cn('inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium', visao === v ? 'bg-white text-marca-800 shadow-sm ring-1 ring-marca-200' : 'text-texto-suave hover:text-texto')}><Icone className="h-4 w-4" /> {r}</button>
                  ))}
                </div>
              </div>

              {visao === 'lista' ? (
                <>
                  <div className="flex gap-1.5 overflow-x-auto border-b border-borda px-4 py-2.5" role="radiogroup" aria-label="Situação">
                    {FILTROS.filter((f) => contagens[f.valor] > 0 || f.valor === filtro || f.valor === 'todas' || f.valor === 'abertas').map((f) => (
                      <button key={f.valor} type="button" role="radio" aria-checked={filtro === f.valor} onClick={() => setFiltro(f.valor)} className={cn('shrink-0 rounded-full border px-3 py-1 text-xs font-medium', filtro === f.valor ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda bg-white text-texto-suave hover:border-marca-300')}>
                        {f.rotulo} <span className="tabular-nums opacity-70">{contagens[f.valor]}</span>
                      </button>
                    ))}
                  </div>
                  {visiveis.length === 0 ? <p className="px-4 py-12 text-center text-sm text-texto-suave">Nenhuma proposta com estes filtros.</p> : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[880px] text-sm">
                        <thead className="border-b border-borda bg-superficie">
                          <tr>{cabecalho('recente', 'Proposta')}{cabecalho('cliente', 'Cliente')}<th className="px-3 py-2.5 text-left text-xs font-semibold text-texto-suave">Situação</th>{cabecalho('mensal', 'Por mês', true)}<th className="px-3 py-2.5 text-right text-xs font-semibold text-texto-suave">Uma vez</th>{cabecalho('retorno', 'Retorno')}{cabecalho('validade', 'Validade')}<th className="px-3 py-2.5 text-left text-xs font-semibold text-texto-suave">Resp.</th></tr>
                        </thead>
                        <tbody className="divide-y divide-borda">
                          {visiveis.map((p) => {
                            const dono = nomes.get(p.responsavel_id ?? '');
                            const atraso = cabe(p, 'retorno', hoje);
                            const vence = cabe(p, 'vencendo', hoje);
                            return (
                              <tr key={p.id} onClick={(e) => { if (e.metaKey || e.ctrlKey) window.open(`/comercial/propostas/${p.id}`, '_blank'); else router.push(`/comercial/propostas/${p.id}`); }} className="cursor-pointer hover:bg-marca-50/40">
                                <td className="whitespace-nowrap px-3 py-2.5"><a href={`/comercial/propostas/${p.id}`} onClick={(e) => { e.preventDefault(); }} className="font-semibold tabular-nums text-texto">{p.codigo}</a>{p.restrita && <Lock className="ml-1 inline h-3 w-3 text-alerta" aria-label="Só administradores" />}<span className="block text-[11px] text-texto-fraco">{dataCurta(p.created_at)}{p.versao > 1 ? ` · v${p.versao}` : ''}</span></td>
                                <td className="max-w-72 px-3 py-2.5"><span className="block truncate font-medium text-texto">{p.cliente_nome}</span><span className="block truncate text-[11px] text-texto-suave">{[rotuloMotivo(p.motivo), rotuloRegimeCurto(p.regime), p.kit_nome].filter(Boolean).join(' · ')}</span></td>
                                <td className="whitespace-nowrap px-3 py-2.5"><SeloProposta status={p.status} validade={p.validade} implantada={implantada(p)} />{p.status === 'recusada' && p.motivo_recusa && <span className="mt-0.5 block max-w-44 truncate text-[11px] text-texto-fraco">{p.motivo_recusa}</span>}</td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-texto">{reais(p.mensal)}{p.mensal_referencia - p.mensal >= 0.01 && <span className="block text-[11px] text-alerta">abaixo do praticado</span>}</td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-texto-suave">{p.pontual ? reais(p.pontual) : '—'}</td>
                                <td className={cn('whitespace-nowrap px-3 py-2.5 tabular-nums', atraso ? 'font-medium text-erro' : 'text-texto-suave')}>{esperando(p) && p.retorno_em ? <>{dataCurta(p.retorno_em)}<span className="block text-[11px]">{p.retorno_feito ? 'feito' : quando(p.retorno_em, hoje)}</span></> : esperando(p) ? <span className="text-xs text-alerta">sem retorno</span> : '—'}</td>
                                <td className={cn('whitespace-nowrap px-3 py-2.5 tabular-nums', vence ? 'font-medium text-alerta' : 'text-texto-suave')}>{p.validade && (esperando(p) || p.status === 'rascunho') ? <>{dataCurta(p.validade)}<span className="block text-[11px]">{quando(p.validade, hoje)}</span></> : '—'}</td>
                                <td className="px-3 py-2.5">{dono ? <span title={dono.nome}><AvatarPessoa pessoa={dono} tamanho="sm" /></span> : <span className="text-texto-fraco">—</span>}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="border-t border-borda bg-superficie text-sm">
                          <tr><td className="px-3 py-2.5 text-xs text-texto-suave" colSpan={3}>{visiveis.length} proposta{visiveis.length > 1 ? 's' : ''}</td><td className="px-3 py-2.5 text-right font-semibold tabular-nums">{reais(visiveis.reduce((s, p) => s + p.mensal, 0))}</td><td className="px-3 py-2.5 text-right font-semibold tabular-nums">{reais(visiveis.reduce((s, p) => s + p.pontual, 0))}</td><td colSpan={3} /></tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex gap-3 overflow-x-auto p-4">
                  {COLUNAS.map((c) => {
                    const lista = base.filter(c.tem).sort((a, b) => (b.updated_at < a.updated_at ? -1 : 1));
                    return (
                      <section key={c.chave} className="w-72 shrink-0 rounded-xl bg-superficie p-2.5" aria-label={c.rotulo}>
                        <header className="mb-2 px-1">
                          <p className="flex items-center gap-2 text-sm font-semibold text-texto"><span className={cn('h-2 w-2 rounded-full', c.cor)} /> {c.rotulo} <span className="ml-auto text-xs font-medium tabular-nums text-texto-suave">{lista.length}</span></p>
                          <p className="text-[11px] tabular-nums text-texto-fraco">{reaisCurto(Math.round(lista.reduce((s, p) => s + p.mensal, 0)))}/mês</p>
                        </header>
                        <ul className="space-y-2">
                          {lista.slice(0, 40).map((p) => {
                            const dono = nomes.get(p.responsavel_id ?? '');
                            const atraso = cabe(p, 'retorno', hoje);
                            return (
                              <li key={p.id}>
                                <button type="button" onClick={() => router.push(`/comercial/propostas/${p.id}`)} className="w-full rounded-lg border border-borda bg-white p-3 text-left shadow-sm transition-colors hover:border-marca-300">
                                  <span className="flex items-start justify-between gap-2"><span className="line-clamp-2 text-sm font-medium text-texto">{p.cliente_nome}</span>{dono && <AvatarPessoa pessoa={dono} tamanho="xs" />}</span>
                                  <span className="mt-0.5 block text-[11px] text-texto-suave">{p.codigo} · {rotuloMotivo(p.motivo)} · {rotuloRegimeCurto(p.regime)}</span>
                                  <span className="mt-2 flex items-center justify-between gap-2 text-xs"><b className="tabular-nums text-texto">{reais(p.mensal)}<span className="font-normal text-texto-fraco">/mês</span></b>
                                    {p.retorno_em && esperando(p) && !p.retorno_feito ? <span className={cn('inline-flex items-center gap-1', atraso ? 'font-medium text-erro' : 'text-texto-suave')}>{atraso ? <AlarmClock className="h-3 w-3" /> : <CalendarClock className="h-3 w-3" />} {quando(p.retorno_em, hoje)}</span>
                                      : p.pontual > 0 ? <span className="tabular-nums text-texto-fraco">+ {reaisCurto(p.pontual)}</span> : null}</span>
                                </button>
                              </li>
                            );
                          })}
                          {lista.length > 40 && <li className="px-1 text-xs text-texto-fraco">e mais {lista.length - 40}. Use a lista para ver todas.</li>}
                          {lista.length === 0 && <li className="rounded-lg border border-dashed border-borda px-3 py-6 text-center text-xs text-texto-fraco">Nada aqui</li>}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              )}
            </Cartao>
          </>
        )}
      </div>
    </>
  );
}
