/** Tipos do módulo Comercial (migrations 0043 e 0044). */

import type { AnexoArquivo } from '@/types/banco';

export type RegimeComercial = 'mei' | 'simples' | 'presumido' | 'real';
export type GrupoServico = 'mensal' | 'pontual';
export type NaturezaServico = 'honorario' | 'repasse';
export type MotivoProposta = 'abertura' | 'transferencia' | 'alteracao' | 'encerramento' | 'avulso' | 'reajuste';
export type StatusProposta = 'rascunho' | 'enviada' | 'em_negociacao' | 'aceita' | 'recusada' | 'cancelada';

/* ------------------------------ Tabelas de apoio ------------------------------ */

export interface ServicoComercial {
  id: string;
  chave: string;
  nome: string;
  grupo: GrupoServico;
  natureza: NaturezaServico;
  escopo: string;
  observacao: string;
  motivos: MotivoProposta[];
  motivos_opcional: MotivoProposta[];
  exige_local: boolean;
  processo_tipo: string | null;
  processo_orgao: string | null;
  ordem: number;
  ativo: boolean;
  updated_at: string;
}

export interface PrecoComercial {
  id: string;
  servico_id: string;
  regime: RegimeComercial;
  valor: number;
  quantidade: number;
  praticado: number;
  cobranca: 'fixo' | 'por_funcionario';
  franquia: number;
  /** Falso quando a casa não oferece o serviço neste regime. */
  ativo: boolean;
  updated_at: string;
}

export interface KitComercial {
  id: string;
  chave: string;
  nome: string;
  conselho_sigla: string | null;
  conselho_nome: string | null;
  taxa_conselho: number | null;
  capital_ate: number | null;
  conselho_obs: string;
  servicos: string[];
  conferir: string;
  ano_referencia: number | null;
  cnae_pacote_id: string | null;
  ordem: number;
  ativo: boolean;
}

export type CanalTexto = 'whatsapp' | 'email' | 'proposta';
export type MomentoTexto =
  | 'envio' | 'retorno' | 'validade' | 'aceite' | 'recusa' | 'apresentacao' | 'condicoes' | 'contrato' | 'diagnostico' | 'outro';

export interface TextoComercial {
  id: string;
  chave: string;
  titulo: string;
  canal: CanalTexto;
  momento: MomentoTexto;
  corpo: string;
  sugestao: boolean;
  ordem: number;
  ativo: boolean;
  updated_at: string;
}

export interface ItemCnae {
  codigo: string;
  descricao: string;
  anexos?: string[];
  principal?: boolean;
  dispensa?: boolean;
  rt?: string;
  crea?: string;
  obs?: string;
  conferir?: string;
}

export interface PacoteCnae {
  id: string;
  titulo: string;
  area: string | null;
  itens: ItemCnae[];
  observacao: string;
  origem: 'planilha' | 'portal';
  ordem: number;
  ativo: boolean;
  texto_busca: string;
  updated_at: string;
}

/* --------------------------------- Diagnóstico -------------------------------- */

export interface PerguntaDiagnostico {
  id: string;
  texto: string;
  /** O que fazer quando a nota é baixa (sugestão, editável). */
  acao?: string;
}

export interface DimensaoDiagnostico {
  id: string;
  nome: string;
  curto?: string;
  objetivo?: string;
  perguntas: PerguntaDiagnostico[];
}

export interface EstruturaDiagnostico {
  escala: { nota: number; texto: string }[];
  /** `ate` = limite da faixa em % do máximo de pontos. */
  niveis: { nome: string; caracteristica: string; ate: number }[];
  situacoes: { critico_ate: number; atencao_ate: number };
  dimensoes: DimensaoDiagnostico[];
  reflexoes: string[];
  conclusao?: string;
}

export interface ModeloDiagnostico {
  id: string;
  nome: string;
  segmento: string | null;
  descricao: string;
  estrutura: EstruturaDiagnostico;
  origem: 'planilha' | 'portal';
  ordem: number;
  ativo: boolean;
  updated_at: string;
}

export type SituacaoDimensao = 'critico' | 'atencao' | 'adequado' | 'sem_resposta';

export interface ResultadoDimensao {
  id: string;
  nome: string;
  pontos: number;
  maximo: number;
  percentual: number;
  respondidas: number;
  perguntas: number;
  situacao: SituacaoDimensao;
}

export interface ResultadoDiagnostico {
  pontos: number;
  maximo: number;
  percentual: number;
  respondidas: number;
  perguntas: number;
  nivel: string | null;
  caracteristica: string | null;
  dimensoes: ResultadoDimensao[];
}

export interface AcaoPlano {
  id: string;
  dimensao: string;
  pergunta: string | null;
  acao: string;
  prazo: string | null;
  responsavel_id: string | null;
  tarefa_id: string | null;
}

interface Autoria {
  criado_por: string | null;
  criado_por_nome: string | null;
  atualizado_por: string | null;
  atualizado_por_nome: string | null;
  excluida_em: string | null;
  created_at: string;
  updated_at: string;
}

