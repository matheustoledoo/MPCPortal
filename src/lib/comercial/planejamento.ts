/**
 * Planejamento Lucro Real (funções puras).
 *
 * Segue a planilha "Planejamento Lucro Real": 12 meses de faturamento, custos
 * e despesas. A partir dela calcula o Lucro Real por trimestre e por ano e
 * compara com o Presumido e o Simples usando os mesmos números.
 *
 * O que dá crédito e o que é dedutível fica marcado linha a linha, com a base
 * legal ao lado, e pode ser mudado por quem está planejando.
 */

import * as c from '@/lib/ferramentas/calculos';
import { centavos, chaveTexto, lerNumero, novoId } from './comum';
import { ANO_CBS, anexoDe, atividadeDe, cbsIbs, type AnexoEntrada, type AtividadeSimulador, type TabelasSimulador } from './simulador';
import type { LinhaPlanejamento } from '@/types/comercial';

const { arred, pct, brl } = c;

/* -------------------------------------------------------------------------- */
/* Linhas da planilha                                                          */
/* -------------------------------------------------------------------------- */

type ModeloLinha = Omit<LinhaPlanejamento, 'id' | 'valores' | 'obs'> & { base: string; nomes?: string[] };

/** As linhas da planilha, na mesma ordem. `base` explica a marcação sugerida. */
export const LINHAS_MODELO: ModeloLinha[] = [
  { chave: 'faturamento', rotulo: 'Faturamento', tipo: 'receita', encargo: 'nenhum', dedutivel: false, credito_ate_2026: false, credito_2027: 0, base: 'Receita bruta do mês, com os tributos dentro do preço.' },
  { chave: 'mao_obra_pj', rotulo: 'Mão de obra técnica PJ', tipo: 'custo', encargo: 'nenhum', dedutivel: true, credito_ate_2026: true, credito_2027: 100, base: 'Serviço de empresa usado como insumo (Lei 10.833, art. 3º, II). Em 2027, crédito do que vier destacado na nota.' },
  { chave: 'mao_obra_pf', rotulo: 'Mão de obra técnica Pessoa física', tipo: 'custo', encargo: 'autonomo', dedutivel: true, credito_ate_2026: false, credito_2027: 0, nomes: ['mao de obra tecnica pf'], base: 'Pagamento a pessoa física não dá crédito (Lei 10.833, art. 3º, § 2º, I) e gera INSS patronal de 20%.' },
  { chave: 'salarios', rotulo: 'Salários (Funcionário)', tipo: 'custo', encargo: 'folha', dedutivel: true, credito_ate_2026: false, credito_2027: 0, nomes: ['salarios(funcionario)', 'salarios', 'salarios funcionario'], base: 'Folha não dá crédito. FGTS, INSS patronal, RAT e terceiros são somados pelo portal.' },
  { chave: 'material', rotulo: 'Material utilizado na prestação de serviços', tipo: 'custo', encargo: 'nenhum', dedutivel: true, credito_ate_2026: true, credito_2027: 100, base: 'Insumo da prestação de serviço (Lei 10.833, art. 3º, II).' },
  { chave: 'agua', rotulo: 'Água', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 100, base: 'Até 2026 só dá crédito se for insumo comprovado. Em 2027 vale o destacado na conta.' },
  { chave: 'luz', rotulo: 'Luz', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: true, credito_2027: 100, nomes: ['energia', 'energia eletrica'], base: 'Energia elétrica consumida no estabelecimento (Lei 10.833, art. 3º, III).' },
  { chave: 'telefone', rotulo: 'Telefone / Internet', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 100, nomes: ['telefone/internet', 'telefone', 'internet'], base: 'Até 2026 só dá crédito se for insumo comprovado. Em 2027 vale o destacado na conta.' },
  { chave: 'aluguel', rotulo: 'Aluguel imóvel comercial', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: true, credito_2027: 30, nomes: ['aluguel'], base: 'Só quando pago a pessoa jurídica (Lei 10.833, art. 3º, IV). Em 2027 a locação tem alíquota reduzida em 70% (LC 214, art. 261): o crédito é de 30% do cheio.' },
  { chave: 'alvara', rotulo: 'Alvará Municipal', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 0, nomes: ['alvara'], base: 'Taxa pública: reduz o lucro, mas não dá crédito.' },
  { chave: 'banco', rotulo: 'Taxas com banco', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 100, nomes: ['tarifas bancarias', 'taxas banco'], base: 'Sem crédito de PIS/Cofins. Em 2027 as tarifas dão crédito de CBS/IBS (LC 214, arts. 184 e 198).' },
  { chave: 'prolabore', rotulo: 'Pró-labore dos sócios', tipo: 'despesa', encargo: 'prolabore', dedutivel: true, credito_ate_2026: false, credito_2027: 0, nomes: ['pro-labore', 'pro labore'], base: 'Linha acrescentada pelo portal: não está na planilha original, mas reduz o lucro e gera INSS patronal.' },
];

