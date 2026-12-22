/**
 * Preencher em lote: quais meses entram e quantas vezes cada coluna grava.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { agruparErros, celulasDoPlano, mesesDoIntervalo, planejarLote } from './contabil-lote';

test('mesesDoIntervalo: janeiro a outubro são 10 meses, em qualquer ordem', () => {
  const m = mesesDoIntervalo('2026-01', '2026-10');
  assert.equal(m.length, 10);
  assert.equal(m[0], '2026-01');
  assert.equal(m[9], '2026-10');
  assert.deepEqual(mesesDoIntervalo('2026-10', '2026-01'), m);
});

test('mesesDoIntervalo atravessa o ano e recusa o inválido ou longo demais', () => {
  assert.deepEqual(mesesDoIntervalo('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.deepEqual(mesesDoIntervalo('2026-13', '2026-02'), []);
  assert.equal(mesesDoIntervalo('2020-01', '2026-12').length, 0); // 84 meses
  assert.equal(mesesDoIntervalo('2022-01', '2026-12').length, 60);
});

test('planejarLote: mensal grava em todo mês, trimestral uma vez por trimestre, anual uma vez por ano, cadastro uma vez', () => {
  const colunas = [
    { chave: 'conc_dre', escopo: 'mensal' as const },
    { chave: 'reinf', escopo: 'trimestral' as const },
    { chave: 'ecd', escopo: 'anual' as const },
    { chave: 'tributacao', escopo: 'cadastro' as const },
  ];
  const plano = planejarLote(colunas, '2026-02', '2026-07');
  assert.equal(plano.length, 6);
  assert.deepEqual(plano[0], { competencia: '2026-02', colunas: ['conc_dre', 'reinf', 'ecd', 'tributacao'] });
  assert.deepEqual(plano[1], { competencia: '2026-03', colunas: ['conc_dre'] });
  assert.deepEqual(plano[2], { competencia: '2026-04', colunas: ['conc_dre', 'reinf'] }); // 2º trimestre
  assert.deepEqual(plano[5], { competencia: '2026-07', colunas: ['conc_dre', 'reinf'] }); // 3º trimestre
  const vezes = (c: string) => plano.filter((p) => p.colunas.includes(c)).length;
  assert.equal(vezes('conc_dre'), 6);
  assert.equal(vezes('reinf'), 3); // T1 (fev), T2 (abr), T3 (jul)
  assert.equal(vezes('ecd'), 1);
  assert.equal(vezes('tributacao'), 1);
  assert.equal(celulasDoPlano(plano, 10), (6 + 3 + 1 + 1) * 10);
});

test('planejarLote: só colunas fixas é uma chamada só; ano novo grava a anual de novo', () => {
  assert.deepEqual(planejarLote([{ chave: 'obs', escopo: 'cadastro' }], '2026-01', '2026-12'), [{ competencia: '2026-01', colunas: ['obs'] }]);
  const plano = planejarLote([{ chave: 'ecf', escopo: 'anual' }], '2025-12', '2026-01');
  assert.deepEqual(plano.map((p) => p.competencia), ['2025-12', '2026-01']);
});

test('agruparErros junta o mesmo erro em vários meses', () => {
  const g = agruparErros([
    { competencia: '2026-03', coluna: 'DRE', erro: 'O mês 03/2026 está travado: peça…' },
    { competencia: '2026-04', coluna: 'DRE', erro: 'O mês 04/2026 está travado: peça…' },
    { competencia: '2026-04', coluna: 'DOC', erro: 'Coluna só para leitura.' },
  ]);
  assert.equal(g.length, 2);
  assert.deepEqual(g[0].meses, ['2026-03', '2026-04']);
});
