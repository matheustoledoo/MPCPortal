'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight, Building2, ChevronDown, Copy, FileDown, FileSignature, FileSpreadsheet, FileUp, Lightbulb, PenLine, Percent, Scale, SlidersHorizontal, Trash2, WandSparkles,
} from 'lucide-react';

import { GradePlanejamento } from '@/app/(portal)/comercial/planejamento/GradePlanejamento';
import { AvisoCaixa, CampoMoeda, CampoPercentual, Interruptor, LinhaResumo, MenuMais, Segmentos, TituloBloco } from '@/components/comercial/Pecas';
import { SeletorCliente } from '@/components/comercial/SeletorCliente';
import { AvisoGravacao, EstadoSalvo, useGravacao } from '@/components/comercial/useGravacao';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { AreaTexto, Botao, Campo, Cartao, Modal, ModalConfirmacao, Selecao, Selo, cn, useAvisos } from '@/components/ui';
import { MESES, centavos, hojeIso, mensagemErro, pontos, porcento, reais, reaisCurto } from '@/lib/comercial/comum';
import type { ClienteComercial } from '@/lib/comercial/dados';
import { htmlPlanejamento } from '@/lib/comercial/impressao';
import {
  PREMISSAS_PADRAO, aplicarAjustes, arrumarLinhas, calcularPlanejamento, lerPlanilha, linhasIniciais, mesclarImportacao, notasDoPlanejamento, paraPlanilha, rascunhoParecerPlanejamento, resumoParaSalvar, semAjuste,
  type AjustesPlanejamento, type PremissasPlanejamento, type RegimePlanejado,
} from '@/lib/comercial/planejamento';
import { ANO_CBS, ANO_LIMITE, ATIVIDADES, atividadeDe, tabelasDoAno, type AnexoEntrada, type AtividadeSimulador } from '@/lib/comercial/simulador';
import { abrirParaImprimir, nomeDeArquivo } from '@/lib/impressao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { TabelaFerramenta } from '@/types/banco';
import type { FaturamentoContabil, LinhaPlanejamento, PermissoesComercial, Planejamento } from '@/types/comercial';

const SEM_AJUSTE: AjustesPlanejamento = { receita: 0, custos: 0, folha: 0 };

function LinhaRegime({ r, topo, melhor, atual, dif, aberto, aoAbrir }: { r: RegimePlanejado; topo: number; melhor: boolean; atual: boolean; dif: number; aberto: boolean; aoAbrir: () => void }) {
  return (
    <li className={cn('rounded-xl border bg-white', melhor ? 'border-marca-400 ring-1 ring-marca-200' : 'border-borda', r.impedimento && 'opacity-60')}>
      <button type="button" onClick={aoAbrir} aria-expanded={aberto} className="w-full px-4 py-3 text-left">
        <span className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <span className="min-w-0 flex-1 basis-48">
            <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-texto">{r.nome}{melhor && <Selo tom="marca">menor carga</Selo>}{atual && <Selo tom="info">situação de hoje</Selo>}{r.impedimento && <Selo tom="neutro">não se aplica</Selo>}</span>
            <span className="block text-xs text-texto-suave">{r.impedimento ?? r.subtitulo}</span>
          </span>
          {!r.impedimento && <span className="shrink-0 sm:text-right"><span className="block text-lg font-semibold tabular-nums leading-tight text-texto">{reais(r.total)}<span className="text-xs font-normal text-texto-fraco"> /ano</span></span><span className="block text-xs tabular-nums text-texto-suave">{porcento(r.percentual)} da receita{dif > 0.5 ? ` · + ${reaisCurto(Math.round(dif))}` : ''}</span></span>}
          <ChevronDown className={cn('mt-1 h-4 w-4 shrink-0 text-texto-fraco transition-transform', aberto && 'rotate-180')} aria-hidden />
        </span>
        {!r.impedimento && <span className="mt-2.5 block h-2 overflow-hidden rounded-r-[4px] bg-superficie" aria-hidden><span className={cn('block h-full rounded-r-[4px]', melhor ? 'bg-marca-600' : 'bg-slate-400')} style={{ width: `${Math.max(1, (r.total / topo) * 100)}%` }} /></span>}
      </button>
      {aberto && !r.impedimento && (
        <div className="border-t border-borda px-4 py-3">
          {r.linhas.map((l) => <LinhaResumo key={l.rotulo} rotulo={l.rotulo} valor={reais(l.valor)} detalhe={l.detalhe} />)}
          <div className="mt-1 border-t border-borda pt-1"><LinhaResumo rotulo="Lucro do ano depois de tudo" valor={reais(r.lucroLiquido)} forte /></div>
        </div>
      )}
    </li>
  );
}

