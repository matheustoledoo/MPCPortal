'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';

import Link from 'next/link';
import {
  ArrowUpRight, Building2, Calculator, ChevronDown, Copy, FileDown, FilePlus2, FileSignature, FolderOpen, Hash, Landmark, Lightbulb, ListTree, Receipt, RotateCcw, Save, Search, Sparkles, Trash2, TrendingDown,
  UsersRound,
} from 'lucide-react';

import { LinhasRegime, type SerieLinha } from '@/components/comercial/Graficos';
import { AvisoCaixa, CampoInteiro, CampoMoeda, CampoPercentual, Interruptor, LinkBotao, MenuMais, Segmentos, TituloBloco, copiarTexto } from '@/components/comercial/Pecas';
import { SeletorCliente } from '@/components/comercial/SeletorCliente';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { AreaTexto, Botao, Campo, Cartao, EstadoVazio, Modal, ModalConfirmacao, Selecao, Selo, cn, useAvisos } from '@/components/ui';
import { chaveTexto, dataCurta, foraDoSimples, mensagemErro, porcento, reais, reaisCurto, regimeDaTributacao } from '@/lib/comercial/comum';
import { CLIENTE_VAZIO, type ClienteComercial } from '@/lib/comercial/dados';
import { htmlSimulacao } from '@/lib/comercial/impressao';
import {
  ANO_CBS, ANO_LIMITE, ATIVIDADES, ENTRADA_PADRAO, anexoDe, anexoDosCnaes, atividadeDe, atividadeDoSegmento, curvaDeCarga, faixaDaCurva, pontosDeVirada, premissasDaSimulacao, resumoParaSalvar, simular, tabelasDoAno,
  textoDaSimulacao, type AnexoEntrada, type AtividadeSimulador, type Cenario, type EntradaSimulador, type GrupoLinha, type SerieCurva, type SituacaoAtual,
} from '@/lib/comercial/simulador';
import { abrirParaImprimir, nomeDeArquivo } from '@/lib/impressao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { TabelaFerramenta } from '@/types/banco';
import type { FaturamentoContabil, PacoteCnae, PermissoesComercial, RegimeComercial, Simulacao } from '@/types/comercial';

export type SimulacaoSalva = Pick<Simulacao, 'id' | 'titulo' | 'cliente_nome' | 'ano' | 'lead_id' | 'empresa_id' | 'resultado' | 'updated_at' | 'criado_por_nome'>;
interface PropostaLigada { id: string; codigo: string; faturamento: number | null; regime: RegimeComercial; aberta: boolean }

/* Cores das séries conferidas para daltonismo (validador do guia de gráficos); o nome vai sempre ao lado. */
const SERIES: (SerieLinha & { chave: SerieCurva })[] = [
  { chave: 'pf', rotulo: 'Pessoa física', cor: '#a855a8' },
  { chave: 'simples', rotulo: 'Simples', cor: '#2f62c9' },
  { chave: 'presumido', rotulo: 'Presumido', cor: '#d97706' },
  { chave: 'real', rotulo: 'Lucro Real', cor: '#2e8a57' },
];
const GRUPOS: { chave: GrupoLinha; rotulo: string; cor: string }[] = [
  { chave: 'imposto', rotulo: 'Impostos da empresa', cor: '#2f62c9' },
  { chave: 'folha', rotulo: 'Encargos da folha', cor: '#2e8a57' },
  { chave: 'socio', rotulo: 'INSS e IR dos sócios', cor: '#c2410c' },
];
const SITUACOES: { valor: SituacaoAtual; rotulo: string }[] = [
  { valor: '', rotulo: 'Não informado' }, { valor: 'pf', rotulo: 'Pessoa física (autônomo)' }, { valor: 'mei', rotulo: 'MEI' }, { valor: 'simples', rotulo: 'Simples Nacional' },
  { valor: 'presumido', rotulo: 'Lucro Presumido' }, { valor: 'real', rotulo: 'Lucro Real' },
];
const NOME_SERIE = Object.fromEntries(SERIES.map((s) => [s.chave, s.rotulo])) as Record<SerieCurva, string>;

