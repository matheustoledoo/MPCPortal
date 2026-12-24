import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dataPorExtenso, numeroPorExtenso, reaisPorExtenso } from './extenso';
import { htmlContrato } from './impressao';
import { preencherTexto } from './textos';

test('números por extenso', () => {
  const casos: [number, string][] = [
    [0, 'zero'], [7, 'sete'], [15, 'quinze'], [21, 'vinte e um'], [100, 'cem'], [101, 'cento e um'], [342, 'trezentos e quarenta e dois'],
    [1000, 'mil'], [1001, 'mil e um'], [1300, 'mil e trezentos'], [1234, 'mil duzentos e trinta e quatro'], [2407, 'dois mil quatrocentos e sete'],
    [17000, 'dezessete mil'], [100000, 'cem mil'], [1_000_000, 'um milhão'], [2_000_050, 'dois milhões e cinquenta'], [1_500_000, 'um milhão e quinhentos mil'],
  ];
  for (const [n, texto] of casos) assert.equal(numeroPorExtenso(n), texto, String(n));
});

test('reais por extenso', () => {
  const casos: [number, string][] = [
    [1, 'um real'], [700, 'setecentos reais'], [0.01, 'um centavo'], [0.5, 'cinquenta centavos'], [1.1, 'um real e dez centavos'],
    [846.05, 'oitocentos e quarenta e seis reais e cinco centavos'], [1_000_000, 'um milhão de reais'], [1_000_100, 'um milhão e cem reais'], [0, 'zero real'],
    // soma em ponto flutuante não vira centavo a mais
    [0.1 + 0.2, 'trinta centavos'],
  ];
  for (const [v, texto] of casos) assert.equal(reaisPorExtenso(v), texto, String(v));
});

test('data por extenso', () => {
  assert.equal(dataPorExtenso('2026-12-23'), '23 de dezembro de 2026');
  assert.equal(dataPorExtenso('2027-03-01'), '1º de março de 2027');
});

test('contrato mostra o que falta em vez de deixar buraco', () => {
  const { texto, faltando } = preencherTexto('CONTRATANTE: {{empresa}}, CNPJ {{cnpj}}. Valor: {{valor_mensal}}. {{inventada}}', { empresa: 'Fulano & Cia', cnpj: '', valor_mensal: 'R$ 100,00' });
  assert.deepEqual(faltando, ['cnpj', 'inventada']);
  const html = htmlContrato({ titulo: 'Contrato', codigo: '0001/2026', texto });
  assert.match(html, /CONTRATANTE: Fulano &amp; Cia, CNPJ <mark class="falta">\[preencher: CNPJ do cliente\]<\/mark>/);
  assert.match(html, /<mark class="falta">\[preencher: inventada\]<\/mark>/);
  assert.match(html, /Faltam dados neste contrato/);
  assert.doesNotMatch(html, /\{\{/);
  assert.doesNotMatch(htmlContrato({ titulo: 'Contrato', codigo: '0001/2026', texto: 'Tudo certo.' }), /Faltam dados/);
});
