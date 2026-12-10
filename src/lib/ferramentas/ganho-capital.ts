/**
 * Ganho de capital na venda de bem do ativo imobilizado (pessoa jurídica).
 *
 * Porte fiel da calculadora feita pelo setor Contábil
 * (CALCULADORA_GANHO_DE_CAPITAL_IMOBILIZADO.html): mesmas regras, mesmas
 * notas e mesma memória de cálculo. As alíquotas, faixas e taxas vêm da
 * tabela `ganho_capital` de `ferramentas_tabelas` (com fonte legal).
 */

export type Regime = 'SN' | 'LP' | 'LR';
export type ModoDepreciacao = 'calc' | 'man' | 'none';

export interface TabGanhoCapital {
  faixas_simples: { ate: number | null; aliquota: number }[];
  irpj: number;
  adicional: number;
  limite_adicional_mensal: number;
  csll: number[];
  depreciacao: { rotulo: string; taxa: number }[];
}

export interface EntradaGanhoCapital {
  regime: Regime;
  /** Lucro Real: 1 (mensal/estimativa) ou 3 (trimestral). Presumido é sempre trimestral; Simples, mensal. */
  periodoMeses?: 1 | 3;
  /** Alíquota da CSLL em % (9, 15 ou 20). */
  csll: number;
  /** Base de IRPJ do período sem a venda (Presumido/Real). Pode ser negativa no Real. */
  base: number;
  empresa?: string;
  codigo?: string | null;
  cnpj?: string | null;
  descricao?: string;
  /** Taxa anual de depreciação em %. */
  taxa: number;
  /** "AAAA-MM" */
  aquisicao: string;
  venda: string;
  custo: number;
  valorVenda: number;
  modoDepreciacao: ModoDepreciacao;
  depreciacaoInformada?: number;
  aPrazo?: boolean;
  entrada?: number;
  parcelas?: number;
  /** "AAAA-MM"; padrão: mês seguinte ao da venda. */
  primeiraParcela?: string;
}

export interface PeriodoGanho {
  chave: string;
  recebido: number;
  ganho: number;
  irpj: number;
  adicional: number;
  csll: number;
  total: number;
}

