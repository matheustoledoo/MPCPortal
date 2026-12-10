'use client';

import { useEffect, useMemo, useState } from 'react';

import { AlertTriangle, Building2, Check, ClipboardCopy, Info, Printer, RotateCcw, Search, X } from 'lucide-react';

import { Botao, Campo, Cartao, CabecalhoCartao, EstadoVazio, Selecao, cn, useAvisos } from '@/components/ui';
import { formatarCnpjContabil } from '@/lib/contabil';
import { dataBr } from '@/lib/ferramentas/calculos';
import { ler } from '@/lib/ferramentas/definicoes';
import { brlGc, calcularGanhoCapital, mesTexto, somarMeses, type ModoDepreciacao, type Regime, type TabGanhoCapital } from '@/lib/ferramentas/ganho-capital';
import { abrirParaImprimir, agoraBr, esc, escBr } from '@/lib/impressao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { TabelaFerramenta } from '@/types/banco';

interface EmpresaMatriz {
  id: string;
  codigo: string | null;
  razao_social: string;
  cnpj: string | null;
  tributacao: string | null;
  categoria: string | null;
  prioridade: string | null;
}

const REGIMES: { valor: Regime; rotulo: string }[] = [
  { valor: 'SN', rotulo: 'Simples Nacional' },
  { valor: 'LP', rotulo: 'Lucro Presumido' },
  { valor: 'LR', rotulo: 'Lucro Real' },
];