function CartaoCenario({ c, topo, melhor, atual, aberto, aoAbrir, diferenca }: { c: Cenario; topo: number; melhor: boolean; atual: boolean; aberto: boolean; aoAbrir: () => void; diferenca: number }) {
  const partes = GRUPOS.map((g) => ({ ...g, valor: c.linhas.filter((l) => l.grupo === g.chave).reduce((s, l) => s + l.valor, 0) })).filter((g) => g.valor > 0);
  return (
    <li className={cn('rounded-xl border bg-white transition-colors', melhor ? 'border-marca-400 ring-1 ring-marca-200' : 'border-borda', c.impedimento && 'opacity-60')}>
      <button type="button" onClick={aoAbrir} aria-expanded={aberto} className="w-full px-4 py-3 text-left">
        <span className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <span className="min-w-0 flex-1 basis-56">
            <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-texto">
              {c.nome}
              {melhor && <Selo tom="marca">menor carga</Selo>}
              {atual && <Selo tom="info">situação de hoje</Selo>}
              {c.condicao && !c.impedimento && <Selo tom="alerta">tem requisito</Selo>}
              {c.impedimento && <Selo tom="neutro">não se aplica</Selo>}
            </span>
            <span className="mt-0.5 block text-xs text-texto-suave">{c.impedimento ?? c.condicao ?? c.subtitulo}</span>
          </span>
          {!c.impedimento && (
            <span className="shrink-0 text-right">
              <span className="block text-lg font-semibold tabular-nums leading-tight text-texto">{reais(c.mensal)}<span className="text-xs font-normal text-texto-fraco"> /mês</span></span>
              <span className="block text-xs tabular-nums text-texto-suave">{porcento(c.percentual)} do faturamento{diferenca > 0.5 ? ` · + ${reaisCurto(Math.round(diferenca))}` : ''}</span>
            </span>
          )}
          <ChevronDown className={cn('mt-1 h-4 w-4 shrink-0 text-texto-fraco transition-transform', aberto && 'rotate-180')} aria-hidden />
        </span>
        {!c.impedimento && (
          <span className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-r-[4px] bg-superficie" aria-hidden>
            {partes.map((g) => <span key={g.chave} title={`${g.rotulo}: ${reais(g.valor)}`} className="h-full last:rounded-r-[4px]" style={{ width: `${Math.max(0.6, (g.valor / topo) * 100)}%`, backgroundColor: g.cor }} />)}
          </span>
        )}
      </button>
      {aberto && (
        <div className="border-t border-borda px-4 py-3">
          {c.linhas.length > 0 && (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-borda">
                {c.linhas.map((l, k) => (
                  <tr key={k}>
                    <td className="py-1.5 pr-3"><span className="flex items-start gap-2"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: GRUPOS.find((g) => g.chave === l.grupo)?.cor }} /><span><span className="text-texto">{l.rotulo}</span><span className="block text-xs text-texto-suave">{l.detalhe}</span></span></span></td>
                    <td className="whitespace-nowrap py-1.5 text-right align-top font-medium tabular-nums text-texto">{reais(l.valor)}</td>
                  </tr>
                ))}
                <tr><td className="py-1.5 font-semibold text-texto">Total por mês</td><td className="py-1.5 text-right font-semibold tabular-nums text-texto">{reais(c.mensal)}</td></tr>
                <tr><td className="py-1.5 text-texto-suave">Por ano</td><td className="py-1.5 text-right tabular-nums text-texto-suave">{reais(c.anual)}</td></tr>
                <tr><td className="py-1.5 text-texto-suave">O que sobra para os sócios por mês<span className="block text-xs text-texto-fraco">Depois de tributos, folha e despesas, pró-labore incluído</span></td><td className="py-1.5 text-right align-top font-medium tabular-nums text-texto">{reais(c.sobra)}</td></tr>
              </tbody>
            </table>
          )}
          {[...(c.impedimento ? [c.impedimento] : []), ...(c.condicao ? [c.condicao] : []), ...c.avisos].map((a) => <p key={a} className="mt-2 flex gap-2 text-xs text-texto-suave"><Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-alerta" /> {a}</p>)}
        </div>
      )}
    </li>
  );
}

