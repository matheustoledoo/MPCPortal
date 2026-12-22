import assert from 'node:assert/strict';
import { test } from 'node:test';

import { abrangencia, citacao, combinaBusca, dataCurta, linkSeguro, nomeDoPrint, normalizar, separarAssuntos, trechosComTermo } from './legislacao';

test('citação da norma', () => {
  assert.equal(citacao({ tipo: 'lei_complementar', numero: '123/2006', data_publicacao: '2006-12-14' }), 'Lei Complementar nº 123/2006');
  assert.equal(citacao({ tipo: 'lei', numero: '8.981', data_publicacao: '1995-01-20' }), 'Lei nº 8.981/1995');
  assert.equal(citacao({ tipo: 'instrucao_normativa', numero: 'RFB nº 2.110, de 2022', data_publicacao: null }), 'Instrução Normativa RFB nº 2.110, de 2022');
  assert.equal(citacao({ tipo: 'decreto', numero: 'nº 9.580/2018', data_publicacao: null }), 'Decreto nº 9.580/2018');
  assert.equal(citacao({ tipo: 'convenio', numero: 'ICMS 142/2018', data_publicacao: null }), 'Convênio ICMS 142/2018');
  assert.equal(citacao({ tipo: 'manual', numero: null, data_publicacao: null }), 'Manual');
  assert.equal(citacao({ tipo: 'orientacao_interna', numero: '3', data_publicacao: null }), 'Orientação interna 3');
});

test('abrangência', () => {
  assert.equal(abrangencia({ esfera: 'federal', uf: null, municipio: null }), 'Federal');
  assert.equal(abrangencia({ esfera: 'estadual', uf: 'SP', municipio: null }), 'Estadual · SP');
  assert.equal(abrangencia({ esfera: 'municipal', uf: 'SP', municipio: 'Campinas' }), 'Municipal · Campinas/SP');
  assert.equal(abrangencia({ esfera: 'municipal', uf: null, municipio: null }), 'Municipal');
  assert.equal(abrangencia({ esfera: 'interna', uf: null, municipio: null }), 'Interna (escritório)');
});

test('busca sem acento e em qualquer ordem', () => {
  const n = { texto_busca: normalizar('Lei Complementar 123 Simples Nacional tributação ME e EPP') };
  assert.ok(combinaBusca(n, 'TRIBUTAÇÃO simples'));
  assert.ok(combinaBusca(n, 'nacional   123'));
  assert.ok(!combinaBusca(n, 'icms simples'));
  assert.ok(combinaBusca(n, ''));
});

test('trechos com o termo', () => {
  const texto = 'Art. 1º Esta Lei estabelece normas. '.repeat(3) + 'Art. 18. O valor devido mensalmente pela ME será determinado mediante aplicação das alíquotas.';
  const t = trechosComTermo(texto, 'alíquotas', 3, 20);
  assert.equal(t.length, 1);
  assert.ok(t[0].includes('alíquotas'));
  assert.ok(t[0].startsWith('…'));
  assert.deepEqual(trechosComTermo(texto, 'x'), []);
  assert.equal(trechosComTermo('lei lei lei lei lei', 'lei', 2, 0).length, 2);
});

test('link, data, assuntos e nome do print', () => {
  assert.equal(linkSeguro('javascript:alert(1)'), null);
  assert.equal(linkSeguro('ftp://x.gov.br'), null);
  assert.equal(linkSeguro(' https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm '), 'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm');
  assert.equal(dataCurta('2006-12-14'), '14/12/2006');
  assert.equal(dataCurta(null), '');
  assert.deepEqual(separarAssuntos('Simples, ICMS; simples\n pis '), ['simples', 'icms', 'pis']);
  assert.equal(nomeDoPrint(new Date(2026, 11, 22, 9, 5, 7)), 'print-2026-12-22-090507.png');
  assert.equal(nomeDoPrint(new Date(2026, 0, 2, 13, 0, 0), 'image/jpeg'), 'print-2026-01-02-130000.jpg');
});
