/**
 * Fórmulas nas células da planilha do Contábil (referências por nome da
 * coluna na mesma linha, recálculo em cadeia, erros sem lançar).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ColunaContabil, LinhaContabil } from './contabil';
import { calcularFormula, ehFormula, recalcularDependentes } from './contabil-formulas';

const col = (chave: string, rotulo: string, tipo = 'moeda', grupo: string | null = null) => ({ id: chave, aba_id: 'a', chave, rotulo, grupo, tipo, ordem: 1, fixa: false, opcoes: [] }) as unknown as ColunaContabil;
const colunas = [col('faturamento', 'Faturamento'), col('distribuicao', 'Distribuição'), col('total', 'Total'), col('dobro', 'Dobro'), col('fechamento', 'Fechamento', 'status')];
const linha = (dados: Record<string, unknown>, formulas: Record<string, string> = {}) => ({ id: '1', empresa_id: 'e', linha_id: null, dados, notas: {}, formulas }) as unknown as LinhaContabil;

test('ehFormula', () => {
  assert.equal(ehFormula('=1+1'), true);
  assert.equal(ehFormula(' =[A]'), true);
  assert.equal(ehFormula('='), false);
  assert.equal(ehFormula('texto'), false);
  assert.equal(ehFormula(10), false);
});

test('soma pelo nome da coluna, com ou sem acento', () => {
  const l = linha({ faturamento: 1000, distribuicao: 250.5 });
  assert.deepEqual(calcularFormula('=[Faturamento]+[Distribuição]', l, colunas).valor, 1250.5);
  assert.deepEqual(calcularFormula('=SOMA([faturamento];[distribuicao])', l, colunas).valor, 1250.5);
});

test('condição com texto', () => {
  const l = linha({ fechamento: 'ENCERRADO' });
  assert.equal(calcularFormula('=SE([Fechamento]="ENCERRADO";"OK";"PENDENTE")', l, colunas).valor, 'OK');
});

test('erros voltam no resultado, sem lançar', () => {
  const l = linha({});
  assert.match(calcularFormula('=[Não existe]', l, colunas).erro ?? '', /#REF!/);
  assert.match(calcularFormula('=[Total]+1', l, colunas, 'total').erro ?? '', /#CICLO!/);
});

test('recalcula em cadeia só o que depende da célula alterada', () => {
  const l = linha({ faturamento: 200, distribuicao: 50, total: 0, dobro: 0 }, { total: '=[Faturamento]+[Distribuição]', dobro: '=[Total]*2' });
  const r = recalcularDependentes(l, colunas, 'faturamento');
  assert.deepEqual(Object.fromEntries(r.map((x) => [x.chave, x.v])), { total: 250, dobro: 500 });
  assert.deepEqual(recalcularDependentes(l, colunas, 'fechamento'), []);
});