/** Linhas que costumam faltar, para acrescentar com um clique. */
export const LINHAS_EXTRAS: Pick<ModeloLinha, 'rotulo' | 'tipo' | 'encargo' | 'dedutivel' | 'credito_ate_2026' | 'credito_2027' | 'base'>[] = [
  { rotulo: 'Outras receitas', tipo: 'receita', encargo: 'nenhum', dedutivel: false, credito_ate_2026: false, credito_2027: 0, base: 'Some aqui só o que for receita da atividade.' },
  { rotulo: 'Mercadorias para revenda', tipo: 'custo', encargo: 'nenhum', dedutivel: true, credito_ate_2026: true, credito_2027: 100, base: 'Bens para revenda (Lei 10.833, art. 3º, I).' },
  { rotulo: 'Marketing e publicidade', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 100, base: 'Até 2026, em regra, não é insumo. Em 2027 vale o destacado na nota.' },
  { rotulo: 'Sistemas e softwares', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 100, base: 'Até 2026 só dá crédito se for insumo comprovado.' },
  { rotulo: 'Honorários contábeis', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 70, base: 'Em 2027 a contabilidade tem alíquota reduzida em 30% (LC 214, art. 127): crédito de 70% do cheio.' },
  { rotulo: 'Depreciação', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 0, base: 'Reduz o lucro sem sair do caixa. Marque o crédito só para máquinas usadas na prestação do serviço.' },
  { rotulo: 'Juros e despesas financeiras', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 0, base: 'Reduz o lucro; juros não dão crédito.' },
  { rotulo: 'Multas e despesas sem nota', tipo: 'despesa', encargo: 'nenhum', dedutivel: false, credito_ate_2026: false, credito_2027: 0, base: 'Em regra, não reduz o Lucro Real: entra como adição.' },
];

export const baseLegalDaLinha = (l: Pick<LinhaPlanejamento, 'chave' | 'rotulo'>): string =>
  (l.chave ? LINHAS_MODELO.find((m) => m.chave === l.chave)?.base : LINHAS_EXTRAS.find((m) => m.rotulo === l.rotulo)?.base) ?? '';

const zeros = () => Array.from({ length: 12 }, () => 0);

export const linhasIniciais = (): LinhaPlanejamento[] =>
  LINHAS_MODELO.map(({ base: _b, nomes: _n, ...m }) => ({ ...m, id: novoId(), valores: zeros(), obs: '' }));

export function novaLinha(p?: Partial<LinhaPlanejamento>): LinhaPlanejamento {
  return { id: novoId(), chave: '', rotulo: '', tipo: 'despesa', encargo: 'nenhum', dedutivel: true, credito_ate_2026: false, credito_2027: 0, valores: zeros(), obs: '', ...p };
}

/** Garante 12 números em cada linha (dados antigos ou vindos de importação). */
export const arrumarLinhas = (linhas: LinhaPlanejamento[]): LinhaPlanejamento[] =>
  linhas.map((l) => ({ ...novaLinha(), ...l, valores: Array.from({ length: 12 }, (_, i) => Number(l.valores?.[i]) || 0) }));

/* -------------------------------------------------------------------------- */
/* Premissas                                                                   */
/* -------------------------------------------------------------------------- */

export interface PremissasPlanejamento {
  apuracao: 'trimestral' | 'anual';
  atividade: AtividadeSimulador;
  anexo: AnexoEntrada;
  iss: number;
  icms: number;
  reducao: number;
  rat: number;
  terceiros: number;
  /** % sobre os salários para 13º e férias (0 = já estão nos valores do mês). */
  provisoes: number;
  /** Prejuízo fiscal de anos anteriores (e base negativa da CSLL). */
  prejuizo: number;
  adicoes: number;
  exclusoes: number;
  /** Receita dos 12 meses antes de janeiro; nulo = usa a do próprio ano. */
  rbt12: number | null;
  /** Presunção de serviço hospitalar (8% e 12%), quando a empresa cumpre os requisitos. */
  hospitalar: boolean;
}

export const PREMISSAS_PADRAO: PremissasPlanejamento = {
  apuracao: 'trimestral', atividade: 'saude', anexo: 'auto', iss: 2, icms: 0, reducao: 60, rat: 2, terceiros: 5.8, provisoes: 0,
  prejuizo: 0, adicoes: 0, exclusoes: 0, rbt12: null, hospitalar: false,
};

/* -------------------------------------------------------------------------- */
/* Resultado                                                                   */
/* -------------------------------------------------------------------------- */

export interface MesPlanejamento {
  receita: number;
  /** PIS/Cofins (até 2026) ou CBS/IBS (2027). */
  debito: number;
  credito: number;
  aPagar: number;
  saldoCredito: number;
  local: number;
  /** Custos e despesas digitados, já sem o crédito. */
  custos: number;
  encargos: number;
  lucroContabil: number;
  adicoes: number;
  exclusoes: number;
  lucroReal: number;
}