/** Traz a receita lançada no Contábil para a linha de faturamento. */
function PuxarContabil({ empresa, ano, aoFechar, aoUsar }: { empresa: string; ano: number; aoFechar: () => void; aoUsar: (valores: number[], origem: string) => void }) {
  const anoHoje = Number(hojeIso().slice(0, 4));
  const [base, setBase] = useState(Math.min(ano, anoHoje));
  const [dados, setDados] = useState<FaturamentoContabil | null>(null);
  const [cresce, setCresce] = useState<number | null>(0);
  const [completar, setCompletar] = useState(true);

  useEffect(() => {
    let vivo = true;
    setDados(null);
    void criarClienteNavegador().rpc('comercial_faturamento', { p_empresa: empresa, p_ano: base }).then(({ data }) => { if (vivo) setDados((data as FaturamentoContabil | null) ?? { permitido: false }); });
    return () => { vivo = false; };
  }, [empresa, base]);

  const lancados = (dados?.meses ?? []).map((v) => (v === null || v === undefined ? null : Number(v)));
  const comValor = lancados.filter((v): v is number => v !== null);
  const media = comValor.length ? comValor.reduce((s, v) => s + v, 0) / comValor.length : 0;
  const valores = Array.from({ length: 12 }, (_, i) => centavos((lancados[i] ?? (completar ? media : 0)) * (1 + (cresce ?? 0) / 100)));

  return (
    <Modal
      aberto aoFechar={aoFechar} titulo="Receita do Contábil" descricao="Usa o faturamento já lançado na Planilha Contábil."
      rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao disabled={comValor.length === 0} onClick={() => aoUsar(valores, `Faturamento de ${base} no Contábil${cresce ? ` com ${porcento(cresce)}` : ''}`)}>Preencher faturamento</Botao></>}
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Segmentos rotulo="Ano de referência" opcoes={[...new Set([anoHoje - 1, anoHoje])].map((a) => ({ valor: String(a), rotulo: String(a) }))} valor={String(base)} aoMudar={(v) => setBase(Number(v))} />
          <CampoPercentual rotulo="Crescimento esperado" valor={cresce} aoMudar={setCresce} dica="Pode ser negativo." />
        </div>
        {dados === null ? <p className="text-sm text-texto-suave">Buscando…</p>
          : !dados.permitido ? <AvisoCaixa tom="alerta">Você não vê o faturamento desta empresa no Contábil.</AvisoCaixa>
            : dados.encontrada === false ? <AvisoCaixa tom="alerta">Esta empresa não está ligada à Planilha Contábil.</AvisoCaixa>
              : comValor.length === 0 ? <AvisoCaixa tom="alerta">Nenhum mês de {base} com receita lançada.</AvisoCaixa> : (
                <>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {valores.map((v, i) => <div key={i} className={cn('rounded-lg border px-2.5 py-1.5', lancados[i] === null || lancados[i] === undefined ? 'border-dashed border-borda-forte' : 'border-borda bg-superficie')}><p className="text-[11px] text-texto-fraco">{MESES[i]}{lancados[i] === null || lancados[i] === undefined ? (completar ? ' · média' : ' · vazio') : ''}</p><p className="text-sm font-medium tabular-nums text-texto">{reaisCurto(Math.round(v))}</p></div>)}
                  </div>
                  {comValor.length < 12 && <Interruptor rotulo={`Completar ${12 - comValor.length} ${12 - comValor.length === 1 ? 'mês' : 'meses'} com a média`} ligado={completar} aoMudar={setCompletar} />}
                </>
              )}
      </div>
    </Modal>
  );
}

