/**
 * Formulário da proposta: o que a tela edita, como vira linha do banco e o
 * que ainda falta. Sem React, para poder ser testado.
 */

import { limparDocumento, regimeDePartida, somarDias } from './comum';
import { DIAS_VALIDADE, kitValePara, montarItens, type ContextoProposta, type TabelaComercial } from './propostas';
import type { ClienteComercial } from './dados';
import type { CnaeProposta, ItemProposta, KitComercial, MostrarProposta, MotivoProposta, Proposta, RegimeComercial, TextoComercial } from '@/types/comercial';

export interface FormularioProposta {
  cliente: ClienteComercial;
  motivo: MotivoProposta;
  regime: RegimeComercial;
  kit_id: string | null;
  com_local: boolean;
  funcionarios: number;
  faturamento_mensal: number | null;
  capital_social: number | null;
  cnaes: CnaeProposta[];
  itens: ItemProposta[];
  apresentacao: string;
  condicoes: string;
  observacoes: string;
  nota_interna: string;
  mostrar: MostrarProposta;
  validade: string | null;
  responsavel_id: string | null;
  restrita: boolean;
  diagnostico_id: string | null;
  simulacao_id: string | null;
  planejamento_id: string | null;
}

export const LIMITE_TEXTO = 8000;
export const MOSTRAR_PADRAO: MostrarProposta = { desconto: true, escopo: true, cnaes: true, simulacao: true, diagnostico: true, assinatura: true };

export const textoPronto = (textos: TextoComercial[], chave: string) => textos.find((t) => t.chave === chave && t.ativo)?.corpo ?? '';

/** Situação da proposta em que os itens são montados pela tabela. */
export function contextoDe(f: Pick<FormularioProposta, 'motivo' | 'regime' | 'kit_id' | 'com_local' | 'funcionarios'>, t: TabelaComercial, orgaos: string[] = []): ContextoProposta {
  return {
    motivo: f.motivo,
    regime: f.regime,
    kit: kitValePara(f.motivo) && f.kit_id ? t.kits.find((k) => k.id === f.kit_id) ?? null : null,
    comLocal: f.com_local,
    funcionarios: f.funcionarios,
    orgaos,
  };
}

export function formularioNovo(o: {
  tabela: TabelaComercial;
  textos: TextoComercial[];
  orgaos: string[];
  meuId: string;
  hoje: string;
  cliente: ClienteComercial;
  motivo?: MotivoProposta | null;
  regime?: RegimeComercial | null;
  kit?: KitComercial | null;
  cnaes?: CnaeProposta[];
  faturamento_mensal?: number | null;
  restrita?: boolean;
  diagnostico_id?: string | null;
  simulacao_id?: string | null;
  planejamento_id?: string | null;
}): FormularioProposta {
  const base: FormularioProposta = {
    cliente: o.cliente,
    // Empresa que já é da carteira não vai abrir nem transferir: começa em serviço avulso.
    motivo: o.motivo ?? (o.cliente.empresa_id && !o.cliente.lead_id ? 'avulso' : 'abertura'),
    regime: o.regime ?? regimeDePartida(o.cliente.tributacao) ?? 'simples',
    kit_id: o.kit?.id ?? null,
    com_local: true,
    funcionarios: 0,
    faturamento_mensal: o.faturamento_mensal ?? null,
    capital_social: null,
    cnaes: o.cnaes ?? [],
    itens: [],
    apresentacao: textoPronto(o.textos, 'proposta_apresentacao'),
    condicoes: textoPronto(o.textos, 'proposta_condicoes'),
    observacoes: '',
    nota_interna: '',
    mostrar: { ...MOSTRAR_PADRAO },
    validade: somarDias(o.hoje, DIAS_VALIDADE),
    responsavel_id: o.cliente.responsavel_id ?? o.meuId,
    restrita: o.restrita ?? false,
    diagnostico_id: o.diagnostico_id ?? null,
    simulacao_id: o.simulacao_id ?? null,
    planejamento_id: o.planejamento_id ?? null,
  };
  return { ...base, itens: montarItens(o.tabela, contextoDe(base, o.tabela, o.orgaos)) };
}

