/**
 * Simulador tributário do Comercial (funções puras).
 *
 * Compara, para o mesmo faturamento, quanto se paga como pessoa física, MEI,
 * Simples (cada anexo possível), Lucro Presumido e Lucro Real — a mesma conta
 * da aba "Base Calculo" da planilha de propostas, com as tabelas vigentes do
 * portal e com as regras de 2027 (CBS/IBS no lugar de PIS/Cofins).
 *
 * As alíquotas vêm de `ferramentas_tabelas`; aqui só existe a mecânica.
 */

import * as c from '@/lib/ferramentas/calculos';
import { tabelasVigentes } from '@/lib/ferramentas/definicoes';
import { TABELAS_LEGAIS, centavos } from './comum';
import type { TabelaFerramenta } from '@/types/banco';

/* -------------------------------------------------------------------------- */
/* Tabelas                                                                     */
/* -------------------------------------------------------------------------- */

export interface TabReforma {
  cbs: number;
  cbs_referencia: number;
  ibs: number;
  reducoes: { padrao: number; profissoes_regulamentadas: number; saude: number };
  simples_anexos: c.TabSimples['anexos'];
}

export interface TabelasSimulador {
  salarioMinimo: number;
  individual: c.TabInssIndividual;
  irrf: c.TabIrrf;
  fgts: c.TabFgts;
  mei: c.TabMei;
  simples: c.TabSimples;
  presumido: c.TabPresumido;
  real: c.TabReal;
  /** Só a partir de 2027. */
  reforma: TabReforma | null;
}

export interface FonteTabela { titulo: string; vigencia: string; fonte: string; url: string | null }

/** Primeiro ano sem PIS/Cofins (LC 214/2025, art. 542). */
export const ANO_CBS = 2027;
/** Até onde as alíquotas da transição estão cadastradas: em 2029 o IBS começa a subir. */
export const ANO_LIMITE = 2028;

