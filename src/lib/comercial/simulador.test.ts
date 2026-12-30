import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  anexoDosCnaes, cbsIbs, curvaDeCarga, ENTRADA_PADRAO, faixaDaCurva, pontosDeVirada, resumoParaSalvar, simular, tabelasDoAno,
  type EntradaSimulador, type TabelasSimulador,
} from './simulador';
import type { TabelaFerramenta } from '@/types/banco';

/* Tabelas de 2026 e 2027 iguais às do portal (só o necessário para o cálculo). */
const faixas = (l: [number, number, number, number[]][]) => l.map(([ate, aliquota, deducao, reparticao]) => ({ ate, aliquota, deducao, reparticao }));
const LIM = [180_000, 360_000, 720_000, 1_800_000, 3_600_000, 4_800_000];
const anexo = (nome: string, tributos: string[], valores: [number, number, number[]][]) => ({ nome, tributos, faixas: faixas(valores.map(([a, d, r], i) => [LIM[i], a, d, r])) });

const simples2026 = {
  I: anexo('Comércio', ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'CPP', 'ICMS'], [[4, 0, [5.5, 3.5, 12.74, 2.76, 41.5, 34]], [7.3, 5940, [5.5, 3.5, 12.74, 2.76, 41.5, 34]], [9.5, 13860, [5.5, 3.5, 12.74, 2.76, 42, 33.5]], [10.7, 22500, [5.5, 3.5, 12.74, 2.76, 42, 33.5]], [14.3, 87300, [5.5, 3.5, 12.74, 2.76, 42, 33.5]], [19, 378000, [13.5, 10, 28.27, 6.13, 42.1, 0]]]),
  III: anexo('Serviços', ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'CPP', 'ISS'], [[6, 0, [4, 3.5, 12.82, 2.78, 43.4, 33.5]], [11.2, 9360, [4, 3.5, 14.05, 3.05, 43.4, 32]], [13.5, 17640, [4, 3.5, 13.64, 2.96, 43.4, 32.5]], [16, 35640, [4, 3.5, 13.64, 2.96, 43.4, 32.5]], [21, 125640, [4, 3.5, 12.82, 2.78, 43.4, 33.5]], [33, 648000, [35, 15, 16.03, 3.47, 30.5, 0]]]),
  IV: anexo('Serviços do Anexo IV', ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'ISS'], [[4.5, 0, [18.8, 15.2, 17.67, 3.83, 44.5]], [9, 8100, [19.8, 15.2, 20.55, 4.45, 40]], [10.2, 12420, [20.8, 15.2, 19.73, 4.27, 40]], [14, 39780, [17.8, 19.2, 18.9, 4.1, 40]], [22, 183780, [18.8, 19.2, 18.08, 3.92, 40]], [33, 828000, [53.5, 21.5, 20.55, 4.45, 0]]]),
  V: anexo('Serviços com Fator R', ['IRPJ', 'CSLL', 'COFINS', 'PIS', 'CPP', 'ISS'], [[15.5, 0, [25, 15, 14.1, 3.05, 28.85, 14]], [18, 4500, [23, 15, 14.1, 3.05, 27.85, 17]], [19.5, 9900, [24, 15, 14.92, 3.23, 23.85, 19]], [20.5, 17100, [21, 15, 15.74, 3.41, 23.85, 21]], [23, 62100, [23, 12.5, 14.1, 3.05, 23.85, 23.5]], [30.5, 540000, [35, 15.5, 16.44, 3.56, 29.5, 0]]]),
};
// Em 2027, CBS e IBS entram no lugar de PIS e Cofins na repartição (valores ilustrativos de repartição; a alíquota é a da lei).
const troca = (a: (typeof simples2026)['III']) => ({
  ...a, tributos: a.tributos.map((x) => (x === 'COFINS' ? 'CBS' : x === 'PIS' ? 'IBS' : x)),
  faixas: a.faixas.map((f) => ({ ...f, reparticao: f.reparticao.map((v, i) => (a.tributos[i] === 'COFINS' ? v + 2.6 : a.tributos[i] === 'PIS' ? 0.2 : v)) })),
});

