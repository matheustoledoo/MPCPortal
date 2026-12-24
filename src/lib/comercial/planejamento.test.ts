import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aplicarAjustes, calcularPlanejamento, lerPlanilha, linhasIniciais, novaLinha, paraPlanilha, PREMISSAS_PADRAO, resumoParaSalvar, type PremissasPlanejamento } from './planejamento';
import type { TabelasSimulador } from './simulador';
import type { LinhaPlanejamento } from '@/types/comercial';

const faixa = (aliquota: number) => [180_000, 360_000, 720_000, 1_800_000, 3_600_000, 4_800_000].map((ate) => ({ ate, aliquota, deducao: 0, reparticao: [60, 40] }));
/** Tabelas simples de conferir à mão (Simples com alíquota única). */
const TAB: TabelasSimulador = {
  salarioMinimo: 1621,
  individual: { minimo: 1621, teto: 8475.55, aliquota_prolabore: 11, aliquota_normal: 20, aliquota_simplificado: 11, aliquota_mei: 5, patronal: 20 },
  irrf: { dependente: 0, desconto_simplificado: 0, faixas: [{ ate: null, aliquota: 0, deducao: 0 }] },
  fgts: { aliquota: 8, aliquota_aprendiz: 2, multa_sem_justa_causa: 40, multa_acordo: 20 },
  mei: { limite_anual: 81_000, inss_percentual: 5, icms: 1, iss: 5, caminhoneiro_percentual: 12, limite_caminhoneiro: 0 },
  simples: { limite: 4_800_000, sublimite: 3_600_000, fator_r: 28, anexos: { III: { nome: 'III', tributos: ['IRPJ', 'ISS'], faixas: faixa(10) }, V: { nome: 'V', tributos: ['IRPJ', 'ISS'], faixas: faixa(18) }, IV: { nome: 'IV', tributos: ['IRPJ', 'ISS'], faixas: faixa(8) } } },
  presumido: {
    irpj: 15, adicional_irpj: 10, limite_adicional_mensal: 20_000, csll: 9, pis: 0.65, cofins: 3,
    presuncao: { servicos: { nome: 'Serviços', irpj: 32, csll: 32 }, hospitalares: { nome: 'Hospitalares', irpj: 8, csll: 12 }, comercio: { nome: 'Comércio', irpj: 8, csll: 12 } },
  },
  real: { irpj: 15, adicional_irpj: 10, limite_adicional_mensal: 20_000, csll: 9, pis: 1.65, cofins: 7.6 },
  reforma: null,
};
const TAB27: TabelasSimulador = { ...TAB, reforma: { cbs: 10.4, cbs_referencia: 10.5, ibs: 0.1, reducoes: { padrao: 0, profissoes_regulamentadas: 30, saude: 60 }, simples_anexos: TAB.simples.anexos } };

const doze = (v: number) => Array.from({ length: 12 }, () => v);
const preencher = (valores: Record<string, number | number[]>): LinhaPlanejamento[] =>
  linhasIniciais().map((l) => (valores[l.chave] === undefined ? l : { ...l, valores: Array.isArray(valores[l.chave]) ? (valores[l.chave] as number[]) : doze(valores[l.chave] as number) }));
const premissas = (p: Partial<PremissasPlanejamento> = {}): PremissasPlanejamento => ({ ...PREMISSAS_PADRAO, atividade: 'servicos', iss: 5, reducao: 0, ...p });
const perto = (a: number, b: number, folga = 0.05) => assert.ok(Math.abs(a - b) <= folga, `${a} ≠ ${b}`);
const linha = (r: ReturnType<typeof calcularPlanejamento>, id: string, rotulo: string) => r.regimes.find((x) => x.id === id)!.linhas.find((l) => l.rotulo === rotulo)?.valor ?? 0;

test('as linhas seguem a planilha do escritório, na mesma ordem', () => {
  assert.deepEqual(linhasIniciais().slice(0, 11).map((l) => l.rotulo), [
    'Faturamento', 'Mão de obra técnica PJ', 'Mão de obra técnica Pessoa física', 'Salários (Funcionário)', 'Material utilizado na prestação de serviços', 'Água', 'Luz',
    'Telefone / Internet', 'Aluguel imóvel comercial', 'Alvará Municipal', 'Taxas com banco',
  ]);
});

