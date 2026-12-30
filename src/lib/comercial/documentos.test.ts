/** Consulta de CNPJ, formulário da proposta e plano de implantação (dados sintéticos). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lerRespostaCnpj } from './cnpj';
import { formularioDaProposta, formularioDuplicado, formularioNovo, linhaDoFormulario, problemasDoFormulario } from './formulario';
import { empresaDaProposta, fichaDaIntegracao, pedeIntegracao, processosSugeridos, tarefasSugeridas } from './implantacao';
import type { TabelaComercial } from './propostas';
import type { ItemProposta, Proposta, TextoComercial } from '../../types/comercial';

const cliente = { origem: 'novo' as const, lead_id: null, empresa_id: null, nome: 'Empresa Teste', cnpj: null, contato: null, telefone: null, whatsapp: null, email: null, cidade: null, uf: null, segmento: null, tributacao: null, responsavel_id: null };
const tabela: TabelaComercial = { servicos: [], precos: [], kits: [] };
const base = { tabela, textos: [] as TextoComercial[], orgaos: [], meuId: 'eu', hoje: '2027-01-29', cliente };
const item = (p: Partial<ItemProposta>): ItemProposta => ({ id: 'x', servico_id: null, chave: null, descricao: 'Item', detalhe: '', obs: '', grupo: 'pontual', natureza: 'honorario', quantidade: 1, unidade: null, referencia: 0, praticado: null, valor: 0, ...p } as ItemProposta);

test('CNPJ: regime, CNAEs e contato saem da resposta da Receita', () => {
  const d = lerRespostaCnpj('11222333000181', {
    razao_social: ' EMPRESA TESTE LTDA ', nome_fantasia: '', descricao_situacao_cadastral: 'ATIVA', municipio: 'SAO PAULO', uf: 'sp', ddd_telefone_1: '11 33334444', email: 'CONTATO@TESTE.COM', capital_social: '5000',
    opcao_pelo_simples: true, opcao_pelo_mei: false, cnae_fiscal: 8630503, cnae_fiscal_descricao: 'Principal', cnaes_secundarios: [{ codigo: 8630503, descricao: 'repetido' }, { codigo: 111301, descricao: 'Com zero à esquerda' }, { codigo: 0, descricao: 'vazio' }],
  });
  assert.equal(d.razao_social, 'EMPRESA TESTE LTDA');
  assert.deepEqual([d.regime, d.ativa, d.uf, d.telefone, d.email, d.capital, d.nome_fantasia], ['simples', true, 'SP', '1133334444', 'contato@teste.com', 5000, null]);
  assert.deepEqual(d.cnaes.map((c) => [c.codigo, Boolean(c.principal)]), [['8630503', true], ['0111301', false]]);
});

test('CNPJ: MEI vale mais que Simples e o regime de fora vem do último ano informado', () => {
  assert.equal(lerRespostaCnpj('1', { opcao_pelo_simples: true, opcao_pelo_mei: true }).regime, 'mei');
  const fora = lerRespostaCnpj('1', { opcao_pelo_simples: false, regime_tributario: [{ ano: 2023, forma_de_tributacao: 'LUCRO REAL' }, { ano: 2024, forma_de_tributacao: 'LUCRO PRESUMIDO' }] });
  assert.deepEqual([fora.regime, fora.regime_fonte], ['presumido', 'Lucro Presumido na escrituração de 2024']);
  // Sem informação, nada é suposto; empresa baixada aparece como não ativa.
  const vazio = lerRespostaCnpj('1', { descricao_situacao_cadastral: 'BAIXADA' });
  assert.deepEqual([vazio.regime, vazio.ativa, vazio.cnaes.length], [null, false, 0]);
});

test('formulário novo: motivo e regime seguem a origem do cliente', () => {
  const novo = formularioNovo(base);
  assert.deepEqual([novo.motivo, novo.regime, novo.responsavel_id, novo.validade], ['abertura', 'simples', 'eu', '2027-02-13']);
  const carteira = formularioNovo({ ...base, cliente: { ...cliente, origem: 'empresa', empresa_id: 'e1', tributacao: 'LUCRO REAL', responsavel_id: 'ana' } });
  assert.deepEqual([carteira.motivo, carteira.regime, carteira.responsavel_id], ['avulso', 'real', 'ana']);
});

test('formulário: problemas por campo e linha do banco sem espaços nem máscara', () => {
  const f = formularioNovo(base);
  assert.deepEqual(problemasDoFormulario(f), {});
  const ruim = { ...f, cliente: { ...cliente, nome: ' ', email: 'sem-arroba', cnpj: '123' }, itens: [item({ descricao: '  ' })], observacoes: 'x'.repeat(8001) };
  assert.deepEqual(Object.keys(problemasDoFormulario(ruim)).sort(), ['cnpj', 'email', 'itens', 'nome', 'textos']);
  const l = linhaDoFormulario({ ...f, cliente: { ...cliente, nome: ' Nome ', cnpj: '11.222.333/0001-81', email: ' A@B.com ', whatsapp: '(11) 91234-5678', uf: 'sp' }, funcionarios: 2.9 }, []);
  assert.deepEqual([l.cliente_nome, l.cliente_cnpj, l.email, l.whatsapp, l.uf, l.funcionarios, l.contato], ['Nome', '11222333000181', 'a@b.com', '11912345678', 'SP', 2, null]);
});

const proposta = {
  id: 'p', codigo: '0001/2027', status: 'aceita', motivo: 'abertura', regime: 'simples', cliente_nome: 'Clínica Teste', cliente_cnpj: null, contato: 'Fulano', telefone: null, whatsapp: '11912345678', email: null, cidade: 'Santos', uf: 'SP', segmento: 'Saúde',
  itens: [
    item({ id: '1', descricao: 'Abertura', processo_tipo: 'Abertura', processo_orgao: 'Junta' }),
    item({ id: '2', descricao: 'Abertura de novo', processo_tipo: 'Abertura', processo_orgao: 'Junta' }),
    item({ id: '3', descricao: 'Vigilância', processo_tipo: 'Vigilância', processo_orgao: 'Vigilância Sanitária' }),
    item({ id: '4', descricao: 'Opcional', processo_tipo: 'Alvará', processo_orgao: 'Prefeitura', opcional: true }),
    item({ id: '5', descricao: 'Honorário', grupo: 'mensal' }),
  ],
  cnaes: [{ codigo: '1', descricao: 'Segundo' }, { codigo: '2', descricao: 'Principal', principal: true }], implantacao: {}, responsavel_id: 'ana', nota_interna: 'segredo', mostrar: {}, validade: '2027-01-10', com_local: true, funcionarios: 0,
} as unknown as Proposta;

test('implantação: um processo por tipo e órgão, sem opcionais nem o que já foi feito', () => {
  assert.deepEqual(processosSugeridos(proposta).map((p) => [p.tipo_servico, p.orgao, p.incluir]), [['Abertura', 'Junta', true], ['Vigilância', 'Vigilância Sanitária', true]]);
  const feito = { ...proposta, implantacao: { processos: [{ id: 'z', titulo: 'Abertura · Junta' }] } } as unknown as Proposta;
  assert.deepEqual(processosSugeridos(feito).map((p) => p.incluir), [false, true]);
});

test('implantação: tarefas caem em dia útil e saem no nome do responsável', () => {
  // 29/01/2027 é sexta: três dias depois é segunda, 1º/02.
  const t = tarefasSugeridas(proposta, '2027-01-29');
  assert.equal(t.length, 3);
  assert.deepEqual([t[0].vencimento, t[0].responsavel_id, t.every((x) => x.incluir)], ['2027-02-01', 'ana', true]);
  const refeito = tarefasSugeridas({ ...proposta, implantacao: { tarefas: [{ id: 'k', titulo: t[0].titulo }] } } as unknown as Proposta, '2027-01-29');
  assert.deepEqual(refeito.map((x) => x.incluir), [false, true, true]);
});

test('implantação: ficha da integração e cadastro da empresa levam o que a proposta sabe', () => {
  const f = fichaDaIntegracao(proposta, { nome: 'CLÍNICA TESTE LTDA', cnpj: '11222333000181', dataReuniao: '2027-02-03', modalidade: '', contadorAnterior: 'Outro' });
  assert.deepEqual([f.empresa, f.cnpj, f.atividade, f.responsavel, f.telefone], ['CLÍNICA TESTE LTDA', '11.222.333/0001-81', 'Principal', 'Fulano', '11912345678']);
  // Abertura não tem contador anterior; campo vazio não vai para a ficha.
  assert.ok(!('contadorAnterior' in f) && !('modalidade' in f) && !('email' in f));
  const e = empresaDaProposta(proposta);
  assert.deepEqual([e.razao_social, e.tributacao, e.cidade, e.socio, e.seguimento], ['CLÍNICA TESTE', 'SIMPLES', 'Santos', 'Fulano', 'Saúde']);
  assert.deepEqual([pedeIntegracao('abertura'), pedeIntegracao('transferencia'), pedeIntegracao('reajuste'), pedeIntegracao('avulso')], [true, true, false, false]);
});

test('duplicar: validade nova e nota interna não vai junto', () => {
  const d = formularioDuplicado(proposta, '2027-01-29', 'eu');
  assert.deepEqual([d.validade, d.nota_interna, d.cliente.nome, d.responsavel_id], ['2027-02-13', '', 'Clínica Teste', 'ana']);
  assert.equal(formularioDaProposta(proposta).nota_interna, 'segredo');
});
