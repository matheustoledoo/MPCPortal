'use client';

import { useMemo, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Calculator, ChartNoAxesCombined, ClipboardCheck, FileDown, FileSignature, Gauge, HandCoins, Search, SlidersHorizontal, TrendingUp, UserRoundX, X } from 'lucide-react';

import { BarrasHorizontais } from '@/components/comercial/Graficos';
import { AvisoCaixa, CampoPercentual, MenuMais, Segmentos, TituloBloco } from '@/components/comercial/Pecas';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, Cartao, EstadoErro, Indicador, Selo, cn, useAvisos } from '@/components/ui';
import { ROTULO_ALERTA, analisarCarteira, mediana, resumirReajuste, type LimitesRegime, type LinhaCarteira, type RegraReajuste } from '@/lib/comercial/carteira';
import { chaveTexto, mascararDocumento, porcento, reais, reaisCurto, rotuloRegimeCurto } from '@/lib/comercial/comum';
import type { TabelaComercial } from '@/lib/comercial/propostas';
import type { ClienteCarteira } from '@/types/comercial';

type Ordem = 'nome' | 'honorario' | 'tabela' | 'diferenca' | 'faturamento' | 'peso';
type Filtro = 'todos' | 'abaixo' | 'limite' | 'sem_honorario' | 'proposta';
const FAIXAS: { chave: string; rotulo: string; cabe: (p: number) => boolean }[] = [
  { chave: 'a', rotulo: 'Até 25% da tabela', cabe: (p) => p <= 25 },
  { chave: 'b', rotulo: 'De 25% a 50%', cabe: (p) => p > 25 && p <= 50 },
  { chave: 'c', rotulo: 'De 50% a 75%', cabe: (p) => p > 50 && p <= 75 },
  { chave: 'd', rotulo: 'De 75% a 100%', cabe: (p) => p > 75 && p < 100 },
  { chave: 'e', rotulo: 'Na tabela ou acima', cabe: (p) => p >= 100 },
];
const PASSO = 60;

