/**
 * Contábil: indicadores do Painel, do Fechamento mensal e das Obrigações.
 * Os valores de status usados aqui são os que existem na planilha real.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { LinhaContabil } from './contabil';
import {
  alertasDeLimite,
  atrasosDeFechamento,
  cargaPorResponsavel,
  classificarConciliacao,
  classificarFechamento,
  competenciaEmTrabalho,
  competencias,
  divergenciasLegalizacao,
  faturamentoPorMes,
  obrigacoesReinf,
  prazoDoGrupo,
  prazosDeEncerramento,
  resumirConciliacoes,
  resumirMes,
} from './contabil-painel';

let seq = 0;
function linha(p: Partial<LinhaContabil> & { dados?: LinhaContabil['dados'] }): LinhaContabil {
  seq++;
  return {
    id: `id${seq}`, linha_id: null, empresa_id: `e${seq}`, legalizacao_id: null, razao_social: `EMPRESA ${seq}`,
    categoria: 'ativa', cor: null, notas: {}, updated_at: '', dados: {}, ...p,
  } as LinhaContabil;
}

const col = (chave: string, extra: object = {}) => ({ id: chave, aba_id: 'x', chave, rotulo: chave, tipo: 'status', grupo: null, descricao: null, opcoes: [], largura: 100, ordem: 0, fixa: false, campo_empresa: null, referencia: null, formula: null, visivel_padrao: true, oculta: false, ...extra }) as never;

test('classificação do fechamento segue as marcações da planilha', () => {
  assert.equal(classificarFechamento('ENCERRADO'), 'encerrado');
  assert.equal(classificarFechamento('Sem movimento/ Encerrado'), 'encerrado');
  assert.equal(classificarFechamento('PENDENTE'), 'pendente');
  assert.equal(classificarFechamento('EM ANDAMENTO'), 'andamento');
  assert.equal(classificarFechamento('SABRINA'), 'andamento');
  assert.equal(classificarFechamento('NÃO FAZER'), 'fora');
  assert.equal(classificarFechamento('TRANSFERÊNCIA-SAÍDA'), 'fora');
  assert.equal(classificarFechamento('BAIXADO'), 'fora');
  assert.equal(classificarFechamento(''), 'vazio');
  assert.equal(classificarFechamento(null), 'vazio');
});

test('resumo do mês: base = carteira sem marcação + marcadas fora do "fora do escopo"', () => {
  const [comp] = competencias([{ chave: 'fech_2026_09' }]);
  const linhas = [
    linha({ dados: { fech_2026_09: 'ENCERRADO' } }),
    linha({ dados: { fech_2026_09: 'PENDENTE' } }),
    linha({ dados: { fech_2026_09: 'NÃO FAZER' } }),
    linha({ dados: {} }),
    linha({ categoria: 'transferida', dados: {} }), // fora da carteira e sem marcação: não conta
  ];
  const r = resumirMes(linhas, comp);
  assert.deepEqual([r.base, r.encerrado, r.pendente, r.vazio, r.fora], [3, 1, 1, 1, 1]);
  assert.equal(Math.round(r.progresso * 100), 33);
});

test('competências em ordem e mês em trabalho = último com movimento', () => {
  const comps = competencias([{ chave: 'fech_2026_10' }, { chave: 'outra' }, { chave: 'fech_2026_08' }, { chave: 'fech_2026_09' }]);
  assert.deepEqual(comps.map((c) => c.chave), ['fech_2026_08', 'fech_2026_09', 'fech_2026_10']);
  assert.equal(comps[1].rotulo, 'setembro de 2026');
  const linhas = [linha({ dados: { fech_2026_08: 'ENCERRADO', fech_2026_09: 'EM ANDAMENTO', fech_2026_10: 'NÃO FAZER' } })];
  const atual = competenciaEmTrabalho(comps.map((c) => resumirMes(linhas, c)));
  assert.equal(atual?.chave, 'fech_2026_09');
});

test('atrasos: pendências em meses anteriores ao mês em trabalho', () => {
  const comps = competencias([{ chave: 'fech_2026_07' }, { chave: 'fech_2026_08' }, { chave: 'fech_2026_09' }]);
  const a = linha({ dados: { fech_2026_07: 'PENDENTE', fech_2026_08: 'PENDENTE' } });
  const b = linha({ dados: { fech_2026_07: 'ENCERRADO', fech_2026_08: 'PENDENTE' } });
  const c = linha({ dados: { fech_2026_07: 'ENCERRADO', fech_2026_08: 'ENCERRADO', fech_2026_09: 'PENDENTE' } });
  const lista = atrasosDeFechamento([a, b, c], comps, comps[2]);
  assert.deepEqual(lista.map((x) => [x.linha.id, x.meses.length]), [[a.id, 2], [b.id, 1]]);
});

test('conciliações: OK/SIM conciliado, NA/SM não se aplica, demais pedem atenção', () => {
  assert.equal(classificarConciliacao('ok'), 'ok');
  assert.equal(classificarConciliacao('S/M'), 'na');
  assert.equal(classificarConciliacao('CAIXA INVERTIDO'), 'atencao');
  const r = resumirConciliacoes(
    [linha({ dados: { conc_dre: 'OK' } }), linha({ dados: { conc_dre: 'NA' } }), linha({ dados: { conc_dre: 'PENDENTE' } })],
    [col('conc_dre'), col('fech_2026_01')],
  );
  assert.equal(r.length, 1);
  assert.equal(r[0].taxa, 0.5);
});

test('carga por responsável', () => {
  const [comp] = competencias([{ chave: 'fech_2026_09' }]);
  const r = cargaPorResponsavel(
    [
      linha({ responsavel: 'luzia', dados: { fech_2026_09: 'ENCERRADO', prioridade: 'P0' } }),
      linha({ responsavel: 'LUZIA', dados: {} }),
      linha({ responsavel: null, dados: { fech_2026_09: 'NÃO FAZER' } }),
    ],
    comp,
  );
  assert.deepEqual(r.map((x) => [x.responsavel, x.carteira, x.base, x.encerrado, x.prioritarias]), [
    ['LUZIA', 2, 2, 1, 1],
    ['SEM RESPONSÁVEL', 1, 0, 0, 0],
  ]);
});

test('faturamento por mês soma só números', () => {
  const r = faturamentoPorMes(
    [linha({ dados: { fat_2026_01: 1000.1, fat_2026_02: 'N/A' } }), linha({ dados: { fat_2026_01: 0.2 } })],
    [{ chave: 'fat_2026_02' }, { chave: 'fat_2026_01' }, { chave: 'total_2026' }],
  );
  assert.deepEqual(r.map((m) => [m.chave, m.total, m.empresas]), [['fat_2026_01', 1000.3, 2], ['fat_2026_02', 0, 0]]);
});

test('alerta de limite usa as tabelas vigentes e o limiar de 80%', () => {
  const mei = linha({ dados: { tributacao: 'MEI', fat_2026_01: 40000, fat_2026_02: 30000 } });
  const sn = linha({ dados: { tributacao: 'SN', fat_2026_01: 1000000 } });
  const lp = linha({ dados: { tributacao: 'LP', fat_2026_01: 9000000 } });
  const r = alertasDeLimite([mei, sn, lp], 2026, { mei: 81000, simples: 4800000 });
  assert.equal(r.length, 1);
  assert.equal(r[0].linha.id, mei.id);
  assert.equal(alertasDeLimite([mei], 2026, { mei: null, simples: null }).length, 0);
});

test('Reinf: prazo lido do título do grupo da planilha', () => {
  assert.equal(prazoDoGrupo('3º tri 2026 — entrega até 16/11/2026'), '2026-11-16');
  assert.equal(prazoDoGrupo('Lucros'), null);
  const r = obrigacoesReinf(
    [linha({ dados: { reinf_3tri: 'SIM' } }), linha({ dados: { reinf_3tri: 'AGUARDANDO LEGALIZAÇÃO' } }), linha({ dados: {} })],
    [col('reinf_3tri', { grupo: '3º tri 2026 — entrega até 16/11/2026' })],
  );
  assert.deepEqual([r[0].prazo, r[0].entregue, r[0].pendente, r[0].semMarcacao], ['2026-11-16', 1, 1, 1]);
});

test('prazos de encerramento: entregue, vencido, próximo', () => {
  const r = prazosDeEncerramento(
    [
      linha({ dados: { data_baixa: '2026-03-10', tributacao: 'LP', ecd_entregue: 'ENTREGUE EM 27/04/2026' } }),
      linha({ dados: { data_baixa: '2026-08-10', tributacao: 'SN' } }),
    ],
    '2026-09-15',
  );
  const porRegra = Object.fromEntries(r.map((p) => [`${p.regra}`, p.situacao]));
  assert.equal(porRegra.ecd, 'entregue'); // 30/06/2026
  assert.equal(porRegra.ecf, 'vencido'); // 31/07/2026
  assert.equal(porRegra.defis, 'proximo'); // 30/09/2026
});

test('divergência com a Legalização', () => {
  const r = divergenciasLegalizacao([
    linha({ legalizacao: { situacao: 'inativa', razao_social: 'X', tributacao: null, status: null } }),
    linha({ legalizacao: { situacao: 'ativa', razao_social: 'Y', tributacao: null, status: null } }),
    linha({ categoria: 'baixada', legalizacao: { situacao: 'ativa', razao_social: 'Z', tributacao: null, status: null } }),
  ]);
  assert.equal(r.length, 2);
});

test('meses antes do início ou depois da saída não contam como "não iniciado"', () => {
  const [ago, out] = competencias([{ chave: 'fech_2026_08' }, { chave: 'fech_2026_10' }]);
  const nova = linha({ dados: { inicio: '2026-09' } });
  const saiu = linha({ dados: { saida: '2026-09' } });
  assert.equal(resumirMes([nova, saiu], ago).base, 1);
  assert.equal(resumirMes([nova, saiu], out).base, 1);
});