export interface Diagnostico extends Autoria {
  id: string;
  modelo_id: string | null;
  lead_id: string | null;
  empresa_id: string | null;
  cliente_nome: string;
  segmento: string | null;
  participantes: string;
  data: string;
  responsavel_id: string | null;
  status: 'em_andamento' | 'concluido';
  estrutura: EstruturaDiagnostico;
  respostas: Record<string, number>;
  comentarios: Record<string, string>;
  reflexoes: Record<string, string>;
  parecer: string;
  plano: AcaoPlano[];
  resultado: ResultadoDiagnostico;
  pontos: number;
  maximo: number;
  respondidas: number;
  perguntas: number;
  percentual: number;
  nivel: string | null;
}

/* ----------------------------- Simulação e planejamento ----------------------- */

export interface Simulacao extends Autoria {
  id: string;
  titulo: string;
  cliente_nome: string | null;
  lead_id: string | null;
  empresa_id: string | null;
  ano: number;
  entrada: Record<string, unknown>;
  resultado: Record<string, unknown>;
  observacoes: string;
}

export interface LinhaPlanejamento {
  id: string;
  /** Chave das linhas da planilha original; vazio nas linhas criadas à mão. */
  chave: string;
  rotulo: string;
  tipo: 'receita' | 'custo' | 'despesa';
  /** Como a linha gera encargos: salário (CLT), autônomo, pró-labore ou nenhum. */
  encargo: 'nenhum' | 'folha' | 'autonomo' | 'prolabore';
  /** Entra como despesa no Lucro Real. */
  dedutivel: boolean;
  /** Dá crédito de PIS/Cofins (até 2026). */
  credito_ate_2026: boolean;
  /** Quanto da alíquota cheia de CBS/IBS vira crédito a partir de 2027 (0 a 100%). */
  credito_2027: number;
  /** 12 meses, de janeiro a dezembro. */
  valores: number[];
  obs: string;
}

export interface Planejamento extends Autoria {
  id: string;
  titulo: string;
  cliente_nome: string;
  lead_id: string | null;
  empresa_id: string | null;
  ano: number;
  linhas: LinhaPlanejamento[];
  premissas: Record<string, unknown>;
  resultado: Record<string, unknown>;
  parecer: string;
}

/* ----------------------------------- Proposta --------------------------------- */

export interface ItemProposta {
  id: string;
  /** Chave do serviço de origem (vazio em item livre). */
  servico: string;
  grupo: GrupoServico;
  natureza: NaturezaServico;
  descricao: string;
  /** Escopo impresso na proposta. */
  detalhe: string;
  quantidade: number;
  unitario: number;
  /** Total pela tabela cheia. */
  tabela: number;
  /** Total cobrado. */
  valor: number;
  /** Total praticado na tabela quando o item foi montado (para avisar desconto além do praticado). */
  referencia: number;
  obs: string;
  opcional: boolean;
  processo_tipo?: string | null;
  processo_orgao?: string | null;
}

export interface CnaeProposta {
  codigo: string;
  descricao: string;
  anexo?: string;
  principal?: boolean;
}

export interface MostrarProposta {
  /** Mostra o valor de tabela riscado ao lado do valor cobrado. */
  desconto?: boolean;
  escopo?: boolean;
  cnaes?: boolean;
  simulacao?: boolean;
  diagnostico?: boolean;
  assinatura?: boolean;
}

export interface Implantacao {
  em?: string;
  por?: string;
  por_nome?: string;
  empresa_id?: string;
  empresa_nome?: string;
  empresa_nova?: boolean;
  /** Incluída na matriz do Contábil. */
  contabil?: boolean;
  processos?: { id: string; titulo: string }[];
  integracao_id?: string;
  tarefas?: { id: string; titulo: string }[];
  honorario?: boolean;
  honorario_competencia?: string;
}

export interface Proposta extends Autoria {
  id: string;
  ano: number;
  numero: number;
  codigo: string;
  versao: number;
  restrita: boolean;
  lead_id: string | null;
  empresa_id: string | null;
  cliente_nome: string;
  cliente_cnpj: string | null;
  contato: string | null;
  telefone: string | null;
  whatsapp: string | null;
  email: string | null;
  cidade: string | null;
  uf: string | null;
  segmento: string | null;
  motivo: MotivoProposta;
  regime: RegimeComercial;
  kit_id: string | null;
  kit_nome: string | null;
  com_local: boolean;
  funcionarios: number;
  faturamento_mensal: number | null;
  capital_social: number | null;
  cnaes: CnaeProposta[];
  itens: ItemProposta[];
  mensal_tabela: number;
  mensal: number;
  mensal_referencia: number;
  pontual_tabela: number;
  pontual: number;
  pontual_referencia: number;
  pontual_repasse: number;
  apresentacao: string;
  condicoes: string;
  observacoes: string;
  nota_interna: string;
  mostrar: MostrarProposta;
  anexos: AnexoArquivo[];
  validade: string | null;
  retorno_em: string | null;
  retorno_hora: string | null;
  retorno_feito: boolean;
  atividade_id: string | null;
  responsavel_id: string | null;
  status: StatusProposta;
  enviada_em: string | null;
  canal_envio: string | null;
  respondida_em: string | null;
  motivo_recusa: string | null;
  diagnostico_id: string | null;
  simulacao_id: string | null;
  planejamento_id: string | null;
  implantacao: Implantacao;
}