export interface ResultadoGanhoCapital {
  erros: string[];
  meses: number | null;
  depreciacao: number;
  textoDepreciacao: string;
  valorContabil: number;
  ganho: number;
  irpj: number;
  adicional: number;
  csll: number;
  total: number;
  liquido: number;
  /** Alíquota efetiva sobre o ganho (0 quando não há ganho). */
  efetiva: number;
  limiteAdicional: number;
  linhas: { rotulo: string; valor: number; total?: boolean }[];
  /** Cronograma por período (só na venda a prazo com diferimento). */
  periodos: PeriodoGanho[];
  infoPrazo: string | null;
  difere: boolean;
  notas: string[];
  memoria: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
export const brlGc = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (v: number) => `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtCnpj = (c?: string | null) => (c && /^\d{14}$/.test(c) ? c.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : (c ?? ''));

export function mesesEntre(a: string, b: string): number | null {
  if (!/^\d{4}-\d{2}$/.test(a) || !/^\d{4}-\d{2}$/.test(b)) return null;
  const [y1, m1] = a.split('-').map(Number);
  const [y2, m2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

export const mesTexto = (s?: string) => {
  if (!s || !/^\d{4}-\d{2}$/.test(s)) return '—';
  const [y, m] = s.split('-');
  return `${m}/${y}`;
};

export function somarMeses(s: string, k: number): string {
  if (!/^\d{4}-\d{2}$/.test(s)) return '';
  const [y, m] = s.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** IR progressivo do Simples sobre o ganho (faixas da tabela). */
export function irProgressivo(g: number, faixas: TabGanhoCapital['faixas_simples']) {
  let anterior = 0;
  let total = 0;
  const detalhe: [number, number][] = [];
  for (const f of faixas) {
    const limite = f.ate ?? Infinity;
    if (g <= anterior) break;
    const parcela = Math.min(g, limite) - anterior;
    const aliquota = f.aliquota / 100;
    total += parcela * aliquota;
    detalhe.push([parcela, aliquota]);
    anterior = limite;
  }
  return { total, detalhe };
}

const NOME_REGIME: Record<Regime, string> = { SN: 'Simples Nacional', LP: 'Lucro Presumido', LR: 'Lucro Real' };

export function calcularGanhoCapital(e: EntradaGanhoCapital, tab: TabGanhoCapital): ResultadoGanhoCapital {
  const rg = e.regime;
  const custo = Math.max(0, e.custo || 0);
  const venda = Math.max(0, e.valorVenda || 0);
  const taxa = e.taxa || 0;
  const meses = mesesEntre(e.aquisicao, e.venda);
  const erros: string[] = [];
  if (meses !== null && meses < 0) erros.push('O mês da venda é anterior ao mês de aquisição.');
  if (custo <= 0) erros.push('Informe o custo de aquisição.');

  let dep = 0;
  let textoDepreciacao: string;
  if (e.modoDepreciacao === 'calc') {
    const m = Math.max(0, meses ?? 0);
    dep = r2(Math.min(custo, (custo * taxa) / 100 / 12 * m));
    textoDepreciacao = `${m} meses × ${fmt(taxa)}% a.a. ÷ 12 × ${brlGc(custo)} = ${brlGc(dep)}${dep >= custo && taxa > 0 ? ' (bem totalmente depreciado)' : ''}`;
  } else if (e.modoDepreciacao === 'man') {
    dep = Math.min(custo, Math.max(0, e.depreciacaoInformada ?? 0));
    textoDepreciacao = `Depreciação acumulada informada: ${brlGc(dep)}`;
  } else {
    textoDepreciacao = 'Sem depreciação: valor contábil igual ao custo.';
  }

  const vc = r2(custo - dep);
  const g = r2(venda - vc);
  const linhas: ResultadoGanhoCapital['linhas'] = [];
  const memo: string[] = [];
  const notas: string[] = [];
  let irpj = 0;
  let adic = 0;
  let csll = 0;

  memo.push('GANHO DE CAPITAL – ATIVO IMOBILIZADO');
  if (e.empresa) memo.push(`Empresa: ${e.codigo ? `${e.codigo} – ` : ''}${e.empresa}`);
  if (e.cnpj) memo.push(`CNPJ: ${fmtCnpj(e.cnpj)}`);
  memo.push(`Bem: ${e.descricao || '—'}`);
  memo.push(`Regime: ${NOME_REGIME[rg]}`);
  memo.push(`Aquisição: ${mesTexto(e.aquisicao)}   Venda: ${mesTexto(e.venda)}`);
  memo.push('');
  memo.push(`Custo de aquisição ............ ${brlGc(custo)}`);
  memo.push(`(-) Depreciação acumulada ..... ${brlGc(dep)}`);
  memo.push(`(=) Valor contábil ............ ${brlGc(vc)}`);
  memo.push(`Valor de venda ................ ${brlGc(venda)}`);
  memo.push(`(=) ${g >= 0 ? 'Ganho' : 'Perda'} de capital ......... ${brlGc(Math.abs(g))}`);
  memo.push('');

  linhas.push({ rotulo: 'Valor de venda', valor: venda }, { rotulo: '(-) Valor contábil', valor: vc }, { rotulo: g >= 0 ? 'Ganho de capital' : 'Perda de capital', valor: g });

  // Venda a prazo: cronograma de recebimento.
  let cronograma: [string, number][] = [];
  let infoPrazo: string | null = null;
  if (e.aPrazo) {
    const ent = Math.min(venda, Math.max(0, e.entrada ?? 0));
    const n = Math.max(1, Math.round(e.parcelas ?? 1));
    const p1 = e.primeiraParcela || somarMeses(e.venda, 1);
    const resto = r2(venda - ent);
    const pv = r2(resto / n);
    if (ent > 0) cronograma.push([e.venda, ent]);
    for (let i = 0; i < n; i++) cronograma.push([somarMeses(p1, i), i === n - 1 ? r2(resto - pv * (n - 1)) : pv]);
    cronograma = cronograma.filter((s) => s[1] > 0);
    if (resto <= 0) {
      cronograma = [];
      infoPrazo = `A entrada (${brlGc(ent)}) já cobre todo o valor da venda, então o cálculo foi feito como à vista. Ajuste a entrada e as parcelas.`;
    } else {
      infoPrazo = `Entrada de ${brlGc(ent)} + ${n} parcela(s) de ${brlGc(pv)}. Última parcela: ${mesTexto(cronograma[cronograma.length - 1][0])}.`;
    }
  }

  const mPer = rg === 'SN' ? 1 : rg === 'LP' ? 3 : (e.periodoMeses ?? 3);
  const chavePeriodo = (s: string) => {
    if (!s) return '—';
    const [y, m] = s.split('-').map(Number);
    return mPer === 3 ? `${Math.ceil(m / 3)}º tri/${y}` : mesTexto(s);
  };
  let lrOk = true;
  if (e.aPrazo && rg === 'LR' && cronograma.length) {
    const anoVenda = Number((e.venda || '0').slice(0, 4));
    lrOk = cronograma[cronograma.length - 1][0] > `${anoVenda + 1}-12`;
  }
  const difere = !!e.aPrazo && cronograma.length > 1 && lrOk && venda > 0;
  let periodos: PeriodoGanho[] = [];
  const limite = tab.limite_adicional_mensal * mPer;
  const aliqIrpj = tab.irpj / 100;
  const aliqAdic = tab.adicional / 100;

  if (g > 0) {
    const base = rg === 'SN' ? 0 : e.base;
    const al = e.csll / 100;
    const ir = (x: number) => aliqIrpj * Math.max(0, x);
    const ad = (x: number) => aliqAdic * Math.max(0, x - limite);
    const pg = irProgressivo(g, tab.faixas_simples);
    const eff = pg.total / g;
    const impostoDe = (gp: number) =>
      rg === 'SN'
        ? { irpj: r2(gp * eff), adicional: 0, csll: 0 }
        : { irpj: r2(ir(base + gp) - ir(base)), adicional: r2(ad(base + gp) - ad(base)), csll: r2(al * (Math.max(0, base + gp) - Math.max(0, base))) };

    let brutos: { chave: string; recebido: number }[];
    if (difere) {
      const mapa = new Map<string, number>();
      for (const [mes, v] of cronograma) {
        const k = chavePeriodo(mes);
        mapa.set(k, (mapa.get(k) ?? 0) + v);
      }
      brutos = [...mapa.entries()].map(([chave, rec]) => ({ chave, recebido: r2(rec) }));
    } else {
      brutos = [{ chave: chavePeriodo(e.venda), recebido: venda }];
    }
    periodos = brutos.map((p) => {
      const ganho = r2((g * p.recebido) / venda);
      const t = impostoDe(ganho);
      return { ...p, ganho, ...t, total: r2(t.irpj + t.adicional + t.csll) };
    });
    for (const p of periodos) {
      irpj += p.irpj;
      adic += p.adicional;
      csll += p.csll;
    }
    irpj = r2(irpj);
    adic = r2(adic);
    csll = r2(csll);

    if (difere) {
      memo.push('VENDA A PRAZO – ganho tributado na proporção do recebido:');
      for (const p of periodos) memo.push(`${p.chave.padEnd(12)} recebido ${brlGc(p.recebido)} → ganho ${brlGc(p.ganho)} → imposto ${brlGc(p.total)}`);
      memo.push('');
    }
    if (e.aPrazo && !lrOk)
      notas.push('Lucro Real: o diferimento só vale quando o preço é recebido, no todo ou em parte, depois do fim do ano seguinte ao da venda (RIR/2018, art. 503). Como o prazo informado termina antes, o ganho foi tributado inteiro no período da venda.');
    if (difere) {
      if (rg === 'SN') notas.push('Venda a prazo no Simples: a alíquota é definida pelo ganho total e aplicada à parte do ganho de cada parcela. Recolha até o último dia útil do mês seguinte ao de cada recebimento.');
      else if (rg === 'LP') notas.push('Venda a prazo no Presumido: o ganho foi oferecido em cada trimestre na proporção do valor recebido. Confirme que a empresa adota esse critério; senão, tribute tudo no trimestre da venda (opção À vista).');
      else notas.push('Venda a prazo no Lucro Real: o ganho foi diferido na proporção do recebimento (RIR/2018, art. 503), com controle na parte B do Lalur/Lacs.');
      if (rg !== 'SN') notas.push('O adicional de cada período foi calculado supondo a mesma base de IRPJ informada acima em todos os períodos.');
      notas.push('Juros cobrados nas parcelas são receita financeira, tributada à parte; não entram no ganho de capital.');
    }
    if (rg === 'SN') {
      if (!difere) {
        for (const [parcela, al2] of pg.detalhe) {
          linhas.push({ rotulo: `IRPJ ${pct(al2)} s/ ${brlGc(parcela)}`, valor: r2(parcela * al2) });
          memo.push(`IRPJ ${pct(al2)} × ${brlGc(parcela)} = ${brlGc(r2(parcela * al2))}`);
        }
      } else {
        linhas.push({ rotulo: `IRPJ (alíquota ${pct(eff)} sobre o ganho)`, valor: irpj });
        memo.push(`IRPJ total (${pct(eff)}) .......... ${brlGc(irpj)}`);
      }
      notas.push('Simples Nacional: o IR sobre o ganho é recolhido em DARF separado, fora do DAS (LC 123/2006, art. 13, §1º, VI), com as alíquotas progressivas de 15% a 22,5% da Lei 13.259/2016.');
      notas.push(difere ? 'Confira o código da receita no Sicalc.' : 'Prazo: até o último dia útil do mês seguinte ao da venda. Confira o código da receita no Sicalc.');
      notas.push('A venda do imobilizado não entra na receita bruta do Simples: não compõe o RBT12 nem o PGDAS-D.');
      notas.push('Não há CSLL separada sobre o ganho para optantes do Simples.');
    } else {
      linhas.push(
        { rotulo: `IRPJ ${fmt(tab.irpj)}%`, valor: irpj },
        { rotulo: `Adicional IRPJ ${fmt(tab.adicional)}% (excedente de ${brlGc(limite)}${difere ? ' por período' : ''})`, valor: adic },
        { rotulo: `CSLL ${fmt(e.csll)}%`, valor: csll },
      );
      memo.push(`Base do período sem a venda .... ${brlGc(base)}`);
      if (!difere) memo.push(`Base do período com a venda .... ${brlGc(base + g)}`);
      memo.push(`IRPJ ${fmt(tab.irpj)}% sobre o ganho ......... ${brlGc(irpj)}`);
      memo.push(`Adicional ${fmt(tab.adicional)}% (limite ${brlGc(limite)}) ${brlGc(adic)}`);
      memo.push(`CSLL ${fmt(e.csll)}% sobre o ganho ........ ${brlGc(csll)}`);
      if (rg === 'LP') {
        notas.push('Lucro Presumido: o ganho de capital entra integralmente na base do IRPJ e da CSLL do trimestre, sem aplicar o percentual de presunção (Lei 9.430/1996, arts. 25 e 29).');
        notas.push('O valor recolhido sai junto com o IRPJ/CSLL do trimestre (DARF trimestral), não em guia própria.');
      } else {
        notas.push('Lucro Real: o ganho integra o resultado do período e é tributado pelo IRPJ (15% + adicional) e pela CSLL.');
        if (base < 0) notas.push('Como a base informada é negativa, o ganho foi primeiro absorvido pelo prejuízo do próprio período. A compensação de prejuízos de períodos anteriores (limite de 30%) não está considerada.');
      }
      notas.push('PIS e COFINS não incidem sobre a venda de bens do ativo imobilizado (Lei 9.718/1998, art. 3º, §2º; Leis 10.637/2002 e 10.833/2003, art. 1º, §3º).');
      notas.push('O adicional mostrado é a parte que a venda acrescenta ao período, considerando a base informada.');
    }
  } else {
    linhas.push({ rotulo: 'IRPJ / CSLL', valor: 0 });
    memo.push('Sem ganho de capital: não há IRPJ/CSLL sobre a venda.');
    if (g < 0) {
      if (rg === 'LR') notas.push('Lucro Real: a perda de capital reduz o lucro do período. Se gerar prejuízo, a parte não operacional só pode ser compensada com ganhos de capital futuros (Lei 9.249/1995, art. 31).');
      else if (rg === 'LP') notas.push('Lucro Presumido: a perda de capital não reduz a base do IRPJ/CSLL.');
      else notas.push('Simples Nacional: a perda de capital não gera crédito nem reduz o DAS.');
    }
  }
  notas.push('ICMS: a venda de bem do imobilizado após uso costuma não ter incidência, mas confira a regra do estado.');

  const total = r2(irpj + adic + csll);
  const liquido = r2(venda - total);
  linhas.push({ rotulo: 'Total de impostos', valor: total, total: true }, { rotulo: 'Valor líquido da venda', valor: liquido });
  memo.push('');
  memo.push(`TOTAL DE IMPOSTOS ............. ${brlGc(total)}`);
  if (g > 0) memo.push(`Alíquota efetiva s/ o ganho ... ${pct(total / g)}`);
  memo.push(`Valor líquido da venda ........ ${brlGc(liquido)}`);

  return {
    erros,
    meses,
    depreciacao: dep,
    textoDepreciacao,
    valorContabil: vc,
    ganho: g,
    irpj,
    adicional: adic,
    csll,
    total,
    liquido,
    efetiva: g > 0 ? total / g : 0,
    limiteAdicional: limite,
    linhas,
    periodos: g > 0 && difere ? periodos : [],
    infoPrazo,
    difere,
    notas,
    memoria: memo.join('\n'),
  };
}