export interface PeriodoReal { rotulo: string; meses: number[]; lucro: number; compensado: number; base: number; irpj: number; adicional: number; csll: number; total: number }
export interface ApuracaoReal { periodos: PeriodoReal[]; irpj: number; adicional: number; csll: number; total: number; prejuizoFinal: number }

export interface RegimePlanejado {
  id: 'real' | 'presumido' | 'simples';
  nome: string;
  subtitulo: string;
  total: number;
  percentual: number;
  /** Lucro do ano depois de todos os tributos e encargos. */
  lucroLiquido: number;
  linhas: { rotulo: string; valor: number; detalhe: string }[];
  impedimento: string | null;
}

export interface ResultadoPlanejamento {
  meses: MesPlanejamento[];
  receita: number;
  custos: number;
  encargos: number;
  lucroAntes: number;
  /** Lucro antes do IRPJ/CSLL ÷ receita. */
  margem: number;
  creditos: number;
  trimestral: ApuracaoReal;
  anual: ApuracaoReal;
  apuracaoMelhor: 'trimestral' | 'anual';
  economiaApuracao: number;
  regimes: RegimePlanejado[];
  melhor: RegimePlanejado | null;
  economia: number;
  /** Margem abaixo da qual o Lucro Real vence o Presumido. */
  margemVirada: number | null;
  avisos: string[];
}

const soma = (v: number[]) => v.reduce((s, x) => s + x, 0);

export function totalDaLinha(l: LinhaPlanejamento) { return centavos(soma(l.valores)); }

/* -------------------------------------------------------------------------- */
/* Cálculo                                                                     */
/* -------------------------------------------------------------------------- */

/** IRPJ e CSLL do Lucro Real, com compensação de prejuízo limitada a 30% do lucro. */
function apurarReal(lucros: number[], grupos: { rotulo: string; meses: number[] }[], prejuizoInicial: number, tab: c.TabReal): ApuracaoReal {
  let prejuizo = Math.max(0, prejuizoInicial);
  const periodos = grupos.map(({ rotulo, meses }) => {
    const lucro = arred(soma(meses.map((m) => lucros[m])));
    let compensado = 0;
    if (lucro > 0) { compensado = arred(Math.min(prejuizo, lucro * 0.3)); prejuizo = arred(prejuizo - compensado); }
    else prejuizo = arred(prejuizo - lucro);
    const base = arred(Math.max(0, lucro - compensado));
    const r = c.lucroReal({ receita: 0, lucro: base, creditosPisCofins: 0, meses: meses.length }, tab);
    return { rotulo, meses, lucro, compensado, base, irpj: r.irpj, adicional: r.adicional, csll: r.csll, total: arred(r.irpj + r.adicional + r.csll) };
  });
  const s = (k: 'irpj' | 'adicional' | 'csll' | 'total') => arred(soma(periodos.map((p) => p[k])));
  return { periodos, irpj: s('irpj'), adicional: s('adicional'), csll: s('csll'), total: s('total'), prejuizoFinal: prejuizo };
}

const TRIMESTRES = [0, 1, 2, 3].map((t) => ({ rotulo: `${t + 1}º trimestre`, meses: [0, 1, 2].map((m) => t * 3 + m) }));
const ANO_INTEIRO = [{ rotulo: 'Ano', meses: Array.from({ length: 12 }, (_, i) => i) }];