export function formularioDaProposta(p: Proposta): FormularioProposta {
  return {
    cliente: {
      origem: p.lead_id ? 'lead' : p.empresa_id ? 'empresa' : 'novo', lead_id: p.lead_id, empresa_id: p.empresa_id, nome: p.cliente_nome, cnpj: p.cliente_cnpj,
      contato: p.contato, telefone: p.telefone, whatsapp: p.whatsapp, email: p.email, cidade: p.cidade, uf: p.uf, segmento: p.segmento, tributacao: null, responsavel_id: p.responsavel_id,
    },
    motivo: p.motivo, regime: p.regime, kit_id: p.kit_id, com_local: p.com_local, funcionarios: p.funcionarios, faturamento_mensal: p.faturamento_mensal,
    capital_social: p.capital_social, cnaes: p.cnaes, itens: p.itens, apresentacao: p.apresentacao, condicoes: p.condicoes, observacoes: p.observacoes,
    nota_interna: p.nota_interna, mostrar: { ...MOSTRAR_PADRAO, ...p.mostrar }, validade: p.validade, responsavel_id: p.responsavel_id, restrita: p.restrita,
    diagnostico_id: p.diagnostico_id, simulacao_id: p.simulacao_id, planejamento_id: p.planejamento_id,
  };
}

/** Cópia para uma proposta nova: mesma montagem, validade contada de hoje e sem o que é interno da original. */
export function formularioDuplicado(p: Proposta, hoje: string, meuId: string): FormularioProposta {
  return { ...formularioDaProposta(p), validade: somarDias(hoje, DIAS_VALIDADE), nota_interna: '', responsavel_id: p.responsavel_id ?? meuId };
}

const limpo = (s: string | null | undefined) => s?.trim() || null;
const digitos = (s: string | null | undefined) => s?.replace(/\D/g, '').slice(0, 13) || null;

/** Linha de `comercial_propostas` (as somas são do banco). */
export function linhaDoFormulario(f: FormularioProposta, kits: KitComercial[]): Record<string, unknown> {
  const kit = kitValePara(f.motivo) ? kits.find((k) => k.id === f.kit_id) ?? null : null;
  const c = f.cliente;
  return {
    lead_id: c.lead_id, empresa_id: c.empresa_id, cliente_nome: c.nome.trim(), cliente_cnpj: limparDocumento(c.cnpj), contato: limpo(c.contato),
    telefone: digitos(c.telefone), whatsapp: digitos(c.whatsapp), email: limpo(c.email)?.toLowerCase() ?? null, cidade: limpo(c.cidade), uf: limpo(c.uf)?.toUpperCase() ?? null, segmento: limpo(c.segmento),
    motivo: f.motivo, regime: f.regime, kit_id: kit?.id ?? null, kit_nome: kit?.nome ?? null, com_local: f.com_local, funcionarios: Math.max(0, Math.floor(f.funcionarios || 0)),
    faturamento_mensal: f.faturamento_mensal, capital_social: f.capital_social,
    cnaes: f.cnaes, itens: f.itens.map((i) => ({ ...i, descricao: i.descricao.trim(), detalhe: i.detalhe.trim(), obs: i.obs.trim() })),
    apresentacao: f.apresentacao.trim(), condicoes: f.condicoes.trim(), observacoes: f.observacoes.trim(), nota_interna: f.nota_interna.trim(),
    mostrar: f.mostrar, validade: f.validade, responsavel_id: f.responsavel_id, restrita: f.restrita,
    diagnostico_id: f.diagnostico_id, simulacao_id: f.simulacao_id, planejamento_id: f.planejamento_id,
  };
}

export type CampoComProblema = 'nome' | 'email' | 'cnpj' | 'itens' | 'textos' | 'validade' | 'cnaes';

/** O que impede salvar, por campo. Proposta sem valor pode ser salva como rascunho: só não pode ser enviada. */
export function problemasDoFormulario(f: FormularioProposta): Partial<Record<CampoComProblema, string>> {
  const p: Partial<Record<CampoComProblema, string>> = {};
  if (!f.cliente.nome.trim()) p.nome = 'Informe o cliente.';
  if (f.cliente.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.cliente.email.trim())) p.email = 'E-mail inválido.';
  const doc = limparDocumento(f.cliente.cnpj);
  if (doc && doc.length !== 11 && doc.length !== 14) p.cnpj = 'CNPJ (14) ou CPF (11) incompleto.';
  const vazio = f.itens.find((i) => !i.descricao.trim());
  if (vazio) p.itens = 'Há um item sem descrição. Escreva o nome dele ou remova.';
  else if (f.itens.length > 80) p.itens = 'São no máximo 80 itens por proposta.';
  if (f.cnaes.length > 60) p.cnaes = 'São no máximo 60 CNAEs por proposta.';
  if ([f.apresentacao, f.condicoes, f.observacoes, f.nota_interna].some((t) => t.length > LIMITE_TEXTO)) p.textos = `Cada texto pode ter até ${LIMITE_TEXTO.toLocaleString('pt-BR')} caracteres.`;
  return p;
}
