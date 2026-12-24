import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calcularDiagnostico, copiarEstrutura, lerPlanilhaDiagnostico, planoSugerido, prioridades, problemasDoModelo, rascunhoParecer, sugerirModelo } from './diagnostico';
import { atividadeQueCasa, buscarSubclasses, formatarCnae, prepararSubclasses, rotuloAnexos, textoCnaes, usoNosPacotes } from './cnae';
import type { EstruturaDiagnostico } from '@/types/comercial';

const E: EstruturaDiagnostico = {
  escala: [0, 1, 2, 3].map((nota) => ({ nota, texto: `Nota ${nota}` })),
  niveis: [{ nome: 'Inicial', caracteristica: 'Sem processo', ate: 20 }, { nome: 'Básico', caracteristica: 'Começando', ate: 60 }, { nome: 'Avançado', caracteristica: 'Tudo certo', ate: 100 }],
  situacoes: { critico_ate: 40, atencao_ate: 70 },
  dimensoes: [
    { id: 'a', nome: 'Área A', perguntas: [{ id: 'a1', texto: 'Primeira pergunta?', acao: 'Fazer o primeiro' }, { id: 'a2', texto: 'Segunda pergunta?' }] },
    { id: 'b', nome: 'Área B comprida', curto: 'B', perguntas: [{ id: 'b1', texto: 'Terceira pergunta?', acao: 'Fazer o terceiro' }, { id: 'b2', texto: 'Quarta pergunta?', acao: 'Fazer o quarto' }] },
  ],
  reflexoes: ['O que fazer?'],
};

test('pontos, percentual, nível e situação', () => {
  const r = calcularDiagnostico(E, { a1: 1, a2: 1, b1: 3, b2: 3 });
  assert.deepEqual([r.pontos, r.maximo, r.percentual, r.respondidas], [8, 12, 66.67, 4]);
  assert.equal(r.nivel, 'Avançado');
  assert.deepEqual(r.dimensoes.map((d) => [d.nome, d.percentual, d.situacao]), [['Área A', 33.33, 'critico'], ['B', 100, 'adequado']]);
  const vazio = calcularDiagnostico(E, {});
  assert.equal(vazio.nivel, null);
  assert.equal(vazio.dimensoes[0].situacao, 'sem_resposta');
  // Nota fora da escala é limitada, como no banco.
  assert.equal(calcularDiagnostico(E, { a1: 9 }).pontos, 3);
});

test('prioridades, plano e parecer', () => {
  const resp = { a1: 1, a2: 0, b1: 0, b2: 3 };
  assert.deepEqual(prioridades(E, resp).map((x) => x.pergunta.id), ['a2', 'b1', 'a1']);
  const plano = planoSugerido(E, resp, []);
  assert.deepEqual(plano.map((p) => p.acao), ['Fazer o terceiro', 'Fazer o primeiro']);
  assert.deepEqual(planoSugerido(E, resp, plano), []);
  const texto = rascunhoParecer('Exemplo', calcularDiagnostico(E, { a1: 1, a2: 1, b1: 3 }));
  assert.match(texto, /5 de 12 pontos/);
  assert.match(texto, /3 de 4 perguntas/);
  assert.match(texto, /prioridade são Área A/);
});

test('modelo: problemas e cópia', () => {
  assert.deepEqual(problemasDoModelo(E), []);
  assert.ok(problemasDoModelo({ ...E, niveis: E.niveis.slice(0, 2) }).some((x) => /100%/.test(x)));
  const c = copiarEstrutura(E);
  assert.notEqual(c.dimensoes[0].perguntas[0].id, 'a1');
  assert.equal(E.dimensoes[0].perguntas[0].id, 'a1');
});

