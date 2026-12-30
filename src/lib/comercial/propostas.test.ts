import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  avisosDaProposta, calcularPreco, comQuantidade, comValor, fecharEm, itemLivre, itensAlterados, montarItens, reaplicarTabela, resumoValores, somarItens,
  type ContextoProposta, type TabelaComercial,
} from './propostas';
import { linkEmail, linkMensagem, preencherTexto, semVariaveisVazias, separarAssunto, valoresDaProposta } from './textos';
import { dataCurta, dataHora, diasEntre, foraDoSimples, lerNumero, quando, regimeDaTributacao, regimeDePartida, somarDias } from './comum';
import type { KitComercial, PrecoComercial, ServicoComercial } from '@/types/comercial';

/* Preços fictícios: os reais ficam só no banco. */
const servico = (p: Partial<ServicoComercial> & Pick<ServicoComercial, 'chave' | 'nome' | 'ordem'>): ServicoComercial => ({
  id: p.chave, grupo: 'mensal', natureza: 'honorario', escopo: `Escopo de ${p.nome}`, observacao: '', motivos: ['abertura', 'transferencia'], motivos_opcional: [],
  exige_local: false, processo_tipo: null, processo_orgao: null, ativo: true, updated_at: '', ...p,
});
const preco = (servico_id: string, regime: PrecoComercial['regime'], valor: number, praticado: number, p: Partial<PrecoComercial> = {}): PrecoComercial => ({
  id: `${servico_id}-${regime}`, servico_id, regime, valor, praticado, quantidade: 1, cobranca: 'fixo', franquia: 0, ativo: true, updated_at: '', ...p,
});
const KIT: KitComercial = {
  id: 'k1', chave: 'exemplo', nome: 'Exemplo', conselho_sigla: 'CRX', conselho_nome: 'Conselho', taxa_conselho: 70, capital_ate: 5000, conselho_obs: '',
  servicos: ['registro', 'certificado', 'conselho', 'alvara', 'vigilancia'], conferir: 'confirme a taxa.', ano_referencia: 2025, cnae_pacote_id: null, ordem: 1, ativo: true,
};
const TAB: TabelaComercial = {
  servicos: [
    servico({ chave: 'departamento_pessoal', nome: 'Pessoal', ordem: 1 }),
    servico({ chave: 'fiscal', nome: 'Fiscal', ordem: 2 }),
    servico({ chave: 'contabil', nome: 'Contábil', ordem: 3 }),
    servico({ chave: 'registro', nome: 'Registro', ordem: 4, grupo: 'pontual', motivos: ['abertura', 'alteracao', 'encerramento'], processo_tipo: 'Abertura', processo_orgao: 'Junta' }),
    servico({ chave: 'certificado', nome: 'Certificado', ordem: 5, grupo: 'pontual', motivos: ['abertura'], motivos_opcional: ['transferencia'] }),
    servico({ chave: 'pedido', nome: 'Pedido eletrônico', ordem: 6, grupo: 'pontual', motivos: ['abertura'] }),
    servico({ chave: 'conselho', nome: 'Conselho', ordem: 7, grupo: 'pontual', natureza: 'repasse', motivos: [], motivos_opcional: ['avulso'], processo_tipo: 'Registro órgão de classe', processo_orgao: 'Órgão de classe' }),
    servico({ chave: 'alvara', nome: 'Alvará', ordem: 8, grupo: 'pontual', natureza: 'repasse', motivos: [], motivos_opcional: ['abertura'], processo_tipo: 'Alvará', processo_orgao: 'Prefeitura' }),
    servico({ chave: 'vigilancia', nome: 'Vigilância', ordem: 9, grupo: 'pontual', natureza: 'repasse', motivos: [], motivos_opcional: ['abertura'], exige_local: true }),
  ],
  precos: [
    preco('departamento_pessoal', 'simples', 10, 0, { cobranca: 'por_funcionario', franquia: 5, quantidade: 3 }),
    preco('fiscal', 'simples', 100, 60), preco('contabil', 'simples', 100, 60),
    preco('registro', 'simples', 300, 200), preco('certificado', 'simples', 30, 30),
    preco('alvara', 'simples', 20, 20), preco('vigilancia', 'simples', 25, 25),
    preco('departamento_pessoal', 'presumido', 10, 0, { cobranca: 'por_funcionario', franquia: 5 }),
    preco('fiscal', 'presumido', 150, 110.5), preco('contabil', 'presumido', 150, 110.5),
    preco('registro', 'presumido', 300, 240), preco('certificado', 'presumido', 30, 30), preco('pedido', 'presumido', 90, 0),
    preco('alvara', 'presumido', 20, 20), preco('vigilancia', 'presumido', 25, 25),
    preco('departamento_pessoal', 'real', 500, 500),
  ],
  kits: [KIT],
};
const ctx = (p: Partial<ContextoProposta> = {}): ContextoProposta => ({ motivo: 'abertura', regime: 'simples', kit: null, comLocal: true, funcionarios: 0, ...p });