test('Lucro Real de 2026, conferido à mão', () => {
  const r = calcularPlanejamento(preencher({ faturamento: 100_000, material: 30_000, salarios: 10_000, alvara: 1000 }), premissas(), TAB);
  const m = r.meses[0];
  // PIS/Cofins: 9.250 de débito − 2.775 de crédito.
  perto(m.debito, 9250); perto(m.credito, 2775); perto(m.aPagar, 6475);
  // Encargos: FGTS 800 + patronal 2.000 + RAT e terceiros 780.
  perto(m.encargos, 3580);
  // 100.000 − 9.250 − 5.000 (ISS) − (41.000 − 2.775) − 3.580
  perto(m.lucroContabil, 43_945);
  // Trimestre: 131.835 → 15% + 10% sobre 71.835 + 9%.
  const t = r.trimestral.periodos[0];
  perto(t.irpj, 19_775.25); perto(t.adicional, 7183.5); perto(t.csll, 11_865.15);
  perto(r.trimestral.total, 4 * (19_775.25 + 7183.5 + 11_865.15));
  // Lucro constante: anual e trimestral empatam.
  perto(r.anual.total, r.trimestral.total);
  // Presumido: 32% de 300.000 = 96.000 → 14.400 + 3.600 + 8.640 por trimestre.
  perto(linha(r, 'presumido', 'IRPJ'), 57_600);
  perto(linha(r, 'presumido', 'Adicional do IRPJ'), 14_400);
  perto(linha(r, 'presumido', 'CSLL'), 34_560);
  perto(linha(r, 'presumido', 'PIS e Cofins'), 43_800);
  perto(linha(r, 'presumido', 'ISS'), 60_000);
  // Simples: 10% de 1,2 milhão + FGTS.
  perto(linha(r, 'simples', 'DAS do Simples'), 120_000);
  assert.equal(r.melhor?.id, 'simples');
});

test('prejuízo: no trimestre compensa só 30%; no ano, abate por inteiro', () => {
  const custos = [...Array(3).fill(90_000), ...Array(9).fill(10_000)];
  const r = calcularPlanejamento(preencher({ faturamento: 50_000, alvara: custos }), premissas({ iss: 0 }), TAB);
  assert.ok(r.trimestral.periodos[0].lucro < 0);
  const p2 = r.trimestral.periodos[1];
  perto(p2.compensado, p2.lucro * 0.3);
  assert.equal(r.apuracaoMelhor, 'anual');
  assert.ok(r.avisos.some((a) => /apuração anual/.test(a)));
  // Prejuízo de anos anteriores também respeita o limite de 30%.
  const antigo = calcularPlanejamento(preencher({ faturamento: 50_000 }), premissas({ iss: 0, apuracao: 'anual', prejuizo: 1_000_000 }), TAB).anual.periodos[0];
  perto(antigo.compensado, antigo.lucro * 0.3);
});

test('despesa não dedutível volta como adição', () => {
  const base = preencher({ faturamento: 50_000 });
  const comMulta = [...base, novaLinha({ rotulo: 'Multas', dedutivel: false, valores: doze(1000) })];
  const a = calcularPlanejamento(base, premissas(), TAB);
  const b = calcularPlanejamento(comMulta, premissas(), TAB);
  perto(b.lucroAntes, a.lucroAntes - 12_000);
  perto(b.trimestral.total, a.trimestral.total);
});

test('saúde em 2026: PIS/Cofins cumulativo, sem crédito', () => {
  const r = calcularPlanejamento(preencher({ faturamento: 100_000, material: 30_000 }), premissas({ atividade: 'saude' }), TAB);
  perto(r.meses[0].debito, 3650);
  assert.equal(r.creditos, 0);
  // Presunção hospitalar só quando marcada.
  const h = calcularPlanejamento(preencher({ faturamento: 100_000 }), premissas({ atividade: 'saude', hospitalar: true }), TAB);
  perto(linha(h, 'presumido', 'IRPJ'), 1_200_000 * 0.08 * 0.15);
});

test('2027: CBS/IBS com crédito parcial do aluguel', () => {
  const r = calcularPlanejamento(preencher({ faturamento: 110_500, aluguel: 11_050 }), premissas({ iss: 0 }), TAB27);
  perto(r.meses[0].debito, 10_500);
  // 30% do cheio: 3.315 × 10,5 ÷ 110,5 = 315.
  perto(r.meses[0].credito, 315);
  assert.ok(r.regimes[0].linhas.some((l) => l.rotulo === 'CBS e IBS'));
  // Presumido usa a receita sem a CBS/IBS como base.
  perto(linha(r, 'presumido', 'IRPJ'), 1_200_000 * 0.32 * 0.15);
});

