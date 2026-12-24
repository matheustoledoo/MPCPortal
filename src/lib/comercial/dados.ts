/**
 * Leituras do Comercial. Servem ao servidor (páginas) e ao navegador
 * (atualizações): recebem o cliente autenticado e a RLS decide o que volta.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import { TABELAS_LEGAIS, hojeIso } from './comum';
import type { TabelaComercial } from './propostas';
import type { PessoaEquipe, TabelaFerramenta } from '@/types/banco';
import type {
  Diagnostico, EventoProposta, KitComercial, ModeloDiagnostico, PacoteCnae, Planejamento, PrecoComercial, Proposta, ServicoComercial,
  Simulacao, TextoComercial, VinculosComercial,
} from '@/types/comercial';

const numeros = <T extends Record<string, unknown>>(linhas: T[] | null, campos: (keyof T)[]): T[] =>
  (linhas ?? []).map((l) => {
    const n = { ...l };
    // numeric do Postgres pode chegar como texto: a conta precisa de número.
    for (const c of campos) if (n[c] !== null && n[c] !== undefined) n[c] = Number(n[c]) as T[keyof T];
    return n;
  });

/** Propostas com retorno para hoje ou atrasado (número vermelho do menu e das abas). */
export async function contarRetornos(s: SupabaseClient): Promise<number> {
  const { count } = await s
    .from('comercial_propostas')
    .select('id', { count: 'exact', head: true })
    .in('status', ['enviada', 'em_negociacao'])
    .is('excluida_em', null)
    .eq('retorno_feito', false)
    .lte('retorno_em', hojeIso());
  return count ?? 0;
}

/** Pessoa da equipe com o papel: proposta restrita só pode ficar com administrador. */
export type PessoaComercial = PessoaEquipe & { role?: string | null };

export async function carregarPessoas(s: SupabaseClient): Promise<PessoaComercial[]> {
  const { data } = await s.from('profiles').select('id, nome, area, avatar_path, role').eq('ativo', true).order('nome');
  return (data ?? []) as PessoaComercial[];
}

export async function carregarTabela(s: SupabaseClient): Promise<TabelaComercial> {
  const [servicos, precos, kits] = await Promise.all([
    s.from('comercial_servicos').select('*').order('ordem').order('nome'),
    s.from('comercial_precos').select('*'),
    s.from('comercial_kits').select('*').order('ordem').order('nome'),
  ]);
  return {
    servicos: (servicos.data ?? []) as ServicoComercial[],
    precos: numeros(precos.data as (PrecoComercial & Record<string, unknown>)[], ['valor', 'quantidade', 'praticado', 'franquia']) as PrecoComercial[],
    kits: numeros(kits.data as (KitComercial & Record<string, unknown>)[], ['taxa_conselho', 'capital_ate']) as KitComercial[],
  };
}

export async function carregarTextos(s: SupabaseClient): Promise<TextoComercial[]> {
  const { data } = await s.from('comercial_textos').select('*').order('ordem').order('titulo');
  return (data ?? []) as TextoComercial[];
}

export async function carregarPacotes(s: SupabaseClient, somenteAtivos = true): Promise<PacoteCnae[]> {
  let q = s.from('comercial_cnae_pacotes').select('*').order('ordem').order('titulo').limit(500);
  if (somenteAtivos) q = q.eq('ativo', true);
  const { data } = await q;
  return (data ?? []) as PacoteCnae[];
}

export async function carregarModelos(s: SupabaseClient, somenteAtivos = true): Promise<ModeloDiagnostico[]> {
  let q = s.from('comercial_diagnostico_modelos').select('*').order('ordem').order('nome');
  if (somenteAtivos) q = q.eq('ativo', true);
  const { data } = await q;
  return (data ?? []) as ModeloDiagnostico[];
}

/** Tabelas legais que o simulador usa (as mesmas das Ferramentas). */
export async function carregarTabelasLegais(s: SupabaseClient): Promise<TabelaFerramenta[]> {
  const { data } = await s
    .from('ferramentas_tabelas')
    .select('*')
    .in('chave', Object.keys(TABELAS_LEGAIS))
    .order('vigencia_inicio', { ascending: false });
  return (data ?? []) as TabelaFerramenta[];
}