export function calcularPlanejamento(linhasBrutas: LinhaPlanejamento[], p: PremissasPlanejamento, t: TabelasSimulador): ResultadoPlanejamento {
  const linhas = arrumarLinhas(linhasBrutas);
  const a = atividadeDe(p.atividade);
  const local = a.imposto === 'iss' ? p.iss : p.icms;
  const cumulativo = !t.reforma && p.atividade === 'saude';
  const cheiaPisCofins = (t.real.pis + t.real.cofins) / 100;
  const cumulativaPisCofins = (t.presumido.pis + t.presumido.cofins) / 100;
  const de = (tipo: LinhaPlanejamento['encargo'], m: number) => soma(linhas.filter((l) => l.tipo !== 'receita' && l.encargo === tipo).map((l) => l.valores[m]));

  let saldo = 0;
  const meses: MesPlanejamento[] = [];
  const detalheEncargos = { fgts: 0, patronal: 0, rat: 0, autonomo: 0 };

  for (let m = 0; m < 12; m++) {
    const preco = soma(linhas.filter((l) => l.tipo === 'receita').map((l) => l.valores[m]));
    const gastos = linhas.filter((l) => l.tipo !== 'receita');
    const custosBrutos = soma(gastos.map((l) => l.valores[m]));

    let receita = preco;
    let debito = 0;
    let credito = 0;
    if (t.reforma) {
      const compras = soma(gastos.map((l) => (l.valores[m] * Math.min(100, Math.max(0, l.credito_2027))) / 100));
      const r = cbsIbs({ preco, foraDaBase: local, reducao: p.reducao, compras }, t.reforma);
      receita = r.receita; debito = r.debito; credito = r.creditoTotal;
    } else if (cumulativo) {
      debito = arred(preco * cumulativaPisCofins);
    } else {
      debito = arred(preco * cheiaPisCofins);
      credito = arred(soma(gastos.filter((l) => l.credito_ate_2026).map((l) => l.valores[m])) * cheiaPisCofins);
    }
    // Crédito que sobra no mês passa para os seguintes (Lei 10.833, art. 3º, § 4º).
    const disponivel = saldo + credito;
    const usado = Math.min(debito, disponivel);
    saldo = arred(disponivel - usado);

    const salarios = de('folha', m) * (1 + p.provisoes / 100);
    const autonomos = de('autonomo', m);
    const prolabore = de('prolabore', m);
    const provisao = salarios - de('folha', m);
    const fgts = arred((salarios * t.fgts.aliquota) / 100);
    const patronal = arred(((salarios + prolabore) * t.individual.patronal) / 100);
    const rat = arred((salarios * (p.rat + p.terceiros)) / 100);
    const patronalAutonomo = arred((autonomos * t.individual.patronal) / 100);
    detalheEncargos.fgts += fgts; detalheEncargos.patronal += patronal; detalheEncargos.rat += rat; detalheEncargos.autonomo += patronalAutonomo;
    const encargos = arred(fgts + patronal + rat + patronalAutonomo);

    const impLocal = arred((receita * local) / 100);
    const custos = arred(custosBrutos + provisao - credito);
    // Em 2027 a CBS/IBS está fora da receita; até 2026 PIS/Cofins sai de dentro dela.
    const lucroContabil = arred(receita - (t.reforma ? 0 : debito) - impLocal - custos - encargos);
    const adicoes = arred(soma(gastos.filter((l) => !l.dedutivel).map((l) => l.valores[m])) + p.adicoes / 12);
    const exclusoes = arred(p.exclusoes / 12);
    meses.push({
      receita: arred(preco), debito, credito, aPagar: arred(debito - usado), saldoCredito: saldo, local: impLocal, custos, encargos, lucroContabil,
      adicoes, exclusoes, lucroReal: arred(lucroContabil + adicoes - exclusoes),
    });
  }

  const receita = arred(soma(meses.map((x) => x.receita)));
  const encargos = arred(soma(meses.map((x) => x.encargos)));
  const custos = arred(soma(meses.map((x) => x.custos)));
  const lucroAntes = arred(soma(meses.map((x) => x.lucroContabil)));
  const creditos = arred(soma(meses.map((x) => x.credito)));
  const lucros = meses.map((x) => x.lucroReal);
  const trimestral = apurarReal(lucros, TRIMESTRES, p.prejuizo, t.real);
  const anual = apurarReal(lucros, ANO_INTEIRO, p.prejuizo, t.real);
  const apuracaoMelhor = anual.total < trimestral.total ? 'anual' : 'trimestral';
  const escolhida = p.apuracao === 'anual' ? anual : trimestral;
  const pctReceita = (v: number) => (receita > 0 ? (v / receita) * 100 : 0);
  const custosBrutosAno = arred(soma(linhas.filter((l) => l.tipo !== 'receita').map((l) => soma(l.valores))) + soma(Array.from({ length: 12 }, (_, m) => (de('folha', m) * p.provisoes) / 100)));
  const liquido = (total: number) => arred(receita - custosBrutosAno - total);

  const nomeIndireto = t.reforma ? 'CBS e IBS' : 'PIS e Cofins';
  const linhasEncargos = (modo: 'completo' | 'anexo_iv' | 'das') => {
    const l: RegimePlanejado['linhas'] = [];
    const add = (rotulo: string, valor: number, detalhe: string) => { if (valor > 0) l.push({ rotulo, valor: arred(valor), detalhe }); };
    add('FGTS', detalheEncargos.fgts, `${pct(t.fgts.aliquota, 0)} sobre os salários`);
    if (modo === 'das') return l;
    add('INSS patronal', detalheEncargos.patronal, `${pct(t.individual.patronal, 0)} sobre salários e pró-labore`);
    if (modo === 'completo') add('RAT e terceiros', detalheEncargos.rat, `${pct(p.rat + p.terceiros, 1)} sobre os salários`);
    else add('RAT', p.rat + p.terceiros > 0 ? (detalheEncargos.rat * p.rat) / (p.rat + p.terceiros) : 0, `${pct(p.rat, 1)} sobre os salários`);
    add('INSS sobre autônomos', detalheEncargos.autonomo, `${pct(t.individual.patronal, 0)} sobre o pago a pessoas físicas`);
    return l;
  };
  const fechar = (id: RegimePlanejado['id'], nome: string, subtitulo: string, l: RegimePlanejado['linhas'], impedimento: string | null = null): RegimePlanejado => {
    const total = arred(soma(l.map((x) => x.valor)));
    return { id, nome, subtitulo, total, percentual: pctReceita(total), lucroLiquido: liquido(total), linhas: l, impedimento };
  };

  /* ----- Lucro Real ----- */
  const aPagarIndireto = arred(soma(meses.map((x) => x.aPagar)));
  const localAno = arred(soma(meses.map((x) => x.local)));
  const linhasReal: RegimePlanejado['linhas'] = [
    { rotulo: 'IRPJ', valor: escolhida.irpj, detalhe: `${pct(t.real.irpj, 0)} sobre o lucro real` },
    ...(escolhida.adicional > 0 ? [{ rotulo: 'Adicional do IRPJ', valor: escolhida.adicional, detalhe: `${pct(t.real.adicional_irpj, 0)} sobre o que passa de ${brl(t.real.limite_adicional_mensal * (p.apuracao === 'anual' ? 12 : 3))} por ${p.apuracao === 'anual' ? 'ano' : 'trimestre'}` }] : []),
    { rotulo: 'CSLL', valor: escolhida.csll, detalhe: `${pct(t.real.csll, 0)} sobre o lucro real` },
    { rotulo: nomeIndireto, valor: aPagarIndireto, detalhe: cumulativo ? `${pct(cumulativaPisCofins * 100)} cumulativo (serviço de saúde)` : `Débito de ${brl(arred(soma(meses.map((x) => x.debito))))} menos crédito de ${brl(creditos)}` },
    ...(localAno > 0 ? [{ rotulo: a.imposto.toUpperCase(), valor: localAno, detalhe: `${pct(local)} sobre a receita` }] : []),
    ...linhasEncargos('completo'),
  ];
  const regimeReal = fechar('real', 'Lucro Real', p.apuracao === 'anual' ? 'Apuração anual' : 'Apuração trimestral', linhasReal);

  /* ----- Lucro Presumido ----- */
  const chavePres = p.hospitalar && t.presumido.presuncao.hospitalares ? 'hospitalares' : a.presuncao;
  const pres = t.presumido.presuncao[chavePres];
  const calcPresumido = (): RegimePlanejado['linhas'] => {
    let irpj = 0; let adicional = 0; let csll = 0; let indireto = 0; let imp = 0;
    let saldoP = 0;
    const lc = t.presumido.acrescimo_lc224;
    for (const tri of TRIMESTRES) {
      let base = 0;
      for (const m of tri.meses) {
        const preco = meses[m].receita;
        if (t.reforma) {
          const deb = meses[m].debito;
          const disp = saldoP + meses[m].credito;
          const usado = Math.min(deb, disp);
          saldoP = disp - usado;
          indireto += deb - usado;
          base += preco - deb;
        } else { indireto += preco * cumulativaPisCofins; base += preco; }
      }
      imp += (base * local) / 100;
      const excesso = lc ? Math.max(0, base - lc.limite_anual / 4) : 0;
      const fator = lc ? lc.percentual / 100 : 0;
      const baseIr = ((base + excesso * fator) * pres.irpj) / 100;
      const baseCs = ((base + excesso * fator) * pres.csll) / 100;
      irpj += (baseIr * t.presumido.irpj) / 100;
      adicional += (Math.max(0, baseIr - t.presumido.limite_adicional_mensal * 3) * t.presumido.adicional_irpj) / 100;
      csll += (baseCs * t.presumido.csll) / 100;
    }
    return [
      { rotulo: 'IRPJ', valor: arred(irpj), detalhe: `${pct(t.presumido.irpj, 0)} sobre ${pct(pres.irpj, 1)} da receita` },
      ...(adicional > 0 ? [{ rotulo: 'Adicional do IRPJ', valor: arred(adicional), detalhe: `${pct(t.presumido.adicional_irpj, 0)} sobre o que passa de ${brl(t.presumido.limite_adicional_mensal * 3)} por trimestre` }] : []),
      { rotulo: 'CSLL', valor: arred(csll), detalhe: `${pct(t.presumido.csll, 0)} sobre ${pct(pres.csll, 0)} da receita` },
      { rotulo: nomeIndireto, valor: arred(indireto), detalhe: t.reforma ? 'Débito menos os mesmos créditos do Lucro Real' : `${pct(cumulativaPisCofins * 100)} cumulativo, sem crédito` },
      ...(imp > 0 ? [{ rotulo: a.imposto.toUpperCase(), valor: arred(imp), detalhe: `${pct(local)} sobre a receita` }] : []),
      ...linhasEncargos('completo'),
    ];
  };
  const regimePresumido = pres
    ? fechar('presumido', 'Lucro Presumido', `Presunção de ${pct(pres.irpj, 1)} (IRPJ) e ${pct(pres.csll, 0)} (CSLL)`, calcPresumido(), receita > 78_000_000 ? 'Receita acima de R$ 78 milhões por ano: Lucro Real obrigatório.' : null)
    : fechar('presumido', 'Lucro Presumido', '', [], 'Atividade fora da tabela.');

  /* ----- Simples Nacional ----- */
  const tabSimples: c.TabSimples = t.reforma ? { ...t.simples, anexos: t.reforma.simples_anexos } : t.simples;
  const anexoEntrada = anexoDe(p);
  const folhaAno = soma(Array.from({ length: 12 }, (_, m) => de('folha', m) * (1 + p.provisoes / 100) * (1 + t.fgts.aliquota / 100) + de('prolabore', m) + de('autonomo', m)));
  const fator = receita > 0 ? (folhaAno / receita) * 100 : 0;
  const anexo = anexoEntrada === 'fator_r' ? (fator + 1e-9 >= t.simples.fator_r ? 'III' : 'V') : anexoEntrada;
  const rbtInicial = p.rbt12 && p.rbt12 > 0 ? p.rbt12 : receita;
  let das = 0; let acimaDoLimite = receita > tabSimples.limite; let acimaDoSublimite = false; let foraDoDas = 0; let acumulado = 0;
  if (receita > 0) {
    for (let m = 0; m < 12; m++) {
      const rbt = (rbtInicial * (12 - m)) / 12 + acumulado;
      acumulado += meses[m].receita;
      if (meses[m].receita <= 0) continue;
      const r = c.simplesNacional({ rbt12: rbt, receitaMes: meses[m].receita, anexo }, tabSimples);
      if ('erro' in r) continue;
      das += r.das;
      acimaDoLimite ||= r.acimaDoLimite;
      if (r.acimaDoSublimite) {
        acimaDoSublimite = true;
        if (!r.reparticao.some((x) => (x.tributo === 'ISS' || x.tributo === 'ICMS') && x.percentual > 0)) foraDoDas += (meses[m].receita * local) / 100;
      }
    }
  }
  const linhasSimples: RegimePlanejado['linhas'] = [
    { rotulo: 'DAS do Simples', valor: arred(das), detalhe: `Anexo ${anexo}${anexoEntrada === 'fator_r' ? ` · Fator R de ${pct(fator, 1)}` : ''} · ${pct(pctReceita(das))} da receita` },
    ...(foraDoDas > 0 ? [{ rotulo: `${a.imposto.toUpperCase()} fora do DAS`, valor: arred(foraDoDas), detalhe: 'Receita acima do sublimite' }] : []),
    ...linhasEncargos(anexo === 'IV' ? 'anexo_iv' : 'das'),
  ];
  const regimeSimples = fechar('simples', 'Simples Nacional', `Anexo ${anexo}`, linhasSimples, acimaDoLimite ? `Receita acima de ${brl(tabSimples.limite)} em 12 meses: não pode ficar no Simples.` : null);

  const regimes = [regimeReal, regimePresumido, regimeSimples];
  const possiveis = receita > 0 ? regimes.filter((r) => !r.impedimento).sort((x, y) => x.total - y.total) : [];
  const melhor = possiveis[0] ?? null;

  /* ----- Ponto de virada: a que margem o Real empata com o Presumido ----- */
  let margemVirada: number | null = null;
  if (receita > 0 && !regimePresumido.impedimento) {
    const fixoReal = arred(regimeReal.total - escolhida.total);
    const grupos = p.apuracao === 'anual' ? ANO_INTEIRO : TRIMESTRES;
    const totalReal = (extra: number) => fixoReal + apurarReal(lucros.map((l) => l - extra / 12), grupos, p.prejuizo, t.real).total;
    let baixo = -receita; let alto = receita;
    if (totalReal(baixo) >= regimePresumido.total && totalReal(alto) <= regimePresumido.total) {
      for (let i = 0; i < 60; i++) { const meio = (baixo + alto) / 2; if (totalReal(meio) > regimePresumido.total) baixo = meio; else alto = meio; }
      margemVirada = ((lucroAntes - (baixo + alto) / 2) / receita) * 100;
    }
  }

  const avisos: string[] = [];
  if (receita > 0 && custosBrutosAno === 0) avisos.push('Nenhum custo ou despesa preenchido: sem eles, o Lucro Real fica maior do que é.');
  if (acimaDoSublimite && !acimaDoLimite) avisos.push(`Receita acima do sublimite de ${brl(tabSimples.sublimite)}: no Simples, ${a.imposto.toUpperCase()} é pago fora do DAS.`);
  if (anexoEntrada === 'fator_r' && anexo === 'V' && receita > 0) {
    const falta = arred(((receita * t.simples.fator_r) / 100 - folhaAno) / 12);
    avisos.push(`Fator R de ${pct(fator, 1)}: com mais ${brl(falta)} por mês de pró-labore ou folha, a empresa iria para o Anexo III.`);
  }
  if (p.apuracao === 'trimestral' && TRIMESTRES.some((x) => soma(x.meses.map((m) => lucros[m])) < 0) && anual.total < trimestral.total) {
    avisos.push(`Há trimestre com prejuízo: na apuração anual ele abate por inteiro e o imposto cai ${brl(arred(trimestral.total - anual.total))}.`);
  }
  if (a.imposto === 'icms' && p.icms === 0 && receita > 0) avisos.push('ICMS em 0%: Real e Presumido ficam sem ICMS, enquanto o Simples já o inclui.');
  if (saldo > 0 && receita > 0) avisos.push(`Sobra crédito de ${brl(saldo)} no fim do ano para usar depois.`);

  return {
    meses, receita, custos, encargos, lucroAntes, margem: pctReceita(lucroAntes), creditos, trimestral, anual, apuracaoMelhor,
    economiaApuracao: arred(Math.abs(trimestral.total - anual.total)), regimes, melhor,
    economia: possiveis.length > 1 ? arred(possiveis[1].total - possiveis[0].total) : 0,
    margemVirada, avisos,
  };
}