/** Visão do administrador: quanto cada cliente paga, contra a tabela e o faturamento. */
export function CarteiraApp({ clientes, erro, tabela, limites, hoje }: { clientes: ClienteCarteira[]; erro: boolean; tabela: TabelaComercial; limites: LimitesRegime; hoje: string }) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [tributacao, setTributacao] = useState<string | null>(null);
  const [faixa, setFaixa] = useState<string | null>(null);
  const [ordem, setOrdem] = useState<{ por: Ordem; desc: boolean }>({ por: 'diferenca', desc: true });
  const [limite, setLimite] = useState(PASSO);
  const [simular, setSimular] = useState(false);
  const [regra, setRegra] = useState<RegraReajuste>({ modo: 'tabela', percentual: 10, alvo: 100, teto: 20, passo: 1 });

  const linhas = useMemo(() => analisarCarteira(clientes, tabela, limites), [clientes, tabela, limites]);
  const comValor = linhas.filter((l) => l.honorario !== null);
  const abaixo = linhas.filter((l) => l.diferenca !== null && l.diferenca > 0);
  const noLimite = linhas.filter((l) => l.alerta);
  const semHonorario = linhas.filter((l) => l.honorario === null);
  const comProposta = linhas.filter((l) => l.proposta_id);
  const total = comValor.reduce((s, l) => s + l.honorario!, 0);
  const falta = abaixo.reduce((s, l) => s + l.diferenca!, 0);
  const comparaveis = linhas.filter((l) => l.proporcao !== null);

  const tributacoes = useMemo(() => {
    const m = new Map<string, { n: number; soma: number; com: number; proporcoes: number[] }>();
    for (const l of linhas) { const k = l.tributacao ?? 'Sem tributação'; const x = m.get(k) ?? { n: 0, soma: 0, com: 0, proporcoes: [] }; x.n++; if (l.honorario !== null) { x.soma += l.honorario; x.com++; } if (l.proporcao !== null) x.proporcoes.push(l.proporcao); m.set(k, x); }
    return [...m].map(([nome, x]) => ({ nome, ...x, media: x.com ? x.soma / x.com : null, mediana: mediana(x.proporcoes) })).sort((a, b) => b.n - a.n);
  }, [linhas]);

  const termo = chaveTexto(busca); const digitos = busca.replace(/\D/g, '');
  const visiveis = useMemo(() => {
    const valor = (l: LinhaCarteira): number | string | null => ({ nome: chaveTexto(l.razao_social), honorario: l.honorario, tabela: l.proporcao, diferenca: l.diferenca, faturamento: l.faturamentoAnual, peso: l.peso })[ordem.por];
    return linhas
      .filter((l) => (filtro === 'todos' || (filtro === 'abaixo' && (l.diferenca ?? 0) > 0) || (filtro === 'limite' && l.alerta) || (filtro === 'sem_honorario' && l.honorario === null) || (filtro === 'proposta' && l.proposta_id))
        && (!tributacao || (l.tributacao ?? 'Sem tributação') === tributacao)
        && (!faixa || (l.proporcao !== null && FAIXAS.find((f) => f.chave === faixa)!.cabe(l.proporcao)))
        && (!termo || chaveTexto(`${l.razao_social} ${l.codigo ?? ''} ${l.socio ?? ''} ${l.cidade ?? ''}`).includes(termo) || (digitos.length >= 3 && (l.cnpj ?? '').replace(/\D/g, '').includes(digitos))))
      .sort((a, b) => {
        const x = valor(a); const y = valor(b);
        // Quem não tem o dado fica no fim nas duas direções.
        if (x === null || y === null) return x === y ? a.razao_social.localeCompare(b.razao_social, 'pt-BR') : x === null ? 1 : -1;
        const c = typeof x === 'string' ? x.localeCompare(y as string, 'pt-BR') : x - (y as number);
        return (ordem.desc ? -c : c) || a.razao_social.localeCompare(b.razao_social, 'pt-BR');
      });
  }, [linhas, filtro, tributacao, faixa, termo, digitos, ordem]);
  const conta = useMemo(() => resumirReajuste(visiveis, regra), [visiveis, regra]);

  async function exportar() {
    if (!visiveis.length) { avisar('alerta', 'Nada para exportar neste filtro.'); return; }
    const XLSX = await import('xlsx');
    const dados = visiveis.map((l) => ({
      Código: l.codigo ?? '', Cliente: l.razao_social, CNPJ: mascararDocumento(l.cnpj), Sócio: l.socio ?? '', Cidade: l.cidade ?? '', Tributação: l.tributacao ?? '', 'Honorário mensal': l.honorario, Competência: l.competencia_label ?? '',
      'Tabela do regime': l.tabela, 'Diferença mensal': l.diferenca, '% da tabela': l.proporcao === null ? null : Math.round(l.proporcao * 10) / 10,
      'Faturamento 12 meses': l.faturamentoAnual, 'Meses lançados': l.faturamento_meses, 'Honorário / faturamento %': l.peso === null ? null : Math.round(l.peso * 100) / 100, Limite: l.alerta ? ROTULO_ALERTA[l.alerta].rotulo : '',
      ...(simular ? { 'Honorário simulado': conta.novos.get(l.id) ?? l.honorario, Aumento: l.honorario !== null && conta.novos.has(l.id) ? Math.round((conta.novos.get(l.id)! - l.honorario) * 100) / 100 : 0 } : {}),
    }));
    const livro = XLSX.utils.book_new();
    const aba = XLSX.utils.json_to_sheet(dados);
    aba['!cols'] = Object.keys(dados[0]).map((k) => ({ wch: k === 'Cliente' ? 44 : Math.max(12, k.length + 2) }));
    XLSX.utils.book_append_sheet(livro, aba, 'Carteira');
    XLSX.writeFile(livro, `carteira-honorarios-${hoje}.xlsx`);
  }

  const th = (por: Ordem, rotulo: string, direita = true) => (
    <th scope="col" aria-sort={ordem.por === por ? (ordem.desc ? 'descending' : 'ascending') : 'none'} className={cn('whitespace-nowrap px-3 py-2.5 text-xs font-semibold text-texto-suave', direita ? 'text-right' : 'text-left')}>
      <button type="button" onClick={() => setOrdem((o) => ({ por, desc: o.por === por ? !o.desc : por !== 'nome' }))} className="inline-flex items-center gap-1 hover:text-texto">{rotulo}{ordem.por === por && (ordem.desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}</button>
    </th>
  );
  const PILULAS: [Filtro, string, number][] = [['todos', 'Todos', linhas.length], ['abaixo', 'Abaixo da tabela', abaixo.length], ['limite', 'Perto do limite', noLimite.length], ['sem_honorario', 'Sem honorário', semHonorario.length], ['proposta', 'Com proposta aberta', comProposta.length]];
  const linkReajuste = (l: LinhaCarteira) => `/comercial/propostas/nova?empresa=${l.id}&motivo=reajuste${simular && conta.novos.has(l.id) ? `&honorario=${conta.novos.get(l.id)}` : ''}`;

  return (
    <>
      <CabecalhoPagina
        titulo="Carteira de clientes"
        descricao="O honorário de hoje contra a tabela da casa e o faturamento lançado no Contábil. Só administradores veem esta tela."
        acoes={<><Botao variante="secundario" onClick={() => void exportar()}><FileDown className="h-4 w-4" /> Excel</Botao><Botao variante={simular ? 'sutil' : 'primario'} aria-pressed={simular} onClick={() => setSimular((v) => !v)}><SlidersHorizontal className="h-4 w-4" /> {simular ? 'Fechar simulação' : 'Simular reajuste'}</Botao></>}
      />
      <div className="space-y-5 p-5 sm:p-7">
        {erro && <EstadoErro mensagem="Não foi possível carregar a carteira." aoTentarNovamente={() => router.refresh()} />}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Indicador rotulo="Honorários por mês" valor={reaisCurto(total)} detalhe={comValor.length ? `${comValor.length} clientes, média de ${reais(total / comValor.length)}` : 'Nenhum honorário informado'} icone={<HandCoins className="h-4.5 w-4.5" />} />
          <Indicador rotulo="Abaixo da tabela" valor={abaixo.length} detalhe={abaixo.length ? `faltam ${reaisCurto(falta)} por mês para a tabela` : 'Todos na tabela'} icone={<TrendingUp className="h-4.5 w-4.5" />} tom="alerta" />
          <Indicador rotulo="Perto do limite" valor={noLimite.length} detalhe="do Simples ou do MEI, pelo faturamento" icone={<Gauge className="h-4.5 w-4.5" />} tom={noLimite.some((l) => ROTULO_ALERTA[l.alerta!].tom === 'erro') ? 'erro' : noLimite.length ? 'alerta' : 'sucesso'} />
          <Indicador rotulo="Sem honorário" valor={semHonorario.length} detalhe="sem valor na aba administrativa" icone={<UserRoundX className="h-4.5 w-4.5" />} tom="neutro" />
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <Cartao className="p-5">
            <TituloBloco descricao={`${comparaveis.length} clientes com honorário e regime. Clique para filtrar.`}>Quanto da tabela cada um paga</TituloBloco>
            <BarrasHorizontais itens={FAIXAS.map((f) => { const n = comparaveis.filter((l) => f.cabe(l.proporcao!)).length; return { chave: f.chave, rotulo: f.rotulo, valor: n, detalhe: comparaveis.length ? porcento((n / comparaveis.length) * 100, 0) : undefined, destaque: faixa === f.chave, cor: faixa === f.chave ? 'bg-marca-700' : 'bg-marca-400', aoClicar: () => { setFaixa(faixa === f.chave ? null : f.chave); setLimite(PASSO); } }; })} formatar={(v) => String(v)} />
          </Cartao>
          <Cartao className="overflow-x-auto p-5">
            <TituloBloco>Por tributação</TituloBloco>
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-xs text-texto-suave"><th className="pb-2 text-left font-medium">Tributação</th><th className="pb-2 pl-3 text-right font-medium">Clientes</th><th className="pb-2 pl-3 text-right font-medium">Honorários</th><th className="pb-2 pl-3 text-right font-medium">Média</th><th className="pb-2 pl-3 text-right font-medium" title="Metade dos clientes paga menos que isto">Mediana da tabela</th></tr></thead>
              <tbody>{tributacoes.map((t) => <tr key={t.nome} className="border-t border-borda"><td className="py-2"><button type="button" aria-pressed={tributacao === t.nome} onClick={() => { setTributacao(tributacao === t.nome ? null : t.nome); setLimite(PASSO); }} className={cn('text-left hover:underline', tributacao === t.nome ? 'font-semibold text-marca-800' : 'text-texto')}>{t.nome}</button></td><td className="py-2 pl-3 text-right tabular-nums">{t.n}</td><td className="py-2 pl-3 text-right tabular-nums">{t.com ? reaisCurto(t.soma) : '—'}</td><td className="py-2 pl-3 text-right tabular-nums">{t.media === null ? '—' : reais(t.media)}</td><td className="py-2 pl-3 text-right tabular-nums">{t.mediana === null ? '—' : porcento(t.mediana, 0)}</td></tr>)}</tbody>
            </table></div>
          </Cartao>
        </div>

        {simular && (
          <Cartao className="border-marca-200 p-5">
            <TituloBloco icone={<SlidersHorizontal className="h-4 w-4" />} descricao="Vale para os clientes do filtro abaixo. Nada é gravado: o valor vai para a proposta quando você clicar em Propor.">Simular reajuste</TituloBloco>
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-4">
                <Segmentos opcoes={[{ valor: 'tabela' as const, rotulo: 'Aproximar da tabela' }, { valor: 'percentual' as const, rotulo: 'Mesmo percentual para todos' }]} valor={regra.modo} aoMudar={(modo) => setRegra({ ...regra, modo })} />
                <div className="grid gap-3 sm:grid-cols-3">
                  {regra.modo === 'percentual' ? <CampoPercentual rotulo="Aumento" valor={regra.percentual} aoMudar={(v) => setRegra({ ...regra, percentual: v ?? 0 })} /> : (
                    <><CampoPercentual rotulo="Chegar a" casas={0} valor={regra.alvo} dica="da tabela do regime" aoMudar={(v) => setRegra({ ...regra, alvo: v ?? 0 })} /><CampoPercentual rotulo="Aumento máximo" casas={0} valor={regra.teto} dica="0 = sem limite" aoMudar={(v) => setRegra({ ...regra, teto: v ?? 0 })} /></>
                  )}
                  <Segmentos rotulo="Arredondar" tamanho="sm" opcoes={[{ valor: '1', rotulo: 'R$ 1' }, { valor: '5', rotulo: 'R$ 5' }, { valor: '10', rotulo: 'R$ 10' }]} valor={String(regra.passo)} aoMudar={(v) => setRegra({ ...regra, passo: Number(v) })} />
                </div>
              </div>
              <div className="rounded-xl bg-superficie p-4" aria-live="polite">
                <p className="text-xs text-texto-suave">Ganho por mês</p>
                <p className="text-2xl font-semibold tabular-nums text-texto">{reais(conta.ganho)}</p>
                <p className="mt-1 text-xs text-texto-suave">{reaisCurto(conta.ganho * 12)} por ano, em {conta.novos.size} {conta.novos.size === 1 ? 'cliente' : 'clientes'}</p>
                <p className="mt-2 text-xs text-texto-suave">De {reais(conta.antes)} para <b className="text-texto">{reais(conta.depois)}</b>{conta.antes > 0 ? ` (${conta.ganho >= 0 ? '+' : ''}${porcento((conta.ganho / conta.antes) * 100)})` : ''}</p>
              </div>
            </div>
          </Cartao>
        )}

        <Cartao>
          <div className="flex flex-wrap items-center gap-2 border-b border-borda px-4 py-3">
            <div className="relative w-full max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" /><input value={busca} onChange={(e) => { setBusca(e.target.value); setLimite(PASSO); }} placeholder="Cliente, código, CNPJ ou sócio" aria-label="Procurar cliente" className="h-9 w-full rounded-lg border border-borda-forte bg-white pl-9 pr-3 text-sm placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500" /></div>
            {PILULAS.map(([v, r, n]) => <button key={v} type="button" aria-pressed={filtro === v} onClick={() => { setFiltro(v); setLimite(PASSO); }} className={cn('rounded-full border px-3 py-1 text-xs font-medium', filtro === v ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda bg-white text-texto-suave hover:border-marca-300')}>{r} <span className="tabular-nums opacity-70">{n}</span></button>)}
            {(tributacao || faixa) && <button type="button" onClick={() => { setTributacao(null); setFaixa(null); }} className="inline-flex items-center gap-1 rounded-full bg-superficie px-3 py-1 text-xs text-texto-suave hover:text-texto"><X className="h-3 w-3" /> {[tributacao, FAIXAS.find((f) => f.chave === faixa)?.rotulo].filter(Boolean).join(' · ')}</button>}
            <span className="ml-auto text-xs tabular-nums text-texto-suave">{visiveis.length} {visiveis.length === 1 ? 'cliente' : 'clientes'}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead><tr className="border-b border-borda bg-superficie/60">{th('nome', 'Cliente', false)}{th('honorario', 'Honorário')}{th('tabela', 'Da tabela')}{th('diferenca', 'Falta para a tabela')}{th('faturamento', 'Faturamento 12 meses')}{th('peso', 'Peso')}{simular && <th scope="col" className="px-3 py-2.5 text-right text-xs font-semibold text-marca-800">Simulado</th>}<th aria-label="Ações" className="w-40" /></tr></thead>
              <tbody>
                {visiveis.slice(0, limite).map((l) => {
                  const novo = conta.novos.get(l.id);
                  return (
                    <tr key={l.id} className="border-b border-borda last:border-0 hover:bg-superficie/50">
                      <td className="max-w-80 px-3 py-2.5"><Link href={`/legalizacao?empresa=${l.id}`} className="block truncate font-medium text-texto hover:text-marca-700 hover:underline" title={l.razao_social}>{l.razao_social}</Link><span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-texto-suave">{l.codigo && <span className="tabular-nums">{l.codigo}</span>}{l.tributacao ?? 'Sem tributação'}{l.alerta && <span title={ROTULO_ALERTA[l.alerta].explicacao}><Selo tom={ROTULO_ALERTA[l.alerta].tom} className="text-[10px]">{ROTULO_ALERTA[l.alerta].rotulo}</Selo></span>}</span></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{l.honorario === null ? <span className="text-texto-fraco">sem valor</span> : <><span className="font-medium text-texto">{reais(l.honorario)}</span>{l.competencia_label && <span className="block text-[11px] text-texto-fraco">{l.competencia_label}</span>}</>}</td>
                      <td className="px-3 py-2.5 text-right">{l.proporcao === null ? <span className="text-texto-fraco">—</span> : <span title={l.regimeAConfirmar ? 'Fora do Simples: comparado ao Lucro Presumido' : rotuloRegimeCurto(l.regime)}><span className="tabular-nums text-texto">{porcento(l.proporcao, 0)}</span><span className="ml-auto mt-1 block h-1.5 w-20 overflow-hidden rounded-full bg-slate-100"><span className={cn('block h-full rounded-full', l.proporcao >= 100 ? 'bg-sucesso' : l.proporcao >= 75 ? 'bg-marca-400' : 'bg-alerta')} style={{ width: `${Math.min(100, l.proporcao)}%` }} /></span></span>}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{l.diferenca === null ? <span className="text-texto-fraco">—</span> : l.diferenca > 0 ? <span className="text-texto">{reais(l.diferenca)}</span> : <span className="text-sucesso">{l.diferenca === 0 ? 'na tabela' : `${reais(-l.diferenca)} acima`}</span>}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{l.faturamentoAnual === null ? <span className="text-texto-fraco">{l.faturamento_meses ? `${l.faturamento_meses} ${l.faturamento_meses === 1 ? 'mês' : 'meses'}` : '—'}</span> : <span title={l.projetado ? `Projeção com ${l.faturamento_meses} meses lançados` : 'Soma de 12 meses'} className="text-texto">{l.projetado && '≈ '}{reaisCurto(l.faturamentoAnual)}</span>}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-texto-suave">{l.peso === null ? '—' : porcento(l.peso, 2)}</td>
                      {simular && <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{novo === undefined ? <span className="text-texto-fraco">sem mudança</span> : <><span className="font-semibold text-marca-800">{reais(novo)}</span><span className="block text-[11px] text-texto-suave">+{porcento(((novo - l.honorario!) / l.honorario!) * 100, 0)}</span></>}</td>}
                      <td className="px-3 py-2.5"><span className="flex items-center justify-end gap-1.5">
                        {l.proposta_id ? <Link href={`/comercial/propostas/${l.proposta_id}`} className="text-xs font-medium text-marca-700 hover:underline">Proposta {l.proposta_codigo}</Link>
                          : <Link href={linkReajuste(l)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-borda-forte bg-white px-2.5 text-xs font-medium text-texto hover:border-marca-300"><FileSignature className="h-3.5 w-3.5" /> Propor</Link>}
                        <MenuMais tamanho="sm" rotulo={`Ações de ${l.razao_social}`} itens={[
                          { rotulo: 'Simular tributos', icone: Calculator, href: `/comercial/simulador?empresa=${l.id}` },
                          { rotulo: 'Planejamento Lucro Real', icone: ChartNoAxesCombined, href: `/comercial/planejamento?novo=1&empresa=${l.id}` },
                          { rotulo: 'Diagnóstico', icone: ClipboardCheck, href: `/comercial/diagnosticos?novo=1&empresa=${l.id}` },
                          ...(l.proposta_id ? [{ rotulo: 'Nova proposta de reajuste', icone: FileSignature, href: linkReajuste(l) }] : []),
                        ]} />
                      </span></td>
                    </tr>
                  );
                })}
                {visiveis.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-sm text-texto-suave">Nenhum cliente neste filtro.</td></tr>}
              </tbody>
            </table>
          </div>
          {visiveis.length > limite && <div className="border-t border-borda p-3 text-center"><Botao variante="fantasma" tamanho="sm" onClick={() => setLimite((n) => n + PASSO * 2)}>Mostrar mais {Math.min(PASSO * 2, visiveis.length - limite)}</Botao></div>}
        </Cartao>
        <AvisoCaixa tom="neutro">
          A tabela usada é a de honorários do Comercial, sem funcionários. “Não optante” é comparado ao Lucro Presumido, porque a planilha não diz se é Presumido ou Real. O faturamento vem do Contábil; com menos de 12 meses lançados, o ano é projetado pela média (≈). Propostas de reajuste ficam visíveis só para administradores.
        </AvisoCaixa>
      </div>
    </>
  );
}