/** Lista "Órgão" da Legalização: decide o conselho do processo na implantação. */
export async function carregarOrgaos(s: SupabaseClient): Promise<string[]> {
  const { data } = await s.from('legalizacao_opcoes').select('valor').eq('grupo', 'processo_orgao').eq('ativo', true);
  return (data ?? []).map((o) => (o as { valor: string }).valor);
}

const NUMEROS_PROPOSTA = [
  'mensal_tabela', 'mensal', 'mensal_referencia', 'pontual_tabela', 'pontual', 'pontual_referencia', 'pontual_repasse', 'faturamento_mensal', 'capital_social',
] as const;

export const arrumarProposta = (p: unknown): Proposta =>
  numeros([p as Proposta & Record<string, unknown>], [...NUMEROS_PROPOSTA])[0] as Proposta;

export async function carregarProposta(s: SupabaseClient, id: string): Promise<Proposta | null> {
  const { data } = await s.from('comercial_propostas').select('*').eq('id', id).maybeSingle();
  return data ? arrumarProposta(data) : null;
}

export async function carregarEventos(s: SupabaseClient, propostaId: string): Promise<EventoProposta[]> {
  const { data } = await s.from('comercial_proposta_eventos').select('*').eq('proposta_id', propostaId).order('created_at', { ascending: false }).limit(300);
  return (data ?? []) as EventoProposta[];
}

/** Colunas da lista de propostas (sem os textos longos). */
export const CAMPOS_LISTA =
  'id, ano, numero, codigo, versao, restrita, lead_id, empresa_id, cliente_nome, cliente_cnpj, contato, telefone, whatsapp, email, cidade, uf, segmento, motivo, regime, kit_nome, mensal_tabela, mensal, mensal_referencia, pontual_tabela, pontual, pontual_referencia, pontual_repasse, validade, retorno_em, retorno_hora, retorno_feito, responsavel_id, status, enviada_em, canal_envio, respondida_em, motivo_recusa, implantacao, criado_por_nome, excluida_em, created_at, updated_at';

export type PropostaLista = Pick<
  Proposta,
  | 'id' | 'ano' | 'numero' | 'codigo' | 'versao' | 'restrita' | 'lead_id' | 'empresa_id' | 'cliente_nome' | 'cliente_cnpj' | 'contato' | 'telefone' | 'whatsapp' | 'email'
  | 'cidade' | 'uf' | 'segmento' | 'motivo' | 'regime' | 'kit_nome' | 'mensal_tabela' | 'mensal' | 'mensal_referencia' | 'pontual_tabela' | 'pontual' | 'pontual_referencia'
  | 'pontual_repasse' | 'validade' | 'retorno_em' | 'retorno_hora' | 'retorno_feito' | 'responsavel_id' | 'status' | 'enviada_em' | 'canal_envio' | 'respondida_em'
  | 'motivo_recusa' | 'implantacao' | 'criado_por_nome' | 'excluida_em' | 'created_at' | 'updated_at'
>;

/** Todas as propostas (em páginas de 1.000, o limite da API). */
export async function carregarPropostas(s: SupabaseClient, lixeira = false): Promise<{ linhas: PropostaLista[]; erro: string | null }> {
  const linhas: PropostaLista[] = [];
  for (let de = 0; de < 20_000; de += 1000) {
    let q = s.from('comercial_propostas').select(CAMPOS_LISTA).order('created_at', { ascending: false }).range(de, de + 999);
    q = lixeira ? q.not('excluida_em', 'is', null) : q.is('excluida_em', null);
    const { data, error } = await q;
    if (error) return { linhas, erro: error.message };
    linhas.push(...(data ?? []).map((p) => arrumarProposta(p) as PropostaLista));
    if (!data || data.length < 1000) break;
  }
  return { linhas, erro: null };
}

