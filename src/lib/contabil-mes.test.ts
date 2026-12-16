/**
 * Contábil por mês: leitura do mês da URL, períodos das colunas e a série do
 * ano que alimenta Painel/Fechamento/Obrigações no formato da planilha antiga.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ColunaContabil, LinhaContabil, PlanilhaContabil } from './contabil';
import { aplicarSerie, chaveFech, lerMes, MOLDES, periodoDe, rotuloPeriodo, somarMes, trimestreDe, type PontoSerie } from './contabil-mes';

test('lerMes aceita AAAA-MM e fech_AAAA_MM e recusa o resto', () => {
  assert.equal(lerMes('2026-09'), '2026-09');
  assert.equal(lerMes('fech_2026_03'), '2026-03');
  assert.equal(lerMes('2026-13'), null);
  assert.equal(lerMes('x'), null);
  assert.equal(lerMes(null), null);
});

test('somarMes atravessa o ano', () => {
  assert.equal(somarMes('2026-12', 1), '2027-01');
  assert.equal(somarMes('2026-01', -1), '2025-12');
  assert.equal(chaveFech('2026-09'), 'fech_2026_09');
});

test('período de cada escopo', () => {
  assert.equal(periodoDe('mensal', '2026-08'), '2026-08');
  assert.equal(periodoDe('trimestral', '2026-08'), '2026-T3');
  assert.equal(trimestreDe('2026-12'), 4);
  assert.equal(periodoDe('anual', '2026-08'), '2026');
  assert.equal(periodoDe('cadastro', '2026-08'), null);
  assert.equal(rotuloPeriodo('trimestral', '2026-02'), '1º tri/26');
});

const coluna = (chave: string, extra: Partial<ColunaContabil> = {}) => ({ id: chave, aba_id: 'a', chave, rotulo: chave, grupo: null, tipo: 'texto', ordem: 1, fixa: false, opcoes: [], ...extra }) as unknown as ColunaContabil;
const linha = (id: string, empresa: string, dados: Record<string, unknown>) => ({ id, empresa_id: empresa, linha_id: null, dados, notas: {} }) as unknown as LinhaContabil;

test('aplicarSerie monta fech_/reinf_ do ano sem mexer nas colunas reais', () => {
  const planilha = {
    aba: { id: 'a' },
    colunas: [coluna('razao_social'), coluna('fechamento', { tipo: 'status' }), coluna('reinf', { tipo: 'status' })],
    linhas: [linha('1', 'e1', { fechamento: 'ENCERRADO' }), linha('2', 'e2', {})],
  } as unknown as PlanilhaContabil;
  const serie: PontoSerie[] = [
    { empresa_id: 'e1', periodo: '2026-08', dados: { fechamento: 'ENCERRADO' } },
    { empresa_id: 'e1', periodo: '2026-09', dados: { fechamento: 'EM ANDAMENTO' } },
    { empresa_id: 'e2', periodo: '2026-T2', dados: { reinf: 'ENTREGUE' } },
    { empresa_id: 'e2', periodo: '2025-12', dados: { fechamento: 'ENCERRADO' } }, // outro ano: não vira coluna do ano
  ];
  const r = aplicarSerie(planilha, serie, 2026, [MOLDES.fechamento, MOLDES.reinf({ '2026-T2': '2026-08-15' })]);
  assert.equal(r.colunas.filter((c) => c.chave.startsWith('fech_')).length, 12);
  assert.equal(r.colunas.filter((c) => c.chave.startsWith('reinf_')).length, 4);
  assert.ok(r.colunas.filter((c) => c.id.startsWith('serie:')).every((c) => c.somente_leitura && c.oculta));
  assert.equal(r.linhas[0].dados.fech_2026_08, 'ENCERRADO');
  assert.equal(r.linhas[0].dados.fech_2026_09, 'EM ANDAMENTO');
  assert.equal(r.linhas[0].dados.fechamento, 'ENCERRADO');
  assert.equal(r.linhas[1].dados.reinf_2tri, 'ENTREGUE');
  assert.match(r.colunas.find((c) => c.chave === 'reinf_2tri')?.grupo ?? '', /entrega até 15\/08\/2026/);
});

test('aplicarSerie não monta série de coluna que a pessoa não vê', () => {
  const planilha = { aba: { id: 'a' }, colunas: [coluna('razao_social')], linhas: [] } as unknown as PlanilhaContabil;
  assert.equal(aplicarSerie(planilha, [], 2026, [MOLDES.fechamento]), planilha);
});