export function PlanejamentoApp({ inicial, tabelas, rodape, regimeAtual, propostas, permissoes, meuNome }: {
  inicial: Planejamento; tabelas: TabelaFerramenta[]; rodape: string; regimeAtual: 'real' | 'presumido' | 'simples' | null; propostas: { id: string; codigo: string }[]; permissoes: PermissoesComercial; meuNome: string;
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const pode = permissoes.editar && !inicial.excluida_em;
  const g = useGravacao({ tabela: 'comercial_planejamentos', id: inicial.id, atualizadoEm: inicial.updated_at, ativo: pode });
  const [linhas, setLinhas] = useState<LinhaPlanejamento[]>(() => (inicial.linhas.length ? arrumarLinhas(inicial.linhas) : linhasIniciais()));
  const [premissas, setPremissas] = useState<PremissasPlanejamento>(() => ({ ...PREMISSAS_PADRAO, ...(inicial.premissas as Partial<PremissasPlanejamento>) }));
  const [titulo, setTitulo] = useState(inicial.titulo);
  const [parecer, setParecer] = useState(inicial.parecer);
  const [ano, setAno] = useState(inicial.ano);
  const [cliente, setCliente] = useState({ nome: inicial.cliente_nome, lead_id: inicial.lead_id, empresa_id: inicial.empresa_id });
  const [ajustes, setAjustes] = useState<AjustesPlanejamento>(SEM_AJUSTE);
  const [aberto, setAberto] = useState<string | null>(null);
  const [detalhes, setDetalhes] = useState(false);
  const [puxando, setPuxando] = useState(false);
  const [importada, setImportada] = useState<{ linhas: LinhaPlanejamento[]; lidas: number; novas: string[]; nome: string } | null>(null);
  const [trocarCliente, setTrocarCliente] = useState<ClienteComercial | null>(null);
  const [excluir, setExcluir] = useState(false);
  const [trocarTexto, setTrocarTexto] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);

  const base = useMemo(() => tabelasDoAno(tabelas, ano), [tabelas, ano]);
  const t = base.tabelas;
  const linhasCalculo = useDeferredValue(linhas);
  const simulando = !semAjuste(ajustes);
  const r = useMemo(() => (t ? calcularPlanejamento(simulando ? aplicarAjustes(linhasCalculo, ajustes) : linhasCalculo, premissas, t) : null), [t, linhasCalculo, premissas, ajustes, simulando]);
  const notas = useMemo(() => notasDoPlanejamento(premissas, ano, base.defasadas), [premissas, ano, base.defasadas]);
  const a = atividadeDe(premissas.atividade);
  const reforma = ano >= ANO_CBS;
  const cumulativo = !reforma && premissas.atividade === 'saude';
  const vazio = !linhas.some((l) => l.valores.some((v) => v !== 0));

  /* ------------------------------- Gravação ------------------------------- */
  // O resultado gravado é sempre o dos valores digitados (o "E se" é só na tela).
  const paraGravar = useRef<() => void>(() => {});
  paraGravar.current = () => { if (t) g.mudar({ linhas, premissas, ano, resultado: resumoParaSalvar(calcularPlanejamento(linhas, premissas, t)) }); else g.mudar({ linhas, premissas, ano }); };
  // Só grava o que mudou depois de abrir: abrir a tela não regrava o documento.
  const gravados = useRef({ linhas, premissas, ano });
  useEffect(() => {
    const g0 = gravados.current;
    if (g0.linhas === linhas && g0.premissas === premissas && g0.ano === ano) return;
    const espera = setTimeout(() => { gravados.current = { linhas, premissas, ano }; paraGravar.current(); }, 350);
    return () => clearTimeout(espera);
  }, [linhas, premissas, ano]);

  function escreverRascunho() {
    if (!r) return;
    const novo = rascunhoParecerPlanejamento(cliente.nome, ano, r, premissas);
    setParecer(novo);
    g.mudar({ parecer: novo });
  }
  const mudarPremissas = (p: Partial<PremissasPlanejamento>) => setPremissas((x) => ({ ...x, ...p }));
  function mudarAtividade(v: AtividadeSimulador) {
    const nova = atividadeDe(v);
    const reducoes = tabelasDoAno(tabelas, ANO_CBS).tabelas?.reforma?.reducoes;
    mudarPremissas({ atividade: v, anexo: 'auto', hospitalar: false, reducao: reducoes?.[nova.reducao] ?? 0, ...(nova.imposto === 'iss' ? { icms: 0, iss: premissas.iss || 2 } : { iss: 0 }) });
  }

  async function lerArquivo(f: File | undefined) {
    if (arquivo.current) arquivo.current.value = '';
    if (!f) return;
    if (f.size > 10_000_000) { avisar('erro', 'Arquivo grande demais (máximo de 10 MB).'); return; }
    try {
      const XLSX = await import('xlsx');
      const livro = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      let ultimo = 'A planilha está vazia.';
      for (const nome of livro.SheetNames) {
        const lido = lerPlanilha(XLSX.utils.sheet_to_json(livro.Sheets[nome], { header: 1, raw: true, defval: '' }) as unknown[][]);
        if ('erro' in lido) { ultimo = lido.erro; continue; }
        setImportada({ ...lido, nome: f.name });
        return;
      }
      avisar('erro', ultimo);
    } catch {
      avisar('erro', 'Não foi possível ler o arquivo. Envie uma planilha .xlsx.');
    }
  }

  async function exportar(emBranco = false) {
    const XLSX = await import('xlsx');
    const livro = XLSX.utils.book_new();
    const folha = XLSX.utils.aoa_to_sheet(paraPlanilha(emBranco ? linhasIniciais().filter((l) => l.chave !== 'prolabore' || linhas.some((x) => x.chave === 'prolabore')) : linhas).map((l) => (emBranco ? l.slice(0, 13).map((v) => (v === 0 ? '' : v)) : l)));
    folha['!cols'] = [{ wch: 42 }, ...Array.from({ length: 13 }, () => ({ wch: 13 }))];
    XLSX.utils.book_append_sheet(livro, folha, `Planejamento ${ano}`);
    if (!emBranco && r) {
      const resumo = XLSX.utils.aoa_to_sheet([
        ['Regime', 'Total no ano', '% da receita', 'Lucro depois de tudo', 'Observação'], ...r.regimes.map((x) => [x.nome, x.impedimento ? '' : x.total, x.impedimento ? '' : centavos(x.percentual), x.impedimento ? '' : x.lucroLiquido, x.impedimento ?? x.subtitulo]),
        [], ['Tributo', ...r.regimes.map((x) => x.nome)], ...[...new Set(r.regimes.flatMap((x) => x.linhas.map((l) => l.rotulo)))].map((n) => [n, ...r.regimes.map((x) => x.linhas.find((l) => l.rotulo === n)?.valor ?? '')]),
      ]);
      resumo['!cols'] = [{ wch: 26 }, { wch: 18 }, { wch: 18 }, { wch: 20 }, { wch: 50 }];
      XLSX.utils.book_append_sheet(livro, resumo, 'Comparação');
    }
    XLSX.writeFile(livro, `${nomeDeArquivo(emBranco ? `Planejamento ${ano} para preencher - ${cliente.nome}` : `Planejamento ${ano} - ${cliente.nome}`)}.xlsx`);
  }

  function imprimir() {
    if (!t) return;
    const res = calcularPlanejamento(linhas, premissas, t);
    const html = htmlPlanejamento({ titulo, cliente: cliente.nome, ano, linhas, premissas, r: res, parecer, notas, responsavel: meuNome, rodape });
    if (!abrirParaImprimir(nomeDeArquivo(`Planejamento ${ano} - ${cliente.nome}`), html)) avisar('alerta', 'O navegador bloqueou a aba da impressão. Libere pop-ups para o portal.');
  }

  async function duplicar(paraAno: number) {
    await g.gravar();
    const { data, error } = await criarClienteNavegador().from('comercial_planejamentos')
      .insert({ titulo: `Planejamento ${paraAno}`, cliente_nome: cliente.nome, lead_id: cliente.lead_id, empresa_id: cliente.empresa_id, ano: paraAno, linhas, premissas, parecer: '' }).select('id').single();
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', 'Cópia criada.');
    router.push(`/comercial/planejamento/${(data as { id: string }).id}`);
  }

  async function mandarParaLixeira() {
    setExcluir(false);
    await g.gravar();
    const { error } = await criarClienteNavegador().from('comercial_planejamentos').update({ excluida_em: new Date().toISOString() }).eq('id', inicial.id);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', 'Planejamento excluído.');
    router.push('/comercial/planejamento');
  }

  const ordenados = r ? [...r.regimes].sort((x, y) => Number(!!x.impedimento) - Number(!!y.impedimento) || x.total - y.total) : [];
  const topo = Math.max(1, ...ordenados.filter((x) => !x.impedimento).map((x) => x.total));
  const atual = r?.regimes.find((x) => x.id === regimeAtual && !x.impedimento) ?? null;
  const economiaHoje = atual && r?.melhor ? atual.total - r.melhor.total : 0;
  const apurado = r ? (premissas.apuracao === 'anual' ? r.anual : r.trimestral) : null;
  const escalaMargem = Math.max(40, Math.ceil(Math.max(r?.margem ?? 0, r?.margemVirada ?? 0) / 10) * 10 + 10);

  return (
    <>
      <CabecalhoPagina
        titulo={titulo}
        descricao={<span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="font-semibold text-texto">{cliente.nome}</b> · {ano}{pode && <EstadoSalvo g={g} />}{propostas.map((p) => <Link key={p.id} href={`/comercial/propostas/${p.id}`} className="inline-flex items-center gap-0.5 text-marca-700 hover:underline">Proposta {p.codigo} <ArrowUpRight className="h-3 w-3" /></Link>)}</span>}
        acoes={
          <>
            {pode && <Botao variante="secundario" onClick={() => arquivo.current?.click()}><FileUp className="h-4 w-4" /> Importar Excel</Botao>}
            <Botao variante="secundario" onClick={imprimir} disabled={!t || vazio}><FileDown className="h-4 w-4" /> PDF</Botao>
            {pode && <Botao onClick={async () => { if (await g.gravar()) router.push(`/comercial/propostas/nova?planejamento=${inicial.id}`); }} disabled={!r?.melhor}><FileSignature className="h-4 w-4" /> Gerar proposta</Botao>}
            <MenuMais itens={[
              { rotulo: 'Exportar para Excel', icone: FileSpreadsheet, aoClicar: () => void exportar() },
              { rotulo: 'Planilha para o cliente preencher', icone: FileDown, aoClicar: () => void exportar(true) },
              ...(pode ? [{ rotulo: 'Duplicar', icone: Copy, aoClicar: () => void duplicar(ano) }, ...(ano < ANO_LIMITE ? [{ rotulo: `Copiar para ${ano + 1}`, icone: Copy, aoClicar: () => void duplicar(ano + 1) }] : [])] : []),
              ...(permissoes.excluir && !inicial.excluida_em ? [{ rotulo: 'Excluir planejamento', icone: Trash2, aoClicar: () => setExcluir(true), perigoso: true, separar: true }] : []),
            ]} />
            <input ref={arquivo} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => void lerArquivo(e.target.files?.[0])} />
          </>
        }
      />
      <div className="space-y-5 p-5 sm:p-7">
        <AvisoGravacao g={g} />
        {inicial.excluida_em && <AvisoCaixa tom="alerta">Este planejamento está na lixeira. Restaure pela lista para voltar a editar.</AvisoCaixa>}
        {!t && <AvisoCaixa tom="alerta">Falta cadastrar para {ano}: {base.faltando.join(', ')}. {permissoes.admin ? <Link href="/ferramentas/tabelas" className="font-medium text-marca-700 hover:underline">Abrir Ferramentas → Tabelas</Link> : 'Peça a um administrador.'}</AvisoCaixa>}
        {vazio && pode && (
          <AvisoCaixa tom="dica" acoes={<><Botao tamanho="sm" variante="secundario" onClick={() => void exportar(true)}><FileSpreadsheet className="h-3.5 w-3.5" /> Baixar em branco</Botao><Botao tamanho="sm" onClick={() => arquivo.current?.click()}><FileUp className="h-3.5 w-3.5" /> Importar preenchida</Botao></>}>
            Digite direto na grade ou mande a planilha em branco ao cliente e importe quando ele devolver.
          </AvisoCaixa>
        )}

        {r && !vazio && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Cartao className="p-4"><p className="text-xs text-texto-suave">Receita do ano</p><p className="mt-1 text-base font-semibold sm:text-xl tabular-nums text-texto">{reais(r.receita)}</p><p className="mt-0.5 text-xs text-texto-fraco">{reaisCurto(Math.round(r.receita / 12))} por mês, em média</p></Cartao>
            <Cartao className="p-4"><p className="text-xs text-texto-suave">Lucro antes do IRPJ e da CSLL</p><p className={cn('mt-1 text-base font-semibold sm:text-xl tabular-nums', r.lucroAntes < 0 ? 'text-erro' : 'text-texto')}>{reais(r.lucroAntes)}</p><p className="mt-0.5 text-xs text-texto-fraco">margem de {porcento(r.margem)} no Lucro Real</p></Cartao>
            <Cartao className="border-marca-200 bg-marca-50/60 p-4"><p className="text-xs text-marca-800">Menor carga</p><p className="mt-1 text-base font-semibold sm:text-xl text-texto">{r.melhor?.nome ?? '—'}</p><p className="mt-0.5 text-xs tabular-nums text-texto-suave">{r.melhor ? `${reais(r.melhor.total)} · ${porcento(r.melhor.percentual)} da receita` : 'Preencha a receita'}</p></Cartao>
            <Cartao className="p-4"><p className="text-xs text-texto-suave">{economiaHoje > 0.5 ? `Economia sobre o ${atual!.nome}` : 'Diferença para o segundo'}</p><p className={cn('mt-1 text-base font-semibold sm:text-xl tabular-nums', economiaHoje > 0.5 ? 'text-sucesso' : 'text-texto')}>{reais(economiaHoje > 0.5 ? economiaHoje : r.economia)}</p><p className="mt-0.5 text-xs text-texto-fraco">por ano</p></Cartao>
          </div>
        )}

        <Cartao className={cn('overflow-hidden', simulando && 'ring-2 ring-amber-300')}>
          {simulando && (
            <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-alerta-suave/60 px-4 py-2 text-sm text-texto">
              <SlidersHorizontal className="h-4 w-4 text-alerta" /> Simulando {[ajustes.receita && `receita ${ajustes.receita > 0 ? '+' : ''}${ajustes.receita}%`, ajustes.custos && `custos ${ajustes.custos > 0 ? '+' : ''}${ajustes.custos}%`, ajustes.folha && `folha ${ajustes.folha > 0 ? '+' : ''}${ajustes.folha}%`].filter(Boolean).join(', ')}. Os valores digitados não mudaram.
              <span className="ml-auto flex gap-2">
                <Botao tamanho="sm" variante="secundario" onClick={() => setAjustes(SEM_AJUSTE)}>Voltar ao normal</Botao>
                {pode && <Botao tamanho="sm" onClick={() => { setLinhas((l) => aplicarAjustes(l, ajustes)); setAjustes(SEM_AJUSTE); avisar('sucesso', 'Variações aplicadas aos valores.'); }}>Aplicar aos valores</Botao>}
              </span>
            </div>
          )}
          <GradePlanejamento linhas={linhas} aoMudar={setLinhas} resultado={r} ano={ano} cumulativo={cumulativo} disabled={!pode} aoPuxarContabil={cliente.empresa_id && permissoes.contabil ? () => setPuxando(true) : undefined} />
        </Cartao>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            {r && !vazio && (
              <section>
                <TituloBloco icone={<Scale className="h-4 w-4" />} descricao="Mesma receita, mesma folha e mesmas despesas. Clique para ver cada tributo.">Comparação dos regimes</TituloBloco>
                <ul className="space-y-2">{ordenados.map((x) => <LinhaRegime key={x.id} r={x} topo={topo} melhor={x.id === r.melhor?.id} atual={x.id === regimeAtual} dif={r.melhor ? x.total - r.melhor.total : 0} aberto={aberto === x.id} aoAbrir={() => setAberto((v) => (v === x.id ? null : x.id))} />)}</ul>
                {r.avisos.length > 0 && <div className="mt-3 space-y-2">{r.avisos.map((x) => <p key={x} className="flex gap-2 text-sm text-texto-suave"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-alerta" /> {x}</p>)}</div>}
              </section>
            )}

            {r && apurado && !vazio && (
              <Cartao className="p-4 sm:p-5">
                <TituloBloco icone={<Percent className="h-4 w-4" />} acoes={<Segmentos tamanho="sm" opcoes={[{ valor: 'trimestral' as const, rotulo: 'Trimestral' }, { valor: 'anual' as const, rotulo: 'Anual' }]} valor={premissas.apuracao} disabled={!pode} aoMudar={(v) => mudarPremissas({ apuracao: v })} />}>IRPJ e CSLL no Lucro Real</TituloBloco>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead><tr className="text-xs text-texto-suave">{['Período', 'Lucro', 'Prejuízo usado', 'IRPJ', 'Adicional', 'CSLL', 'Total'].map((h, i) => <th key={h} className={cn('py-1.5 font-medium', i ? 'pl-3 text-right' : 'text-left')}>{h}</th>)}</tr></thead>
                    <tbody className="divide-y divide-borda border-y border-borda">
                      {apurado.periodos.map((x) => <tr key={x.rotulo}><td className="whitespace-nowrap py-1.5 text-texto">{x.rotulo}</td>{[x.lucro, x.compensado, x.irpj, x.adicional, x.csll, x.total].map((v, i) => <td key={i} className={cn('pl-3 text-right tabular-nums', v < 0 ? 'text-erro' : i === 5 ? 'font-semibold text-texto' : 'text-texto-suave')}>{Math.abs(v) < 0.005 ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>)}</tr>)}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-sm text-texto-suave">
                  {r.economiaApuracao < 1 ? 'As duas apurações dão o mesmo total.' : <>A apuração <b className="text-texto">{r.apuracaoMelhor}</b> sai {reais(r.economiaApuracao)} mais barata no ano.</>}
                  {apurado.prejuizoFinal > 0 && ` Sobra prejuízo de ${reais(apurado.prejuizoFinal)} para os anos seguintes.`}
                </p>
              </Cartao>
            )}

            <Cartao className="p-4 sm:p-5">
              <TituloBloco icone={<PenLine className="h-4 w-4" />} descricao="Sai na primeira página do PDF." acoes={pode && r?.melhor ? <Botao tamanho="sm" variante="secundario" onClick={() => (parecer.trim() ? setTrocarTexto(true) : escreverRascunho())}><WandSparkles className="h-3.5 w-3.5" /> Escrever rascunho</Botao> : undefined}>Parecer</TituloBloco>
              <AreaTexto rows={9} maxLength={20000} value={parecer} disabled={!pode} aria-label="Parecer" placeholder="Conclusão e recomendação para o cliente." onChange={(e) => { setParecer(e.target.value); g.mudar({ parecer: e.target.value }); }} />
              <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium text-marca-700">O que esta conta assume</summary><ul className="mt-2 list-disc space-y-1 pl-4 text-texto-suave marker:text-borda-forte">{notas.map((n) => <li key={n}>{n}</li>)}</ul></details>
            </Cartao>
          </div>

          <div className="min-w-0 space-y-5">
            {r && r.margemVirada !== null && !vazio && (
              <Cartao className="p-4 sm:p-5">
                <TituloBloco descricao="Margem de lucro em que o Lucro Real empata com o Presumido.">Ponto de virada: {porcento(r.margemVirada)}</TituloBloco>
                <div className="relative mb-9 mt-7 h-3 rounded-full bg-slate-200" role="img" aria-label={`Lucro Real compensa abaixo de ${porcento(r.margemVirada)} de margem. Hoje a margem é de ${porcento(r.margem)}.`}>
                  <span className="absolute inset-y-0 left-0 rounded-l-full bg-marca-600/80" style={{ width: `${Math.min(100, Math.max(0, (r.margemVirada / escalaMargem) * 100))}%` }} />
                  <span className="absolute -top-1 h-5 w-0.5 bg-texto" style={{ left: `${Math.min(99, Math.max(0, (r.margem / escalaMargem) * 100))}%` }} />
                  <span className={cn('absolute -top-6 whitespace-nowrap text-xs font-semibold text-texto', r.margem / escalaMargem > 0.7 ? '-translate-x-full' : r.margem / escalaMargem < 0.15 ? '' : '-translate-x-1/2')} style={{ left: `${Math.min(99, Math.max(0, (r.margem / escalaMargem) * 100))}%` }}>margem de {porcento(r.margem)}</span>
                  <span className="absolute left-0 top-5 text-[11px] text-texto-suave">Lucro Real compensa</span><span className="absolute right-0 top-5 text-[11px] text-texto-suave">Presumido compensa</span>
                </div>
                <p className="text-sm text-texto-suave">{r.margem < r.margemVirada ? <>Há folga de <b className="text-texto">{pontos(r.margemVirada - r.margem)}</b> de margem antes de o Presumido ficar mais barato.</> : <>A margem precisaria cair <b className="text-texto">{pontos(r.margem - r.margemVirada)}</b> para o Lucro Real compensar.</>}</p>
              </Cartao>
            )}

            {r && !vazio && (
              <Cartao className="p-4 sm:p-5">
                <TituloBloco icone={<SlidersHorizontal className="h-4 w-4" />} descricao="Veja o efeito na hora, sem mexer no que foi digitado.">E se…</TituloBloco>
                <div className="space-y-3">
                  {([['receita', 'Receita'], ['custos', 'Custos e despesas'], ['folha', 'Folha e pró-labore']] as const).map(([k, rot]) => (
                    <label key={k} className="block">
                      <span className="flex justify-between text-sm"><span className="text-texto-suave">{rot}</span><b className="tabular-nums text-texto">{ajustes[k] > 0 ? '+' : ''}{ajustes[k]}%</b></span>
                      <input type="range" min={-50} max={50} step={1} value={ajustes[k]} onChange={(e) => setAjustes((x) => ({ ...x, [k]: Number(e.target.value) }))} onDoubleClick={() => setAjustes((x) => ({ ...x, [k]: 0 }))} className="mt-1 w-full accent-marca-700" aria-label={`Variação de ${rot}`} />
                    </label>
                  ))}
                </div>
              </Cartao>
            )}

            <Cartao className="p-4 sm:p-5">
              <TituloBloco icone={<Building2 className="h-4 w-4" />}>Dados da empresa</TituloBloco>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><Campo rotulo="Título" value={titulo} maxLength={160} disabled={!pode} onChange={(e) => { setTitulo(e.target.value); if (e.target.value.trim()) g.mudar({ titulo: e.target.value }); }} onBlur={() => { if (!titulo.trim()) { const padrao = `Planejamento ${ano}`; setTitulo(padrao); g.mudar({ titulo: padrao }); } }} /></div>
                <div className="flex items-end gap-2 sm:col-span-2"><Campo rotulo="Cliente" value={cliente.nome} disabled className="flex-1" />{pode && <Botao variante="secundario" onClick={() => setTrocarCliente({ origem: cliente.lead_id ? 'lead' : cliente.empresa_id ? 'empresa' : 'novo', lead_id: cliente.lead_id, empresa_id: cliente.empresa_id, nome: cliente.nome, cnpj: null, contato: null, telefone: null, whatsapp: null, email: null, cidade: null, uf: null, segmento: null, tributacao: null, responsavel_id: null })}>Trocar</Botao>}</div>
                <Selecao rotulo="Ano" value={String(ano)} disabled={!pode} onChange={(e) => setAno(Number(e.target.value))}>{[...new Set([ano, ...Array.from({ length: ANO_LIMITE - 2025 }, (_, i) => 2026 + i)])].sort().map((x) => <option key={x} value={x}>{x}</option>)}</Selecao>
                <Selecao rotulo="Atividade" value={premissas.atividade} disabled={!pode} onChange={(e) => mudarAtividade(e.target.value as AtividadeSimulador)}>{ATIVIDADES.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}</Selecao>
                {a.imposto === 'iss' ? <CampoPercentual rotulo="ISS" valor={premissas.iss} disabled={!pode} aoMudar={(v) => mudarPremissas({ iss: Math.min(5, Math.max(0, v ?? 0)) })} /> : <CampoPercentual rotulo="ICMS efetivo" valor={premissas.icms} disabled={!pode} aoMudar={(v) => mudarPremissas({ icms: Math.min(100, Math.max(0, v ?? 0)) })} />}
                <CampoMoeda rotulo="Prejuízo de anos anteriores" valor={premissas.prejuizo || null} placeholder="0,00" disabled={!pode} aoMudar={(v) => mudarPremissas({ prejuizo: Math.max(0, v ?? 0) })} />
              </div>
              <button type="button" onClick={() => setDetalhes((v) => !v)} aria-expanded={detalhes} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-marca-700 hover:underline">{detalhes ? 'Ocultar ajustes finos' : 'Ajustes finos'} <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', detalhes && 'rotate-180')} /></button>
              {detalhes && (
                <div className="mt-3 grid gap-3 border-t border-borda pt-3 sm:grid-cols-2">
                  <Selecao rotulo="Anexo do Simples" value={premissas.anexo} disabled={!pode} onChange={(e) => mudarPremissas({ anexo: e.target.value as AnexoEntrada })}><option value="auto">Pela atividade</option><option value="fator_r">III ou V, pelo Fator R</option>{['I', 'II', 'III', 'IV', 'V'].map((x) => <option key={x} value={x}>Anexo {x}</option>)}</Selecao>
                  <CampoMoeda rotulo={`Receita de ${ano - 1}`} valor={premissas.rbt12} disabled={!pode} placeholder="Igual à deste ano" aoMudar={(v) => mudarPremissas({ rbt12: v && v > 0 ? v : null })} />
                  {reforma && t?.reforma && <Segmentos rotulo="Redução da CBS e do IBS" tamanho="sm" opcoes={[...new Set(Object.values(t.reforma.reducoes))].sort((x, y) => x - y).map((v) => ({ valor: String(v), rotulo: v ? `${v}%` : 'Sem' }))} valor={String(premissas.reducao)} disabled={!pode} aoMudar={(v) => mudarPremissas({ reducao: Number(v) })} />}
                  <CampoPercentual rotulo="13º e férias sobre salários" valor={premissas.provisoes} disabled={!pode} aoMudar={(v) => mudarPremissas({ provisoes: Math.min(60, Math.max(0, v ?? 0)) })} dica="0% se já estão nos meses. 19,44% é 13º + férias com 1/3." />
                  <CampoPercentual rotulo="RAT" valor={premissas.rat} disabled={!pode} aoMudar={(v) => mudarPremissas({ rat: Math.min(6, Math.max(0, v ?? 0)) })} />
                  <CampoPercentual rotulo="Terceiros" valor={premissas.terceiros} disabled={!pode} aoMudar={(v) => mudarPremissas({ terceiros: Math.min(10, Math.max(0, v ?? 0)) })} />
                  <CampoMoeda rotulo="Outras adições no ano" valor={premissas.adicoes || null} placeholder="0,00" disabled={!pode} aoMudar={(v) => mudarPremissas({ adicoes: Math.max(0, v ?? 0) })} />
                  <CampoMoeda rotulo="Exclusões no ano" valor={premissas.exclusoes || null} placeholder="0,00" disabled={!pode} aoMudar={(v) => mudarPremissas({ exclusoes: Math.max(0, v ?? 0) })} />
                  {premissas.atividade === 'saude' && t?.presumido.presuncao.hospitalares && <div className="sm:col-span-2"><Interruptor rotulo="Presunção de serviço hospitalar" dica="8% no IRPJ e 12% na CSLL. Só com os requisitos da lei." ligado={premissas.hospitalar} disabled={!pode} aoMudar={(v) => mudarPremissas({ hospitalar: v })} /></div>}
                </div>
              )}
            </Cartao>
          </div>
        </div>
      </div>

      {puxando && cliente.empresa_id && (
        <PuxarContabil empresa={cliente.empresa_id} ano={ano} aoFechar={() => setPuxando(false)} aoUsar={(valores, origem) => { setLinhas((ls) => ls.map((l) => (l.chave === 'faturamento' ? { ...l, valores, obs: origem.slice(0, 400) } : l))); setPuxando(false); avisar('sucesso', 'Faturamento preenchido com os dados do Contábil.'); }} />
      )}
      {importada && (
        <Modal
          aberto aoFechar={() => setImportada(null)} titulo="Importar planilha" descricao={importada.nome}
          rodape={<><Botao variante="secundario" onClick={() => setImportada(null)}>Cancelar</Botao><Botao onClick={() => { setLinhas((l) => mesclarImportacao(l, importada.linhas)); setImportada(null); avisar('sucesso', 'Planilha importada.'); }}>Usar estes valores</Botao></>}
        >
          <p className="text-sm text-texto-suave">{importada.lidas} {importada.lidas === 1 ? 'linha lida' : 'linhas lidas'}. {vazio ? '' : 'Os valores de hoje serão trocados pelos da planilha.'}</p>
          {importada.novas.length > 0 && <AvisoCaixa tom="info" className="mt-3">{importada.novas.length === 1 ? 'Esta linha não existe no modelo e entra como despesa' : 'Estas linhas não existem no modelo e entram como despesa'}: <b>{importada.novas.join(', ')}</b>. Confira crédito e dedução depois.</AvisoCaixa>}
        </Modal>
      )}
      {trocarCliente && (
        <Modal aberto aoFechar={() => setTrocarCliente(null)} titulo="Cliente do planejamento" rodape={<><Botao variante="secundario" onClick={() => setTrocarCliente(null)}>Cancelar</Botao><Botao disabled={!trocarCliente.nome.trim()} onClick={() => { const c = { nome: trocarCliente.nome.trim(), lead_id: trocarCliente.lead_id, empresa_id: trocarCliente.empresa_id }; setCliente(c); g.mudar({ cliente_nome: c.nome, lead_id: c.lead_id, empresa_id: c.empresa_id }); setTrocarCliente(null); }}>Usar este cliente</Botao></>}>
          <div className="min-h-64"><SeletorCliente cliente={trocarCliente} aoMudar={setTrocarCliente} permissoes={permissoes} /></div>
        </Modal>
      )}
      <ModalConfirmacao aberto={trocarTexto} aoFechar={() => setTrocarTexto(false)} aoConfirmar={() => { setTrocarTexto(false); escreverRascunho(); }} titulo="Trocar o parecer pelo rascunho?" mensagem="O texto que está escrito agora será substituído." rotuloConfirmar="Trocar" />
      <ModalConfirmacao aberto={excluir} aoFechar={() => setExcluir(false)} aoConfirmar={() => void mandarParaLixeira()} titulo="Excluir planejamento" mensagem="Ele sai da lista e da ficha do cliente. Quem pode excluir consegue restaurar." rotuloConfirmar="Excluir" />
      {!pode && !inicial.excluida_em && <p className="px-7 pb-6 text-xs text-texto-fraco">Você pode consultar, simular e imprimir. Para alterar, peça a permissão de editar o Comercial.</p>}
    </>
  );
}