/** Simulador do Comercial: os números do cliente à esquerda, a comparação ao vivo à direita. */
export function SimuladorApp({
  tabelas, rodape, salva, cliente: clienteInicial, proposta, pacote, recentes, permissoes, meuNome, hoje,
}: {
  tabelas: TabelaFerramenta[];
  rodape: string;
  salva: Simulacao | null;
  cliente: ClienteComercial | null;
  proposta: PropostaLigada | null;
  pacote: PacoteCnae | null;
  recentes: SimulacaoSalva[];
  permissoes: PermissoesComercial;
  meuNome: string;
  hoje: string;
}) {
  const { avisar } = useAvisos();
  const anoHoje = Number(hoje.slice(0, 4));
  // No último trimestre a decisão já é para o ano seguinte (a opção pelo Simples é em janeiro).
  const anoPadrao = Math.min(ANO_LIMITE, Number(hoje.slice(5, 7)) >= 10 ? anoHoje + 1 : anoHoje);
  const anos = useMemo(() => {
    const lista = [];
    for (let a = Math.min(anoHoje, ANO_LIMITE); a <= ANO_LIMITE; a++) lista.push(a);
    const usado = Number(salva?.ano);
    return usado && !lista.includes(usado) ? [usado, ...lista] : lista;
  }, [anoHoje, salva]);

  const inicial = useMemo((): EntradaSimulador => {
    const gravada = salva?.entrada as Partial<EntradaSimulador> | undefined;
    const minimo = (ano: number) => tabelasDoAno(tabelas, ano).tabelas?.salarioMinimo ?? 0;
    if (gravada?.atividade) return { ...ENTRADA_PADRAO, prolabore: minimo(salva!.ano), ...gravada, ano: gravada.ano ?? salva!.ano } as EntradaSimulador;
    const anexos = [...new Set((pacote?.itens ?? []).filter((i) => i.principal || pacote!.itens.length === 1).flatMap((i) => i.anexos ?? []))];
    const doPacote = pacote ? anexoDosCnaes(anexos.length ? anexos : pacote.itens[0]?.anexos) : 'auto';
    const atividade: AtividadeSimulador = pacote
      ? pacote.area === 'Saúde' ? 'saude' : pacote.area === 'Veterinária' ? 'profissao' : doPacote === 'I' ? 'comercio' : doPacote === 'II' ? 'industria' : doPacote === 'IV' ? 'anexo_iv' : doPacote === 'III' ? 'servicos' : 'servicos_fator_r'
      : atividadeDoSegmento(clienteInicial?.segmento) ?? 'saude';
    const a = atividadeDe(atividade);
    const regime = regimeDaTributacao(clienteInicial?.tributacao);
    return {
      ...ENTRADA_PADRAO, ano: anoPadrao, atividade, anexo: pacote && doPacote !== 'auto' && doPacote !== a.anexo ? doPacote : 'auto',
      reducao: tabelasDoAno(tabelas, ANO_CBS).tabelas?.reforma?.reducoes[a.reducao] ?? 0,
      prolabore: minimo(anoPadrao), faturamento: proposta?.faturamento ?? 0, situacaoAtual: regime ?? '', iss: a.imposto === 'iss' ? ENTRADA_PADRAO.iss : 0,
    };
  }, [tabelas, salva, pacote, clienteInicial, proposta, anoPadrao]);

  const [e, setE] = useState(inicial);
  const [id, setId] = useState<string | null>(salva?.id ?? null);
  const [cliente, setCliente] = useState<ClienteComercial>(clienteInicial ?? CLIENTE_VAZIO);
  const [titulo, setTitulo] = useState(salva?.titulo ?? '');
  const [observacoes, setObservacoes] = useState(salva?.observacoes ?? '');
  const [alterado, setAlterado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [mais, setMais] = useState(Boolean(salva));
  const [lista, setLista] = useState(false);
  const [salvas, setSalvas] = useState(recentes);
  const [excluir, setExcluir] = useState(false);
  const [contabil, setContabil] = useState<FaturamentoContabil | null>(null);

  const base = useMemo(() => tabelasDoAno(tabelas, e.ano), [tabelas, e.ano]);
  const t = base.tabelas;
  const r = useMemo(() => (t ? simular(e, t) : null), [e, t]);
  const adiado = useDeferredValue(e);
  const curva = useMemo(() => (t && adiado.faturamento > 0 ? curvaDeCarga(adiado, t, faixaDaCurva(adiado.faturamento)) : []), [adiado, t]);
  const viradas = useMemo(() => pontosDeVirada(curva), [curva]);
  const premissas = useMemo(() => premissasDaSimulacao(e, base.defasadas), [e, base.defasadas]);
  const a = atividadeDe(e.atividade);
  const anexo = anexoDe(e);
  const novaRegra = e.ano >= ANO_CBS;

  const mudar = (patch: Partial<EntradaSimulador>) => { setE((x) => ({ ...x, ...patch })); setAlterado(true); };

  function mudarAtividade(v: AtividadeSimulador) {
    const nova = atividadeDe(v);
    mudar({
      atividade: v, anexo: 'auto', reducao: t?.reforma?.reducoes[nova.reducao] ?? tabelasDoAno(tabelas, ANO_CBS).tabelas?.reforma?.reducoes[nova.reducao] ?? 0,
      ...(nova.imposto === 'iss' ? { icms: 0, iss: e.iss || ENTRADA_PADRAO.iss } : { iss: 0 }),
    });
  }
  function mudarAno(v: string) {
    const ano = Number(v);
    const antes = t?.salarioMinimo;
    const depois = tabelasDoAno(tabelas, ano).tabelas?.salarioMinimo;
    // Quem estava no salário mínimo continua no do ano escolhido.
    mudar({ ano, ...(antes && depois && e.prolabore === antes ? { prolabore: depois } : {}) });
  }
  function mudarCliente(c: ClienteComercial) {
    const outro = c.lead_id !== cliente.lead_id || c.empresa_id !== cliente.empresa_id;
    setCliente(c);
    setAlterado(true);
    if (!outro) return;
    const regime = regimeDaTributacao(c.tributacao);
    if (regime) mudar({ situacaoAtual: regime });
    const sugestao = atividadeDoSegmento(c.segmento);
    if (sugestao && e.faturamento === 0) mudarAtividade(sugestao);
  }

  // Cliente da carteira: a receita lançada no Contábil serve de base.
  useEffect(() => {
    setContabil(null);
    if (!cliente.empresa_id || !permissoes.contabil) return;
    let vivo = true;
    void criarClienteNavegador().rpc('comercial_faturamento', { p_empresa: cliente.empresa_id, p_ano: anoHoje }).then(({ data }) => { if (vivo) setContabil(data as FaturamentoContabil | null); });
    return () => { vivo = false; };
  }, [cliente.empresa_id, permissoes.contabil, anoHoje]);

  useEffect(() => {
    if (!alterado || !permissoes.editar) return;
    const sair = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener('beforeunload', sair);
    return () => window.removeEventListener('beforeunload', sair);
  }, [alterado, permissoes.editar]);

  const tituloFinal = (titulo.trim() || [cliente.nome.trim() || a.rotulo, reaisCurto(Math.round(e.faturamento)) + '/mês'].join(' · ')).slice(0, 160);

  async function salvar(como: 'atual' | 'nova' = 'atual'): Promise<string | null> {
    if (!r?.melhor) { avisar('alerta', 'Informe o faturamento antes de salvar.'); return null; }
    setSalvando(true);
    const s = criarClienteNavegador();
    const linha = {
      titulo: tituloFinal, cliente_nome: cliente.nome.trim().slice(0, 160) || null, lead_id: cliente.lead_id, empresa_id: cliente.empresa_id, ano: e.ano, entrada: e, resultado: resumoParaSalvar(r), observacoes: observacoes.trim(),
    };
    const alvo = como === 'atual' ? id : null;
    const { data, error } = alvo
      ? await s.from('comercial_simulacoes').update(linha).eq('id', alvo).select('id, titulo, cliente_nome, ano, lead_id, empresa_id, resultado, updated_at, criado_por_nome').maybeSingle()
      : await s.from('comercial_simulacoes').insert(linha).select('id, titulo, cliente_nome, ano, lead_id, empresa_id, resultado, updated_at, criado_por_nome').single();
    if (error || !data) { setSalvando(false); avisar('erro', `Não foi possível salvar: ${mensagemErro(error, 'a simulação não existe mais.')}`); return null; }
    const nova = data as SimulacaoSalva;
    setId(nova.id);
    setTitulo(nova.titulo);
    setAlterado(false);
    setSalvas((l) => [nova, ...l.filter((x) => x.id !== nova.id)]);
    let texto = 'Simulação salva.';
    if (proposta?.aberta) {
      const ligada = await s.from('comercial_propostas').update({ simulacao_id: nova.id }).eq('id', proposta.id).select('id');
      texto = ligada.error || !ligada.data?.length ? 'Simulação salva, mas não entrou na proposta. Anexe pela edição da proposta.' : `Simulação salva e anexada à proposta ${proposta.codigo}.`;
    }
    setSalvando(false);
    avisar('sucesso', texto);
    window.history.replaceState(null, '', `/comercial/simulador?simulacao=${nova.id}${proposta ? `&proposta=${proposta.id}` : ''}`);
    return nova.id;
  }

  async function gerarProposta() {
    const usar = alterado || !id ? await salvar() : id;
    if (usar) window.location.assign(`/comercial/propostas/nova?simulacao=${usar}`);
  }

  function imprimir() {
    if (!r?.melhor) return;
    const html = htmlSimulacao({ titulo: tituloFinal, cliente: cliente.nome.trim() || null, e, r, premissas, fontes: base.fontes, observacoes, responsavel: meuNome, rodape });
    if (!abrirParaImprimir(nomeDeArquivo(`Simulação ${e.ano} - ${cliente.nome.trim() || a.rotulo}`), html)) avisar('alerta', 'O navegador bloqueou a aba da impressão. Libere pop-ups para o portal.');
  }

  async function mandarParaLixeira() {
    if (!id) return;
    const { error } = await criarClienteNavegador().from('comercial_simulacoes').update({ excluida_em: new Date().toISOString() }).eq('id', id);
    setExcluir(false);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', 'Simulação excluída.');
    setAlterado(false);
    window.location.assign('/comercial/simulador');
  }

  const ordenados = r ? [...r.cenarios].sort((x, y) => Number(!!x.impedimento) - Number(!!y.impedimento) || x.mensal - y.mensal) : [];
  const topo = Math.max(1, ...ordenados.filter((c) => !c.impedimento).map((c) => c.mensal));
  const mediaContabil = contabil?.meses_com_valor && contabil.acumulado12 ? contabil.acumulado12 / contabil.meses_com_valor : null;
  const seriesDaCurva = SERIES.filter((s) => curva.some((p) => p.valores[s.chave] !== undefined));
  const faixas = curva.length ? [curva[0].melhor, ...viradas.map((v) => v.para)] : [];

  return (
    <>
      <CabecalhoPagina
        titulo="Simulador tributário"
        descricao={proposta ? <>Para a proposta <Link href={`/comercial/propostas/${proposta.id}`} className="font-medium text-marca-700 hover:underline">{proposta.codigo}</Link>. Ao salvar, o resultado entra nela.</> : 'Quanto o cliente paga como pessoa física, MEI, Simples, Presumido e Lucro Real.'}
        acoes={
          <>
            <Botao variante="secundario" onClick={() => setLista(true)}><FolderOpen className="h-4 w-4" /> Salvas{salvas.length ? ` (${salvas.length})` : ''}</Botao>
            <Botao variante="secundario" onClick={imprimir} disabled={!r?.melhor}><FileDown className="h-4 w-4" /> PDF</Botao>
            {permissoes.editar && <Botao variante={alterado || !id ? 'primario' : 'secundario'} onClick={() => void salvar()} carregando={salvando} disabled={!r?.melhor || (!alterado && Boolean(id))}><Save className="h-4 w-4" /> {id && !alterado ? 'Salva' : 'Salvar'}</Botao>}
            <MenuMais itens={[
              ...(r?.melhor ? [{ rotulo: 'Copiar resumo para o cliente', icone: Copy, aoClicar: () => void copiarTexto(textoDaSimulacao(e, r)).then((ok) => avisar(ok ? 'sucesso' : 'erro', ok ? 'Resumo copiado. Cole na conversa com o cliente.' : 'O navegador não deixou copiar.')) }] : []),
              ...(permissoes.editar && id ? [{ rotulo: 'Salvar como outra', icone: FilePlus2, aoClicar: () => void salvar('nova') }] : []),
              { rotulo: 'Começar outra', icone: RotateCcw, aoClicar: () => window.location.assign('/comercial/simulador') },
              ...(permissoes.ferramentas ? [{ rotulo: 'Tabelas de tributos', icone: Landmark, href: '/ferramentas/tabelas' }] : []),
              ...(permissoes.excluir && id ? [{ rotulo: 'Excluir simulação', icone: Trash2, aoClicar: () => setExcluir(true), perigoso: true, separar: true }] : []),
            ]} />
          </>
        }
      />
      <div className="p-5 sm:p-7">
        {!t && (
          <AvisoCaixa tom="alerta" className="mb-5" acoes={permissoes.admin ? <LinkBotao tamanho="sm" variante="secundario" href="/ferramentas/tabelas">Abrir tabelas</LinkBotao> : undefined}>
            Falta cadastrar para {e.ano}: {base.faltando.join(', ')}. {permissoes.admin ? 'Cadastre em Ferramentas → Tabelas.' : 'Peça a um administrador.'}
          </AvisoCaixa>
        )}
        <div className="grid items-start gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
          {/* ------------------------------- Entrada ------------------------------- */}
          <div className="min-w-0 space-y-4">
            <Cartao className="p-4">
              <TituloBloco icone={<Building2 className="h-4 w-4" />}>Cliente</TituloBloco>
              <div className="space-y-3">
                <SeletorCliente rotulo="Para quem é (opcional)" cliente={cliente} aoMudar={mudarCliente} permissoes={permissoes} />
                {pacote && <p className="flex items-center gap-1.5 text-xs text-texto-suave"><Hash className="h-3.5 w-3.5 text-marca-600" /> Atividade e anexo do pacote “{pacote.titulo}”.</p>}
                <Segmentos rotulo="Regras de" opcoes={anos.map((x) => ({ valor: String(x), rotulo: String(x) }))} valor={String(e.ano)} aoMudar={mudarAno} />
                {novaRegra && t?.reforma && <p className="text-xs text-texto-suave">CBS de {porcento(t.reforma.cbs)} e IBS de {porcento(t.reforma.ibs)} no lugar de PIS e Cofins.</p>}
              </div>
            </Cartao>

            <Cartao className="p-4">
              <TituloBloco icone={<Receipt className="h-4 w-4" />}>Atividade e receita</TituloBloco>
              <div className="space-y-3">
                <div>
                  <Selecao rotulo="Atividade" value={e.atividade} onChange={(ev) => mudarAtividade(ev.target.value as AtividadeSimulador)}>{ATIVIDADES.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}</Selecao>
                  <p className="mt-1.5 text-xs text-texto-fraco">{a.exemplo}. {anexo === 'fator_r' ? 'Anexo III ou V, conforme o Fator R.' : `Anexo ${anexo} do Simples.`}</p>
                </div>
                <CampoMoeda rotulo="Faturamento por mês *" valor={e.faturamento || null} autoFocus={!salva && !e.faturamento} placeholder="0,00" aoMudar={(v) => mudar({ faturamento: Math.max(0, v ?? 0) })} dica="O que o cliente cobra, com os tributos dentro." />
                {contabil?.permitido && contabil.encontrada && mediaContabil !== null && (
                  <AvisoCaixa tom="info" acoes={<Botao tamanho="sm" variante="secundario" onClick={() => mudar({ faturamento: Math.round(mediaContabil * 100) / 100, rbt12: contabil.meses_com_valor === 12 ? contabil.acumulado12 ?? null : null })}>Usar</Botao>}>
                    <b className="font-semibold">Contábil:</b> média de {reais(mediaContabil)} por mês em {contabil.meses_com_valor} {contabil.meses_com_valor === 1 ? 'mês lançado' : 'meses lançados'} até {contabil.ultimo?.split('-').reverse().join('/')}.
                  </AvisoCaixa>
                )}
                {contabil?.permitido && contabil.encontrada && !contabil.meses_com_valor && <p className="text-xs text-texto-fraco">Esta empresa não tem receita lançada no Contábil.</p>}
                <CampoMoeda rotulo="Receita dos últimos 12 meses" valor={e.rbt12} placeholder={e.faturamento ? reais(e.faturamento * 12).replace('R$', '').trim() : '0,00'} aoMudar={(v) => mudar({ rbt12: v && v > 0 ? v : null })} dica="Em branco, usa o faturamento × 12." />
                {a.imposto === 'iss'
                  ? <CampoPercentual rotulo="ISS do município" valor={e.iss} aoMudar={(v) => mudar({ iss: Math.min(5, Math.max(0, v ?? 0)) })} dica="De 2% a 5%, conforme o município e o serviço." />
                  : <CampoPercentual rotulo="ICMS efetivo sobre a receita" valor={e.icms} aoMudar={(v) => mudar({ icms: Math.min(100, Math.max(0, v ?? 0)) })} dica="O que sobra a pagar depois dos créditos. Só para Presumido e Real." />}
                <Selecao rotulo="Situação de hoje" value={e.situacaoAtual} onChange={(ev) => mudar({ situacaoAtual: ev.target.value as SituacaoAtual })}>{SITUACOES.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}</Selecao>
                {!e.situacaoAtual && foraDoSimples(cliente.tributacao) && <p className="-mt-1.5 text-xs text-alerta">No cadastro está “Não optante”. Escolha Presumido ou Real para ver a economia.</p>}
              </div>
            </Cartao>

            <Cartao className="p-4">
              <TituloBloco icone={<UsersRound className="h-4 w-4" />}>Sócios, folha e despesas</TituloBloco>
              <div className="grid grid-cols-2 gap-3">
                <CampoInteiro rotulo="Sócios" valor={e.socios} aoMudar={(v) => mudar({ socios: Math.min(50, v ?? 0) })} />
                <CampoMoeda rotulo="Pró-labore (cada)" valor={e.prolabore} aoMudar={(v) => mudar({ prolabore: Math.max(0, v ?? 0) })} />
                {r?.fatorR !== null && r?.fatorR !== undefined && t && (
                  <div className={cn('col-span-2 rounded-lg px-3 py-2 text-xs', r.fatorR >= t.simples.fator_r ? 'bg-sucesso-suave/60' : 'bg-alerta-suave/60')}>
                    <div className="flex items-center justify-between gap-2 text-texto"><span className="font-semibold">Fator R: {porcento(r.fatorR)}</span><span className="text-texto-suave">mínimo de {porcento(t.simples.fator_r, 0)} para o Anexo III</span></div>
                    <div className="relative mt-1.5 h-1.5 rounded-full bg-white"><span className={cn('absolute inset-y-0 left-0 rounded-full', r.fatorR >= t.simples.fator_r ? 'bg-sucesso' : 'bg-alerta')} style={{ width: `${Math.min(100, (r.fatorR / (t.simples.fator_r * 2)) * 100)}%` }} /><span className="absolute inset-y-[-2px] left-1/2 w-0.5 bg-texto" /></div>
                    {r.fatorR < t.simples.fator_r && r.prolaboreFatorR !== null && e.socios > 0 && (
                      <button type="button" onClick={() => mudar({ prolabore: Math.ceil(Math.max(t.salarioMinimo, r.prolaboreFatorR! / e.socios) * 100) / 100 })} className="mt-2 font-semibold text-marca-700 hover:underline">Usar pró-labore de {reais(Math.max(t.salarioMinimo, r.prolaboreFatorR / e.socios))}{e.socios > 1 ? ' por sócio' : ''} para chegar ao Anexo III</button>
                    )}
                  </div>
                )}
                <div className="col-span-2"><CampoMoeda rotulo="Salários por mês (CLT)" valor={e.folha || null} placeholder="0,00" aoMudar={(v) => mudar({ folha: Math.max(0, v ?? 0) })} dica="Sem encargos: o simulador calcula." /></div>
                <div className="col-span-2"><CampoMoeda rotulo="Outras despesas por mês" valor={e.custos || null} placeholder="0,00" aoMudar={(v) => mudar({ custos: Math.max(0, v ?? 0) })} dica="Aluguel, material, energia, sistemas. Contam no Lucro Real e no livro-caixa." /></div>
                <div className="col-span-2">
                  <CampoMoeda rotulo={novaRegra ? 'Dessas, com crédito de CBS e IBS' : 'Dessas, com crédito de PIS e Cofins'} valor={e.compras || null} placeholder="0,00" aoMudar={(v) => mudar({ compras: Math.max(0, v ?? 0) })} dica={novaRegra ? 'Compras e serviços tributados, com documento fiscal da empresa.' : e.atividade === 'saude' ? 'Serviço de saúde fica no cumulativo: não há crédito em 2026.' : 'Insumos, energia e aluguel pago a empresa. Só no Lucro Real.'} />
                </div>
              </div>
              <button type="button" onClick={() => setMais((v) => !v)} aria-expanded={mais} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-marca-700 hover:underline"><ListTree className="h-4 w-4" /> {mais ? 'Ocultar ajustes finos' : 'Ajustes finos'} <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', mais && 'rotate-180')} /></button>
              {mais && (
                <div className="mt-3 grid grid-cols-2 gap-3 border-t border-borda pt-3">
                  <div className="col-span-2">
                    <Selecao rotulo="Anexo do Simples" value={e.anexo} onChange={(ev) => mudar({ anexo: ev.target.value as AnexoEntrada })}>
                      <option value="auto">Pela atividade ({a.anexo === 'fator_r' ? 'III ou V' : a.anexo})</option><option value="fator_r">III ou V, pelo Fator R</option>
                      {['I', 'II', 'III', 'IV', 'V'].map((x) => <option key={x} value={x}>Sempre Anexo {x}</option>)}
                    </Selecao>
                  </div>
                  {novaRegra && t?.reforma && (
                    <div className="col-span-2"><Segmentos rotulo="Redução da CBS e do IBS" tamanho="sm" opcoes={[...new Set(Object.values(t.reforma.reducoes))].sort((x, y) => x - y).map((v) => ({ valor: String(v), rotulo: v === 0 ? 'Sem redução' : `${v}%`, dica: v === 60 ? 'Serviços de saúde do Anexo III da LC 214/2025' : v === 30 ? 'Profissões regulamentadas (art. 127), com os requisitos da lei' : undefined }))} valor={String(e.reducao)} aoMudar={(v) => mudar({ reducao: Number(v) })} /></div>
                  )}
                  <CampoPercentual rotulo="RAT" valor={e.rat} aoMudar={(v) => mudar({ rat: Math.min(6, Math.max(0, v ?? 0)) })} dica="1%, 2% ou 3% × FAP" />
                  <CampoPercentual rotulo="Terceiros" valor={e.terceiros} aoMudar={(v) => mudar({ terceiros: Math.min(10, Math.max(0, v ?? 0)) })} dica="Pelo código FPAS" />
                  <CampoInteiro rotulo="Dependentes no IR" valor={e.dependentes} aoMudar={(v) => mudar({ dependentes: Math.min(20, v ?? 0) })} />
                  <CampoMoeda rotulo="ISS fixo do autônomo" valor={e.issPf || null} placeholder="0,00" aoMudar={(v) => mudar({ issPf: Math.max(0, v ?? 0) })} dica="Por ano" />
                  <div className="col-span-2"><Interruptor rotulo="Comparar com pessoa física" ligado={e.compararPf} aoMudar={(v) => mudar({ compararPf: v })} /></div>
                  {e.compararPf && <div className="col-span-2"><Segmentos rotulo="INSS do autônomo" tamanho="sm" opcoes={[{ valor: '20', rotulo: '20% · atende pessoas' }, { valor: '11', rotulo: '11% · atende empresas' }]} valor={String(e.inssPf)} aoMudar={(v) => mudar({ inssPf: Number(v) })} /></div>}
                </div>
              )}
            </Cartao>

            <Cartao className="p-4">
              <div className="space-y-3">
                <Campo rotulo="Nome da simulação" value={titulo} maxLength={160} placeholder={tituloFinal} onChange={(ev) => { setTitulo(ev.target.value); setAlterado(true); }} />
                <AreaTexto rotulo="Observações (saem no PDF)" rows={3} maxLength={4000} value={observacoes} onChange={(ev) => { setObservacoes(ev.target.value); setAlterado(true); }} />
              </div>
            </Cartao>
          </div>

          {/* ------------------------------ Resultado ------------------------------ */}
          <div className="min-w-0 space-y-4">
            {!r?.melhor ? (
              <Cartao className="p-8">
                <EstadoVazio icone={<Calculator className="h-6 w-6" />} titulo="Informe o faturamento" descricao="A comparação aparece aqui e se atualiza a cada campo." />
                {salvas.length > 0 && (
                  <div className="mx-auto mt-4 max-w-xl">
                    <p className="mb-1 text-xs font-medium text-texto-suave">Últimas simulações</p>
                    <ul className="divide-y divide-borda rounded-lg border border-borda">
                      {salvas.slice(0, 6).map((x) => <LinhaSalva key={x.id} s={x} />)}
                    </ul>
                  </div>
                )}
              </Cartao>
            ) : (
              <>
                <Cartao className="overflow-hidden">
                  <div className="grid sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
                    <div className="bg-marca-50 p-5">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-marca-800"><Sparkles className="h-3.5 w-3.5" /> Menor carga em {e.ano}</p>
                      <p className="mt-1 text-2xl font-semibold tracking-tight text-texto">{r.melhor.nome}</p>
                      <p className="mt-0.5 text-sm text-texto-suave">{r.melhor.subtitulo}</p>
                    </div>
                    <div className="border-t border-borda p-5 sm:border-l sm:border-t-0">
                      <p className="text-xs text-texto-suave">Custo por mês</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-texto">{reais(r.melhor.mensal)}</p>
                      <p className="mt-0.5 text-sm text-texto-suave">{porcento(r.melhor.percentual)} do faturamento</p>
                    </div>
                    <div className="border-t border-borda p-5 sm:border-l sm:border-t-0">
                      {r.atual && !r.atual.impedimento && r.economiaAnual > 0 ? (
                        <>
                          <p className="flex items-center gap-1.5 text-xs text-texto-suave"><TrendingDown className="h-3.5 w-3.5 text-sucesso" /> Economia por ano</p>
                          <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-sucesso">{reais(r.economiaAnual)}</p>
                          <p className="mt-0.5 text-sm text-texto-suave">em relação a {r.atual.nome}</p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs text-texto-suave">Sobra para os sócios</p>
                          <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-texto">{reais(r.melhor.sobra)}</p>
                          <p className="mt-0.5 text-sm text-texto-suave">{r.atual && r.atual.id === r.melhor.id ? 'O cliente já está no regime mais barato' : 'por mês, depois de tudo'}</p>
                        </>
                      )}
                    </div>
                  </div>
                  {permissoes.editar && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-borda bg-superficie px-5 py-3">
                      {proposta ? <Botao onClick={async () => { if (alterado || !id) { if (!(await salvar())) return; } window.location.assign(`/comercial/propostas/${proposta.id}`); }} carregando={salvando}><FileSignature className="h-4 w-4" /> Usar na proposta {proposta.codigo}</Botao>
                        : <Botao onClick={() => void gerarProposta()} carregando={salvando}><FileSignature className="h-4 w-4" /> Gerar proposta com este regime</Botao>}
                      <span className="text-xs text-texto-suave">{proposta ? 'O quadro comparativo sai junto com os valores.' : 'Leva o cliente, o regime e o faturamento.'}</span>
                    </div>
                  )}
                </Cartao>

                {r.oportunidade && (
                  <AvisoCaixa tom="dica">
                    <b className="font-semibold">{r.oportunidade.nome}</b> custaria {reais(r.oportunidade.mensal)} por mês, {reais(r.melhor.mensal - r.oportunidade.mensal)} a menos. {r.oportunidade.condicao}
                  </AvisoCaixa>
                )}
                {r.avisos.map((x) => <AvisoCaixa key={x} tom="alerta">{x}</AvisoCaixa>)}

                <section aria-label="Comparação dos regimes">
                  <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
                    <h2 className="text-sm font-semibold text-texto">Comparação por mês</h2>
                    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-texto-suave">{GRUPOS.map((g) => <li key={g.chave} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ backgroundColor: g.cor }} /> {g.rotulo}</li>)}</ul>
                  </div>
                  <ul className="space-y-2">
                    {ordenados.map((c) => <CartaoCenario key={c.id} c={c} topo={topo} melhor={c.id === r.melhor?.id} atual={c.id === r.atual?.id} aberto={aberto === c.id} aoAbrir={() => setAberto((x) => (x === c.id ? null : c.id))} diferenca={c.mensal - r.melhor!.mensal} />)}
                  </ul>
                </section>

                {curva.length > 1 && (
                  <Cartao className="p-4 sm:p-5">
                    <TituloBloco descricao="Percentual do faturamento que vai para tributos, encargos e INSS/IR dos sócios, mantendo a proporção de folha e despesas.">Carga por faixa de faturamento</TituloBloco>
                    <LinhasRegime series={seriesDaCurva} pontos={curva.map((p) => ({ x: p.faturamento, valores: p.valores }))} marcador={adiado.faturamento} tetoY={60} />
                    <p className="mt-3 text-sm text-texto-suave">
                      {viradas.length === 0 && faixas[0] ? <>Até {reaisCurto(curva[curva.length - 1].faturamento)} por mês, <b className="text-texto">{NOME_SERIE[faixas[0]]}</b> é sempre a opção mais barata.</>
                        : viradas.map((v, i) => <span key={i}>{i > 0 && ' '}A partir de <b className="tabular-nums text-texto">{reaisCurto(v.faturamento)}</b>, passa a compensar <b className="text-texto">{NOME_SERIE[v.para]}</b> no lugar de {NOME_SERIE[v.de]}.</span>)}
                    </p>
                  </Cartao>
                )}

                <Cartao className="p-4 sm:p-5">
                  <TituloBloco>O que esta conta assume</TituloBloco>
                  <ul className="list-disc space-y-1.5 pl-4 text-sm text-texto-suave marker:text-borda-forte">{premissas.map((p) => <li key={p}>{p}</li>)}</ul>
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium text-marca-700">Tabelas usadas e fontes</summary>
                    <ul className="mt-2 space-y-1 text-texto-suave">
                      {base.fontes.map((f) => (
                        <li key={f.titulo}>{f.titulo}, desde {dataCurta(f.vigencia)}. {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-marca-700 hover:underline">{f.fonte || 'Fonte'} <ArrowUpRight className="h-3 w-3" /></a> : f.fonte}</li>
                      ))}
                    </ul>
                  </details>
                </Cartao>
              </>
            )}
          </div>
        </div>
      </div>

      {lista && <Salvas lista={salvas} atual={id} aoFechar={() => setLista(false)} />}
      <ModalConfirmacao aberto={excluir} aoFechar={() => setExcluir(false)} aoConfirmar={() => void mandarParaLixeira()} titulo="Excluir simulação" mensagem="Ela sai da lista e das fichas do cliente. Propostas que já usam esta simulação continuam como foram enviadas." rotuloConfirmar="Excluir" />
    </>
  );
}

function LinhaSalva({ s, atual }: { s: SimulacaoSalva; atual?: boolean }) {
  const res = s.resultado as { melhor?: string | null; mensal?: number | null; percentual?: number | null };
  return (
    <li>
      <a href={`/comercial/simulador?simulacao=${s.id}`} className={cn('flex items-center gap-3 px-3 py-2 hover:bg-superficie', atual && 'bg-marca-50')}>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-texto">{s.titulo}</span><span className="block truncate text-xs text-texto-suave">{[s.cliente_nome && s.cliente_nome !== s.titulo ? s.cliente_nome : null, `regras de ${s.ano}`, s.criado_por_nome, dataCurta(s.updated_at)].filter(Boolean).join(' · ')}</span></span>
        {res.melhor && <span className="shrink-0 text-right text-xs"><span className="block font-medium text-texto">{res.melhor}</span>{typeof res.percentual === 'number' && <span className="tabular-nums text-texto-suave">{porcento(res.percentual)}</span>}</span>}
      </a>
    </li>
  );
}

function Salvas({ lista, atual, aoFechar }: { lista: SimulacaoSalva[]; atual: string | null; aoFechar: () => void }) {
  const [busca, setBusca] = useState('');
  const termo = chaveTexto(busca);
  const visiveis = lista.filter((s) => !termo || chaveTexto(`${s.titulo} ${s.cliente_nome ?? ''} ${s.criado_por_nome ?? ''}`).includes(termo));
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Simulações salvas" descricao="As mais recentes primeiro.">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Cliente ou nome da simulação" aria-label="Procurar simulação" autoFocus className="h-10 w-full rounded-lg border border-borda-forte bg-white pl-9.5 pr-3 text-sm placeholder:text-texto-fraco focus:border-marca-500" />
      </div>
      {visiveis.length === 0 ? <p className="py-8 text-center text-sm text-texto-suave">{lista.length ? 'Nada encontrado.' : 'Nenhuma simulação salva ainda.'}</p>
        : <ul className="divide-y divide-borda rounded-lg border border-borda">{visiveis.map((s) => <LinhaSalva key={s.id} s={s} atual={s.id === atual} />)}</ul>}
    </Modal>
  );
}
