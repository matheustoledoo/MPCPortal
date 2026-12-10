/**
 * Estrutura das abas do Contábil, tirada da planilha CHECK_LIST_MATRIZ (2026).
 *
 * É a "planta" usada pelo importador: cada coluna diz em que posição está na
 * planilha original (`origem`), que tipo de dado guarda e em que grupo de
 * cabeçalho aparece. Depois de importada, a estrutura mora no banco
 * (`contabil_abas` / `contabil_colunas`) e o administrador do Contábil a ajusta
 * pela tela — este arquivo só vale para a carga inicial.
 */

export type TipoColunaContabil =
  | 'texto' | 'longo' | 'numero' | 'moeda' | 'data' | 'mes' | 'lista' | 'status' | 'segredo' | 'soma' | 'prazo' | 'referencia';

export interface ColunaPlanta {
  chave: string;
  rotulo: string;
  tipo: TipoColunaContabil;
  /** Índice da coluna na planilha (A = 0). Ausente = coluna calculada. */
  origem?: number;
  grupo?: string;
  descricao?: string;
  opcoes?: string[];
  largura?: number;
  fixa?: boolean;
  campo_empresa?: 'codigo' | 'razao_social' | 'cnpj' | 'responsavel' | 'categoria';
  referencia?: string;
  formula?: Record<string, unknown>;
  visivel_padrao?: boolean;
}

export interface AbaPlanta {
  id: string;
  nome: string;
  descricao: string;
  tipo: 'matriz' | 'empresas' | 'lista' | 'referencia';
  /** Nome da aba na planilha. */
  planilha?: string;
  restrita?: boolean;
  colunas: ColunaPlanta[];
  conteudo?: unknown[];
}

const STATUS_CONFERENCIA = ['OK', 'NA', 'SM', 'S/M', 'N/A', 'PENDENTE'];
const SIM_NAO = ['SIM', 'NÃO', 'NA', 'N/A'];
const POSICAO = ['ENCERRADO', 'EM ANDAMENTO', 'PENDENTE', 'NÃO FAZER', 'SUSPENSO', 'BAIXADO', 'TRANSFERÊNCIA-SAÍDA', 'Sem movimento/ Encerrado'];
const RESPONSAVEIS = ['SABRINA', 'LUZIA', 'ANA CAROLINA', 'DANIELA', 'N/A'];
const TRIBUTACOES = ['SN', 'LP', 'LR', 'MEI', 'IMUNE/ISENTA', 'HÍBRIDO'];
const MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

/** Identificação da empresa nas abas que vêm da matriz. */
const IDENTIDADE: ColunaPlanta[] = [
  { chave: 'codigo', rotulo: 'Cód.', tipo: 'texto', campo_empresa: 'codigo', largura: 70, fixa: true },
  { chave: 'razao_social', rotulo: 'Empresa', tipo: 'texto', campo_empresa: 'razao_social', largura: 300, fixa: true },
  { chave: 'cnpj', rotulo: 'CNPJ', tipo: 'texto', campo_empresa: 'cnpj', largura: 160 },
];

const conciliacoes: [string, string, string][] = [
  ['capital_social', 'Capital social', 'Conferência — Item 6'],
  ['dre', 'DRE', 'Conferência — Item 6, passo 1'],
  ['faturamento', 'Faturamento', 'Item 6, passos 1 e 2'],
  ['impostos', 'Impostos', 'Item 6, passos 1 e 3'],
  ['entradas', 'Entradas', 'Item 6, passo 3'],
  ['cad_patrimonio', 'Cad. patrimônio', 'Item 6, passo 3; 9.4'],
  ['tomados', 'Tomados', 'Item 6, passo 3; 9.3'],
  ['despesas_fixas', 'Despesas fixas', 'Item 6, passos 1 e 21'],
  ['doc', 'DOC', 'Item 5'],
  ['parcelamento', 'Parcelamento', 'Item 6, passo 16'],
  ['aplic_irpj_csll', 'Aplic. IRPJ-CSLL', ''],
  ['situacao_fiscal', 'Situação fiscal', 'Item 6, passo 17; subitem 74'],
  ['formalizacao', 'Formalização', 'Item 6, passo 95'],
  ['saldos_part', 'Saldos-Part', 'Item 6, passo 95'],
  ['obrigacoes_acessorias', 'Obrigações acessórias', 'Item 6, passo 25.4'],
  ['distrib_lucros', 'Distrib. lucros', 'Ver manual Reinf — POP'],
  ['demonstrativos', 'Demonstrativos', 'Item 6, 25.1 e 25.2'],
];

