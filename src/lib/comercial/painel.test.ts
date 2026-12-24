import assert from 'node:assert/strict';
import { test } from 'node:test';

import { acoesDoDia, intervaloDoPainel } from './painel';
import type { IndicadoresComercial } from '../../types/comercial';

const vazio = { agenda: [], implantar: [], vencendo: [], leads_sem_proposta: { total: 0, lista: [] } } as unknown as IndicadoresComercial;
const hoje = '2027-03-10';

test('intervalos do painel', () => {
  assert.deepEqual(intervaloDoPainel('mes', hoje), { inicio: '2027-03-01', fim: hoje });
  assert.deepEqual(intervaloDoPainel('trimestre', '2027-08-15'), { inicio: '2027-07-01', fim: '2027-08-15' });
  assert.deepEqual(intervaloDoPainel('ano', hoje), { inicio: '2027-01-01', fim: hoje });
  assert.deepEqual(intervaloDoPainel('12m', hoje), { inicio: '2026-03-11', fim: hoje });
  assert.deepEqual(intervaloDoPainel('12m', '2028-02-29'), { inicio: '2027-03-01', fim: '2028-02-29' });
});

test('o que está atrasado vem primeiro e a proposta não repete', () => {
  const item = (id: string, data: string) => ({ id, codigo: id, cliente: `Cliente ${id}`, data, hora: '14:30:00', mensal: 10, pontual: 0, contato: null, responsavel_id: null });
  const l = acoesDoDia({
    ...vazio,
    agenda: [item('hoje', hoje), item('atrasada', '2027-03-07'), item('longe', '2027-03-20')],
    vencendo: [{ id: 'hoje', codigo: 'hoje', cliente: 'x', validade: hoje, mensal: 1, pontual: 0 }, { id: 'v', codigo: 'v', cliente: 'Vence', validade: '2027-03-12', mensal: 1, pontual: 0 }],
    implantar: [{ id: 'i', codigo: 'i', cliente: 'Implantar', mensal: 5, pontual: 0, aceita_em: '2027-03-09' }],
    leads_sem_proposta: { total: 1, lista: [{ id: 'l', empresa: 'Lead', contato: null, etapa: 'Contato', segmento: null }] },
  }, hoje);
  assert.deepEqual(l.map((x) => x.chave), ['r-atrasada', 'i-i', 'r-hoje', 'v-v', 'l-l']);
  assert.deepEqual([l[0].atrasado, l[0].quando, l[2].quando, l[3].quando, l[1].quando], [true, 'há 3 dias, 14:30', 'hoje, 14:30', 'vence em 2 dias', 'aceita ontem']);
  assert.equal(l[1].href, '/comercial/propostas/i?implantar=1');
});

test('sem dados, nada para hoje', () => assert.deepEqual(acoesDoDia(vazio, hoje), []));