test('regra por funcionário: grátis até a franquia, cobra só o que passa', () => {
  const p = { valor: 10, praticado: 0, cobranca: 'por_funcionario' as const, franquia: 5 };
  assert.deepEqual([calcularPreco(p, 0).tabela, calcularPreco(p, 0).praticado], [10, 0]);
  assert.deepEqual([calcularPreco(p, 5).tabela, calcularPreco(p, 5).praticado], [10, 0]);
  assert.deepEqual([calcularPreco(p, 8).tabela, calcularPreco(p, 8).praticado], [30, 30]);
  assert.match(calcularPreco(p, 6).obs, /1 funcionário acima/);
});

test('abertura no Simples: mensal, pontual e opcionais', () => {
  const itens = montarItens(TAB, ctx());
  const t = somarItens(itens);
  assert.equal(t.mensal_tabela, 210);
  assert.equal(t.mensal, 120);
  assert.equal(t.pontual_tabela, 330);
  assert.equal(t.pontual, 230);
  assert.equal(t.primeiro_mes, 350);
  assert.equal(t.desconto_mensal, 90);
  assert.equal(t.abaixo_mensal, 0);
  assert.deepEqual(itens.filter((i) => i.opcional).map((i) => i.servico), ['alvara', 'vigilancia']);
  assert.equal(t.opcionais, 45);
  // Serviço sem preço no regime não aparece.
  assert.equal(itens.some((i) => i.servico === 'pedido'), false);
  assert.equal(montarItens(TAB, ctx({ regime: 'presumido' })).some((i) => i.servico === 'pedido'), true);
});

test('kit troca os itens pontuais e separa as taxas de terceiros', () => {
  const itens = montarItens(TAB, ctx({ kit: KIT, orgaos: ['CRX', 'Junta'] }));
  const t = somarItens(itens);
  assert.equal(t.pontual, 200 + 30 + 70 + 20 + 25);
  assert.equal(t.pontual_repasse, 115);
  const conselho = itens.find((i) => i.servico === 'conselho')!;
  assert.equal(conselho.descricao, 'CRX — Conselho');
  assert.equal(conselho.processo_orgao, 'CRX');
  // Sem endereço físico não há Vigilância; e órgão fora da lista vira o genérico.
  const sem = montarItens(TAB, ctx({ kit: KIT, comLocal: false, orgaos: ['Junta'] }));
  assert.equal(sem.some((i) => i.servico === 'vigilancia'), false);
  assert.equal(sem.find((i) => i.servico === 'conselho')!.processo_orgao, 'Órgão de classe');
  // O kit só vale para abertura.
  assert.equal(montarItens(TAB, ctx({ kit: KIT, motivo: 'transferencia' })).some((i) => i.servico === 'registro'), false);
});