/* -------------------------------------------------------------------------- */
/* "E se"                                                                      */
/* -------------------------------------------------------------------------- */

export interface AjustesPlanejamento { receita: number; custos: number; folha: number }

/** Aplica variações percentuais sem mexer no que foi digitado. */
export function aplicarAjustes(linhas: LinhaPlanejamento[], a: AjustesPlanejamento): LinhaPlanejamento[] {
  const fator = (l: LinhaPlanejamento) => 1 + (l.tipo === 'receita' ? a.receita : l.encargo === 'nenhum' ? a.custos : a.folha) / 100;
  return linhas.map((l) => ({ ...l, valores: l.valores.map((v) => centavos(v * fator(l))) }));
}

export const semAjuste = (a: AjustesPlanejamento) => a.receita === 0 && a.custos === 0 && a.folha === 0;

/* -------------------------------------------------------------------------- */
/* Planilha (importar e exportar no mesmo formato)                             */
/* -------------------------------------------------------------------------- */

const MESES_PLANILHA = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

/** Lê a planilha do escritório (DESCRIÇÃO + 12 meses). Linha desconhecida vira linha própria. */
export function lerPlanilha(celulas: unknown[][]): { linhas: LinhaPlanejamento[]; lidas: number; novas: string[] } | { erro: string } {
  const cab = celulas.findIndex((l) => Array.isArray(l) && l.some((v) => /^jan/i.test(chaveTexto(v))) && l.some((v) => /^dez/i.test(chaveTexto(v))));
  if (cab < 0) return { erro: 'Não achei a linha de títulos com os meses (janeiro a dezembro).' };
  const titulo = celulas[cab];
  const colunas = MESES_PLANILHA.map((m) => titulo.findIndex((v) => chaveTexto(v).startsWith(chaveTexto(m).slice(0, 3))));
  if (colunas.some((k) => k < 0)) return { erro: 'Faltam meses na linha de títulos.' };
  const colNome = Math.max(0, Math.min(...colunas) - 1);
  const linhas = linhasIniciais();
  const novas: string[] = [];
  let lidas = 0;
  for (const l of celulas.slice(cab + 1)) {
    const rotulo = String(l?.[colNome] ?? '').trim();
    if (!rotulo || /^total/i.test(rotulo)) continue;
    const valores = colunas.map((k) => { const v = l[k]; return centavos(typeof v === 'number' ? v : lerNumero(v as string) ?? 0); });
    const chave = chaveTexto(rotulo);
    const achado = LINHAS_MODELO.find((m) => chaveTexto(m.rotulo) === chave || chaveTexto(m.rotulo).replace(/[\s()/]/g, '') === chave.replace(/[\s()/]/g, '') || m.nomes?.includes(chave));
    const alvo = achado ? linhas.find((x) => x.chave === achado.chave) : linhas.find((x) => !x.chave && chaveTexto(x.rotulo) === chave);
    if (alvo) alvo.valores = alvo.valores.map((v, i) => centavos(v + valores[i]));
    else {
      const extra = LINHAS_EXTRAS.find((m) => chaveTexto(m.rotulo) === chave);
      linhas.push(novaLinha({ ...(extra ? { tipo: extra.tipo, encargo: extra.encargo, dedutivel: extra.dedutivel, credito_ate_2026: extra.credito_ate_2026, credito_2027: extra.credito_2027 } : {}), rotulo, valores }));
      novas.push(rotulo);
    }
    lidas++;
  }
  if (lidas === 0) return { erro: 'Não achei linhas preenchidas abaixo dos meses.' };
  // O modelo em branco não pode apagar o que já foi digitado.
  if (!linhas.some((l) => l.valores.some((v) => v !== 0))) return { erro: 'A planilha está em branco: nenhum mês tem valor.' };
  return { linhas, lidas, novas };
}