/** Junta as tabelas que valem no ano. `faltando` traz o que o administrador precisa cadastrar. */
export function tabelasDoAno(todas: TabelaFerramenta[], ano: number): { tabelas: TabelasSimulador | null; faltando: string[]; fontes: FonteTabela[]; defasadas: string[] } {
  const v = tabelasVigentes(todas, `${ano}-12-31`);
  const preciso = Object.keys(TABELAS_LEGAIS).filter((k) => k !== 'reforma_tributaria' || ano >= ANO_CBS);
  const faltando = preciso.filter((k) => !v[k]).map((k) => TABELAS_LEGAIS[k]);
  const fontes = preciso.filter((k) => v[k]).map((k) => ({ titulo: v[k].titulo || TABELAS_LEGAIS[k], vigencia: v[k].vigencia_inicio, fonte: v[k].fonte, url: v[k].fonte_url }));
  // Tabelas que mudam todo ano: se a do ano ainda não saiu, vale a anterior — e a tela avisa.
  const defasadas = ['salario_minimo', 'inss_individual', 'irrf_mensal', 'mei'].filter((k) => v[k] && v[k].vigencia_inicio < `${ano}-01-01`).map((k) => TABELAS_LEGAIS[k]);
  if (faltando.length) return { tabelas: null, faltando, fontes, defasadas };
  const d = <T,>(k: string) => v[k].dados as unknown as T;
  return {
    faltando, fontes, defasadas,
    tabelas: {
      salarioMinimo: d<{ valor: number }>('salario_minimo').valor,
      individual: d('inss_individual'), irrf: d('irrf_mensal'), fgts: d('fgts'), mei: d('mei'),
      simples: d('simples_nacional'), presumido: d('lucro_presumido'), real: d('lucro_real'),
      reforma: ano >= ANO_CBS ? d<TabReforma>('reforma_tributaria') : null,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Entrada                                                                     */
/* -------------------------------------------------------------------------- */

export type AtividadeSimulador = 'saude' | 'profissao' | 'servicos_fator_r' | 'servicos' | 'anexo_iv' | 'comercio' | 'industria';
export type AnexoEntrada = 'auto' | 'fator_r' | 'I' | 'II' | 'III' | 'IV' | 'V';

export const ATIVIDADES: {
  valor: AtividadeSimulador; rotulo: string; exemplo: string; anexo: Exclude<AnexoEntrada, 'auto'>; presuncao: string; imposto: 'iss' | 'icms'; reducao: keyof TabReforma['reducoes']; mei: boolean;
}[] = [
  { valor: 'saude', rotulo: 'Saúde', exemplo: 'Consultório, clínica, laboratório', anexo: 'fator_r', presuncao: 'servicos', imposto: 'iss', reducao: 'saude', mei: false },
  { valor: 'profissao', rotulo: 'Profissão regulamentada', exemplo: 'Engenharia, arquitetura, veterinária, administração', anexo: 'fator_r', presuncao: 'servicos', imposto: 'iss', reducao: 'profissoes_regulamentadas', mei: false },
  { valor: 'servicos_fator_r', rotulo: 'Serviços com Fator R', exemplo: 'Tecnologia, consultoria, publicidade', anexo: 'fator_r', presuncao: 'servicos', imposto: 'iss', reducao: 'padrao', mei: false },
  { valor: 'servicos', rotulo: 'Serviços do Anexo III', exemplo: 'Manutenção, cursos, salão, agência de viagem', anexo: 'III', presuncao: 'servicos', imposto: 'iss', reducao: 'padrao', mei: true },
  { valor: 'anexo_iv', rotulo: 'Serviços do Anexo IV', exemplo: 'Construção, limpeza, vigilância, advocacia', anexo: 'IV', presuncao: 'servicos', imposto: 'iss', reducao: 'padrao', mei: false },
  { valor: 'comercio', rotulo: 'Comércio', exemplo: 'Loja, e-commerce, distribuidora', anexo: 'I', presuncao: 'comercio', imposto: 'icms', reducao: 'padrao', mei: true },
  { valor: 'industria', rotulo: 'Indústria', exemplo: 'Fabricação própria', anexo: 'II', presuncao: 'comercio', imposto: 'icms', reducao: 'padrao', mei: true },
];

export type SituacaoAtual = '' | 'pf' | 'mei' | 'simples' | 'presumido' | 'real';

export interface EntradaSimulador {
  ano: number;
  atividade: AtividadeSimulador;
  anexo: AnexoEntrada;
  /** Receita do mês (preço cobrado do cliente, com os tributos dentro). */
  faturamento: number;
  /** Receita dos 12 meses anteriores; nulo = faturamento × 12. */
  rbt12: number | null;
  socios: number;
  /** Pró-labore de cada sócio. */
  prolabore: number;
  dependentes: number;
  /** Salários do mês (CLT), sem encargos. */
  folha: number;
  rat: number;
  terceiros: number;
  iss: number;
  /** ICMS efetivo sobre a receita, depois dos créditos. */
  icms: number;
  /** Outras despesas do mês (aluguel, material, energia…), sem folha. */
  custos: number;
  /** Parte dessas despesas que dá crédito no Lucro Real (2026) ou de CBS/IBS (2027). */
  compras: number;
  /** Redução da CBS/IBS em %. */
  reducao: number;
  compararPf: boolean;
  /** INSS do autônomo: 20% (atende pessoas físicas) ou 11% (atende empresas). */
  inssPf: number;
  /** ISS fixo anual do autônomo no município. */
  issPf: number;
  situacaoAtual: SituacaoAtual;
}

export const ENTRADA_PADRAO: Omit<EntradaSimulador, 'ano' | 'prolabore'> = {
  atividade: 'saude', anexo: 'auto', faturamento: 0, rbt12: null, socios: 1, dependentes: 0, folha: 0, rat: 2, terceiros: 5.8, iss: 2, icms: 0,
  custos: 0, compras: 0, reducao: 60, compararPf: true, inssPf: 20, issPf: 0, situacaoAtual: '',
};

export const atividadeDe = (a: AtividadeSimulador) => ATIVIDADES.find((x) => x.valor === a) ?? ATIVIDADES[0];
export const anexoDe = (e: Pick<EntradaSimulador, 'atividade' | 'anexo'>) => (e.anexo === 'auto' ? atividadeDe(e.atividade).anexo : e.anexo);

/**
 * Anexos de um CNAE → entrada do simulador. Quem é do Anexo V vai para o III
 * quando a folha chega a 28% da receita (LC 123, art. 18, §§ 5º-J e 5º-M),
 * então "V" sozinho também é caso de Fator R.
 */
export function anexoDosCnaes(anexos: string[] | undefined): AnexoEntrada {
  const s = new Set((anexos ?? []).map((a) => a.toUpperCase().trim()));
  if (s.has('V')) return 'fator_r';
  const unico = [...s].find((a) => ['I', 'II', 'III', 'IV', 'V'].includes(a));
  return (s.size === 1 && unico ? unico : 'auto') as AnexoEntrada;
}

/* -------------------------------------------------------------------------- */
/* Resultado                                                                   */
/* -------------------------------------------------------------------------- */

export type GrupoLinha = 'imposto' | 'folha' | 'socio';
export interface LinhaCenario { rotulo: string; valor: number; detalhe: string; grupo: GrupoLinha }
export type FamiliaCenario = 'pf' | 'mei' | 'simples' | 'presumido' | 'real';

export interface Cenario {
  id: string;
  familia: FamiliaCenario;
  nome: string;
  subtitulo: string;
  /** Total por mês: tributos da empresa, encargos da folha e INSS/IR dos sócios. */
  mensal: number;
  anual: number;
  percentual: number;
  /** O que fica com os sócios depois dos tributos, da folha e dos custos. */
  sobra: number;
  /** Pró-labore total considerado. */
  prolabore: number;
  linhas: LinhaCenario[];
  avisos: string[];
  /** Não pode ser usado (ex.: receita acima do limite). */
  impedimento: string | null;
  /** Depende de requisito que o simulador não consegue conferir. */
  condicao: string | null;
}

export interface ResultadoSimulador {
  cenarios: Cenario[];
  melhor: Cenario | null;
  /** Mais barato que o melhor, mas depende de requisito. */
  oportunidade: Cenario | null;
  atual: Cenario | null;
  economiaAnual: number;
  rbt12: number;
  fatorR: number | null;
  /** Menor pró-labore total que leva ao Anexo III. */
  prolaboreFatorR: number | null;
  avisos: string[];
}

/* -------------------------------------------------------------------------- */
/* Peças                                                                       */
/* -------------------------------------------------------------------------- */

const { arred, pct, brl } = c;

/**
 * CBS e IBS de 2027–2028. O preço cobrado do cliente continua o mesmo: o
 * tributo está dentro dele. O ISS/ICMS fica fora da base (LC 214, art. 12,
 * § 2º), então preço = receita + alíquota × (receita − ISS/ICMS).
 */
export function cbsIbs(e: { preco: number; foraDaBase: number; reducao: number; compras: number }, r: Pick<TabReforma, 'cbs' | 'ibs'>) {
  const cheia = (r.cbs + r.ibs) / 100;
  const aliquota = cheia * (1 - e.reducao / 100);
  const receita = e.preco / (1 + aliquota * (1 - e.foraDaBase / 100));
  const debito = e.preco - receita;
  // Crédito = tributo que veio dentro do preço das compras, na alíquota cheia (art. 47, § 2º).
  const credito = (e.compras * cheia) / (1 + cheia);
  return {
    aliquota: aliquota * 100, receita, debito: arred(debito), credito: arred(Math.min(credito, debito)), devido: arred(Math.max(0, debito - credito)),
    creditoTotal: arred(credito), sobraCredito: arred(Math.max(0, credito - debito)),
  };
}

function socios(n: number, prolabore: number, dependentes: number, t: TabelasSimulador) {
  if (n <= 0 || prolabore <= 0) return { inss: 0, irrf: 0 };
  const r = c.proLabore({ valor: prolabore, dependentes, pensao: 0, cppForaDoDas: false }, t.individual, t.irrf);
  return { inss: arred(r.inss.valor * n), irrf: arred(r.irrf.imposto * n) };
}

function linhasSocios(n: number, prolabore: number, dependentes: number, t: TabelasSimulador): LinhaCenario[] {
  const s = socios(n, prolabore, dependentes, t);
  if (s.inss === 0 && s.irrf === 0) return [];
  const quem = n > 1 ? `${n} sócios × ${brl(prolabore)}` : brl(prolabore);
  return [
    { rotulo: 'INSS do pró-labore', valor: s.inss, detalhe: `${pct(t.individual.aliquota_prolabore, 0)} sobre ${quem}`, grupo: 'socio' },
    { rotulo: 'IR do pró-labore', valor: s.irrf, detalhe: s.irrf > 0 ? 'Tabela mensal, com a redução da Lei 15.270/2025' : 'Dentro da faixa isenta', grupo: 'socio' },
  ];
}

/** Encargos da folha: FGTS sempre; INSS patronal, RAT e terceiros conforme o regime. */
function encargosFolha(e: EntradaSimulador, t: TabelasSimulador, prolaboreTotal: number, modo: 'das' | 'anexo_iv' | 'completo'): LinhaCenario[] {
  const linhas: LinhaCenario[] = [];
  if (e.folha > 0) linhas.push({ rotulo: 'FGTS', valor: arred((e.folha * t.fgts.aliquota) / 100), detalhe: `${pct(t.fgts.aliquota, 0)} sobre salários de ${brl(e.folha)}`, grupo: 'folha' });
  if (modo === 'das') return linhas;
  const base = e.folha + prolaboreTotal;
  if (base > 0) linhas.push({ rotulo: 'INSS patronal', valor: arred((base * t.individual.patronal) / 100), detalhe: `${pct(t.individual.patronal, 0)} sobre ${brl(base)} (${[e.folha > 0 && 'salários', prolaboreTotal > 0 && 'pró-labore'].filter(Boolean).join(' + ')})`, grupo: 'folha' });
  // No Simples (Anexo IV) não há contribuição a terceiros (LC 123, art. 13, § 3º).
  const extra = modo === 'completo' ? e.rat + e.terceiros : e.rat;
  if (e.folha > 0 && extra > 0) linhas.push({ rotulo: modo === 'completo' ? 'RAT e terceiros' : 'RAT', valor: arred((e.folha * extra) / 100), detalhe: `${pct(extra, 1)} sobre os salários`, grupo: 'folha' });
  return linhas;
}

function montar(
  base: Pick<Cenario, 'id' | 'familia' | 'nome' | 'subtitulo'> & Partial<Pick<Cenario, 'avisos' | 'impedimento' | 'condicao'>>,
  linhas: LinhaCenario[], e: EntradaSimulador, prolaboreTotal: number,
): Cenario {
  const uteis = linhas.filter((l) => l.valor !== 0 || l.grupo !== 'folha');
  const mensal = arred(uteis.reduce((s, l) => s + l.valor, 0));
  return {
    ...base,
    linhas: uteis, mensal, anual: arred(mensal * 12),
    percentual: e.faturamento > 0 ? (mensal / e.faturamento) * 100 : 0,
    sobra: arred(e.faturamento - e.custos - e.folha - mensal),
    prolabore: prolaboreTotal,
    avisos: base.avisos ?? [], impedimento: base.impedimento ?? null, condicao: base.condicao ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Cenários                                                                    */
/* -------------------------------------------------------------------------- */

function pessoaFisica(e: EntradaSimulador, t: TabelasSimulador): Cenario {
  const linhas: LinhaCenario[] = [];
  const avisos: string[] = [];
  let receita = e.faturamento;
  let custos = e.custos;
  const encargos = encargosFolha(e, t, 0, 'completo');
  if (t.reforma) {
    const nano = (t.mei.limite_anual / 2);
    if (e.faturamento * 12 >= nano) {
      const r = cbsIbs({ preco: e.faturamento, foraDaBase: 0, reducao: e.reducao, compras: e.compras }, t.reforma);
      receita = r.receita;
      custos = Math.max(0, custos - r.credito);
      linhas.push({ rotulo: 'CBS e IBS', valor: r.devido, detalhe: `${pct(r.aliquota)} por fora da receita${r.credito > 0 ? `, menos crédito de ${brl(r.credito)}` : ''}`, grupo: 'imposto' });
      avisos.push('Em 2027 o autônomo que fatura metade do limite do MEI ou mais também recolhe CBS e IBS.');
    } else avisos.push('Abaixo de metade do limite do MEI: em 2027 pode ser nanoempreendedor, sem CBS e IBS.');
  }
  const inss = c.inssIndividual(receita, e.inssPf, t.individual);
  const livroCaixa = custos + e.folha + encargos.reduce((s, l) => s + l.valor, 0);
  const rendimento = Math.max(0, receita - livroCaixa);
  const ir = c.irrfMensal({ rendimento, inss: inss.valor, dependentes: e.dependentes, pensao: 0, outras: 0 }, t.irrf);
  linhas.unshift(
    { rotulo: 'Imposto de Renda', valor: ir.imposto, detalhe: `${pct(ir.aliquota, 1)} sobre ${brl(ir.base)} − ${brl(ir.parcelaADeduzir)}`, grupo: 'imposto' },
    { rotulo: 'INSS do autônomo', valor: inss.valor, detalhe: `${pct(e.inssPf, 0)} sobre ${brl(inss.base)}${inss.acimaDoTeto ? ' (teto)' : ''}`, grupo: 'socio' },
  );
  if (e.issPf > 0) linhas.push({ rotulo: 'ISS do autônomo', valor: arred(e.issPf / 12), detalhe: `${brl(e.issPf)} por ano no município`, grupo: 'imposto' });
  if (e.custos > 0 || e.folha > 0) avisos.push('Custos e folha entram como livro-caixa: precisam de recibo ou nota e de relação com a atividade.');
  return montar({ id: 'pf', familia: 'pf', nome: 'Pessoa física', subtitulo: 'Autônomo, no CPF', avisos }, [...linhas, ...encargos], e, 0);
}

function mei(e: EntradaSimulador, t: TabelasSimulador): Cenario | null {
  const a = atividadeDe(e.atividade);
  if (!a.mei || e.faturamento * 12 > t.mei.limite_anual) return null;
  const d = c.dasMei({ atividade: a.imposto === 'iss' ? 'servicos' : e.atividade === 'industria' ? 'ambos' : 'comercio', caminhoneiro: false }, t.salarioMinimo, t.mei);
  const semMei = e.socios > 1 ? 'MEI não pode ter sócio.' : null;
  return montar(
    {
      id: 'mei', familia: 'mei', nome: 'MEI', subtitulo: `Até ${brl(t.mei.limite_anual)} por ano`, impedimento: semMei,
      condicao: semMei ? null : 'A ocupação precisa estar na lista do MEI.',
      avisos: t.reforma ? ['Os valores fixos de CBS e IBS do MEI em 2027 não estão somados.'] : [],
    },
    [
      { rotulo: 'DAS do MEI', valor: d.total, detalhe: `INSS de ${pct(t.mei.inss_percentual, 0)} do salário mínimo + valor fixo de ISS/ICMS`, grupo: 'imposto' },
      ...encargosFolha(e, t, 0, 'das'),
    ],
    e, 0,
  );
}

/** Parte do DAS que é de cada tributo; ISS/ICMS fora do DAS acima do sublimite. */
function simples(
  e: EntradaSimulador, t: TabelasSimulador, rbt12: number, anexo: string, prolabore: number,
  texto: { id: string; nome: string; subtitulo: string; avisos?: string[] }, hibrido = false,
): Cenario {
  const tab: c.TabSimples = t.reforma ? { ...t.simples, anexos: t.reforma.simples_anexos } : t.simples;
  const a = atividadeDe(e.atividade);
  const r = c.simplesNacional({ rbt12, receitaMes: e.faturamento, anexo }, tab);
  const total = prolabore * e.socios;
  if ('erro' in r) return montar({ ...texto, familia: 'simples', impedimento: r.erro }, [], e, total);
  const linhas: LinhaCenario[] = [];
  const avisos = [...(texto.avisos ?? [])];
  const nominal = `${r.faixa}ª faixa: ${pct(r.aliquotaNominal)} nominal, ${pct(r.aliquotaEfetiva)} efetiva`;

  if (hibrido && t.reforma) {
    // CBS e IBS saem do DAS e vão para o regime regular, com crédito das compras.
    const cr = cbsIbs({ preco: e.faturamento, foraDaBase: a.imposto === 'iss' ? e.iss : e.icms, reducao: e.reducao, compras: e.compras }, t.reforma);
    const fora = r.reparticao.filter((x) => x.tributo === 'CBS' || x.tributo === 'IBS').reduce((s, x) => s + x.percentual, 0);
    const efetiva = r.aliquotaEfetiva * (1 - fora / 100);
    linhas.push(
      { rotulo: 'DAS sem CBS e IBS', valor: arred((cr.receita * efetiva) / 100), detalhe: `${pct(efetiva)} efetiva sobre ${brl(arred(cr.receita))}`, grupo: 'imposto' },
      { rotulo: 'CBS e IBS por fora', valor: cr.devido, detalhe: `${pct(cr.aliquota)}${cr.credito > 0 ? `, menos crédito de ${brl(cr.credito)}` : ''}`, grupo: 'imposto' },
    );
  } else {
    linhas.push({ rotulo: 'DAS do Simples', valor: r.das, detalhe: nominal, grupo: 'imposto' });
  }
  // Acima do sublimite o ISS/ICMS sai do DAS e é pago ao município ou ao Estado.
  const temLocal = r.reparticao.some((x) => (x.tributo === 'ISS' || x.tributo === 'ICMS') && x.percentual > 0);
  if (r.acimaDoSublimite && !r.acimaDoLimite && !temLocal) {
    const aliq = a.imposto === 'iss' ? e.iss : e.icms;
    if (aliq > 0) linhas.push({ rotulo: `${a.imposto.toUpperCase()} fora do DAS`, valor: arred((e.faturamento * aliq) / 100), detalhe: `${pct(aliq)} — receita acima do sublimite`, grupo: 'imposto' });
    avisos.push(`Receita de 12 meses acima do sublimite de ${brl(tab.sublimite)}: ${a.imposto.toUpperCase()} é pago fora do DAS.`);
  }
  linhas.push(...encargosFolha(e, t, total, anexo === 'IV' ? 'anexo_iv' : 'das'), ...linhasSocios(e.socios, prolabore, e.dependentes, t));
  return montar(
    {
      ...texto, familia: 'simples', avisos,
      impedimento: r.acimaDoLimite ? `Receita de 12 meses acima de ${brl(tab.limite)}: não pode ficar no Simples.` : null,
      condicao: hibrido ? 'Depende da opção feita em setembro (vale de janeiro a junho) ou em março (vale de julho a dezembro).' : null,
    },
    linhas, e, total,
  );
}

function presumido(e: EntradaSimulador, t: TabelasSimulador, chave: string, texto: { id: string; nome: string; subtitulo: string; condicao?: string }): Cenario {
  const a = atividadeDe(e.atividade);
  const p = t.presumido;
  const pres = p.presuncao[chave];
  const total = e.prolabore * e.socios;
  if (!pres) return montar({ ...texto, familia: 'presumido', impedimento: 'Atividade fora da tabela do Lucro Presumido.' }, [], e, total);
  const local = a.imposto === 'iss' ? e.iss : e.icms;
  const linhas: LinhaCenario[] = [];
  let receita = e.faturamento;
  if (t.reforma) {
    const cr = cbsIbs({ preco: e.faturamento, foraDaBase: local, reducao: e.reducao, compras: e.compras }, t.reforma);
    receita = arred(cr.receita);
    linhas.push({ rotulo: 'CBS e IBS', valor: cr.devido, detalhe: `${pct(cr.aliquota)}${e.reducao > 0 ? ` (redução de ${pct(e.reducao, 0)})` : ''}${cr.credito > 0 ? `, menos crédito de ${brl(cr.credito)}` : ''}`, grupo: 'imposto' });
  }
  const r = c.lucroPresumido({ receita, atividade: chave, meses: 1 }, p);
  if ('erro' in r) return montar({ ...texto, familia: 'presumido', impedimento: r.erro! }, [], e, total);
  if (!t.reforma) {
    linhas.push(
      { rotulo: 'PIS', valor: r.pis!, detalhe: pct(p.pis), grupo: 'imposto' },
      { rotulo: 'Cofins', valor: r.cofins!, detalhe: pct(p.cofins), grupo: 'imposto' },
    );
  }
  // LC 224/2025: 10% a mais na presunção, só sobre o que passa do limite anual.
  const lc = p.acrescimo_lc224;
  const excesso = lc ? Math.max(0, receita * 12 - lc.limite_anual) / 12 : 0;
  const extraIrpj = lc ? (excesso * pres.irpj * lc.percentual) / 10_000 : 0;
  const extraCsll = lc ? (excesso * pres.csll * lc.percentual) / 10_000 : 0;
  const baseIrpj = r.baseIrpj! + extraIrpj;
  const irpj = arred((baseIrpj * p.irpj) / 100);
  const adicional = arred((Math.max(0, baseIrpj - p.limite_adicional_mensal) * p.adicional_irpj) / 100);
  const csll = arred(((r.baseCsll! + extraCsll) * p.csll) / 100);
  linhas.push({ rotulo: 'IRPJ', valor: irpj, detalhe: `${pct(p.irpj, 0)} sobre ${pct(pres.irpj, 1)} da receita`, grupo: 'imposto' });
  if (adicional > 0) linhas.push({ rotulo: 'Adicional do IRPJ', valor: adicional, detalhe: `${pct(p.adicional_irpj, 0)} sobre o lucro presumido acima de ${brl(p.limite_adicional_mensal)} por mês`, grupo: 'imposto' });
  linhas.push({ rotulo: 'CSLL', valor: csll, detalhe: `${pct(p.csll, 0)} sobre ${pct(pres.csll, 0)} da receita`, grupo: 'imposto' });
  if (local > 0) linhas.push({ rotulo: a.imposto.toUpperCase(), valor: arred((receita * local) / 100), detalhe: `${pct(local)} sobre a receita`, grupo: 'imposto' });
  linhas.push(...encargosFolha(e, t, total, 'completo'), ...linhasSocios(e.socios, e.prolabore, e.dependentes, t));
  return montar(
    {
      ...texto, familia: 'presumido', condicao: texto.condicao ?? null,
      avisos: excesso > 0 ? [`Já considera o acréscimo de ${pct(lc!.percentual, 0)} na presunção sobre a receita que passa de ${brl(lc!.limite_anual)} por ano (LC 224/2025).`] : [],
    },
    linhas, e, total,
  );
}

function real(e: EntradaSimulador, t: TabelasSimulador): Cenario {
  const a = atividadeDe(e.atividade);
  const total = e.prolabore * e.socios;
  const local = a.imposto === 'iss' ? e.iss : e.icms;
  const encargos = encargosFolha(e, t, total, 'completo');
  const totalEncargos = encargos.reduce((s, l) => s + l.valor, 0);
  const linhas: LinhaCenario[] = [];
  const avisos: string[] = [];
  let receita = e.faturamento;
  let custos = e.custos;
  let sobreVenda = 0;
  if (t.reforma) {
    const cr = cbsIbs({ preco: e.faturamento, foraDaBase: local, reducao: e.reducao, compras: e.compras }, t.reforma);
    receita = cr.receita;
    custos = Math.max(0, custos - cr.creditoTotal);
    linhas.push({ rotulo: 'CBS e IBS', valor: cr.devido, detalhe: `${pct(cr.aliquota)}${e.reducao > 0 ? ` (redução de ${pct(e.reducao, 0)})` : ''}${cr.credito > 0 ? `, menos crédito de ${brl(cr.credito)}` : ''}`, grupo: 'imposto' });
    if (cr.sobraCredito > 0) avisos.push(`Sobra crédito de CBS/IBS de ${brl(cr.sobraCredito)} por mês para compensar depois.`);
  } else if (e.atividade === 'saude') {
    // Clínicas e serviços de saúde ficam no PIS/Cofins cumulativo mesmo no Lucro Real (Lei 10.833, art. 10, XIII).
    const pis = arred((e.faturamento * t.presumido.pis) / 100);
    const cofins = arred((e.faturamento * t.presumido.cofins) / 100);
    sobreVenda = pis + cofins;
    linhas.push(
      { rotulo: 'PIS', valor: pis, detalhe: `${pct(t.presumido.pis)} cumulativo (serviço de saúde)`, grupo: 'imposto' },
      { rotulo: 'Cofins', valor: cofins, detalhe: `${pct(t.presumido.cofins)} cumulativa (serviço de saúde)`, grupo: 'imposto' },
    );
  } else {
    const base = Math.max(0, e.faturamento - e.compras);
    const pis = arred((base * t.real.pis) / 100);
    const cofins = arred((base * t.real.cofins) / 100);
    sobreVenda = pis + cofins;
    const credito = e.compras > 0 ? `, com crédito sobre ${brl(e.compras)}` : ', sem créditos informados';
    linhas.push(
      { rotulo: 'PIS', valor: pis, detalhe: `${pct(t.real.pis)}${credito}`, grupo: 'imposto' },
      { rotulo: 'Cofins', valor: cofins, detalhe: `${pct(t.real.cofins)}${credito}`, grupo: 'imposto' },
    );
  }
  const impLocal = arred((receita * local) / 100);
  if (impLocal > 0) linhas.push({ rotulo: a.imposto.toUpperCase(), valor: impLocal, detalhe: `${pct(local)} sobre a receita`, grupo: 'imposto' });
  const lucro = arred(receita - sobreVenda - impLocal - custos - e.folha - total - totalEncargos);
  const r = c.lucroReal({ receita: 0, lucro, creditosPisCofins: 0, meses: 1 }, t.real);
  linhas.push({ rotulo: 'IRPJ', valor: r.irpj, detalhe: lucro > 0 ? `${pct(t.real.irpj, 0)} sobre lucro de ${brl(lucro)}` : 'Sem lucro no mês', grupo: 'imposto' });
  if (r.adicional > 0) linhas.push({ rotulo: 'Adicional do IRPJ', valor: r.adicional, detalhe: `${pct(t.real.adicional_irpj, 0)} sobre o lucro acima de ${brl(t.real.limite_adicional_mensal)} por mês`, grupo: 'imposto' });
  linhas.push({ rotulo: 'CSLL', valor: r.csll, detalhe: lucro > 0 ? `${pct(t.real.csll, 0)} sobre o lucro` : 'Sem lucro no mês', grupo: 'imposto' });
  linhas.push(...encargos, ...linhasSocios(e.socios, e.prolabore, e.dependentes, t));
  if (e.custos === 0 && e.folha === 0) avisos.push('Sem custos informados, todo o faturamento vira lucro: preencha as despesas para esta conta fazer sentido.');
  return montar({ id: 'real', familia: 'real', nome: 'Lucro Real', subtitulo: 'Imposto sobre o lucro de verdade', avisos }, linhas, e, total);
}

/* -------------------------------------------------------------------------- */
/* Comparação                                                                  */
/* -------------------------------------------------------------------------- */

export function simular(e: EntradaSimulador, t: TabelasSimulador): ResultadoSimulador {
  const vazio: ResultadoSimulador = { cenarios: [], melhor: null, oportunidade: null, atual: null, economiaAnual: 0, rbt12: 0, fatorR: null, prolaboreFatorR: null, avisos: [] };
  if (!(e.faturamento > 0)) return vazio;
  const rbt12 = e.rbt12 && e.rbt12 > 0 ? e.rbt12 : e.faturamento * 12;
  const anexo = anexoDe(e);
  const cenarios: Cenario[] = [];
  const avisos: string[] = [];
  let fator: number | null = null;
  let prolaboreFatorR: number | null = null;
  let idSimplesAtual = '';

  if (e.compararPf) cenarios.push(pessoaFisica(e, t));
  const m = mei(e, t);
  if (m) cenarios.push(m);

  if (anexo === 'fator_r') {
    // Folha do Fator R: salários + FGTS + pró-labore (LC 123, art. 18, § 24), sobre a receita de 12 meses.
    const receitaMes = rbt12 / 12;
    const folhaR = e.folha * (1 + t.fgts.aliquota / 100);
    const totalAtual = e.prolabore * e.socios;
    fator = receitaMes > 0 ? ((folhaR + totalAtual) / receitaMes) * 100 : 0;
    prolaboreFatorR = centavos(Math.max(0, (receitaMes * t.simples.fator_r) / 100 - folhaR));
    if (fator + 1e-9 >= t.simples.fator_r) {
      idSimplesAtual = 'simples_III';
      cenarios.push(simples(e, t, rbt12, 'III', e.prolabore, { id: 'simples_III', nome: 'Simples · Anexo III', subtitulo: `Fator R de ${pct(fator, 1)}` }));
    } else {
      idSimplesAtual = 'simples_V';
      cenarios.push(simples(e, t, rbt12, 'V', e.prolabore, { id: 'simples_V', nome: 'Simples · Anexo V', subtitulo: `Fator R de ${pct(fator, 1)}, abaixo de ${pct(t.simples.fator_r, 0)}` }));
      if (e.socios > 0) {
        const cada = centavos(Math.max(prolaboreFatorR / e.socios, t.salarioMinimo));
        cenarios.push(simples(e, t, rbt12, 'III', cada, {
          id: 'simples_III_r', nome: 'Simples · Anexo III (Fator R)', subtitulo: `Pró-labore de ${brl(cada)}${e.socios > 1 ? ' por sócio' : ''}`,
          avisos: ['O Fator R olha os 12 meses anteriores: o pró-labore precisa ser real e constante.'],
        }));
      }
    }
  } else {
    idSimplesAtual = `simples_${anexo}`;
    cenarios.push(simples(e, t, rbt12, anexo, e.prolabore, { id: idSimplesAtual, nome: `Simples · Anexo ${anexo}`, subtitulo: t.simples.anexos[anexo]?.nome ?? '' }));
  }
  if (t.reforma) {
    const base = cenarios.filter((x) => x.familia === 'simples' && !x.impedimento).sort((x, y) => x.mensal - y.mensal)[0];
    if (base) {
      const anexoBase = base.id === 'simples_III_r' ? 'III' : base.id.replace('simples_', '');
      cenarios.push(simples(e, t, rbt12, anexoBase, e.socios > 0 ? base.prolabore / e.socios : 0, {
        id: 'simples_hibrido', nome: 'Simples híbrido', subtitulo: `Anexo ${anexoBase}, com CBS/IBS por fora`,
        avisos: ['O cliente empresa toma crédito cheio de CBS/IBS: costuma pesar para quem vende para empresas.'],
      }, true));
    }
  }

  const a = atividadeDe(e.atividade);
  cenarios.push(presumido(e, t, a.presuncao, {
    id: 'presumido', nome: 'Lucro Presumido', subtitulo: `Presunção de ${pct(t.presumido.presuncao[a.presuncao]?.irpj ?? 0, 1)} no IRPJ`,
  }));
  if (e.atividade === 'saude' && t.presumido.presuncao.hospitalares) {
    cenarios.push(presumido(e, t, 'hospitalares', {
      id: 'presumido_hospitalar', nome: 'Presumido · serviço hospitalar', subtitulo: `Presunção de ${pct(t.presumido.presuncao.hospitalares.irpj, 0)} no IRPJ e ${pct(t.presumido.presuncao.hospitalares.csll, 0)} na CSLL`,
      condicao: 'Só para sociedade empresária que cumpre as normas da Anvisa e em procedimentos hospitalares. Consulta simples fica fora.',
    }));
  }
  cenarios.push(real(e, t));

  const livres = cenarios.filter((x) => !x.impedimento);
  const seguros = livres.filter((x) => !x.condicao).sort((x, y) => x.mensal - y.mensal);
  const melhor = seguros[0] ?? null;
  const oportunidade = melhor ? livres.filter((x) => x.condicao && x.mensal < melhor.mensal).sort((x, y) => x.mensal - y.mensal)[0] ?? null : null;
  const idAtual = e.situacaoAtual === 'simples' ? idSimplesAtual : e.situacaoAtual;
  const atual = idAtual ? cenarios.find((x) => x.id === idAtual) ?? null : null;

  // Lucro distribuído acima de R$ 50 mil por mês, por sócio, tem 10% na fonte (Lei 15.270/2025).
  if (melhor && melhor.familia !== 'pf' && e.socios > 0) {
    const porSocio = (melhor.sobra - melhor.prolabore) / e.socios;
    if (porSocio > 50_000) avisos.push(`O lucro por sócio passa de R$ 50 mil no mês: a parte distribuída pela mesma empresa acima disso tem 10% de IR na fonte (Lei 15.270/2025), que não está somado. No Simples a aplicação ainda é discutida.`);
  }
  if (e.prolabore > 0 && e.prolabore < t.salarioMinimo) avisos.push(`Pró-labore abaixo do salário mínimo (${brl(t.salarioMinimo)}): a contribuição do mês não conta para a aposentadoria.`);
  if (a.imposto === 'icms' && e.icms === 0) avisos.push('ICMS em 0%: Presumido e Real ficam sem ICMS, enquanto o Simples já o inclui. Informe o percentual efetivo para comparar certo.');
  if (a.imposto === 'iss' && e.iss === 0) avisos.push('ISS em 0%: informe a alíquota do município (de 2% a 5%).');
  if (e.compras > e.custos) avisos.push('A parte com direito a crédito é maior que as despesas informadas. Confira os dois campos.');

  return {
    cenarios, melhor, oportunidade, atual, rbt12, fatorR: fator, prolaboreFatorR, avisos,
    economiaAnual: atual && melhor && !atual.impedimento ? arred(Math.max(0, atual.mensal - melhor.mensal) * 12) : 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Ponto de virada                                                             */
/* -------------------------------------------------------------------------- */

export type SerieCurva = 'pf' | 'simples' | 'presumido' | 'real';
export interface PontoCurva { faturamento: number; valores: Partial<Record<SerieCurva, number>>; melhor: SerieCurva | null }

/** Percentual de cada regime conforme o faturamento cresce, na mesma proporção de folha e custos. */
export function curvaDeCarga(e: EntradaSimulador, t: TabelasSimulador, faturamentos: number[]): PontoCurva[] {
  return faturamentos.map((f) => {
    const k = e.faturamento > 0 ? f / e.faturamento : 1;
    const r = simular({ ...e, faturamento: f, rbt12: null, folha: e.folha * k, custos: e.custos * k, compras: e.compras * k, situacaoAtual: '' }, t);
    const valores: PontoCurva['valores'] = {};
    for (const s of ['pf', 'simples', 'presumido', 'real'] as SerieCurva[]) {
      const do_ = r.cenarios.filter((x) => x.familia === s && !x.impedimento && !x.condicao).sort((x, y) => x.mensal - y.mensal)[0];
      if (do_) valores[s] = do_.percentual;
    }
    const ordem = (Object.entries(valores) as [SerieCurva, number][]).sort((x, y) => x[1] - y[1]);
    return { faturamento: f, valores, melhor: ordem[0]?.[0] ?? null };
  });
}

/** Faixas de faturamento em que a opção mais barata troca. */
export function pontosDeVirada(curva: PontoCurva[]): { de: SerieCurva; para: SerieCurva; faturamento: number }[] {
  const trocas: { de: SerieCurva; para: SerieCurva; faturamento: number }[] = [];
  for (let i = 1; i < curva.length; i++) {
    const a = curva[i - 1].melhor;
    const b = curva[i].melhor;
    if (a && b && a !== b) trocas.push({ de: a, para: b, faturamento: curva[i].faturamento });
  }
  return trocas;
}

/** Eixo do gráfico: do faturamento de um autônomo até onde fizer sentido para o cliente. */
export function faixaDaCurva(faturamento: number, pontos = 60): number[] {
  const teto = Math.max(60_000, Math.ceil((faturamento * 3) / 10_000) * 10_000);
  const passo = teto / pontos;
  return Array.from({ length: pontos }, (_, i) => Math.round(passo * (i + 1)));
}

/* -------------------------------------------------------------------------- */
/* O que a conta assume                                                        */
/* -------------------------------------------------------------------------- */

/** Atividade mais provável pelo segmento do lead. É só o ponto de partida. */
export function atividadeDoSegmento(segmento: string | null | undefined): AtividadeSimulador | null {
  const s = (segmento ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/saude|clinic|medic|odonto/.test(s)) return 'saude';
  if (/comerci|aliment|varejo|loja/.test(s)) return 'comercio';
  if (/industri/.test(s)) return 'industria';
  if (/constru|limpeza|vigilancia|advoc/.test(s)) return 'anexo_iv';
  if (/tecnolog|consultor|publicidad/.test(s)) return 'servicos_fator_r';
  if (/educa|beleza/.test(s)) return 'servicos';
  return null;
}

/** Premissas da simulação, na tela e no PDF: sem elas o número engana. */
export function premissasDaSimulacao(e: EntradaSimulador, defasadas: string[]): string[] {
  const lista = [
    'O preço cobrado do cliente é o mesmo em todos os regimes: os tributos estão dentro dele.',
    'Valores de um mês médio. Não entram retenções na fonte, substituição tributária, benefícios fiscais nem o honorário contábil.',
  ];
  if (e.ano >= ANO_CBS) {
    lista.push(
      'CBS e IBS no lugar de PIS e Cofins, com as alíquotas de 2027 e 2028. ISS e ICMS continuam (LC 214/2025, arts. 344, 347 e 542).',
      'CBS e IBS ficaram fora da receita que serve de base ao IRPJ, à CSLL e ao DAS do Simples híbrido. A Receita ainda não publicou posição expressa sobre isso: confirme antes de decidir por diferença pequena.',
    );
  } else if (e.ano === 2026) {
    lista.push('Em 2026 a CBS (0,9%) e o IBS (0,1%) são de teste e compensados com PIS e Cofins: não mudam o total (LC 214/2025, arts. 343, 346 e 348).');
  }
  if (atividadeDe(e.atividade).imposto === 'icms') lista.push('O ICMS informado é o que sobra a pagar depois dos créditos, como percentual da receita.');
  if (e.socios > 0) lista.push('O pró-labore é igual para todos os sócios. O lucro distribuído é isento até R$ 50 mil por mês, por sócio (Lei 15.270/2025).');
  if (defasadas.length) lista.push(`Ainda sem a tabela de ${e.ano} de ${defasadas.join(', ')}: foi usada a última publicada.`);
  return lista;
}

/** Resumo curto para mandar ao cliente por mensagem. */
export function textoDaSimulacao(e: EntradaSimulador, r: ResultadoSimulador): string {
  if (!r.melhor) return '';
  const linha = (x: Cenario) => `• ${x.nome}: ${brl(x.mensal)} por mês (${pct(x.percentual, 1)})`;
  const outros = r.cenarios.filter((x) => !x.impedimento && !x.condicao).sort((a, b) => a.mensal - b.mensal);
  return [
    `Simulação para faturamento de ${brl(e.faturamento)} por mês, com as regras de ${e.ano}:`,
    '',
    ...outros.map(linha),
    '',
    `Menor carga: ${r.melhor.nome}.${r.atual && r.economiaAnual > 0 ? ` Em relação a ${r.atual.nome}, a diferença é de ${brl(r.economiaAnual)} por ano.` : ''}`,
    'São valores estimados, com as informações que temos hoje. Confirmamos tudo antes de qualquer opção.',
  ].join('\n');
}

/* -------------------------------------------------------------------------- */
/* Gravação                                                                    */
/* -------------------------------------------------------------------------- */

/** O que fica gravado junto com a simulação (`melhor` aparece nos vínculos do lead). */
export function resumoParaSalvar(r: ResultadoSimulador): Record<string, unknown> {
  const m = r.melhor;
  return {
    melhor: m?.nome ?? null,
    melhor_id: m?.id ?? null,
    mensal: m?.mensal ?? null,
    anual: m?.anual ?? null,
    percentual: m ? centavos(m.percentual) : null,
    atual: r.atual?.nome ?? null,
    atual_mensal: r.atual?.mensal ?? null,
    economia_anual: r.economiaAnual,
    cenarios: r.cenarios.map((x) => ({ id: x.id, nome: x.nome, subtitulo: x.subtitulo, mensal: x.mensal, anual: x.anual, percentual: centavos(x.percentual), impedimento: x.impedimento, condicao: x.condicao })),
  };
}