test('o motivo define o processo da implantação', () => {
  const tipo = (motivo: ContextoProposta['motivo']) => montarItens(TAB, ctx({ motivo })).find((i) => i.servico === 'registro')?.processo_tipo;
  assert.equal(tipo('abertura'), 'Abertura');
  assert.equal(tipo('alteracao'), 'Alteração contratual');
  assert.equal(tipo('encerramento'), 'Baixa');
  assert.deepEqual(montarItens(TAB, ctx({ motivo: 'avulso' })), []);
});

test('mudar valor e quantidade', () => {
  const i = montarItens(TAB, ctx()).find((x) => x.servico === 'fiscal')!;
  const menor = comValor(i, 50);
  assert.equal(menor.tabela, 100);
  assert.equal(somarItens([menor]).abaixo_mensal, 10);
  const dobro = comQuantidade(i, 2);
  assert.deepEqual([dobro.valor, dobro.tabela, dobro.referencia], [120, 200, 120]);
  const livre = comValor(itemLivre('pontual'), 80);
  assert.deepEqual([livre.valor, livre.tabela, livre.referencia], [80, 80, 80]);
});

test('fechar em um valor combinado distribui e fecha no centavo', () => {
  const itens = montarItens(TAB, ctx({ regime: 'presumido' }));
  const novo = fecharEm(itens, 'mensal', 200.01)!;
  assert.equal(somarItens(novo).mensal, 200.01);
  // Taxas de terceiros não entram na distribuição.
  const kit = montarItens(TAB, ctx({ kit: KIT }));
  const pontual = fecharEm(kit, 'pontual', 300)!;
  assert.equal(somarItens(pontual).pontual, 300);
  assert.equal(somarItens(pontual).pontual_repasse, 115);
  assert.equal(fecharEm(kit, 'pontual', 100), null);
  // Tudo zerado: usa a tabela cheia como peso.
  const zerado = itens.map((i) => (i.grupo === 'mensal' ? comValor(i, 0) : i));
  assert.equal(somarItens(fecharEm(zerado, 'mensal', 90)!).mensal, 90);
});

test('trocar o regime refaz a tabela e mantém o que foi acrescentado', () => {
  const antes = ctx();
  const itens = montarItens(TAB, antes);
  assert.equal(itensAlterados(itens, TAB, antes), false);
  const livre = comValor({ ...itemLivre('pontual'), descricao: 'Reunião extra' }, 40);
  const mexido = [...itens, livre];
  assert.equal(itensAlterados(mexido, TAB, antes), true);
  assert.equal(itensAlterados(itens.map((i, k) => (k === 1 ? comValor(i, 1) : i)), TAB, antes), true);
  const depois = reaplicarTabela(mexido, TAB, antes, ctx({ regime: 'presumido' }));
  assert.equal(somarItens(depois).mensal, 221);
  assert.equal(depois.some((i) => i.id === livre.id && i.valor === 40), true);
  assert.equal(depois.some((i) => i.servico === 'pedido'), true);
});

test('avisos: abaixo do praticado, kit antigo e MEI sem tabela', () => {
  const c = ctx({ kit: KIT });
  const itens = montarItens(TAB, c).map((i) => (i.servico === 'fiscal' ? comValor(i, 10) : i));
  const textos = avisosDaProposta(c, itens, somarItens(itens), 2026).map((a) => a.texto).join('\n');
  assert.match(textos, /abaixo do valor praticado/);
  assert.match(textos, /são de 2025/);
  assert.match(textos, /confirme a taxa/);
  const mei = ctx({ regime: 'mei' });
  const im = montarItens(TAB, mei);
  assert.equal(im.filter((i) => i.grupo === 'mensal').length, 3);
  assert.match(avisosDaProposta(mei, im, somarItens(im), 2026)[0].texto, /MEI/);
});