test('importa a planilha pela pergunta, não pela posição', () => {
  const r = lerPlanilhaDiagnostico([
    ['', '', '', '', '', 'CLÍNICA:', 'Clínica Teste'], ['', '', '', '', '', 'DATA', '05/11/2026'], ['DIMENSÃO 1'],
    ['1.2', 'Segunda pergunta', '', 2], ['1.1', 'Primeira  pergunta?', '', '3'], ['2.1', 'Terceira pergunta?', '', null], ['9', 'Outra coisa?', '', 1],
  ], E);
  assert.ok(!('erro' in r));
  assert.deepEqual(r.respostas, { a2: 2, a1: 3 });
  assert.equal(r.cliente, 'Clínica Teste');
  assert.equal(r.data, '2026-11-05');
  assert.deepEqual(r.naoReconhecidas, ['Outra coisa?']);
  assert.ok('erro' in lerPlanilhaDiagnostico([['x', 'Nada a ver?', '', 1]], E));
});

test('CNAE: busca por código, por palavra do dia a dia e por atividade', () => {
  const lista = prepararSubclasses([
    ['8630503', 'Atividade médica ambulatorial restrita a consultas', 'consultório médico; serviços de'],
    ['8630504', 'Atividade odontológica', 'dentista; serviços de|clínica odontológica'],
    ['9602501', 'Cabeleireiros, manicure e pedicure', 'barbearia'],
    ['4711302', 'Comércio varejista de mercadorias em geral - supermercados', 'supermercado'],
  ]);
  assert.deepEqual(buscarSubclasses(lista, '8630-5').map((s) => s.codigo), ['8630503', '8630504']);
  assert.equal(buscarSubclasses(lista, 'dentista')[0].codigo, '8630504');
  assert.equal(buscarSubclasses(lista, 'barbeiro')[0].codigo, '9602501');
  assert.equal(buscarSubclasses(lista, 'consultório')[0].codigo, '8630503');
  assert.deepEqual(buscarSubclasses(lista, 'foguete'), []);
  assert.equal(atividadeQueCasa(lista[2], 'barbearia'), 'barbearia');
  assert.equal(formatarCnae('8630503'), '8630-5/03');
});

test('CNAE: anexo já usado e texto para copiar', () => {
  const uso = usoNosPacotes([
    { ativo: true, itens: [{ codigo: '8630-5/03', descricao: 'x', anexos: ['V'] }] },
    { ativo: true, itens: [{ codigo: '8630503', descricao: 'x', anexos: ['III', 'V'], dispensa: true }] },
    { ativo: false, itens: [{ codigo: '8630503', descricao: 'x', anexos: ['I'] }] },
  ]);
  const u = uso.get('8630503')!;
  assert.deepEqual([u.anexos, u.pacotes, u.varia, u.dispensa], [['III', 'V'], 2, true, true]);
  assert.equal(rotuloAnexos(['III', 'V']), 'Anexo III ou V (Fator R)');
  assert.equal(rotuloAnexos(['I']), 'Anexo I');
  assert.equal(textoCnaes([{ codigo: '8630503', descricao: 'Consultas' }, { codigo: '8630504', descricao: 'Dentista' }]), '8630-5/03 — Consultas (principal)\n8630-5/04 — Dentista');
});

test('questionário sugerido segue o segmento do cliente', () => {
  const clinica = { nome: 'Clínica de estética', segmento: 'Clínica de Estética – Dermatologia' };
  const comercio = { nome: 'Lojas', segmento: 'Comércio varejista' };
  const geral = { nome: 'Empresas em geral', segmento: null };
  const todos = [clinica, comercio, geral];
  assert.equal(sugerirModelo(todos, 'Saúde'), clinica);
  assert.equal(sugerirModelo(todos, 'ESTETICA'), clinica);
  assert.equal(sugerirModelo(todos, 'Médico'), clinica);
  assert.equal(sugerirModelo(todos, 'Comércio'), comercio);
  assert.equal(sugerirModelo(todos, 'Tecnologia'), geral);
  assert.equal(sugerirModelo(todos, null), geral);
  assert.equal(sugerirModelo([clinica], 'Transporte'), clinica);
  assert.equal(sugerirModelo([], 'Saúde'), undefined);
});
