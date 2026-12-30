/**
 * Plano de implantação: o que a proposta aceita vira nos outros módulos.
 * As sugestões saem dos itens da proposta e do motivo; a pessoa confere e
 * ajusta tudo antes de gravar.
 */

import { hojeIso, mascararDocumento, novoId, regimeDaFicha, somarDiasUteis, tributacaoDoRegime } from './comum';
import type { MotivoProposta, Proposta } from '@/types/comercial';

export interface ProcessoSugerido { id: string; incluir: boolean; tipo_servico: string | null; orgao: string | null; prazo: string; responsavel_id: string | null; origem: string }
export interface TarefaSugerida { id: string; incluir: boolean; titulo: string; categoria: string; vencimento: string; responsavel_id: string | null }

/** Tipos usados na coluna "Tipo" da Planilha Legalização. */
export const TIPOS_EMPRESA = ['Serviços', 'Comércio e Serviços', 'Comércio', 'Indústria', 'MEI'];

export function processosSugeridos(p: Pick<Proposta, 'itens' | 'implantacao' | 'responsavel_id'>): ProcessoSugerido[] {
  const feitos = new Set((p.implantacao.processos ?? []).map((x) => x.titulo));
  const vistos = new Set<string>();
  const lista: ProcessoSugerido[] = [];
  for (const i of p.itens) {
    if (i.opcional || !i.processo_tipo) continue;
    const titulo = [i.processo_tipo, i.processo_orgao].filter(Boolean).join(' · ');
    if (vistos.has(titulo)) continue;
    vistos.add(titulo);
    lista.push({ id: novoId(), incluir: !feitos.has(titulo), tipo_servico: i.processo_tipo, orgao: i.processo_orgao ?? null, prazo: '', responsavel_id: null, origem: i.descricao });
  }
  return lista;
}

/** [título, categoria da lista de tarefas, dias até o vencimento] */
const TAREFAS: Record<MotivoProposta, [string, string, number][]> = {
  abertura: [
    ['Reunir documentos e dados dos sócios para a abertura', 'Legalização', 3],
    ['Emitir e colher a assinatura do contrato de prestação de serviços', 'Comercial', 3],
    ['Orientar o cliente sobre o certificado digital', 'Cliente', 7],
  ],
  transferencia: [
    ['Emitir e colher a assinatura do contrato de prestação de serviços', 'Comercial', 3],
    ['Pedir ao contador anterior os documentos e arquivos da empresa', 'Contábil', 3],
    ['Conferir pendências, certidões e acessos do cliente', 'Fiscal', 7],
  ],
  alteracao: [['Reunir documentos para a alteração contratual', 'Legalização', 3]],
  encerramento: [['Reunir documentos e conferir débitos para a baixa', 'Legalização', 3]],
  avulso: [['Combinar prazo e documentos do serviço com o cliente', 'Comercial', 3]],
  reajuste: [['Avisar o cliente da data de início do novo honorário', 'Comercial', 3]],
};

export function tarefasSugeridas(p: Pick<Proposta, 'motivo' | 'implantacao' | 'responsavel_id' | 'cliente_nome'>, hoje = hojeIso()): TarefaSugerida[] {
  const feitas = new Set((p.implantacao.tarefas ?? []).map((x) => x.titulo));
  return TAREFAS[p.motivo].map(([titulo, categoria, dias]) => ({
    id: novoId(), incluir: !feitas.has(titulo), titulo, categoria, vencimento: somarDiasUteis(hoje, dias), responsavel_id: p.responsavel_id,
  }));
}

/** Cliente novo do escritório passa pela reunião de integração; os outros motivos já são da casa. */
export const pedeIntegracao = (m: MotivoProposta) => m === 'abertura' || m === 'transferencia';

/** Ficha da Integração de clientes já preenchida com o que a proposta sabe. */
export function fichaDaIntegracao(p: Proposta, o: { nome: string; cnpj: string | null; dataReuniao: string; modalidade: string; contadorAnterior: string }): Record<string, string> {
  const principal = p.cnaes.find((c) => c.principal) ?? p.cnaes[0];
  const ficha: Record<string, string> = {
    empresa: o.nome,
    cnpj: mascararDocumento(o.cnpj),
    responsavel: p.contato ?? '',
    dataReuniao: o.dataReuniao,
    atividade: principal?.descricao ?? p.segmento ?? '',
    regime: regimeDaFicha(p.regime),
    inicio: p.motivo === 'transferencia' ? 'Transferida de outro contador' : p.motivo === 'abertura' ? 'Abertura de empresa com a MPC' : '',
    contadorAnterior: p.motivo === 'transferencia' ? o.contadorAnterior : '',
    telefone: p.whatsapp || p.telefone || '',
    email: p.email ?? '',
    modalidade: o.modalidade,
  };
  return Object.fromEntries(Object.entries(ficha).filter(([, v]) => v !== ''));
}

export interface EmpresaNova {
  razao_social: string; nome_fantasia: string; cnpj: string | null; codigo: string; cidade: string; data_inicio: string; socio: string; seguimento: string; tributacao: string; tipo: string; responsavel_id: string | null;
}

export function empresaDaProposta(p: Proposta): EmpresaNova {
  return {
    razao_social: p.cliente_nome.toLocaleUpperCase('pt-BR'), nome_fantasia: '', cnpj: p.cliente_cnpj, codigo: '', cidade: p.cidade ?? '', data_inicio: '', socio: p.contato ?? '',
    seguimento: p.segmento ?? '', tributacao: tributacaoDoRegime(p.regime), tipo: p.regime === 'mei' ? 'MEI' : '', responsavel_id: null,
  };
}