const SITUACAO_ALERTA: Record<string, string> = {
  transferida: 'transferida',
  baixada: 'baixada',
  suspensa: 'com serviços suspensos',
  nao_fazemos: 'marcada como “não fazemos a contabilidade”',
};

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number) => `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const mesAtual = () => new Date().toISOString().slice(0, 7);

function regimeDe(tributacao: string | null): Regime | null {
  const t = (tributacao ?? '').toUpperCase();
  if (t === 'SN' || t === 'MEI' || t.includes('SIMPLES')) return 'SN';
  if (t === 'LP' || t.includes('PRESUMIDO')) return 'LP';
  if (t === 'LR' || t.includes('REAL')) return 'LR';
  return null;
}

function CampoMoeda({ rotulo, valor, aoMudar, dica }: { rotulo: string; valor: string; aoMudar: (v: string) => void; dica?: string }) {
  return (
    <Campo
      rotulo={rotulo}
      value={valor}
      inputMode="decimal"
      placeholder="0,00"
      dica={dica}
      onChange={(e) => aoMudar(e.target.value)}
      onBlur={() => valor.trim() && aoMudar(fmt(ler(valor)))}
    />
  );
}

function Opcoes<T extends string>({ valor, opcoes, aoMudar, rotulo }: { valor: T; opcoes: { valor: T; rotulo: string }[]; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="flex flex-wrap gap-1.5">
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={valor === o.valor}
          onClick={() => aoMudar(o.valor)}
          className={cn(
            'rounded-lg border px-3 py-1.5 text-sm transition',
            valor === o.valor ? 'border-marca-400 bg-marca-50 font-semibold text-marca-800' : 'border-borda bg-white text-texto-suave hover:bg-slate-50',
          )}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

export function CalculadoraGanhoCapital({ tabela, buscaContabil }: { tabela: TabelaFerramenta | null; buscaContabil: boolean }) {
  const { avisar } = useAvisos();
  const tab = tabela?.dados as TabGanhoCapital | undefined;

  const [regime, setRegime] = useState<Regime>('LP');
  const [periodo, setPeriodo] = useState<1 | 3>(3);
  const [csll, setCsll] = useState(9);
  const [base, setBase] = useState('');
  const [busca, setBusca] = useState('');
  const [sugestoes, setSugestoes] = useState<EmpresaMatriz[]>([]);
  const [empresa, setEmpresa] = useState<{ nome: string; codigo: string | null; cnpj: string | null; info: string | null; alerta: string | null } | null>(null);
  const [nomeLivre, setNomeLivre] = useState('');
  const [consultando, setConsultando] = useState(false);
  const [descricao, setDescricao] = useState('');
  const [tipo, setTipo] = useState('0');
  const [taxaLivre, setTaxaLivre] = useState('');
  const [aquisicao, setAquisicao] = useState('');
  const [venda, setVenda] = useState(mesAtual());
  const [custo, setCusto] = useState('');
  const [valorVenda, setValorVenda] = useState('');
  const [modoDep, setModoDep] = useState<ModoDepreciacao>('calc');
  const [depManual, setDepManual] = useState('');
  const [aPrazo, setAPrazo] = useState(false);
  const [entrada, setEntrada] = useState('');
  const [parcelas, setParcelas] = useState('12');
  const [primeira, setPrimeira] = useState('');
  const [copiado, setCopiado] = useState(false);

  const digitosBusca = busca.replace(/\D/g, '');
  const cnpjDigitado = digitosBusca.length === 14 && /^[\d.\/\s-]+$/.test(busca.trim()) ? digitosBusca : null;

  useEffect(() => {
    if (!buscaContabil || busca.trim().length < 1 || empresa) {
      setSugestoes([]);
      return;
    }
    const t = window.setTimeout(async () => {
      const { data } = await criarClienteNavegador().rpc('contabil_buscar_empresas', { p_termo: busca.trim() });
      setSugestoes(((data as EmpresaMatriz[] | null) ?? []).slice(0, 8));
    }, 250);
    return () => window.clearTimeout(t);
  }, [busca, buscaContabil, empresa]);

  function escolher(e: EmpresaMatriz) {
    const rg = regimeDe(e.tributacao);
    if (rg) setRegime(rg);
    setEmpresa({
      nome: e.razao_social,
      codigo: e.codigo,
      cnpj: e.cnpj,
      info: [e.codigo ? `Cód. ${e.codigo}` : null, e.cnpj ? `CNPJ ${formatarCnpjContabil(e.cnpj)}` : null, e.tributacao, e.tributacao?.toUpperCase() === 'MEI' ? 'MEI calculado pela regra do Simples' : null].filter(Boolean).join(' · '),
      alerta: e.categoria && SITUACAO_ALERTA[e.categoria] ? `Atenção: empresa ${SITUACAO_ALERTA[e.categoria]} na matriz do Contábil.` : null,
    });
    setBusca('');
    setSugestoes([]);
  }

  async function consultarReceita() {
    if (!cnpjDigitado) return;
    setConsultando(true);
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpjDigitado}`);
      if (r.status === 404) {
        avisar('alerta', 'CNPJ não encontrado na Receita.');
        return;
      }
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { razao_social?: string; descricao_situacao_cadastral?: string; opcao_pelo_simples?: boolean | null };
      if (j.opcao_pelo_simples === true) setRegime('SN');
      setEmpresa({
        nome: j.razao_social ?? '',
        codigo: null,
        cnpj: cnpjDigitado,
        info: [`CNPJ ${formatarCnpjContabil(cnpjDigitado)}`, j.descricao_situacao_cadastral, j.opcao_pelo_simples === true ? 'optante do Simples' : j.opcao_pelo_simples === false ? 'não optante do Simples: marque Presumido ou Real' : null].filter(Boolean).join(' · '),
        alerta: buscaContabil ? 'Empresa fora da matriz do Contábil (dados da Receita).' : null,
      });
      setBusca('');
    } catch {
      avisar('erro', 'Não consegui consultar a Receita agora. Digite o nome da empresa.');
    } finally {
      setConsultando(false);
    }
  }

  const taxa = tipo === 'custom' ? ler(taxaLivre) : (tab?.depreciacao[Number(tipo)]?.taxa ?? 0);

  const resultado = useMemo(() => {
    if (!tab || ler(custo) <= 0) return null;
    return calcularGanhoCapital(
      {
        regime,
        periodoMeses: periodo,
        csll,
        base: ler(base),
        empresa: empresa?.nome || nomeLivre.trim() || undefined,
        codigo: empresa?.codigo,
        cnpj: empresa?.cnpj,
        descricao: descricao.trim(),
        taxa,
        aquisicao,
        venda,
        custo: ler(custo),
        valorVenda: ler(valorVenda),
        modoDepreciacao: modoDep,
        depreciacaoInformada: ler(depManual),
        aPrazo,
        entrada: ler(entrada),
        parcelas: Number(parcelas) || 1,
        primeiraParcela: primeira || undefined,
      },
      tab,
    );
  }, [tab, regime, periodo, csll, base, empresa, nomeLivre, descricao, taxa, aquisicao, venda, custo, valorVenda, modoDep, depManual, aPrazo, entrada, parcelas, primeira]);

  function limpar() {
    setBase('');
    setEmpresa(null);
    setNomeLivre('');
    setBusca('');
    setDescricao('');
    setAquisicao('');
    setVenda(mesAtual());
    setCusto('');
    setValorVenda('');
    setDepManual('');
    setEntrada('');
    setAPrazo(false);
  }

  async function copiar() {
    if (!resultado) return;
    try {
      await navigator.clipboard.writeText(resultado.memoria);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1500);
    } catch {
      avisar('alerta', 'Não foi possível copiar. Selecione o texto da memória e use Ctrl+C.');
    }
  }

  function imprimir() {
    if (!resultado || !tabela) return;
    const nome = empresa?.nome || nomeLivre.trim();
    const corpo = `
      <h1>Ganho de capital — ativo imobilizado</h1>
      <p class="sub">${esc(nome || 'Empresa não informada')}${empresa?.cnpj ? ` · CNPJ ${esc(formatarCnpjContabil(empresa.cnpj))}` : ''} · gerado em ${esc(agoraBr())}</p>
      <h2>Dados</h2>
      <table><tbody>
        <tr><td>Regime</td><td>${esc(REGIMES.find((r) => r.valor === regime)?.rotulo)}</td></tr>
        <tr><td>Bem</td><td>${esc(descricao || '—')}</td></tr>
        <tr><td>Aquisição / venda</td><td>${esc(mesTexto(aquisicao))} → ${esc(mesTexto(venda))}</td></tr>
        <tr><td>Depreciação</td><td>${esc(resultado.textoDepreciacao)}</td></tr>
        ${aPrazo && resultado.infoPrazo ? `<tr><td>Recebimento</td><td>${esc(resultado.infoPrazo)}</td></tr>` : ''}
      </tbody></table>
      <h2>Resultado</h2>
      <table><tbody>${resultado.linhas.map((l) => `<tr${l.total ? ' style="font-weight:700"' : ''}><td>${esc(l.rotulo)}</td><td style="text-align:right">${esc(brlGc(l.valor))}</td></tr>`).join('')}</tbody></table>
      ${
        resultado.periodos.length
          ? `<h2>Cronograma (venda a prazo)</h2><table><thead><tr><th>Período</th><th>Recebido</th><th>Ganho</th><th>Imposto</th></tr></thead><tbody>${resultado.periodos
              .map((p) => `<tr><td>${esc(p.chave)}</td><td>${esc(brlGc(p.recebido))}</td><td>${esc(brlGc(p.ganho))}</td><td>${esc(brlGc(p.total))}</td></tr>`)
              .join('')}</tbody></table>`
          : ''
      }
      <h2>Observações</h2><ul>${resultado.notas.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      <h2>Memória de cálculo</h2><p style="font-family:monospace;font-size:11px">${escBr(resultado.memoria)}</p>
      <h2>Base legal</h2><p>${esc(tabela.fonte)} (tabela vigente desde ${esc(dataBr(tabela.vigencia_inicio))}${tabela.conferido_em ? `, conferida em ${esc(dataBr(tabela.conferido_em))}` : ''}).</p>
      <p class="sub">Cálculo de apoio. Confira as regras do caso concreto antes de recolher.</p>`;
    if (!abrirParaImprimir(`Ganho de capital${nome ? ` — ${nome}` : ''}`, corpo)) avisar('alerta', 'Permita pop-ups para imprimir ou salvar em PDF.');
  }

  if (!tab) {
    return (
      <EstadoVazio
        icone={<AlertTriangle className="h-6 w-6" />}
        titulo="Tabela de ganho de capital não cadastrada"
        descricao="O administrador precisa cadastrar a tabela “ganho_capital” em Ferramentas → Tabelas e vigências."
      />
    );
  }

  const g = resultado?.ganho ?? 0;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
      {/* Entrada */}
      <div className="space-y-5">
        <Cartao>
          <CabecalhoCartao titulo="Empresa" />
          <div className="space-y-4 p-5">
            <Opcoes rotulo="Regime tributário" valor={regime} opcoes={REGIMES} aoMudar={setRegime} />
            {empresa ? (
              <div className="rounded-lg border border-borda bg-superficie px-3 py-2.5">
                <div className="flex items-start gap-3">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-marca-600" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-texto">{empresa.nome || 'Sem razão social'}</p>
                    {empresa.info && <p className="text-xs text-texto-suave">{empresa.info}</p>}
                    {empresa.alerta && <p className="mt-1 text-xs font-medium text-alerta">{empresa.alerta}</p>}
                  </div>
                  <button onClick={() => setEmpresa(null)} className="text-texto-suave hover:text-texto" aria-label="Trocar empresa">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative space-y-2">
                <Campo
                  rotulo={buscaContabil ? 'Código, CNPJ ou nome' : 'CNPJ (para consultar na Receita)'}
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder={buscaContabil ? 'Busque na matriz do Contábil' : '00.000.000/0000-00'}
                  iconeInicial={<Search className="h-4 w-4" />}
                  dica={buscaContabil ? 'O regime é marcado sozinho pela tributação da matriz.' : undefined}
                />
                {sugestoes.length > 0 && (
                  <ul className="absolute z-10 w-full overflow-hidden rounded-lg border border-borda bg-white shadow-lg">
                    {sugestoes.map((s) => (
                      <li key={s.id}>
                        <button onClick={() => escolher(s)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
                          {s.codigo && <span className="w-12 shrink-0 text-texto-fraco">{s.codigo}</span>}
                          <span className="min-w-0 flex-1 truncate">{s.razao_social}</span>
                          {s.tributacao && <span className="shrink-0 text-xs text-texto-suave">{s.tributacao}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {cnpjDigitado && !sugestoes.length && (
                  <Botao variante="secundario" tamanho="sm" onClick={() => void consultarReceita()} carregando={consultando}>
                    Consultar CNPJ na Receita
                  </Botao>
                )}
                {!buscaContabil && <Campo rotulo="Empresa" value={nomeLivre} onChange={(e) => setNomeLivre(e.target.value)} maxLength={200} />}
              </div>
            )}
            {regime !== 'SN' && (
              <div className="grid gap-3 sm:grid-cols-2">
                {regime === 'LR' && (
                  <Selecao rotulo="Período de apuração" value={periodo} onChange={(e) => setPeriodo(Number(e.target.value) as 1 | 3)}>
                    <option value={3}>Trimestral (limite do adicional {brlGc(tab.limite_adicional_mensal * 3)})</option>
                    <option value={1}>Mensal / estimativa (limite {brlGc(tab.limite_adicional_mensal)})</option>
                  </Selecao>
                )}
                <Selecao rotulo="Alíquota da CSLL" value={csll} onChange={(e) => setCsll(Number(e.target.value))}>
                  {tab.csll.map((a, i) => (
                    <option key={a} value={a}>{fmt(a).replace(',00', '')}%{i === 0 ? ' (regra geral)' : ''}</option>
                  ))}
                </Selecao>
                <div className="sm:col-span-2">
                  <CampoMoeda
                    rotulo="Base de IRPJ do período sem a venda (R$)"
                    valor={base}
                    aoMudar={setBase}
                    dica={
                      regime === 'LP'
                        ? 'Lucro presumido do trimestre (receitas × presunção + outras receitas). Serve para calcular o adicional de 10% sobre o ganho.'
                        : 'Lucro real (ou base de estimativa) do período sem esta venda. Pode ser negativo se houver prejuízo no período.'
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </Cartao>

        <Cartao>
          <CabecalhoCartao titulo="Bem" />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Campo rotulo="Descrição" value={descricao} maxLength={200} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: veículo placa ABC-1234" />
            </div>
            <Selecao rotulo="Tipo de bem (taxa anual de depreciação)" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {tab.depreciacao.map((d, i) => (
                <option key={i} value={String(i)}>{d.rotulo}, {fmt(d.taxa).replace(',00', '')}% a.a.</option>
              ))}
              <option value="custom">Outra taxa…</option>
            </Selecao>
            {tipo === 'custom' ? <Campo rotulo="Taxa anual (%)" value={taxaLivre} inputMode="decimal" onChange={(e) => setTaxaLivre(e.target.value)} /> : <div />}
            <Campo rotulo="Mês de aquisição / início de uso" type="month" value={aquisicao} onChange={(e) => setAquisicao(e.target.value)} />
            <Campo rotulo="Mês da venda" type="month" value={venda} onChange={(e) => setVenda(e.target.value)} />
          </div>
        </Cartao>

        <Cartao>
          <CabecalhoCartao titulo="Valores" />
          <div className="space-y-4 p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <CampoMoeda rotulo="Custo de aquisição (R$)" valor={custo} aoMudar={setCusto} />
              <CampoMoeda rotulo="Valor de venda (R$)" valor={valorVenda} aoMudar={setValorVenda} />
            </div>
            <Opcoes
              rotulo="Depreciação acumulada"
              valor={modoDep}
              aoMudar={setModoDep}
              opcoes={[
                { valor: 'calc', rotulo: 'Calcular pela taxa' },
                { valor: 'man', rotulo: 'Informar valor do razão' },
                { valor: 'none', rotulo: 'Sem depreciação' },
              ]}
            />
            {modoDep === 'man' && <CampoMoeda rotulo="Depreciação acumulada até a venda (R$)" valor={depManual} aoMudar={setDepManual} />}
            {resultado && <p className="rounded-lg bg-superficie px-3 py-2 text-xs text-texto-suave">{resultado.textoDepreciacao}</p>}
          </div>
        </Cartao>

        <Cartao>
          <CabecalhoCartao titulo="Recebimento" />
          <div className="space-y-4 p-5">
            <Opcoes
              rotulo="Forma de recebimento"
              valor={aPrazo ? 'prazo' : 'vista'}
              aoMudar={(v) => setAPrazo(v === 'prazo')}
              opcoes={[
                { valor: 'vista', rotulo: 'À vista' },
                { valor: 'prazo', rotulo: 'A prazo (parcelado)' },
              ]}
            />
            {aPrazo && (
              <div className="grid gap-3 sm:grid-cols-3">
                <CampoMoeda rotulo="Entrada no mês da venda (R$)" valor={entrada} aoMudar={setEntrada} />
                <Campo rotulo="Nº de parcelas mensais" type="number" min={1} max={360} value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
                <Campo rotulo="1ª parcela em" type="month" value={primeira || somarMeses(venda, 1)} onChange={(e) => setPrimeira(e.target.value)} />
              </div>
            )}
            {aPrazo && resultado?.infoPrazo && <p className="rounded-lg bg-superficie px-3 py-2 text-xs text-texto-suave">{resultado.infoPrazo}</p>}
          </div>
        </Cartao>
      </div>

      {/* Resultado */}
      <div className="space-y-5 xl:sticky xl:top-5 xl:self-start">
        {!resultado ? (
          <Cartao className="p-8 text-center text-sm text-texto-suave">Informe o custo de aquisição e o valor de venda para ver o cálculo.</Cartao>
        ) : (
          <>
            {resultado.erros.length > 0 && (
              <p className="flex items-start gap-2 rounded-lg bg-erro-suave px-3 py-2 text-sm text-erro">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {resultado.erros.join(' ')}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-marca-700 p-4 text-white">
                <p className="text-xs text-white/80">{g < 0 ? 'Perda de capital' : 'Ganho de capital'}</p>
                <p className="mt-1 text-xl font-semibold">{brlGc(Math.abs(g))}</p>
              </div>
              <div className="rounded-xl bg-white p-4 ring-1 ring-borda">
                <p className="text-xs text-texto-suave">Total de impostos</p>
                <p className="mt-1 text-xl font-semibold text-texto">{brlGc(resultado.total)}</p>
              </div>
            </div>
            <p className={cn('rounded-full px-3 py-1.5 text-center text-xs font-medium', g > 0 ? 'bg-alerta-suave text-alerta' : 'bg-sucesso-suave text-sucesso')}>
              {g > 0
                ? `Alíquota efetiva sobre o ganho: ${pct(resultado.efetiva)}${resultado.periodos.length ? ` · imposto dividido em ${resultado.periodos.length} ${regime === 'LP' || (regime === 'LR' && periodo === 3) ? 'trimestres' : 'meses'}` : ''}`
                : g < 0
                  ? 'Venda com perda: sem imposto sobre ganho'
                  : 'Venda pelo valor contábil: sem ganho'}
            </p>

            <Cartao>
              <table className="w-full text-sm">
                <tbody>
                  {resultado.linhas.map((l, i) => (
                    <tr key={i} className={cn('border-b border-borda last:border-0', l.total && 'bg-marca-50 font-semibold')}>
                      <td className="px-4 py-2 text-texto">{l.rotulo}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-texto">{brlGc(l.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Cartao>

            {resultado.periodos.length > 0 && (
              <Cartao>
                <CabecalhoCartao titulo="Cronograma do imposto" />
                <table className="w-full text-xs">
                  <thead className="bg-superficie text-texto-suave">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Período</th>
                      <th className="px-3 py-2 text-right font-medium">Recebido</th>
                      <th className="px-3 py-2 text-right font-medium">Ganho</th>
                      <th className="px-3 py-2 text-right font-medium">Imposto</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {resultado.periodos.map((p) => (
                      <tr key={p.chave} className="border-t border-borda">
                        <td className="px-3 py-1.5">{p.chave}</td>
                        <td className="px-3 py-1.5 text-right">{brlGc(p.recebido)}</td>
                        <td className="px-3 py-1.5 text-right">{brlGc(p.ganho)}</td>
                        <td className="px-3 py-1.5 text-right">{brlGc(p.total)}</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-borda font-semibold">
                      <td className="px-3 py-1.5">Total</td>
                      <td className="px-3 py-1.5 text-right">{brlGc(ler(valorVenda))}</td>
                      <td className="px-3 py-1.5 text-right">{brlGc(g)}</td>
                      <td className="px-3 py-1.5 text-right">{brlGc(resultado.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </Cartao>
            )}

            <Cartao>
              <CabecalhoCartao titulo="Observações" />
              <ul className="space-y-2 p-4 text-xs leading-relaxed text-texto">
                {resultado.notas.map((n, i) => (
                  <li key={i} className="flex gap-2">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-marca-600" />
                    {n}
                  </li>
                ))}
              </ul>
            </Cartao>

            <Cartao>
              <CabecalhoCartao titulo="Memória de cálculo" />
              <pre className="overflow-x-auto whitespace-pre px-4 pb-4 pt-3 font-mono text-[11px] leading-relaxed text-texto">{resultado.memoria}</pre>
            </Cartao>

            <div className="flex flex-wrap gap-2">
              <Botao variante="secundario" onClick={() => void copiar()}>
                {copiado ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />} {copiado ? 'Copiado' : 'Copiar memória'}
              </Botao>
              <Botao variante="secundario" onClick={imprimir}>
                <Printer className="h-4 w-4" /> Imprimir / PDF
              </Botao>
              <Botao variante="fantasma" onClick={limpar}>
                <RotateCcw className="h-4 w-4" /> Limpar
              </Botao>
            </div>
          </>
        )}
        {tabela && (
          <p className="text-[11px] leading-relaxed text-texto-fraco">
            Base legal: {tabela.fonte}. Tabela vigente desde {dataBr(tabela.vigencia_inicio)}
            {tabela.conferido_em ? `, conferida em ${dataBr(tabela.conferido_em)}` : ''}. Cálculo de apoio: confira o caso concreto antes de recolher.
          </p>
        )}
      </div>
    </div>
  );
}