export function paraPlanilha(linhas: LinhaPlanejamento[]): (string | number)[][] {
  return [['DESCRIÇÃO', ...MESES_PLANILHA, 'TOTAL'], ...linhas.map((l) => [l.rotulo, ...l.valores, totalDaLinha(l)])];
}

/**
 * Troca os valores pelos da planilha importada sem perder o que já foi
 * marcado em cada linha (crédito, dedutível, observação).
 */
export function mesclarImportacao(atuais: LinhaPlanejamento[], lidas: LinhaPlanejamento[]): LinhaPlanejamento[] {
  const igual = (a: LinhaPlanejamento, b: LinhaPlanejamento) => (a.chave && a.chave === b.chave) || (!a.chave && !b.chave && chaveTexto(a.rotulo) === chaveTexto(b.rotulo));
  const usadas = new Set<string>();
  const saida = atuais.map((l) => {
    const nova = lidas.find((x) => igual(l, x));
    if (nova) usadas.add(nova.id);
    return { ...l, valores: nova ? nova.valores : zeros() };
  });
  return [...saida, ...lidas.filter((x) => !usadas.has(x.id) && (x.chave !== '' || x.valores.some((v) => v !== 0)))];
}

/** O que a conta assume e o que ela não faz. Vai na tela e no PDF. */
export function notasDoPlanejamento(p: PremissasPlanejamento, ano: number, defasadas: string[]): string[] {
  const reforma = ano >= ANO_CBS;
  const lista = [
    'INSS e Imposto de Renda do pró-labore dos sócios não estão somados: são iguais em todos os regimes.',
    'No Lucro Real, custo e despesa só reduzem o imposto com documento e relação com a atividade. As marcações de cada linha são sugestões e precisam ser confirmadas.',
  ];
  if (reforma) {
    lista.push(
      'CBS e IBS no lugar de PIS e Cofins, com o mesmo preço ao cliente. O crédito depende do valor destacado no documento do fornecedor (LC 214/2025, art. 47).',
      'CBS e IBS ficaram fora da receita do Presumido no IRPJ e na CSLL. A Receita ainda não publicou posição expressa sobre isso.',
    );
  } else if (p.atividade === 'saude') lista.push('Serviço de saúde fica no PIS/Cofins cumulativo mesmo no Lucro Real, sem crédito (Lei 10.833/2003, art. 10, XIII, "a").');
  if (p.apuracao === 'anual') lista.push('Na apuração anual há antecipação todo mês, por estimativa ou balancete, com acerto em dezembro. O total do ano é o mesmo.');
  if (p.provisoes === 0) lista.push('13º e férias contam só se estiverem nos valores do mês.');
  if (p.hospitalar) lista.push('A presunção de serviço hospitalar exige sociedade empresária e normas da Anvisa.');
  if (defasadas.length) lista.push(`Ainda sem a tabela de ${ano} de ${defasadas.join(', ')}: foi usada a última publicada.`);
  return lista;
}