const TAB: TabelasSimulador = {
  salarioMinimo: 1621,
  individual: { minimo: 1621, teto: 8475.55, aliquota_prolabore: 11, aliquota_normal: 20, aliquota_simplificado: 11, aliquota_mei: 5, patronal: 20 },
  irrf: {
    dependente: 189.59, desconto_simplificado: 607.2,
    faixas: [{ ate: 2428.8, aliquota: 0, deducao: 0 }, { ate: 2826.65, aliquota: 7.5, deducao: 182.16 }, { ate: 3751.05, aliquota: 15, deducao: 394.16 }, { ate: 4664.68, aliquota: 22.5, deducao: 675.49 }, { ate: null, aliquota: 27.5, deducao: 908.73 }],
    reducao: { isento_ate: 5000, limite: 7350, valor_maximo: 312.89, constante: 978.62, fator: 0.133145 },
  },
  fgts: { aliquota: 8, aliquota_aprendiz: 2, multa_sem_justa_causa: 40, multa_acordo: 20 },
  mei: { limite_anual: 81_000, inss_percentual: 5, icms: 1, iss: 5, caminhoneiro_percentual: 12, limite_caminhoneiro: 251_600 },
  simples: { limite: 4_800_000, sublimite: 3_600_000, fator_r: 28, anexos: simples2026 },
  presumido: {
    irpj: 15, adicional_irpj: 10, limite_adicional_mensal: 20_000, csll: 9, pis: 0.65, cofins: 3,
    presuncao: { comercio: { nome: 'Comércio', irpj: 8, csll: 12 }, servicos: { nome: 'Serviços', irpj: 32, csll: 32 }, hospitalares: { nome: 'Hospitalares', irpj: 8, csll: 12 } },
    acrescimo_lc224: { percentual: 10, limite_anual: 5_000_000, irpj_desde: '2026-01-01', csll_desde: '2026-04-01' },
  },
  real: { irpj: 15, adicional_irpj: 10, limite_adicional_mensal: 20_000, csll: 9, pis: 1.65, cofins: 7.6 },
  reforma: null,
};
const TAB27: TabelasSimulador = {
  ...TAB,
  reforma: {
    cbs: 10.4, cbs_referencia: 10.5, ibs: 0.1, reducoes: { padrao: 0, profissoes_regulamentadas: 30, saude: 60 },
    simples_anexos: Object.fromEntries(Object.entries(simples2026).map(([k, v]) => [k, troca(v)])),
  },
};

const entrada = (p: Partial<EntradaSimulador>): EntradaSimulador => ({ ...ENTRADA_PADRAO, ano: 2026, prolabore: 1621, faturamento: 15_000, ...p });
const cenario = (r: ReturnType<typeof simular>, id: string) => {
  const x = r.cenarios.find((k) => k.id === id);
  assert.ok(x, `cenário ${id} não existe`);
  return x;
};
const perto = (a: number, b: number, folga = 0.011) => assert.ok(Math.abs(a - b) <= folga, `${a} ≠ ${b}`);

