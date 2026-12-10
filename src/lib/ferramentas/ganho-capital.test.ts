/**
 * Ganho de capital: conferência com a calculadora original do setor Contábil
 * (CALCULADORA_GANHO_DE_CAPITAL_IMOBILIZADO.html), usando o exemplo que vem
 * preenchido nela. A tabela é a mesma gravada em `ferramentas_tabelas`
 * (migration 0035).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calcularGanhoCapital, irProgressivo, mesesEntre, somarMeses, type EntradaGanhoCapital, type TabGanhoCapital } from './ganho-capital';

const TAB: TabGanhoCapital = {
  faixas_simples: [
    { ate: 5000000, aliquota: 15 },
    { ate: 10000000, aliquota: 17.5 },
    { ate: 30000000, aliquota: 20 },
    { ate: null, aliquota: 22.5 },
  ],
  irpj: 15,
  adicional: 10,
  limite_adicional_mensal: 20000,
  csll: [9, 15, 20],
  depreciacao: [],
};

// Exemplo da calculadora: veículo de passeio, 20% a.a., 03/2022 → 11/2026.
const EXEMPLO: EntradaGanhoCapital = {
  regime: 'LP',
  csll: 9,
  base: 50000,
  taxa: 20,
  aquisicao: '2022-03',
  venda: '2026-11',
  custo: 120000,
  valorVenda: 85000,
  modoDepreciacao: 'calc',
};

test('datas: meses entre e soma de meses', () => {
  assert.equal(mesesEntre('2022-03', '2026-11'), 56);
  assert.equal(somarMeses('2026-11', 1), '2026-12');
  assert.equal(somarMeses('2026-12', 1), '2027-01');
});

test('Lucro Presumido à vista (exemplo da planilha)', () => {
  const r = calcularGanhoCapital(EXEMPLO, TAB);
  assert.equal(r.depreciacao, 112000);
  assert.equal(r.valorContabil, 8000);
  assert.equal(r.ganho, 77000);
  // Base 50.000 + ganho 77.000 = 127.000; limite do trimestre 60.000.
  assert.equal(r.irpj, 11550);
  assert.equal(r.adicional, 6700);
  assert.equal(r.csll, 6930);
  assert.equal(r.total, 25180);
  assert.equal(r.liquido, 59820);
  assert.equal(r.limiteAdicional, 60000);
});

test('Simples Nacional: IR progressivo sobre o ganho', () => {
  const r = calcularGanhoCapital({ ...EXEMPLO, regime: 'SN' }, TAB);
  assert.equal(r.total, 11550);
  assert.equal(r.csll, 0);
  const p = irProgressivo(12_000_000, TAB.faixas_simples);
  // 5M × 15% + 5M × 17,5% + 2M × 20%
  assert.equal(Math.round(p.total), 750000 + 875000 + 400000);
});

test('Lucro Real mensal com prejuízo no período', () => {
  const r = calcularGanhoCapital({ ...EXEMPLO, regime: 'LR', periodoMeses: 1, base: -10000 }, TAB);
  // Base com a venda = 67.000: IRPJ 15% = 10.050; adicional 10% × 47.000 = 4.700; CSLL 9% × 67.000 = 6.030.
  assert.equal(r.irpj, 10050);
  assert.equal(r.adicional, 4700);
  assert.equal(r.csll, 6030);
  assert.ok(r.notas.some((n) => n.includes('base informada é negativa')));
});

test('Venda com perda e sem depreciação', () => {
  const r = calcularGanhoCapital({ ...EXEMPLO, modoDepreciacao: 'none' }, TAB);
  assert.equal(r.ganho, -35000);
  assert.equal(r.total, 0);
});

test('Venda a prazo no Presumido divide o ganho por trimestre', () => {
  const r = calcularGanhoCapital({ ...EXEMPLO, aPrazo: true, entrada: 25000, parcelas: 24, primeiraParcela: '2026-12' }, TAB);
  assert.ok(r.difere);
  assert.equal(r.periodos[0].chave, '4º tri/2026');
  const recebido = r.periodos.reduce((s, p) => s + p.recebido, 0);
  assert.equal(Math.round(recebido * 100) / 100, 85000);
  const ganho = r.periodos.reduce((s, p) => s + p.ganho, 0);
  assert.ok(Math.abs(ganho - 77000) < 0.05);
});

test('Lucro Real só difere se o prazo passa do ano seguinte ao da venda (RIR/2018, art. 503)', () => {
  const curto = calcularGanhoCapital({ ...EXEMPLO, regime: 'LR', aPrazo: true, entrada: 0, parcelas: 6 }, TAB);
  assert.equal(curto.difere, false);
  assert.ok(curto.notas.some((n) => n.includes('art. 503')));
  const longo = calcularGanhoCapital({ ...EXEMPLO, regime: 'LR', aPrazo: true, entrada: 0, parcelas: 30 }, TAB);
  assert.equal(longo.difere, true);
});