/** Rascunho do parecer, só com os números do planejamento. Quem assina revisa. */
export function rascunhoParecerPlanejamento(cliente: string, ano: number, r: ResultadoPlanejamento, p: PremissasPlanejamento): string {
  if (!r.melhor) return '';
  const m = r.melhor;
  const outros = r.regimes.filter((x) => x.id !== m.id && !x.impedimento).sort((a, b) => a.total - b.total);
  const fora = r.regimes.filter((x) => x.impedimento);
  const partes = [
    `Para ${ano}, ${cliente} prevê receita de ${brl(r.receita)} e margem de ${pct(r.margem, 1)} antes do IRPJ e da CSLL.`,
    `Com esses números, a menor carga é a do ${m.nome}: ${brl(m.total)} no ano, ou ${pct(m.percentual, 1)} da receita.${outros[0] ? ` O ${outros[0].nome} custaria ${brl(outros[0].total)}, ${brl(outros[0].total - m.total)} a mais.` : ''}`,
  ];
  if (fora.length) partes.push(fora.map((x) => `${x.nome}: ${x.impedimento}`).join(' '));
  if (r.margemVirada !== null) {
    partes.push(
      m.id === 'real'
        ? `O Lucro Real deixa de compensar em relação ao Presumido se a margem passar de ${pct(r.margemVirada, 1)}.`
        : `O Lucro Real só passaria o Presumido com margem abaixo de ${pct(r.margemVirada, 1)}.`,
    );
  }
  if (m.id === 'real') {
    partes.push(`A apuração ${r.apuracaoMelhor === 'anual' ? 'anual' : 'trimestral'} é a mais barata${r.economiaApuracao > 0 ? `, com diferença de ${brl(r.economiaApuracao)}` : ''}.${r.creditos > 0 ? ` Os créditos somam ${brl(r.creditos)} no ano e dependem de nota fiscal em nome da empresa.` : ''}`);
  }
  partes.push(`O resultado deve ser revisto se a receita, a folha ou as despesas mudarem de forma relevante${p.apuracao === 'trimestral' ? ', de preferência a cada trimestre' : ''}.`);
  return partes.join('\n\n');
}

export function resumoParaSalvar(r: ResultadoPlanejamento): Record<string, unknown> {
  return {
    melhor: r.melhor?.nome ?? null,
    receita: r.receita, lucro: r.lucroAntes, margem: centavos(r.margem), economia: r.economia, creditos: r.creditos,
    apuracao_melhor: r.apuracaoMelhor, economia_apuracao: r.economiaApuracao,
    margem_virada: r.margemVirada === null ? null : centavos(r.margemVirada),
    regimes: r.regimes.map((x) => ({ id: x.id, nome: x.nome, subtitulo: x.subtitulo, total: x.total, percentual: centavos(x.percentual), lucro_liquido: x.lucroLiquido, impedimento: x.impedimento })),
  };
}
