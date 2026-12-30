/** Nomes, tons e pequenos utilitários do módulo Comercial. */

import type { MotivoProposta, RegimeComercial, StatusProposta, SituacaoDimensao } from '@/types/comercial';

export const REGIMES: { valor: RegimeComercial; rotulo: string; curto: string }[] = [
  { valor: 'mei', rotulo: 'MEI', curto: 'MEI' },
  { valor: 'simples', rotulo: 'Simples Nacional', curto: 'Simples' },
  { valor: 'presumido', rotulo: 'Lucro Presumido', curto: 'Presumido' },
  { valor: 'real', rotulo: 'Lucro Real', curto: 'Real' },
];

export const MOTIVOS: { valor: MotivoProposta; rotulo: string; frase: string; explicacao: string }[] = [
  { valor: 'abertura', rotulo: 'Abertura de empresa', frase: 'abertura da empresa', explicacao: 'O cliente ainda vai abrir a empresa: entra o registro e o honorário mensal.' },
  { valor: 'transferencia', rotulo: 'Transferência de contador', frase: 'transferência de contador', explicacao: 'A empresa já existe e vem de outro escritório: só o honorário mensal.' },
  { valor: 'alteracao', rotulo: 'Alteração contratual', frase: 'alteração contratual', explicacao: 'Mudança de sócio, endereço, atividade ou capital.' },
  { valor: 'encerramento', rotulo: 'Encerramento (baixa)', frase: 'encerramento da empresa', explicacao: 'Baixa da empresa nos órgãos.' },
  { valor: 'avulso', rotulo: 'Serviço avulso', frase: 'serviço avulso', explicacao: 'Serviços soltos: escolha o que entra na proposta.' },
  { valor: 'reajuste', rotulo: 'Reajuste de honorário', frase: 'atualização do honorário', explicacao: 'Cliente atual: nova condição do honorário mensal.' },
];

export const STATUS_PROPOSTA: Record<StatusProposta, { rotulo: string; tom: 'neutro' | 'sucesso' | 'alerta' | 'erro' | 'info' | 'marca' }> = {
  rascunho: { rotulo: 'Rascunho', tom: 'neutro' },
  enviada: { rotulo: 'Enviada', tom: 'info' },
  em_negociacao: { rotulo: 'Em negociação', tom: 'alerta' },
  aceita: { rotulo: 'Aceita', tom: 'sucesso' },
  recusada: { rotulo: 'Recusada', tom: 'erro' },
  cancelada: { rotulo: 'Cancelada', tom: 'neutro' },
};

export const SITUACOES_DIMENSAO: Record<SituacaoDimensao, { rotulo: string; tom: 'neutro' | 'sucesso' | 'alerta' | 'erro' }> = {
  critico: { rotulo: 'Crítico', tom: 'erro' },
  atencao: { rotulo: 'Atenção', tom: 'alerta' },
  adequado: { rotulo: 'Adequado', tom: 'sucesso' },
  sem_resposta: { rotulo: 'Sem resposta', tom: 'neutro' },
};

/** Tabelas de impostos das Ferramentas que o simulador, o planejamento e a carteira leem. */
export const TABELAS_LEGAIS: Record<string, string> = {
  salario_minimo: 'Salário mínimo', inss_individual: 'INSS do pró-labore', irrf_mensal: 'Imposto de Renda', fgts: 'FGTS', mei: 'MEI',
  simples_nacional: 'Simples Nacional', lucro_presumido: 'Lucro Presumido', lucro_real: 'Lucro Real', reforma_tributaria: 'CBS e IBS',
};

export const CANAIS_ENVIO: { valor: string; rotulo: string }[] = [
  { valor: 'whatsapp', rotulo: 'WhatsApp' },
  { valor: 'email', rotulo: 'E-mail' },
  { valor: 'reuniao', rotulo: 'Reunião' },
  { valor: 'impresso', rotulo: 'Impressa / em mãos' },
  { valor: 'outro', rotulo: 'Outro' },
];

export const rotuloRegime = (r: string | null | undefined) => REGIMES.find((x) => x.valor === r)?.rotulo ?? (r || '—');
export const rotuloRegimeCurto = (r: string | null | undefined) => REGIMES.find((x) => x.valor === r)?.curto ?? (r || '—');
export const rotuloMotivo = (m: string | null | undefined) => MOTIVOS.find((x) => x.valor === m)?.rotulo ?? (m || '—');
export const rotuloCanal = (c: string | null | undefined) => CANAIS_ENVIO.find((x) => x.valor === c)?.rotulo ?? (c || '—');

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Comparação sem acento e sem diferença de maiúsculas. */
export const chaveTexto = (s: unknown) => semAcento(String(s ?? '')).toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Tributação da Legalização → regime do Comercial. "NÃO OPTANTE" quer dizer
 * fora do Simples (pode ser Presumido ou Real): devolve nulo para a pessoa
 * escolher, em vez de adivinhar.
 */
export function regimeDaTributacao(tributacao: string | null | undefined): RegimeComercial | null {
  const t = chaveTexto(tributacao);
  if (!t) return null;
  if (t.includes('presumido')) return 'presumido';
  if (t.includes('real')) return 'real';
  if (t === 'mei' || t.startsWith('mei ')) return 'mei';
  if (t.includes('nao optante')) return null;
  // Híbrido = Simples com CBS/IBS por fora do DAS.
  if (t.includes('simples') || t.includes('hibrido')) return 'simples';
  return null;
}