export async function carregarDiagnostico(s: SupabaseClient, id: string): Promise<Diagnostico | null> {
  const { data } = await s.from('comercial_diagnosticos').select('*').eq('id', id).maybeSingle();
  return data ? (numeros([data as Diagnostico & Record<string, unknown>], ['percentual'])[0] as Diagnostico) : null;
}

export async function carregarSimulacao(s: SupabaseClient, id: string): Promise<Simulacao | null> {
  const { data } = await s.from('comercial_simulacoes').select('*').eq('id', id).maybeSingle();
  return (data as Simulacao | null) ?? null;
}

export async function carregarPlanejamento(s: SupabaseClient, id: string): Promise<Planejamento | null> {
  const { data } = await s.from('comercial_planejamentos').select('*').eq('id', id).maybeSingle();
  return (data as Planejamento | null) ?? null;
}

export const SEM_VINCULOS: VinculosComercial = { propostas: [], diagnosticos: [], simulacoes: [], planejamentos: [] };

export async function carregarVinculos(s: SupabaseClient, lead: string | null, empresa: string | null): Promise<VinculosComercial> {
  if (!lead && !empresa) return SEM_VINCULOS;
  const { data } = await s.rpc('comercial_vinculos', { p_lead: lead, p_empresa: empresa });
  return (data as VinculosComercial | null) ?? SEM_VINCULOS;
}

/* -------------------------------------------------------------------------- */
/* Cliente: lead da Prospecção, empresa da carteira ou contato novo            */
/* -------------------------------------------------------------------------- */

export interface ClienteComercial {
  origem: 'lead' | 'empresa' | 'novo';
  lead_id: string | null;
  empresa_id: string | null;
  nome: string;
  cnpj: string | null;
  contato: string | null;
  telefone: string | null;
  whatsapp: string | null;
  email: string | null;
  cidade: string | null;
  uf: string | null;
  segmento: string | null;
  tributacao: string | null;
  responsavel_id: string | null;
}

export const CLIENTE_VAZIO: ClienteComercial = {
  origem: 'novo', lead_id: null, empresa_id: null, nome: '', cnpj: null, contato: null, telefone: null, whatsapp: null, email: null,
  cidade: null, uf: null, segmento: null, tributacao: null, responsavel_id: null,
};

export async function clienteDoLead(s: SupabaseClient, id: string): Promise<ClienteComercial | null> {
  const { data } = await s
    .from('prospeccao_leads')
    .select('id, empresa, cnpj, segmento, contato, telefone, whatsapp, email, cidade, uf, responsavel_id, empresa_id')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const l = data as Record<string, string | null>;
  return {
    origem: 'lead', lead_id: l.id, empresa_id: l.empresa_id, nome: l.empresa ?? '', cnpj: l.cnpj, contato: l.contato, telefone: l.telefone,
    whatsapp: l.whatsapp, email: l.email, cidade: l.cidade, uf: l.uf, segmento: l.segmento, tributacao: null, responsavel_id: l.responsavel_id,
  };
}

export async function clienteDaEmpresa(s: SupabaseClient, id: string): Promise<ClienteComercial | null> {
  const { data } = await s.from('legalizacao_empresas').select('id, razao_social, cnpj, cidade, socio, tributacao').eq('id', id).maybeSingle();
  if (!data) return null;
  const e = data as Record<string, string | null>;
  // Se a empresa veio de um lead, o contato dele serve para falar com o cliente.
  const { data: leads } = await s.from('prospeccao_leads').select('id, contato, telefone, whatsapp, email, uf, segmento').eq('empresa_id', id).order('updated_at', { ascending: false }).limit(1);
  const l = (leads?.[0] ?? {}) as Record<string, string | null>;
  return {
    origem: 'empresa', lead_id: null, empresa_id: e.id, nome: e.razao_social ?? '', cnpj: e.cnpj, contato: l.contato ?? e.socio, telefone: l.telefone ?? null,
    whatsapp: l.whatsapp ?? null, email: l.email ?? null, cidade: e.cidade, uf: l.uf ?? null, segmento: l.segmento ?? null, tributacao: e.tributacao, responsavel_id: null,
  };
}