test('Base Cálculo da planilha: faturamento de 15 mil, sem funcionários', () => {
  const r = simular(entrada({}), TAB);
  // Anexo V sem Fator R: 15,5% + INSS do pró-labore mínimo.
  perto(cenario(r, 'simples_V').mensal, 2503.31);
  perto(cenario(r, 'simples_V').percentual, 16.69);
  perto(cenario(r, 'simples_V').anual, 30_039.72);
  // Com Fator R: pró-labore de 28% (4.200), 6% + 11% e IR zerado pela redução.
  perto(cenario(r, 'simples_III_r').mensal, 1362);
  perto(cenario(r, 'simples_III_r').anual, 16_344);
  assert.equal(cenario(r, 'simples_III_r').prolabore, 4200);
  assert.equal(r.prolaboreFatorR, 4200);
  // Presumido saúde (8% e 12%) e serviços (32%).
  perto(cenario(r, 'presumido_hospitalar').mensal, 1692.01);
  perto(cenario(r, 'presumido_hospitalar').anual, 20_304.12);
  perto(cenario(r, 'presumido').mensal, 2502.01);
  perto(cenario(r, 'presumido').percentual, 16.68);
  // O mais barato sem depender de requisito é o Anexo III pelo Fator R.
  assert.equal(r.melhor?.id, 'simples_III_r');
  assert.equal(r.oportunidade, null);
});

test('Base Cálculo: Anexo III e comércio', () => {
  perto(cenario(simular(entrada({ atividade: 'servicos' }), TAB), 'simples_III').mensal, 1078.31);
  const com = simular(entrada({ atividade: 'comercio', icms: 3 }), TAB);
  perto(cenario(com, 'simples_I').mensal, 778.31);
  perto(cenario(com, 'simples_I').anual, 9339.72);
});

test('autônomo: INSS sai da base do IR (a planilha apontava para uma célula vazia)', () => {
  const r = simular(entrada({ faturamento: 8000 }), TAB);
  const pf = cenario(r, 'pf');
  perto(pf.linhas.find((l) => l.rotulo === 'INSS do autônomo')!.valor, 1600);
  perto(pf.linhas.find((l) => l.rotulo === 'Imposto de Renda')!.valor, 851.27);
  perto(pf.mensal, 2451.27);
  // ISS anual do município entra dividido em 12.
  perto(cenario(simular(entrada({ faturamento: 8000, issPf: 760 }), TAB), 'pf').mensal, 2514.6);
});

test('Fator R já atingido: só o Anexo III aparece', () => {
  const r = simular(entrada({ prolabore: 4500 }), TAB);
  assert.equal(r.cenarios.filter((x) => x.familia === 'simples').length, 1);
  assert.equal(cenario(r, 'simples_III').subtitulo, 'Fator R de 30,0%');
  // Folha CLT conta com o FGTS.
  const comFolha = simular(entrada({ prolabore: 1621, folha: 2500 }), TAB);
  assert.ok(comFolha.fatorR! > 28 && comFolha.fatorR! < 29);
});

test('situação atual e economia do ano', () => {
  const r = simular(entrada({ situacaoAtual: 'presumido' }), TAB);
  assert.equal(r.atual?.id, 'presumido');
  perto(r.economiaAnual, (2502.01 - 1362) * 12, 0.05);
  assert.equal(simular(entrada({ situacaoAtual: 'simples' }), TAB).atual?.id, 'simples_V');
});

test('limites: MEI, Simples e adicional do IRPJ', () => {
  const pequeno = simular(entrada({ atividade: 'servicos', faturamento: 5000 }), TAB);
  perto(cenario(pequeno, 'mei').mensal, 86.05);
  assert.ok(cenario(pequeno, 'mei').condicao);
  assert.equal(simular(entrada({ atividade: 'servicos', faturamento: 7000 }), TAB).cenarios.some((x) => x.id === 'mei'), false);
  assert.equal(simular(entrada({ atividade: 'saude', faturamento: 5000 }), TAB).cenarios.some((x) => x.id === 'mei'), false);
  assert.match(cenario(simular(entrada({ atividade: 'servicos', faturamento: 5000, socios: 2 }), TAB), 'mei').impedimento ?? '', /sócio/);

  const grande = simular(entrada({ atividade: 'servicos', faturamento: 450_000 }), TAB);
  assert.match(cenario(grande, 'simples_III').impedimento ?? '', /não pode ficar no Simples/);
  assert.notEqual(grande.melhor?.familia, 'simples');
  // Receita de 100 mil: base de 32 mil, 12 mil acima do limite → adicional de 1.200.
  const adicional = cenario(simular(entrada({ faturamento: 100_000 }), TAB), 'presumido').linhas.find((l) => l.rotulo === 'Adicional do IRPJ');
  perto(adicional!.valor, 1200);
});

