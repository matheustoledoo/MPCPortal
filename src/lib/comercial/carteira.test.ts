import assert from 'node:assert/strict';
import { test } from 'node:test';

import { analisarCarteira, honorarioReajustado, mediana, mensalDaTabela, resumirReajuste, type RegraReajuste } from './carteira';
import type { TabelaComercial } from './propostas';
import type { ClienteCarteira, PrecoComercial, ServicoComercial } from '../../types/comercial';

// Preços e clientes sintéticos: os reais ficam só no banco.
const servico = (chave: string, p: Partial<ServicoComercial> = {}): ServicoComercial => ({
  id: chave, chave, nome: chave, grupo: 'mensal', natureza: 'honorario', escopo: '', observacao: '', motivos: ['abertura', 'transferencia'], motivos_opcional: [], exige_local: false, processo_tipo: null, processo_orgao: null, ordem: 1, ativo: true, updated_at: '', ...p,
});
const preco = (servico_id: string, regime: PrecoComercial['regime'], praticado: number): PrecoComercial => ({ id: `${servico_id}-${regime}`, servico_id, regime, valor: praticado * 2, praticado, quantidade: 1, cobranca: 'fixo', franquia: 0, ativo: true, updated_at: '' });
const tabela: TabelaComercial = {
  servicos: [servico('fiscal'), servico('contabil'), servico('abrir', { grupo: 'pontual', motivos: ['abertura'] })],
  precos: [preco('fiscal', 'simples', 60), preco('contabil', 'simples', 40), preco('fiscal', 'presumido', 200), preco('abrir', 'simples', 999)], kits: [],
};
const limites = { simples: 4000, sublimite: 3000, mei: 100 };
const cliente = (p: Partial<ClienteCarteira>): ClienteCarteira => ({
  id: 'c', codigo: null, razao_social: 'X', cnpj: null, cidade: null, socio: null, tipo: null, tributacao: 'SIMPLES', desde: null, honorario: 50, competencia: null, competencia_label: null, faturamento: null, faturamento_meses: 0, faturamento_ultimo: null, proposta_id: null, proposta_codigo: null, proposta_status: null, ...p,
});
const uma = (p: Partial<ClienteCarteira>) => analisarCarteira([cliente(p)], tabela, limites)[0];

test('tabela do regime soma só os serviços mensais de quem já é cliente', () => {
  assert.equal(mensalDaTabela(tabela, 'simples'), 100);
  assert.equal(mensalDaTabela(tabela, 'presumido'), 200);
  assert.equal(mensalDaTabela(tabela, 'mei'), null);
});

test('compara honorário com a tabela e diz quando o regime precisa ser confirmado', () => {
  const s = uma({});
  assert.deepEqual([s.tabela, s.diferenca, s.proporcao, s.regimeAConfirmar], [100, 50, 50, false]);
  const n = uma({ tributacao: 'NÃO OPTANTE' });
  assert.deepEqual([n.regime, n.tabela, n.regimeAConfirmar], ['presumido', 200, true]);
  const d = uma({ tributacao: 'DOMESTICA' });
  assert.deepEqual([d.regime, d.tabela, d.diferenca], [null, null, null]);
  assert.equal(uma({ honorario: 0 }).honorario, null);
  assert.equal(uma({ honorario: 130 }).diferenca, -30);
});

test('projeta o ano só com meses suficientes e calcula o peso do honorário', () => {
  const p = uma({ faturamento: 500, faturamento_meses: 10 });
  assert.deepEqual([p.faturamentoAnual, p.projetado, p.peso], [600, true, 100]);
  assert.equal(uma({ faturamento: 500, faturamento_meses: 2 }).faturamentoAnual, null);
  assert.deepEqual([uma({ faturamento: 1200, faturamento_meses: 12 }).faturamentoAnual, uma({ faturamento: 1200, faturamento_meses: 12 }).projetado], [1200, false]);
});

test('avisa quem chega no limite do regime', () => {
  const a = (tributacao: string, faturamento: number) => uma({ tributacao, faturamento, faturamento_meses: 12 }).alerta;
  assert.equal(a('SIMPLES', 4001), 'simples_acima');
  assert.equal(a('SIMPLES', 3200), 'simples_perto');
  assert.equal(a('SIMPLES', 3100), 'sublimite');
  assert.equal(a('SIMPLES', 2900), 'sublimite_perto');
  assert.equal(a('SIMPLES', 2399), null);
  assert.equal(a('MEI', 101), 'mei_acima');
  assert.equal(a('MEI', 80), 'mei_perto');
  assert.equal(a('LUCRO PRESUMIDO', 999999), null);
});

test('reajuste por percentual e até a tabela, com teto e arredondamento', () => {
  const r = (p: Partial<RegraReajuste>): RegraReajuste => ({ modo: 'percentual', percentual: 10, alvo: 100, teto: 0, passo: 1, ...p });
  const l = { honorario: 50, tabela: 100 };
  assert.equal(honorarioReajustado(l, r({})), 55);
  assert.equal(honorarioReajustado(l, r({ percentual: 0 })), null);
  assert.equal(honorarioReajustado(l, r({ percentual: 5, passo: 10 })), 60, 'o aumento não some no arredondamento');
  assert.equal(honorarioReajustado(l, r({ modo: 'tabela' })), 100);
  assert.equal(honorarioReajustado(l, r({ modo: 'tabela', teto: 20 })), 60);
  assert.equal(honorarioReajustado(l, r({ modo: 'tabela', alvo: 40 })), null, 'não reduz');
  assert.equal(honorarioReajustado({ honorario: 50, tabela: null }, r({ modo: 'tabela' })), null);
  assert.equal(honorarioReajustado({ honorario: null, tabela: 100 }, r({})), null);
});

test('soma o ganho e guarda o valor novo de cada um', () => {
  const s = resumirReajuste([{ id: 'a', honorario: 50, tabela: 100 }, { id: 'b', honorario: 120, tabela: 100 }, { id: 'c', honorario: null, tabela: 100 }], { modo: 'tabela', percentual: 0, alvo: 100, teto: 0, passo: 1 });
  assert.deepEqual([s.antes, s.depois, s.ganho, [...s.novos]], [170, 220, 50, [['a', 100]]]);
  assert.equal(mediana([3, 1, 2, 10]), 2.5);
  assert.equal(mediana([]), null);
});