export type TipoEventoProposta =
  | 'criada' | 'alterada' | 'enviada' | 'contato' | 'retorno' | 'nota' | 'aceita' | 'recusada' | 'cancelada' | 'reaberta' | 'implantacao';

export interface EventoProposta {
  id: string;
  proposta_id: string;
  tipo: TipoEventoProposta;
  descricao: string;
  dados: Record<string, unknown>;
  criado_por: string | null;
  criado_por_nome: string | null;
  created_at: string;
}

/** Retorno de `comercial_vinculos`: o que já existe para um lead ou empresa. */
export interface VinculosComercial {
  propostas: { id: string; codigo: string; titulo: string; status: StatusProposta; mensal: number; pontual: number; validade: string | null; motivo: MotivoProposta; regime: RegimeComercial; implantada: boolean; data: string }[];
  diagnosticos: { id: string; titulo: string; status: Diagnostico['status']; percentual: number; nivel: string | null; pontos: number; maximo: number; data: string }[];
  simulacoes: { id: string; titulo: string; ano: number; melhor: string | null; data: string }[];
  planejamentos: { id: string; titulo: string; ano: number; melhor: string | null; data: string }[];
}

/** Retorno de `comercial_faturamento` (receita lançada no Contábil). */
export interface FaturamentoContabil {
  permitido: boolean;
  encontrada?: boolean;
  ano?: number;
  meses?: (number | null)[];
  acumulado12?: number | null;
  meses_com_valor?: number;
  ultimo?: string | null;
}

export interface IndicadoresComercial {
  total: number;
  periodo: { criadas: number; enviadas: number; aceitas: number; recusadas: number; reajustes: number; mensal: number; pontual: number; ticket: number | null; dias_resposta: number | null; taxa: number | null };
  abertas: {
    rascunhos: number; esperando: number; mensal: number; pontual: number; vencidas: number; vencendo: number; sem_retorno: number;
    retorno_atrasado: number; retorno_hoje: number; abaixo_praticado: number; a_implantar: number;
  };
  desconto: { tabela: number; mensal: number };
  por_regime: { chave: RegimeComercial; total: number; aceitas: number; mensal: number }[];
  por_motivo: { chave: MotivoProposta; total: number; aceitas: number }[];
  por_segmento: { chave: string; total: number; aceitas: number; mensal: number }[];
  por_responsavel: { id: string | null; nome: string; abertas: number; enviadas: number; aceitas: number; recusadas: number; mensal: number }[];
  motivos_recusa: { rotulo: string; total: number }[];
  por_mes: { mes: string; enviadas: number; aceitas: number; recusadas: number; mensal: number; pontual: number; meta: number | null; meta_clientes: number | null }[];
  agenda: { id: string; codigo: string; cliente: string; data: string; hora: string | null; mensal: number; pontual: number; contato: string | null; responsavel_id: string | null }[];
  vencendo: { id: string; codigo: string; cliente: string; validade: string; mensal: number; pontual: number }[];
  implantar: { id: string; codigo: string; cliente: string; mensal: number; pontual: number; aceita_em: string | null }[];
  diagnosticos: { total: number; periodo: number; em_andamento: number; media: number | null };
  simulacoes: number;
  planejamentos: number;
  leads_sem_proposta: { total: number; lista: { id: string; empresa: string; contato: string | null; etapa: string; segmento: string | null }[] };
}

/** Linha de `comercial_carteira` (só administrador). */
export interface ClienteCarteira {
  id: string;
  codigo: string | null;
  razao_social: string;
  cnpj: string | null;
  cidade: string | null;
  socio: string | null;
  tipo: string | null;
  tributacao: string | null;
  desde: string | null;
  honorario: number | null;
  competencia: string | null;
  competencia_label: string | null;
  faturamento: number | null;
  faturamento_meses: number;
  faturamento_ultimo: string | null;
  proposta_id: string | null;
  proposta_codigo: string | null;
  proposta_status: StatusProposta | null;
}

/** O que a pessoa pode fazer aqui e nos módulos ligados (montado no servidor). */
export interface PermissoesComercial {
  editar: boolean;
  excluir: boolean;
  tabelas: boolean;
  admin: boolean;
  prospeccao: boolean;
  editarProspeccao: boolean;
  legalizacao: boolean;
  criarEmpresas: boolean;
  processos: boolean;
  criarProcessos: boolean;
  integracao: boolean;
  tarefas: boolean;
  contabil: boolean;
  ferramentas: boolean;
  opcoes: boolean;
}