test('acima do sublimite o ISS sai do DAS', () => {
  const r = cenario(simular(entrada({ atividade: 'servicos', faturamento: 350_000, iss: 5 }), TAB), 'simples_III');
  perto(r.linhas.find((l) => l.rotulo === 'ISS fora do DAS')!.valor, 17_500);
});

test('LC 224: acréscimo só sobre o que passa de 5 milhões por ano', () => {
  const abaixo = cenario(simular(entrada({ atividade: 'servicos', faturamento: 400_000 }), TAB), 'presumido');
  assert.equal(abaixo.avisos.length, 0);
  const acima = cenario(simular(entrada({ atividade: 'servicos', faturamento: 500_000 }), TAB), 'presumido');
  // Excesso mensal = (6 mi − 5 mi) ÷ 12 = 83.333,33 → base extra de 2.666,67 → IRPJ + 400.
  perto(acima.linhas.find((l) => l.rotulo === 'IRPJ')!.valor, 500_000 * 0.32 * 0.15 + 400);
  assert.match(acima.avisos[0], /LC 224/);
});

test('Lucro Real: despesas, crédito e regra da saúde', () => {
  const e = entrada({ atividade: 'servicos', faturamento: 100_000, custos: 60_000, compras: 40_000, iss: 5, prolabore: 5000 });
  const r = cenario(simular(e, TAB), 'real');
  const v = (n: string) => r.linhas.find((l) => l.rotulo === n)!.valor;
  perto(v('PIS'), 990);
  perto(v('Cofins'), 4560);
  perto(v('ISS'), 5000);
  // 100.000 − 5.550 − 5.000 − 60.000 − 5.000 − 1.000 = 23.450
  perto(v('IRPJ'), 3517.5);
  perto(v('Adicional do IRPJ'), 345);
  perto(v('CSLL'), 2110.5);
  // Saúde: PIS/Cofins cumulativo mesmo no Real até 2026.
  const s = cenario(simular({ ...e, atividade: 'saude' }, TAB), 'real');
  perto(s.linhas.find((l) => l.rotulo === 'PIS')!.valor, 650);
  perto(s.linhas.find((l) => l.rotulo === 'Cofins')!.valor, 3000);
});

test('Anexo IV paga INSS patronal fora do DAS, sem terceiros', () => {
  const r = cenario(simular(entrada({ atividade: 'anexo_iv', faturamento: 30_000, folha: 5000, rat: 3 }), TAB), 'simples_IV');
  perto(r.linhas.find((l) => l.rotulo === 'INSS patronal')!.valor, (5000 + 1621) * 0.2);
  perto(r.linhas.find((l) => l.rotulo === 'RAT')!.valor, 150);
  assert.equal(r.linhas.some((l) => l.rotulo === 'RAT e terceiros'), false);
});

test('CBS e IBS de 2027: dentro do preço, sem ISS na base, com redução e crédito', () => {
  const r = cbsIbs({ preco: 10_000, foraDaBase: 2, reducao: 60, compras: 0 }, { cbs: 10.4, ibs: 0.1 });
  perto(r.aliquota, 4.2);
  // Volta ao preço: receita + 4,2% da receita sem o ISS.
  perto(r.receita + r.receita * 0.98 * 0.042, 10_000);
  const cheia = cbsIbs({ preco: 11_050, foraDaBase: 0, reducao: 0, compras: 2210 }, { cbs: 10.4, ibs: 0.1 });
  perto(cheia.debito, 1050);
  perto(cheia.credito, 210);
  perto(cheia.devido, 840);
  // Crédito maior que o débito não vira imposto negativo.
  const sobra = cbsIbs({ preco: 1000, foraDaBase: 0, reducao: 60, compras: 5000 }, { cbs: 10.4, ibs: 0.1 });
  assert.equal(sobra.devido, 0);
  assert.ok(sobra.sobraCredito > 0);
});