/** Cadastro que só diz "NÃO OPTANTE": fora do Simples, sem dizer se é Presumido ou Real. */
export const foraDoSimples = (tributacao: string | null | undefined): boolean =>
  !regimeDaTributacao(tributacao) && chaveTexto(tributacao).includes('nao optante');

/** Regime em que a proposta e a Carteira começam a conta. Fora do Simples, parte do Presumido e a tela pede para confirmar. */
export const regimeDePartida = (tributacao: string | null | undefined): RegimeComercial | null =>
  regimeDaTributacao(tributacao) ?? (foraDoSimples(tributacao) ? 'presumido' : null);

/** Regime do Comercial → valor da lista "Tributação" da Legalização. */
export const tributacaoDoRegime = (r: RegimeComercial): string =>
  ({ mei: 'MEI', simples: 'SIMPLES', presumido: 'LUCRO PRESUMIDO', real: 'LUCRO REAL' })[r];

/** Regime do Comercial → opção da ficha da Integração de clientes. */
export const regimeDaFicha = (r: RegimeComercial): string =>
  ({ mei: 'MEI', simples: 'Simples Nacional', presumido: 'Lucro Presumido', real: 'Lucro Real' })[r];

export const novoId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Arredonda para centavos. */
export const centavos = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export const reais = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Sem centavos quando o valor é redondo (gráficos e resumos). */
export const reaisCurto = (v: number) =>
  Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });

export const reaisCompacto = (v: number) =>
  Math.abs(v) >= 1000
    ? `R$ ${(v / (Math.abs(v) >= 1_000_000 ? 1_000_000 : 1000)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${Math.abs(v) >= 1_000_000 ? 'mi' : 'mil'}`
    : reaisCurto(Math.round(v));

export const porcento = (v: number, casas = 1) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })}%`;

/** Diferença entre dois percentuais, em pontos: "10,5 pontos". */
export const pontos = (v: number) => `${porcento(v).slice(0, -1)} ${Math.abs(v) < 2 ? 'ponto' : 'pontos'}`;

/** Texto digitado em campo de dinheiro ou percentual → número (nulo quando vazio). */
export function lerNumero(valor: string | number | null | undefined): number | null {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  let s = String(valor ?? '').replace(/[^\d,.-]/g, '');
  if (!s || s === '-') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Número → texto do campo (sem "R$"), no padrão brasileiro. */
export const paraCampo = (v: number | null | undefined, casas = 2) =>
  v === null || v === undefined ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(v) ? 0 : casas, maximumFractionDigits: casas });

/** CPF ou CNPJ conforme se digita. Aceita letras: os CNPJs novos (desde julho/2026) podem ter. */
export function mascararDocumento(valor: string | null | undefined): string {
  const d = String(valor ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 14);
  if (d.length <= 11 && /^\d*$/.test(d)) {
    return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  return [d.slice(0, 2), d.slice(2, 5) && `.${d.slice(2, 5)}`, d.slice(5, 8) && `.${d.slice(5, 8)}`, d.slice(8, 12) && `/${d.slice(8, 12)}`, d.slice(12) && `-${d.slice(12)}`].join('');
}
export const limparDocumento = (v: string | null | undefined) => String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 14) || null;

/**
 * Dia (AAAA-MM-DD) de uma data ou de um instante. O banco devolve instantes em
 * UTC: sem isto, o que acontece depois das 21h apareceria no dia seguinte.
 */
export const diaDe = (iso: string) => (iso.length > 10 ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : iso);

export const dataCurta = (iso: string | null | undefined) => (iso ? diaDe(iso).split('-').reverse().join('/') : '—');

/** "23/12/26, 16:21" no horário de Brasília (igual no servidor e no navegador). */
export const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Hoje no horário de Brasília (AAAA-MM-DD). */
export const hojeIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

export function somarDias(iso: string, dias: number): string {
  const d = new Date(`${diaDe(iso)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Soma dias corridos e, se cair no fim de semana, passa para a segunda-feira. */
export function somarDiasUteis(iso: string, dias: number): string {
  const d = somarDias(iso, dias);
  const semana = new Date(`${d}T12:00:00Z`).getUTCDay();
  return semana === 6 ? somarDias(d, 2) : semana === 0 ? somarDias(d, 1) : d;
}

/** Dias entre duas datas (positivo = `b` depois de `a`). */
export const diasEntre = (a: string, b: string) =>
  Math.round((Date.parse(`${diaDe(b)}T12:00:00Z`) - Date.parse(`${diaDe(a)}T12:00:00Z`)) / 86_400_000);

/** "hoje", "amanhã", "há 3 dias", "em 5 dias". */
export function quando(iso: string | null | undefined, hoje = hojeIso()): string {
  if (!iso) return '';
  const d = diasEntre(hoje, iso);
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  return d > 0 ? `em ${d} dias` : `há ${-d} dias`;
}

export const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const MESES_LONGOS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Mensagem de erro do banco em linguagem de usuário. */
export function mensagemErro(e: unknown, padrao = 'Não foi possível concluir. Tente de novo.'): string {
  const erro = e as { message?: string; code?: string } | null;
  if (!erro?.message) return padrao;
  if (/failed to fetch|networkerror|load failed/i.test(erro.message)) return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  if (erro.code === '42501' && /row-level security/i.test(erro.message)) return 'Você não tem permissão para fazer isso.';
  if (erro.code === '23514') return 'Algum campo está fora do formato aceito. Confira os dados.';
  return erro.message;
}