export const ABAS: AbaPlanta[] = [
  {
    id: 'fechamento',
    nome: 'Fechamento (matriz)',
    descricao: 'Cadastro principal do Contábil: uma linha por empresa, com parâmetros, conciliações mensais e a posição do fechamento de cada mês.',
    tipo: 'matriz',
    planilha: 'FECHAMENTO ',
    colunas: [
      { chave: 'codigo', rotulo: 'Cód.', tipo: 'texto', origem: 0, campo_empresa: 'codigo', largura: 70, fixa: true },
      { chave: 'razao_social', rotulo: 'Empresa', tipo: 'texto', origem: 1, campo_empresa: 'razao_social', largura: 300, fixa: true },
      { chave: 'cnpj', rotulo: 'CNPJ', tipo: 'texto', origem: 2, campo_empresa: 'cnpj', largura: 160 },
      { chave: 'ie', rotulo: 'IE', tipo: 'texto', origem: 3, largura: 120 },
      { chave: 'tributacao', rotulo: 'Trib.', tipo: 'lista', origem: 4, opcoes: TRIBUTACOES, largura: 80 },
      { chave: 'uf', rotulo: 'UF', tipo: 'texto', origem: 5, largura: 60 },
      { chave: 'municipio', rotulo: 'Município', tipo: 'texto', origem: 6, largura: 140 },
      { chave: 'porte', rotulo: 'Porte', tipo: 'lista', origem: 7, opcoes: ['ME', 'EPP', 'DEMAIS'], largura: 80 },
      { chave: 'prioridade', rotulo: 'Priori./Status', tipo: 'status', origem: 8, opcoes: ['P0', 'P1', 'P2', 'P3', 'P4', 'SUSPENSA', 'BAIXADA', 'TRANSFERIDA', 'NÃO FAZER'], largura: 110, descricao: 'P1 crítica · P2 alta · P3 média · P4 baixa' },
      { chave: 'inicio', rotulo: 'Início', tipo: 'mes', origem: 9, largura: 90 },
      { chave: 'saida', rotulo: 'Saída/Baixa', tipo: 'mes', origem: 10, largura: 100 },
      { chave: 'data_abertura', rotulo: 'Data de abertura', tipo: 'data', origem: 11, largura: 110 },
      { chave: 'integracao_cliente', rotulo: 'Integração cliente × MPC', tipo: 'texto', origem: 12, largura: 150 },
      { chave: 'responsavel', rotulo: 'Responsável', tipo: 'lista', origem: 13, campo_empresa: 'responsavel', opcoes: RESPONSAVEIS, largura: 130 },
      { chave: 'atividade', rotulo: 'Atividade', tipo: 'texto', origem: 14, largura: 170 },
      { chave: 'rbt12', rotulo: 'RBT 12 (09/2026)', tipo: 'moeda', origem: 15, largura: 130 },
      { chave: 'rba', rotulo: 'RBA', tipo: 'moeda', origem: 16, largura: 120 },
      { chave: 'movimento', rotulo: 'Movimento 09/2026', tipo: 'status', origem: 17, opcoes: ['COM MOVIMENTO', 'SEM MOVIMENTO', 'N/A'], largura: 140 },
      { chave: 'funcionarios', rotulo: 'Funcionários', tipo: 'texto', origem: 18, largura: 170, descricao: 'Movimentação de empregados' },
      { chave: 'sistema_financeiro', rotulo: 'Sistema financeiro', tipo: 'texto', origem: 19, largura: 140 },
      { chave: 'contabilidade', rotulo: 'Contabilidade', tipo: 'texto', origem: 20, largura: 150 },
      { chave: 'volume', rotulo: 'Volume', tipo: 'status', origem: 21, opcoes: ['BAIXO', 'MEDIO', 'ALTA'], largura: 90 },
      { chave: 'status_caixa', rotulo: 'Status caixa', tipo: 'texto', origem: 22, largura: 110 },
      { chave: 'docs_contador_anterior', rotulo: 'Documentos contador anterior', tipo: 'texto', origem: 23, largura: 180 },
      { chave: 'parametros_contabil', rotulo: 'Parâmetros contábil', tipo: 'status', origem: 24, opcoes: SIM_NAO, largura: 110 },
      { chave: 'particularidades', rotulo: 'Particularidades das empresas', tipo: 'longo', origem: 25, largura: 260 },
      { chave: 'fechamento_recebido_por', rotulo: 'Fechamento recebido por?', tipo: 'texto', origem: 26, largura: 140 },
      { chave: 'ecd', rotulo: 'ECD', tipo: 'status', origem: 27, opcoes: SIM_NAO, grupo: 'Anuais — vide manual', largura: 70 },
      { chave: 'ecf', rotulo: 'ECF', tipo: 'status', origem: 28, opcoes: SIM_NAO, grupo: 'Anuais — vide manual', largura: 70 },
      { chave: 'livros_diario_razao', rotulo: 'Livros (PDF diário e razão)', tipo: 'status', origem: 29, opcoes: STATUS_CONFERENCIA, grupo: 'Anuais — vide manual', descricao: 'Item 6, 25.3', largura: 120 },
      { chave: 'declaracao_responsabilidade', rotulo: 'Declaração de responsabilidade', tipo: 'status', origem: 30, opcoes: STATUS_CONFERENCIA, grupo: 'Anuais — vide manual', descricao: 'Item 6, 25', largura: 130 },
      ...conciliacoes.map(([chave, rotulo, descricao], i): ColunaPlanta => ({
        chave: `conc_${chave}`, rotulo, tipo: 'status', origem: 31 + i, opcoes: STATUS_CONFERENCIA,
        grupo: 'Conciliações mensais — vide manual', descricao: descricao || undefined, largura: 100,
      })),
      ...MESES.map((mes, i): ColunaPlanta => ({
        chave: `fech_2026_${String(i + 1).padStart(2, '0')}`, rotulo: mes.charAt(0) + mes.slice(1).toLowerCase(), tipo: 'status',
        origem: 48 + i, opcoes: POSICAO, grupo: 'Posição do fechamento 2026', largura: 120,
      })),
      { chave: 'obs', rotulo: 'Observações', tipo: 'longo', origem: 60, largura: 260 },
    ],
  },
  {
    id: 'lucros_reinf',
    nome: 'Lucros e Reinf',
    descricao: 'Parâmetros da EFD-Reinf e distribuição de lucros por trimestre (1º tri até 15/05/2026 · 2º até 15/08/2026 · 3º até 16/11/2026 · 4º até 15/02/2027).',
    tipo: 'empresas',
    planilha: 'LUCROS-REINF',
    colunas: [
      ...IDENTIDADE,
      { chave: 'tributacao', rotulo: 'Tributação', tipo: 'referencia', referencia: 'tributacao', largura: 90, grupo: 'Parâmetros Reinf' },
      { chave: 'porte', rotulo: 'Porte', tipo: 'referencia', referencia: 'porte', largura: 80, grupo: 'Parâmetros Reinf' },
      { chave: 'socios', rotulo: 'Sócios', tipo: 'texto', origem: 5, largura: 80, grupo: 'Parâmetros Reinf' },
      { chave: 'id_socios', rotulo: 'ID sócios', tipo: 'longo', origem: 6, largura: 230, grupo: 'Parâmetros Reinf' },
      { chave: 'inicio_mpc', rotulo: 'Início MPC', tipo: 'mes', origem: 7, largura: 100, grupo: 'Parâmetros Reinf' },
      { chave: 'processada_dp', rotulo: 'Processada no DP', tipo: 'texto', origem: 8, largura: 110, grupo: 'Parâmetros Reinf' },
      { chave: 'situacao', rotulo: 'Saída/Baixa', tipo: 'texto', origem: 9, largura: 120, grupo: 'Parâmetros Reinf' },
      { chave: 'responsavel_reinf', rotulo: 'Responsável', tipo: 'texto', origem: 10, largura: 120, grupo: 'Parâmetros Reinf' },
      { chave: 'movimento', rotulo: 'Com/sem movimento', tipo: 'referencia', referencia: 'movimento', largura: 130, grupo: 'Parâmetros Reinf', descricao: 'Vem da coluna "Movimento" da matriz' },
      { chave: 'fat_1tri', rotulo: 'Faturamento 1º tri', tipo: 'moeda', origem: 12, largura: 120, grupo: '1º tri 2026 — entrega até 15/05/2026', visivel_padrao: false },
      { chave: 'dist_2026_01', rotulo: 'Janeiro', tipo: 'moeda', origem: 13, largura: 110, grupo: '1º tri 2026 — entrega até 15/05/2026' },
      { chave: 'dist_2026_02', rotulo: 'Fevereiro', tipo: 'moeda', origem: 14, largura: 110, grupo: '1º tri 2026 — entrega até 15/05/2026' },
      { chave: 'dist_2026_03', rotulo: 'Março', tipo: 'moeda', origem: 15, largura: 110, grupo: '1º tri 2026 — entrega até 15/05/2026' },
      { chave: 'reinf_1tri', rotulo: '1º tri — Reinf', tipo: 'status', origem: 16, opcoes: ['SIM', 'NÃO', 'VERIFICAR', 'FAZER'], largura: 100, grupo: '1º tri 2026 — entrega até 15/05/2026' },
      { chave: 'fat_2tri', rotulo: 'Faturamento 2º tri', tipo: 'moeda', origem: 17, largura: 120, grupo: '2º tri 2026 — entrega até 15/08/2026', visivel_padrao: false },
      { chave: 'dist_2026_04', rotulo: 'Abril', tipo: 'moeda', origem: 18, largura: 110, grupo: '2º tri 2026 — entrega até 15/08/2026' },
      { chave: 'dist_2026_05', rotulo: 'Maio', tipo: 'moeda', origem: 19, largura: 110, grupo: '2º tri 2026 — entrega até 15/08/2026' },
      { chave: 'dist_2026_06', rotulo: 'Junho', tipo: 'moeda', origem: 20, largura: 110, grupo: '2º tri 2026 — entrega até 15/08/2026' },
      { chave: 'reinf_2tri', rotulo: '2º tri — Reinf', tipo: 'status', origem: 21, opcoes: ['SIM', 'NÃO'], largura: 100, grupo: '2º tri 2026 — entrega até 15/08/2026' },
      { chave: 'fat_3tri', rotulo: 'Faturamento 3º tri', tipo: 'moeda', origem: 22, largura: 120, grupo: '3º tri 2026 — entrega até 16/11/2026' },
      { chave: 'dist_2026_07', rotulo: 'Julho', tipo: 'moeda', origem: 23, largura: 110, grupo: '3º tri 2026 — entrega até 16/11/2026' },
      { chave: 'dist_2026_08', rotulo: 'Agosto', tipo: 'moeda', origem: 24, largura: 110, grupo: '3º tri 2026 — entrega até 16/11/2026' },
      { chave: 'dist_2026_09', rotulo: 'Setembro', tipo: 'moeda', origem: 25, largura: 110, grupo: '3º tri 2026 — entrega até 16/11/2026' },
      { chave: 'reinf_3tri', rotulo: '3º tri — Reinf', tipo: 'status', origem: 26, opcoes: ['SIM', 'NÃO', 'AGUARDANDO LEGALIZAÇÃO'], largura: 110, grupo: '3º tri 2026 — entrega até 16/11/2026' },
      { chave: 'pendencia_fiscal_3tri', rotulo: 'Pendência fiscal 3º tri', tipo: 'status', origem: 27, opcoes: ['SIM', 'NÃO', 'TRANSFERIDA', 'SUSPENSA', 'BAIXADA'], largura: 130, grupo: '3º tri 2026 — entrega até 16/11/2026' },
      { chave: 'validacao_ecac_3tri', rotulo: 'Validação e-CAC — EFD-Reinf 3º tri', tipo: 'status', origem: 28, opcoes: ['SIM', 'NÃO', 'N/A', 'RETIFICAR', 'NA MATRIZ'], largura: 150, grupo: '3º tri 2026 — entrega até 16/11/2026' },
      { chave: 'fat_4tri', rotulo: 'Faturamento 4º tri', tipo: 'moeda', origem: 29, largura: 120, grupo: '4º tri 2026 — entrega até 15/02/2027' },
      { chave: 'dist_2026_10', rotulo: 'Outubro', tipo: 'moeda', origem: 30, largura: 110, grupo: '4º tri 2026 — entrega até 15/02/2027' },
      { chave: 'dist_2026_11', rotulo: 'Novembro', tipo: 'moeda', origem: 31, largura: 110, grupo: '4º tri 2026 — entrega até 15/02/2027' },
      { chave: 'dist_2026_12', rotulo: 'Dezembro', tipo: 'moeda', origem: 32, largura: 110, grupo: '4º tri 2026 — entrega até 15/02/2027' },
      { chave: 'reinf_4tri', rotulo: '4º tri — Reinf', tipo: 'status', origem: 33, opcoes: ['SIM', 'NÃO'], largura: 100, grupo: '4º tri 2026 — entrega até 15/02/2027' },
      { chave: 'pendencia_fiscal_4tri', rotulo: 'Pendência fiscal', tipo: 'status', origem: 34, opcoes: ['SIM', 'NÃO'], largura: 110, grupo: '4º tri 2026 — entrega até 15/02/2027' },
      { chave: 'processado_dp_4tri', rotulo: 'Processado no DP', tipo: 'texto', origem: 35, largura: 150, grupo: '4º tri 2026 — entrega até 15/02/2027' },
      { chave: 'lucro_acumulado_anteriores', rotulo: 'Lucro acumulado (anos anteriores)', tipo: 'moeda', origem: 36, largura: 140, grupo: 'Lucros' },
      { chave: 'resultado_exercicio', rotulo: 'Resultado do exercício (DRE)', tipo: 'moeda', origem: 37, largura: 140, grupo: 'Lucros' },
      { chave: 'total_distribuido_ano', rotulo: 'Total distribuído no ano', tipo: 'moeda', origem: 38, largura: 140, grupo: 'Lucros' },
      { chave: 'lucro_acum_proximo', rotulo: 'Lucro acumulado próximo exercício', tipo: 'moeda', origem: 39, largura: 150, grupo: 'Lucros' },
    ],
  },
  {
    id: 'faturamento',
    nome: 'Faturamento',
    descricao: 'Faturamento mensal (Simples Nacional) de 2026, com total do ano somado automaticamente.',
    tipo: 'empresas',
    planilha: 'FATURAMENTO',
    colunas: [
      ...IDENTIDADE,
      { chave: 'tributacao', rotulo: 'Trib.', tipo: 'referencia', referencia: 'tributacao', largura: 70 },
      { chave: 'prioridade', rotulo: 'Status', tipo: 'referencia', referencia: 'prioridade', largura: 90 },
      { chave: 'atividade', rotulo: 'Atividade', tipo: 'referencia', referencia: 'atividade', largura: 150 },
      ...Array.from({ length: 12 }, (_, i): ColunaPlanta => ({
        chave: `fat_2026_${String(i + 1).padStart(2, '0')}`, rotulo: `${String(i + 1).padStart(2, '0')}/2026`, tipo: 'moeda',
        origem: i < 9 ? 7 + i : undefined, largura: 110, grupo: 'Faturamento 2026',
      })),
      {
        chave: 'total_2026', rotulo: 'Total 2026', tipo: 'soma', largura: 130, grupo: 'Faturamento 2026',
        formula: { colunas: Array.from({ length: 12 }, (_, i) => `fat_2026_${String(i + 1).padStart(2, '0')}`) },
        descricao: 'Soma automática dos meses',
      },
      { chave: 'observacoes', rotulo: 'Observações', tipo: 'longo', origem: 17, largura: 260 },
    ],
  },
  {
    id: 'transferidas',
    nome: 'Transferidas',
    descricao: 'Empresas transferidas para outro escritório: dados de cadastro, data da transferência e situação dos fechamentos.',
    tipo: 'lista',
    planilha: 'TRANSFERIDAS ',
    colunas: [
      { chave: 'codigo', rotulo: 'Cód.', tipo: 'texto', origem: 0, largura: 70, fixa: true },
      { chave: 'razao_social', rotulo: 'Empresa', tipo: 'texto', origem: 1, largura: 300, fixa: true },
      { chave: 'cnpj', rotulo: 'CNPJ', tipo: 'texto', origem: 2, largura: 160 },
      { chave: 'ie', rotulo: 'IE', tipo: 'texto', origem: 3, largura: 120 },
      { chave: 'tributacao', rotulo: 'Trib.', tipo: 'lista', origem: 4, opcoes: TRIBUTACOES, largura: 80 },
      { chave: 'uf', rotulo: 'UF', tipo: 'texto', origem: 5, largura: 60 },
      { chave: 'municipio', rotulo: 'Município', tipo: 'texto', origem: 6, largura: 130 },
      { chave: 'inicio', rotulo: 'Início', tipo: 'data', origem: 7, largura: 100 },
      { chave: 'data_abertura', rotulo: 'Data de abertura', tipo: 'data', origem: 8, largura: 110 },
      { chave: 'data_transferencia', rotulo: 'Data da transferência', tipo: 'data', origem: 9, largura: 130 },
      { chave: 'regime', rotulo: 'Regime', tipo: 'texto', origem: 10, largura: 220 },
      { chave: 'nome_fantasia', rotulo: 'Nome fantasia', tipo: 'texto', origem: 11, largura: 200 },
      { chave: 'fone', rotulo: 'Fone', tipo: 'texto', origem: 12, largura: 120 },
      { chave: 'nire', rotulo: 'NIRE', tipo: 'texto', origem: 13, largura: 120 },
      { chave: 'insc_municipal', rotulo: 'Insc. municipal', tipo: 'texto', origem: 14, largura: 120 },
      { chave: 'dt_insc_municipal', rotulo: 'Dt. insc. municipal', tipo: 'data', origem: 15, largura: 120, visivel_padrao: false },
      { chave: 'ativa', rotulo: 'Ativa?', tipo: 'texto', origem: 16, largura: 80 },
      { chave: 'motivo_cancelamento', rotulo: 'Motivo do cancelamento', tipo: 'texto', origem: 17, largura: 200 },
      { chave: 'fechamentos', rotulo: 'Fechamentos', tipo: 'status', origem: 18, opcoes: ['CONCLUIDO', 'PENDENTE'], largura: 110 },
    ],
  },
  {
    id: 'baixadas',
    nome: 'Baixadas',
    descricao: 'Empresas baixadas e os prazos das declarações de extinção, calculados pela data da baixa e pela tributação (regras da aba Prazos de entrega).',
    tipo: 'lista',
    planilha: 'BAIXADAS ',
    colunas: [
      { chave: 'codigo', rotulo: 'Cód.', tipo: 'texto', origem: 0, largura: 70, fixa: true },
      { chave: 'razao_social', rotulo: 'Empresa', tipo: 'texto', origem: 1, largura: 280, fixa: true },
      { chave: 'cnpj', rotulo: 'CNPJ', tipo: 'texto', origem: 2, largura: 160 },
      { chave: 'ie', rotulo: 'IE', tipo: 'texto', origem: 3, largura: 110 },
      { chave: 'tributacao', rotulo: 'Trib.', tipo: 'lista', origem: 4, opcoes: TRIBUTACOES, largura: 70 },
      { chave: 'uf', rotulo: 'UF', tipo: 'texto', origem: 5, largura: 60 },
      { chave: 'municipio', rotulo: 'Município', tipo: 'texto', origem: 6, largura: 120 },
      { chave: 'inicio', rotulo: 'Início', tipo: 'data', origem: 7, largura: 100 },
      { chave: 'data_abertura', rotulo: 'Data de abertura', tipo: 'data', origem: 8, largura: 110 },
      { chave: 'data_baixa', rotulo: 'Data da baixa', tipo: 'data', origem: 9, largura: 110 },
      { chave: 'prazo_defis', rotulo: 'Prazo DEFIS / DASN-SIMEI', tipo: 'prazo', formula: { regra: 'defis', data: 'data_baixa', tributacao: 'tributacao' }, largura: 130, grupo: 'Simples / MEI' },
      { chave: 'defis_entregue', rotulo: 'Declaração entregue — DEFIS', tipo: 'texto', origem: 13, largura: 160, grupo: 'Simples / MEI' },
      { chave: 'prazo_ecd', rotulo: 'Prazo ECD', tipo: 'prazo', formula: { regra: 'ecd', data: 'data_baixa', tributacao: 'tributacao' }, largura: 100, grupo: 'ECD' },
      { chave: 'ecd_entregue', rotulo: 'Declaração entregue — ECD', tipo: 'texto', origem: 15, largura: 160, grupo: 'ECD' },
      { chave: 'prazo_ecf', rotulo: 'Prazo ECF', tipo: 'prazo', formula: { regra: 'ecf', data: 'data_baixa', tributacao: 'tributacao' }, largura: 100, grupo: 'ECF' },
      { chave: 'ecf_entregue', rotulo: 'Declaração entregue — ECF', tipo: 'texto', origem: 17, largura: 160, grupo: 'ECF' },
      { chave: 'prazo_efd_contribuicoes', rotulo: 'Prazo EFD-Contribuições', tipo: 'texto', origem: 18, largura: 130, grupo: 'EFD-Contribuições', descricao: 'Informado manualmente' },
      { chave: 'efd_entregue', rotulo: 'Declaração entregue — EFD-Contribuições', tipo: 'texto', origem: 19, largura: 180, grupo: 'EFD-Contribuições' },
      { chave: 'prazo_reinf', rotulo: 'Prazo Reinf — distribuição de lucros', tipo: 'prazo', formula: { regra: 'reinf_lucros', data: 'data_baixa', tributacao: 'tributacao' }, largura: 150, grupo: 'Reinf' },
      { chave: 'reinf_entregue', rotulo: 'Reinf — distribuição de lucros', tipo: 'texto', origem: 21, largura: 180, grupo: 'Reinf' },
      { chave: 'observacao', rotulo: 'Observação', tipo: 'longo', origem: 22, largura: 240 },
    ],
  },
  {
    id: 'senhas',
    nome: 'Senhas — sistemas financeiros',
    descricao: 'Acessos aos sistemas financeiros dos clientes. Aba restrita: só aparece para quem o administrador do Contábil liberar, e cada senha revelada fica registrada na auditoria.',
    tipo: 'empresas',
    planilha: 'SENHAS SISTEMAS FINANCEIROS',
    restrita: true,
    colunas: [
      ...IDENTIDADE.slice(0, 2),
      { chave: 'site', rotulo: 'Site', tipo: 'texto', origem: 2, largura: 260 },
      { chave: 'login', rotulo: 'Login', tipo: 'segredo', origem: 3, largura: 200 },
      { chave: 'senha', rotulo: 'Senha', tipo: 'segredo', origem: 4, largura: 200 },
    ],
  },
  {
    id: 'patrimonios',
    nome: 'Patrimônios',
    descricao: 'Empresas com controle de patrimônio (cadastro patrimonial).',
    tipo: 'lista',
    planilha: 'PATRIMONIOS ',
    colunas: [
      { chave: 'codigo', rotulo: 'Cód.', tipo: 'texto', origem: 0, largura: 70, fixa: true },
      { chave: 'razao_social', rotulo: 'Empresa', tipo: 'texto', origem: 1, largura: 340, fixa: true },
      { chave: 'observacao', rotulo: 'Observação', tipo: 'longo', largura: 260 },
    ],
  },
  {
    id: 'legendas',
    nome: 'Legendas',
    descricao: 'Significado das cores, prioridades e códigos de conferência usados na planilha.',
    tipo: 'referencia',
    colunas: [],
    conteudo: [
      { id: 'l1', tipo: 'titulo', texto: 'Situação da empresa (cor da linha)' },
      { id: 'l2', tipo: 'texto', texto: 'Roxo — serviços suspensos\nAzul — demandas mensais\nVermelho — baixadas\nAzul-claro — MEI\nLaranja — não fazemos a contabilidade\nCinza — transferidas' },
      { id: 'l3', tipo: 'titulo', texto: 'Prioridades' },
      { id: 'l4', tipo: 'texto', texto: 'P1 — crítica\nP2 — alta\nP3 — média\nP4 — baixa' },
      { id: 'l5', tipo: 'titulo', texto: 'Conciliações mensais (vide manual)' },
      { id: 'l6', tipo: 'texto', texto: 'OK — conferência realizada / cadastro feito ou preenchido conforme o manual\nSM — sem movimento\nNA — não se aplica' },
    ],
  },
  {
    id: 'prazos_entrega',
    nome: 'Prazos de entrega',
    descricao: 'Prazos das declarações no encerramento da empresa (transcrição da aba PRAZOS DE ENTREGA). São as regras usadas nos prazos calculados da aba Baixadas.',
    tipo: 'referencia',
    colunas: [],
    conteudo: [
      { id: 'p1', tipo: 'titulo', texto: 'ECD — extinção, cisão, fusão ou incorporação' },
      { id: 'p2', tipo: 'texto', texto: 'IN RFB nº 2.003/2021, art. 5º, § 3º (redação da IN RFB nº 2.142/2023):\nI — evento entre janeiro e maio: até o último dia útil de junho do mesmo ano;\nII — evento entre junho e dezembro: até o último dia útil do mês seguinte ao do evento.\n§ 4º — não se aplica à incorporadora quando incorporadora e incorporada estavam sob o mesmo controle societário desde o ano-calendário anterior.' },
      { id: 'p3', tipo: 'titulo', texto: 'ECF — extinção, cisão, fusão ou incorporação' },
      { id: 'p4', tipo: 'texto', texto: 'IN RFB nº 2.004/2021, art. 3º, § 2º:\nI — evento entre janeiro e abril: até o último dia útil de julho do mesmo ano;\nII — evento entre maio e dezembro: até o último dia útil do 3º mês seguinte ao do evento.\nPrazo encerra às 23h59min59s (horário de Brasília) do dia fixado. Assinatura com certificado ICP-Brasil.' },
      { id: 'p5', tipo: 'titulo', texto: 'DEFIS (Simples Nacional) e DASN-SIMEI (MEI) — extinção' },
      { id: 'p6', tipo: 'texto', texto: 'Até o último dia do mês de junho, quando o evento ocorrer no primeiro quadrimestre (janeiro a abril);\naté o último dia do mês seguinte ao do evento, nos demais casos.' },
      { id: 'p7', tipo: 'titulo', texto: 'EFD-Reinf — distribuição de lucros' },
      { id: 'p8', tipo: 'texto', texto: 'A planilha usava como referência o próprio mês da baixa. Confira o prazo do evento de encerramento no manual da EFD-Reinf.' },
      { id: 'p9', tipo: 'destaque', tom: 'atencao', texto: 'Diferença encontrada na migração: na planilha original, o prazo da ECD era calculado sempre como o mês seguinte ao da baixa. O portal aplica a regra transcrita acima (baixa de janeiro a maio → junho). Confira as baixas desse período.' },
    ],
  },
];