test('Fator R, autônomos e Anexo IV', () => {
  const v = calcularPlanejamento(preencher({ faturamento: 100_000, prolabore: 5000 }), premissas({ atividade: 'saude' }), TAB);
  assert.equal(v.regimes.find((x) => x.id === 'simples')!.subtitulo, 'Anexo V');
  assert.ok(v.avisos.some((a) => /23\.000,00/.test(a)));
  const iii = calcularPlanejamento(preencher({ faturamento: 100_000, mao_obra_pf: 28_000 }), premissas({ atividade: 'saude' }), TAB);
  assert.equal(iii.regimes.find((x) => x.id === 'simples')!.subtitulo, 'Anexo III');
  perto(linha(iii, 'real', 'INSS sobre autônomos'), 28_000 * 0.2 * 12);
  const iv = calcularPlanejamento(preencher({ faturamento: 100_000, salarios: 10_000 }), premissas({ atividade: 'anexo_iv' }), TAB);
  perto(linha(iv, 'simples', 'INSS patronal'), 24_000);
  perto(linha(iv, 'simples', 'RAT'), 2400);
});

test('limite do Simples e ponto de virada da margem', () => {
  const grande = calcularPlanejamento(preencher({ faturamento: 450_000 }), premissas(), TAB);
  assert.match(grande.regimes.find((x) => x.id === 'simples')!.impedimento ?? '', /não pode ficar no Simples/);
  const r = calcularPlanejamento(preencher({ faturamento: 100_000, alvara: 30_000 }), premissas(), TAB);
  assert.ok(r.margemVirada !== null && r.margemVirada > 0 && r.margemVirada < 60);
  // Na margem de virada, Real e Presumido empatam.
  const falta = ((r.margem - r.margemVirada!) / 100) * 100_000;
  const empate = calcularPlanejamento(preencher({ faturamento: 100_000, alvara: 30_000 + falta }), premissas(), TAB);
  perto(empate.regimes[0].total, empate.regimes[1].total, 1);
});

test('"e se" não altera o que foi digitado', () => {
  const linhas = preencher({ faturamento: 10_000, salarios: 1000, luz: 500 });
  const novo = aplicarAjustes(linhas, { receita: 10, custos: -20, folha: 5 });
  assert.equal(novo.find((l) => l.chave === 'faturamento')!.valores[0], 11_000);
  assert.equal(novo.find((l) => l.chave === 'salarios')!.valores[0], 1050);
  assert.equal(novo.find((l) => l.chave === 'luz')!.valores[0], 400);
  assert.equal(linhas.find((l) => l.chave === 'faturamento')!.valores[0], 10_000);
});

test('importa a planilha do escritório e exporta no mesmo formato', () => {
  const cab = ['DESCRIÇÃO', 'JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
  const r = lerPlanilha([cab, ['Faturamento', ...doze(1000)], ['Salários(Funcionário)', ...doze(200)], ['Telefone/Internet', '1.234,50', ...Array(11).fill(null)], ['Frete', ...doze(10)], ['TOTAL', ...doze(9)]]);
  assert.ok(!('erro' in r));
  assert.equal(r.lidas, 4);
  assert.deepEqual(r.novas, ['Frete']);
  assert.equal(r.linhas.find((l) => l.chave === 'telefone')!.valores[0], 1234.5);
  assert.equal(r.linhas.find((l) => l.chave === 'salarios')!.valores[11], 200);
  const volta = lerPlanilha(paraPlanilha(r.linhas));
  assert.ok(!('erro' in volta));
  assert.deepEqual(volta.linhas.map((l) => l.valores), r.linhas.map((l) => l.valores));
  assert.ok('erro' in lerPlanilha([['a', 'b']]));
  // O modelo em branco é recusado: não pode zerar o que já foi digitado.
  assert.ok('erro' in lerPlanilha(paraPlanilha(linhasIniciais())));
});

test('sem faturamento não há melhor regime', () => {
  const r = calcularPlanejamento(linhasIniciais(), premissas(), TAB);
  assert.equal(r.melhor, null);
  assert.equal(resumoParaSalvar(r).melhor, null);
});