test('2027: some PIS/Cofins, entra CBS/IBS e o Simples híbrido', () => {
  const r = simular(entrada({ ano: 2027 }), TAB27);
  for (const id of ['presumido', 'real', 'pf']) {
    const rotulos = cenario(r, id).linhas.map((l) => l.rotulo);
    assert.ok(rotulos.includes('CBS e IBS'), id);
    assert.ok(!rotulos.includes('PIS') && !rotulos.includes('Cofins'), id);
  }
  const h = cenario(r, 'simples_hibrido');
  assert.ok(h.condicao);
  assert.notEqual(r.melhor?.id, 'simples_hibrido');
  // Autônomo pequeno pode ser nanoempreendedor: sem CBS/IBS.
  assert.equal(cenario(simular(entrada({ ano: 2027, faturamento: 3000 }), TAB27), 'pf').linhas.some((l) => l.rotulo === 'CBS e IBS'), false);
});

test('sobra para os sócios fecha com o faturamento', () => {
  const e = entrada({ faturamento: 40_000, custos: 9000, folha: 6000 });
  for (const x of simular(e, TAB).cenarios) perto(x.sobra + x.mensal + e.custos + e.folha, e.faturamento);
});

test('curva e ponto de virada', () => {
  const e = entrada({ atividade: 'servicos', faturamento: 30_000 });
  const eixo = faixaDaCurva(150_000, 40);
  assert.equal(eixo.length, 40);
  assert.equal(eixo[39], 450_000);
  const curva = curvaDeCarga(e, TAB, eixo);
  assert.equal(curva[0].melhor, 'simples');
  assert.equal(curva[39].valores.simples, undefined);
  const trocas = pontosDeVirada(curva);
  assert.ok(trocas.length >= 1);
  assert.equal(trocas[0].de, 'simples');
});

test('anexo a partir dos CNAEs do pacote', () => {
  assert.equal(anexoDosCnaes(['III', 'V']), 'fator_r');
  assert.equal(anexoDosCnaes(['V']), 'fator_r');
  assert.equal(anexoDosCnaes(['iv']), 'IV');
  assert.equal(anexoDosCnaes(['I', 'II']), 'auto');
  assert.equal(anexoDosCnaes(undefined), 'auto');
});

test('tabelas do ano: falta e defasagem', () => {
  const t = (chave: string, vigencia: string): TabelaFerramenta => ({ id: chave + vigencia, chave, vigencia_inicio: vigencia, titulo: chave, dados: { valor: 1 }, fonte: 'x', fonte_url: null, observacao: null, conferido_em: null, updated_at: '' });
  const base = ['salario_minimo', 'inss_individual', 'irrf_mensal', 'fgts', 'mei', 'simples_nacional', 'lucro_presumido', 'lucro_real'].map((k) => t(k, '2026-01-01'));
  assert.deepEqual(tabelasDoAno(base, 2026).faltando, []);
  assert.deepEqual(tabelasDoAno(base, 2026).defasadas, []);
  assert.deepEqual(tabelasDoAno(base, 2027).faltando, ['CBS e IBS']);
  const com = tabelasDoAno([...base, t('reforma_tributaria', '2027-01-01')], 2027);
  assert.ok(com.tabelas?.reforma);
  assert.ok(com.defasadas.includes('Salário mínimo'));
});

test('entrada vazia não quebra e o resumo guarda o melhor cenário', () => {
  assert.equal(simular(entrada({ faturamento: 0 }), TAB).cenarios.length, 0);
  const s = resumoParaSalvar(simular(entrada({}), TAB));
  assert.equal(s.melhor, 'Simples · Anexo III (Fator R)');
  assert.equal((s.cenarios as unknown[]).length, 6);
});
