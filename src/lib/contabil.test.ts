/**
 * Contábil: prazos das declarações de encerramento (aba Baixadas) e leitura
 * dos valores digitados. Regras transcritas da aba PRAZOS DE ENTREGA.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calcularPrazo, lerEntrada, somar, textoDoValor } from './contabil';

test('DEFIS / DASN-SIMEI', () => {
  assert.equal(calcularPrazo('defis', '2026-03-15', 'SN')?.texto, '30/06/2026');
  assert.equal(calcularPrazo('defis', '2026-08-10', 'SN')?.texto, '30/09/2026');
  assert.match(calcularPrazo('defis', '2026-02-01', 'MEI')?.regra ?? '', /DASN-SIMEI/);
  assert.equal(calcularPrazo('defis', '2026-03-15', 'LP'), null);
});

test('ECD: janeiro a maio → último dia útil de junho; depois, do mês seguinte', () => {
  assert.equal(calcularPrazo('ecd', '2026-03-10', 'LP')?.texto, '30/06/2026');
  assert.equal(calcularPrazo('ecd', '2026-08-10', 'LR')?.texto, '30/09/2026');
  // 31/01/2027 é domingo.
  assert.equal(calcularPrazo('ecd', '2026-12-05', 'LP')?.texto, '29/01/2027');
  assert.equal(calcularPrazo('ecd', '2026-03-10', 'SN'), null);
});

test('ECF: janeiro a abril → último dia útil de julho; depois, do 3º mês seguinte', () => {
  assert.equal(calcularPrazo('ecf', '2026-02-20', 'LP')?.texto, '31/07/2026');
  assert.equal(calcularPrazo('ecf', '2026-10-05', 'LP')?.texto, '29/01/2027');
});

test('valores digitados', () => {
  assert.equal(lerEntrada({ tipo: 'moeda' }, 'R$ 1.234,56'), 1234.56);
  assert.equal(lerEntrada({ tipo: 'moeda' }, 'PREJUIZO'), 'PREJUIZO');
  assert.equal(lerEntrada({ tipo: 'data' }, '05/03/2026'), '2026-03-05');
  assert.equal(somar({ a: 10, b: 'x', c: 5.5 }, ['a', 'b', 'c']), 15.5);
  assert.equal(somar({}, ['a']), null);
  assert.equal(textoDoValor({ tipo: 'mes', campo_empresa: null }, '2026-03'), 'mar/26');
  assert.equal(textoDoValor({ tipo: 'texto', campo_empresa: 'cnpj' }, '12345678000190'), '12.345.678/0001-90');
});