test('mensagem: variáveis, resumo e links', () => {
  const p = {
    codigo: '0007/2026', cliente_nome: 'Clínica Exemplo', cliente_cnpj: null, contato: 'Ana Souza', cidade: 'São Paulo', uf: 'SP', validade: '2026-12-31',
    mensal: 120, mensal_tabela: 210, pontual: 230, pontual_tabela: 230, motivo: 'abertura' as const, regime: 'simples' as const, itens: montarItens(TAB, ctx()), mostrar: {},
  };
  const v = valoresDaProposta(p, 'Bruno', 'whatsapp', '2026-12-23');
  const nbsp = (s: string) => s.replace(/\u00a0/g, ' ');
  assert.equal(nbsp(v.resumo), '*Honorário mensal:* R$ 120,00 (de R$ 210,00)\n*Abertura da empresa (uma vez):* R$ 230,00');
  assert.equal(nbsp(resumoValores(p)), 'Honorário mensal: R$ 120,00\nAbertura da empresa (uma vez): R$ 230,00');
  const r = preencherTexto('Olá, {{contato}}! Proposta {{ numero }} até {{validade}}. {{outra}}', v);
  assert.equal(r.texto, 'Olá, Ana! Proposta 0007/2026 até 31/12/2026. {{outra}}');
  assert.deepEqual(r.faltando, ['outra']);
  assert.equal(semVariaveisVazias('Olá, {{contato}}! Tudo bem? *{{x}}*'), 'Olá! Tudo bem?');
  assert.deepEqual(separarAssunto('Assunto: Proposta 1\n\nOlá'), { assunto: 'Proposta 1', corpo: 'Olá' });
  assert.equal(linkMensagem('(11) 98888-7777', 'oi & tchau'), 'https://wa.me/5511988887777?text=oi%20%26%20tchau');
  assert.equal(linkMensagem('123', 'oi'), null);
  assert.match(linkEmail('a@b.com', 'Assunto: Teste\n\nLinha')!, /^mailto:a@b\.com\?subject=Teste&body=Linha$/);
});

test('utilitários', () => {
  assert.equal(lerNumero('R$ 1.234,56'), 1234.56);
  assert.equal(lerNumero('1.500'), 1500);
  assert.equal(lerNumero('12.5'), 12.5);
  assert.equal(lerNumero(''), null);
  assert.equal(somarDias('2026-12-23', 15), '2027-01-07');
  assert.equal(quando('2026-12-24', '2026-12-23'), 'amanhã');
  assert.equal(quando('2026-12-20', '2026-12-23'), 'há 3 dias');
  assert.equal(regimeDaTributacao('LUCRO PRESUMIDO'), 'presumido');
  assert.equal(regimeDaTributacao('HÍBRIDO'), 'simples');
  assert.equal(regimeDaTributacao('NÃO OPTANTE'), null);
  // Fora do Simples a conta parte do Presumido, sempre com o aviso para confirmar.
  assert.deepEqual([regimeDePartida('NÃO OPTANTE'), foraDoSimples('NÃO OPTANTE')], ['presumido', true]);
  assert.deepEqual([regimeDePartida('LUCRO REAL'), foraDoSimples('LUCRO REAL')], ['real', false]);
  assert.deepEqual([regimeDePartida('DOMESTICA'), foraDoSimples(null)], [null, false]);
});

test('instantes do banco viram o dia de Brasília', () => {
  // 01h30 UTC do dia 24 ainda é 22h30 do dia 23 em Brasília.
  const noite = '2026-12-24T01:30:00.123456+00:00';
  assert.equal(dataCurta(noite), '23/12/2026');
  assert.equal(quando(noite, '2026-12-23'), 'hoje');
  assert.equal(diasEntre(noite, '2026-12-24'), 1);
  assert.equal(dataHora(noite).replace(',', ''), '23/12/26 22:30');
  assert.equal(dataCurta('2026-12-24'), '24/12/2026');
});
