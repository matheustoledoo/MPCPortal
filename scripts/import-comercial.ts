/**
 * PortalMPC — carga do Comercial a partir das planilhas do escritório
 * ===================================================================
 *
 * Lê (nada disso vai para o repositório, que é público):
 *   data/planilhas/Planilha_de_Propostas.xlsx          preços, kits, textos e CNAEs
 *   data/planilhas/Diagnostico_Maturidade_Clinica.xlsx questionário, escala e níveis
 *   data/comercial/complementos.json                   escopos, ações sugeridas e
 *                                                      modelos de mensagem (opcional)
 *
 * e gera `supabase/seed/comercial/*.sql` (ignorado pelo Git), para rodar no
 * SQL Editor depois das migrations 0043 e 0044.
 *
 *   npm run import:comercial
 *
 * A carga só inclui o que ainda não existe: rodar de novo não desfaz o que a
 * equipe já alterou em Comercial → Tabelas.
 *
 * Antes de gravar, confere os totais calculados contra as fórmulas da própria
 * planilha e para se algum não bater.
 */

import fs from 'node:fs';
import path from 'node:path';

import ExcelJS from 'exceljs';

const RAIZ = path.resolve(__dirname, '..');
const PROPOSTAS = path.join(RAIZ, 'data/planilhas/Planilha_de_Propostas.xlsx');
const DIAGNOSTICO = path.join(RAIZ, 'data/planilhas/Diagnostico_Maturidade_Clinica.xlsx');
const COMPLEMENTOS = path.join(RAIZ, 'data/comercial/complementos.json');
const CNAE_OFICIAL = path.join(RAIZ, 'public/dados/cnae.json');
const SAIDA = path.join(RAIZ, 'supabase/seed/comercial');

type Regime = 'simples' | 'presumido' | 'real';

interface Complementos {
  servicos?: Record<string, string>;
  textos?: { chave: string; titulo: string; canal: string; momento: string; ordem: number; corpo: string }[];
  acoes?: Record<string, string>;
  /** Pacote de CNAEs que a proposta sugere para cada kit de profissão. */
  kits_cnaes?: Record<string, string>;
  modelo_geral?: {
    nome: string;
    segmento: string;
    descricao: string;
    dimensoes: { id: string; nome: string; curto: string; objetivo: string; perguntas: [string, string, string][] }[];
    reflexoes: string[];
    conclusao: string;
  };
}

/* ------------------------------------------------------------------ */
/* Leitura de células                                                  */
/* ------------------------------------------------------------------ */
function bruto(v: ExcelJS.CellValue): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((p) => p.text).join('');
    if ('result' in v || 'formula' in v || 'sharedFormula' in v) return bruto((v as { result?: ExcelJS.CellValue }).result ?? null);
    if ('text' in v) return String((v as { text: unknown }).text);
  }
  return String(v);
}
const texto = (aba: ExcelJS.Worksheet, ref: string) => String(bruto(aba.getCell(ref).value) ?? '').replace(/[ \t]+/g, ' ').trim();
const numero = (aba: ExcelJS.Worksheet, ref: string) => {
  const v = bruto(aba.getCell(ref).value);
  return typeof v === 'number' ? Math.round(v * 100) / 100 : null;
};
const normal = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const reais = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ------------------------------------------------------------------ */
/* SQL                                                                 */
/* ------------------------------------------------------------------ */
const sql = (v: unknown): string =>
  v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const lista = (v: string[]) => (v.length ? `array[${v.map(sql).join(', ')}]` : `'{}'`);
const json = (v: unknown) => {
  const s = JSON.stringify(v);
  if (s.includes('$cx$')) throw new Error('Delimitador dentro do conteúdo.');
  return `$cx$${s}$cx$::jsonb`;
};

/* ------------------------------------------------------------------ */
/* Conferências                                                        */
/* ------------------------------------------------------------------ */
const falhas: string[] = [];
function confere(rotulo: string, calculado: number, planilha: number | null) {
  const ok = planilha !== null && Math.abs(calculado - planilha) < 0.005;
  if (!ok) falhas.push(`${rotulo}: calculado ${calculado}, planilha ${planilha}`);
  console.log(`  ${ok ? 'ok ' : 'ERRO'} ${rotulo}`);
}

/* ------------------------------------------------------------------ */
/* Aba "SN LP": honorários por regime e kits                           */
/* ------------------------------------------------------------------ */
interface Servico {
  chave: string;
  nome: string;
  linha: number;
  grupo: 'mensal' | 'pontual';
  natureza: 'honorario' | 'repasse';
  motivos: string[];
  opcional?: string[];
  exige_local?: boolean;
  processo_tipo?: string;
  processo_orgao?: string;
  por_funcionario?: Regime[];
}

/** Posição de cada serviço na aba e como ele se comporta na proposta. */
const SERVICOS: Servico[] = [
  { chave: 'departamento_pessoal', nome: 'Departamento Pessoal', linha: 4, grupo: 'mensal', natureza: 'honorario', motivos: ['abertura', 'transferencia', 'reajuste'], por_funcionario: ['simples', 'presumido'] },
  { chave: 'legalizacao_mensal', nome: 'Legalização / Societário', linha: 5, grupo: 'mensal', natureza: 'honorario', motivos: ['abertura', 'transferencia', 'reajuste'] },
  { chave: 'fiscal', nome: 'Fiscal', linha: 6, grupo: 'mensal', natureza: 'honorario', motivos: ['abertura', 'transferencia', 'reajuste'] },
  { chave: 'contabil', nome: 'Contábil', linha: 7, grupo: 'mensal', natureza: 'honorario', motivos: ['abertura', 'transferencia', 'reajuste'] },
  { chave: 'legalizacao_pontual', nome: 'Legalização / Societário (abertura, alteração ou encerramento)', linha: 10, grupo: 'pontual', natureza: 'honorario', motivos: ['abertura', 'alteracao', 'encerramento'], processo_tipo: 'Abertura', processo_orgao: 'Junta' },
  { chave: 'certificado_digital', nome: 'Certificado Digital (PJ)', linha: 11, grupo: 'pontual', natureza: 'honorario', motivos: ['abertura'], opcional: ['transferencia', 'alteracao'] },
  { chave: 'perdcomp', nome: 'PER/DCOMP', linha: 12, grupo: 'pontual', natureza: 'honorario', motivos: ['abertura'], opcional: ['transferencia', 'avulso'] },
];

const COLUNAS: Record<Regime, [string, string, string]> = { simples: ['C', 'D', 'E'], presumido: ['G', 'H', 'I'], real: ['K', 'L', 'M'] };
const REGIMES: Regime[] = ['simples', 'presumido', 'real'];

const CONSELHOS: Record<string, { chave: string; nome: string; sigla: string; conselho: string }> = {
  medico: { chave: 'medico', nome: 'Médico', sigla: 'CRM', conselho: 'Conselho Regional de Medicina' },
  biomedico: { chave: 'biomedico', nome: 'Biomédico', sigla: 'CRBM', conselho: 'Conselho Regional de Biomedicina' },
  dentista: { chave: 'dentista', nome: 'Dentista', sigla: 'CRO', conselho: 'Conselho Regional de Odontologia' },
  nutricionista: { chave: 'nutricionista', nome: 'Nutricionista', sigla: 'CRN', conselho: 'Conselho Regional de Nutrição' },
  fisioterapia: { chave: 'fisioterapia', nome: 'Fisioterapeuta', sigla: 'CREFITO', conselho: 'Conselho Regional de Fisioterapia e Terapia Ocupacional' },
};

function precos(aba: ExcelJS.Worksheet, comp: Complementos): string {
  const linhas: string[] = [];
  const tabela: { servico: string; regime: Regime; valor: number; quantidade: number; praticado: number; cobranca: string; franquia: number }[] = [];

  for (const s of SERVICOS) {
    for (const r of REGIMES) {
      const [cv, cq, ct] = COLUNAS[r];
      const valor = numero(aba, `${cv}${s.linha}`);
      const praticado = numero(aba, `${ct}${s.linha}`);
      // Sem valor e sem total: a planilha não oferece este serviço no regime.
      if (valor === null && praticado === null) continue;
      const porFuncionario = s.por_funcionario?.includes(r) ?? false;
      const franquia = porFuncionario ? Number(/até\s+(\d+)\s+func/i.exec(texto(aba, `N${s.linha}`))?.[1] ?? 0) : 0;
      tabela.push({ servico: s.chave, regime: r, valor: valor ?? 0, quantidade: numero(aba, `${cq}${s.linha}`) ?? 1, praticado: praticado ?? 0, cobranca: porFuncionario ? 'por_funcionario' : 'fixo', franquia });
    }
  }

  console.log('Honorários por regime (contra as fórmulas da planilha):');
  const soma = (grupo: string, regime: Regime, campo: 'valor' | 'praticado') =>
    Math.round(tabela.filter((p) => p.regime === regime && SERVICOS.find((s) => s.chave === p.servico)!.grupo === grupo).reduce((t, p) => t + p[campo], 0) * 100) / 100;
  for (const r of REGIMES) {
    confere(`mensal cheio ${r}`, soma('mensal', r, 'valor'), numero(aba, `${COLUNAS[r][0]}8`));
    confere(`mensal com desconto ${r}`, soma('mensal', r, 'praticado'), numero(aba, `${COLUNAS[r][2]}8`));
    confere(`pontual ${r}`, soma('pontual', r, 'praticado'), numero(aba, `${COLUNAS[r][2]}13`));
  }

  // --- Kits por profissão ---------------------------------------------------
  const anuidades = new Map<string, { taxa: number | null; capital: number | null }>();
  for (let n = 18; n <= 22; n += 1) {
    const nome = normal(texto(aba, `B${n}`)).replace(/^medicos$/, 'medico');
    if (nome) anuidades.set(nome, { taxa: numero(aba, `C${n}`), capital: numero(aba, `E${n}`) });
  }
  interface Kit { chave: string; nome: string; sigla: string; conselho: string; taxa: number | null; capital: number | null; obs: string; conferir: string; ano: number | null; ordem: number }
  const kits: Kit[] = [];
  let alvara: { valor: number; obs: string } | null = null;
  let vigilancia: { valor: number; obs: string } | null = null;

  console.log('Kits por profissão:');
  for (let n = 24; n <= aba.rowCount; n += 1) {
    const chave = normal(texto(aba, `A${n}`));
    const def = CONSELHOS[chave];
    if (!def) continue;
    let total = 0;
    const kit: Kit = { ...def, conselho: def.conselho, taxa: null, capital: null, obs: '', conferir: '', ano: null, ordem: kits.length + 1 };
    const avisos: string[] = [];
    for (let i = n + 3; i <= n + 9; i += 1) {
      const nome = texto(aba, `B${i}`);
      const total_linha = numero(aba, `E${i}`) ?? 0;
      if (/^trabalhos pontuais/i.test(nome)) {
        confere(`kit ${def.nome}`, Math.round(total * 100) / 100, numero(aba, `E${i}`));
        break;
      }
      if (!nome) continue;
      total += total_linha;
      const obs = texto(aba, `G${i}`);
      if (/^conselho/i.test(nome)) {
        kit.taxa = total_linha;
        kit.obs = obs;
        const sigla = /\(([A-Z]+)\)/.exec(nome)?.[1];
        if (sigla && sigla !== def.sigla) avisos.push(`A planilha chama o conselho de "${sigla}"; o desta profissão é o ${def.sigla}.`);
        const ate = /até\s+([\d.]+,\d{2})/i.exec(obs)?.[1];
        kit.capital = ate ? Number(ate.replace(/\./g, '').replace(',', '.')) : null;
        kit.ano = Number(/\b(20\d{2})\b/.exec(obs)?.[1] ?? 0) || null;
      } else if (/^alvar/i.test(nome)) alvara ??= { valor: total_linha, obs };
      else if (/^vigil/i.test(nome)) vigilancia ??= { valor: total_linha, obs };
    }
    const anu = anuidades.get(chave);
    if (anu?.taxa !== null && anu?.taxa !== undefined && anu.taxa !== kit.taxa) avisos.push(`O quadro de anuidades traz R$ ${reais(anu.taxa)}.`);
    if (anu?.capital && kit.capital && anu.capital !== kit.capital) {
      avisos.push(`O quadro de anuidades traz capital de R$ ${reais(anu.capital)} e o kit, até R$ ${reais(kit.capital)}: confirme no ${def.sigla}.`);
    }
    kit.conferir = avisos.join(' ');
    kits.push(kit);
  }
  // Profissão que só aparece no quadro de anuidades: o kit segue o padrão das outras.
  for (const [chave, anu] of anuidades) {
    const def = CONSELHOS[chave];
    if (!def || kits.some((k) => k.chave === chave)) continue;
    kits.push({ ...def, taxa: anu.taxa, capital: anu.capital, obs: '', ano: kits[0]?.ano ?? null, ordem: kits.length + 1,
      conferir: 'A planilha só traz a anuidade desta profissão. O kit foi montado no padrão dos outros: confirme a taxa e o capital no conselho.' });
  }

  // --- SQL ------------------------------------------------------------------
  const servicos: (Servico & { observacao: string })[] = SERVICOS.map((s) => ({ ...s, observacao: texto(aba, `N${s.linha}`).replace(/^mensal$/i, '') }));
  const tudo = { linha: 0, natureza: 'repasse' as const, grupo: 'pontual' as const };
  servicos.push({ ...tudo, chave: 'conselho', nome: 'Conselho Regional (PJ)', motivos: [], opcional: ['avulso'], processo_tipo: 'Registro órgão de classe', processo_orgao: 'Órgão de classe', observacao: 'Taxa do conselho da profissão, conforme o capital social.' });
  const repasses: [string, string, { valor: number; obs: string } | null, Partial<Servico>][] = [
    ['alvara_municipal', 'Alvará Municipal', alvara, { processo_tipo: 'Alvará', processo_orgao: 'Prefeitura' }],
    ['vigilancia_sanitaria', 'Vigilância Sanitária', vigilancia, { processo_tipo: 'Vigilância', processo_orgao: 'Vigilância Sanitária', exige_local: true }],
  ];
  for (const [chave, nome, dado, extra] of repasses) {
    if (!dado) continue;
    servicos.push({ ...tudo, ...extra, chave, nome, motivos: [], opcional: ['abertura', 'alteracao', 'avulso'], observacao: dado.obs });
    for (const regime of REGIMES) tabela.push({ servico: chave, regime, valor: dado.valor, quantidade: 1, praticado: dado.valor, cobranca: 'fixo', franquia: 0 });
  }

  linhas.push(
    `insert into public.comercial_servicos (chave, nome, grupo, natureza, escopo, observacao, motivos, motivos_opcional, exige_local, processo_tipo, processo_orgao, ordem) values\n${servicos
      .map((s, i) => `(${[sql(s.chave), sql(s.nome), sql(s.grupo), sql(s.natureza), sql(comp.servicos?.[s.chave] ?? ''), sql(s.observacao), lista(s.motivos), lista(s.opcional ?? []), sql(s.exige_local ?? false), sql(s.processo_tipo ?? null), sql(s.processo_orgao ?? null), i + 1].join(', ')})`)
      .join(',\n')}\non conflict (chave) do nothing;`,
    `insert into public.comercial_precos (servico_id, regime, valor, quantidade, praticado, cobranca, franquia)\nselect s.id, x.regime, x.valor, x.quantidade, x.praticado, x.cobranca, x.franquia\nfrom (values\n${tabela
      .map((p) => `(${[sql(p.servico), sql(p.regime), p.valor, p.quantidade, p.praticado, sql(p.cobranca), p.franquia].join(', ')})`)
      .join(',\n')}\n) x(servico, regime, valor, quantidade, praticado, cobranca, franquia)\njoin public.comercial_servicos s on s.chave = x.servico\non conflict (servico_id, regime) do nothing;`,
    `insert into public.comercial_kits (chave, nome, conselho_sigla, conselho_nome, taxa_conselho, capital_ate, conselho_obs, servicos, conferir, ano_referencia, ordem) values\n${kits
      .map((k) => `(${[sql(k.chave), sql(k.nome), sql(k.sigla), sql(k.conselho), sql(k.taxa), sql(k.capital), sql(k.obs), lista(['legalizacao_pontual', 'certificado_digital', 'conselho', 'alvara_municipal', 'vigilancia_sanitaria']), sql(k.conferir), sql(k.ano), k.ordem].join(', ')})`)
      .join(',\n')}\non conflict (chave) do nothing;`,
  );
  console.log(`  ${servicos.length} serviços, ${tabela.length} preços, ${kits.length} kits`);
  return linhas.join('\n\n');
}

/* ------------------------------------------------------------------ */
/* Aba "Textos"                                                        */
/* ------------------------------------------------------------------ */
function textos(aba: ExcelJS.Worksheet, comp: Complementos): string {
  const partes: string[] = [];
  aba.eachRow((linha) => linha.eachCell((c) => {
    const v = bruto(c.value);
    if (typeof v === 'string' && v.trim()) partes.push(v.trim());
  }));
  const linhas = [
    { chave: 'retorno_desafio', titulo: 'Desafio Meta Plano (retorno da proposta)', canal: 'whatsapp', momento: 'retorno', ordem: 3, corpo: partes.join('\n\n'), sugestao: false },
    ...(comp.textos ?? []).map((t) => ({ ...t, sugestao: true })),
  ];
  console.log(`Textos: ${linhas.length} (1 da planilha, ${linhas.length - 1} sugeridos)`);
  return `insert into public.comercial_textos (chave, titulo, canal, momento, corpo, sugestao, ordem) values\n${linhas
    .map((t) => `(${[sql(t.chave), sql(t.titulo), sql(t.canal), sql(t.momento), sql(t.corpo), t.sugestao, t.ordem].join(', ')})`)
    .join(',\n')}\non conflict (chave) do nothing;`;
}

/* ------------------------------------------------------------------ */
/* Aba "CNAE": pacotes por atividade                                   */
/* ------------------------------------------------------------------ */
interface ItemCnae { codigo: string; descricao: string; anexos?: string[]; principal?: boolean; dispensa?: boolean; rt?: string; crea?: string; obs?: string; conferir?: string }

const AREAS: [number, number, string][] = [
  [1, 9, 'Agropecuária e extração'], [10, 33, 'Indústria'], [35, 39, 'Energia, água e resíduos'], [41, 43, 'Construção e instalações'],
  [45, 47, 'Comércio'], [49, 53, 'Transporte e logística'], [55, 56, 'Alimentação e hospedagem'], [58, 63, 'Informação e tecnologia'],
  [64, 66, 'Financeiro e seguros'], [68, 68, 'Imóveis'], [69, 74, 'Serviços profissionais e técnicos'], [75, 75, 'Veterinária'],
  [77, 82, 'Administrativo e apoio'], [85, 85, 'Educação e treinamento'], [86, 88, 'Saúde'], [90, 93, 'Cultura, esporte e lazer'], [94, 99, 'Beleza e outros serviços'],
];

function semelhanca(a: string, b: string): number {
  const x = new Set(normal(a).split(' '));
  const y = new Set(normal(b).split(' '));
  const comum = [...x].filter((p) => y.has(p)).length;
  return comum / Math.max(1, new Set([...x, ...y]).size);
}

function cnaes(aba: ExcelJS.Worksheet, comp: Complementos): string {
  const oficial = new Map<string, string>(
    (JSON.parse(fs.readFileSync(CNAE_OFICIAL, 'utf8')) as { itens: [string, string, string][] }).itens.map((i) => [i[0], i[1]]),
  );
  const pacotes: { titulo: string | null; itens: ItemCnae[] }[] = [];
  let cab: Record<string, string> = {};
  let proximoTitulo: string | null = null;
  let rotulosDoTitulo: Record<string, string> = {};
  const conferir: string[] = [];

  for (let n = 1; n <= aba.rowCount; n += 1) {
    const v: Record<string, string> = {};
    for (const c of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
      const t = texto(aba, `${c}${n}`).replace(/\s*\n\s*/g, ' ');
      if (t) v[c] = t;
    }
    if (!Object.keys(v).length) continue;
    const a = v.A ?? '';
    if (/^c[óo]digo/i.test(a)) {
      // Um rótulo na linha do título (ex.: "CREA") vale mais que o do cabeçalho ("OBSERVAÇÕES").
      cab = { ...Object.fromEntries(Object.entries(v).filter(([k]) => k > 'B')), ...rotulosDoTitulo };
      pacotes.push({ titulo: proximoTitulo, itens: [] });
      proximoTitulo = null;
      rotulosDoTitulo = {};
      continue;
    }
    if (/^\s*[\d.\-/ ]{7,}\s*$/.test(a) && v.B) {
      const pacote = pacotes[pacotes.length - 1]!;
      const digitos = a.replace(/\D/g, '');
      const codigo = digitos.length === 7 ? `${digitos.slice(0, 4)}-${digitos.slice(4, 5)}/${digitos.slice(5)}` : a.trim();
      const dispensa = /dispensad/i.test(v.B);
      const daPlanilha = v.B.replace(/\s*\(?\s*dispensad[ao][^)]*\)?\s*/gi, ' ').replace(/\s+/g, ' ').trim();
      const certa = oficial.get(digitos);
      const parecida = certa ? semelhanca(daPlanilha, certa) >= 0.6 : false;
      const item: ItemCnae = { codigo, descricao: certa && parecida ? certa : daPlanilha.charAt(0) + daPlanilha.slice(1) };
      if (!certa) item.conferir = 'Este código não existe na CNAE 2.3. Confirme o código certo antes de usar.';
      else if (!parecida) item.conferir = `A descrição da planilha não é a oficial deste código: ${certa}.`;
      if (item.conferir) conferir.push(`linha ${n}: ${codigo} ${daPlanilha}`);
      const anexos: string[] = [];
      for (const [coluna, valor] of Object.entries(v)) {
        if (coluna <= 'B') continue;
        const titulo = normal(cab[coluna] ?? '');
        if (/^(I|II|III|IV|V)$/.test(valor)) anexos.push(valor);
        else if (/\brt\b|responsavel/.test(titulo)) item.rt = valor;
        else if (/crea/.test(titulo)) item.crea = valor;
        else item.obs = item.obs ? `${item.obs} · ${valor}` : valor;
      }
      if (anexos.length) item.anexos = anexos;
      if (!pacote.itens.length) item.principal = true;
      if (dispensa) item.dispensa = true;
      pacote.itens.push(item);
      continue;
    }
    // Título na própria linha "ATIVIDADE - RELAÇÃO DE CNAE's" ou na anterior.
    if (!a) continue; // subtítulo dentro do bloco (ex.: "Descrição - ATACADISTA")
    for (const [coluna, valor] of Object.entries(v)) if (coluna > 'B' && /crea|\brt\b/i.test(valor)) rotulosDoTitulo[coluna] = valor;
    const solto = a
      .replace(/rela[çc][ãa]o\s+de\s+cnae.?s?/gi, ' ')
      .replace(/^\s*atividades?\b/i, ' ')
      .replace(/^[\s\-–:|*]+|[\s\-–:|*]+$/g, '').replace(/\s+/g, ' ').trim();
    if (solto) proximoTitulo = solto;
  }

  // Blocos sem nome ou com nome repetido ganham a atividade principal no título.
  const frase = (t: string) => t.toLocaleLowerCase('pt-BR').replace(/(^|[\s/(-])(\p{L})/gu, (m) => m.toLocaleUpperCase('pt-BR')).replace(/\bTi\b/g, 'TI').replace(/\bRh\b/g, 'RH').replace(/\bE\b/g, 'e').replace(/\bDe\b/g, 'de').replace(/\bComercio\b/g, 'Comércio').replace(/\bEletrica\b/g, 'Elétrica').replace(/\bAnalises\b/g, 'Análises');
  // Descrições do IBGE são longas: corta em palavra inteira, sem o "não especificados anteriormente".
  const curto = (t: string, n = 64) => {
    const base = t.replace(/\s+n[ãa]o especificad[oa]s anteriormente$/i, '').replace(/,\s+exceto\b.*$/i, '');
    return base.length <= n ? base : `${base.slice(0, n + 1).replace(/[\s,]+\S*$/, '').replace(/(?:\s+(?:a|o|as|os|de|do|da|dos|das|e|em|para|com))+$/i, '')}…`;
  };
  const vezes = new Map<string, number>();
  for (const p of pacotes) if (p.titulo) vezes.set(normal(p.titulo), (vezes.get(normal(p.titulo)) ?? 0) + 1);
  const usados = new Set<string>();
  const prontos = pacotes.filter((p) => p.itens.length).map((p) => {
    const principal = p.itens[0]!;
    let titulo = !p.titulo ? curto(principal.descricao, 90) : (vezes.get(normal(p.titulo)) ?? 0) > 1 ? `${frase(p.titulo)} — ${curto(principal.descricao)}` : frase(p.titulo);
    if (usados.has(titulo)) titulo = `${titulo} (com ${p.itens[1] ? curto(p.itens[1].descricao, 48).toLocaleLowerCase('pt-BR') : `${p.itens.length} CNAEs`})`;
    if (usados.has(titulo)) titulo = `${titulo} — ${p.itens.length} CNAEs`;
    usados.add(titulo);
    const divisao = Number(principal.codigo.replace(/\D/g, '').slice(0, 2));
    return { titulo, area: AREAS.find(([de, ate]) => divisao >= de && divisao <= ate)?.[2] ?? null, itens: p.itens };
  });

  // Dois blocos com a mesma lista de códigos: provável cópia sem revisar.
  const iguais = new Map<string, string>();
  const observacoes = prontos.map((p) => {
    const chave = p.itens.map((i) => i.codigo).sort().join();
    const outro = iguais.get(chave);
    if (!outro) iguais.set(chave, p.titulo);
    return outro ? `Na planilha, este pacote tem os mesmos CNAEs de "${outro}". Confirme se é isso mesmo.` : '';
  });
  observacoes.forEach((o, i) => o && console.log(`  repetido: ${prontos[i]!.titulo} → ${o}`));

  const total = prontos.reduce((t, p) => t + p.itens.length, 0);
  console.log(`CNAEs: ${prontos.length} pacotes, ${total} itens, ${conferir.length} para conferir`);
  for (const c of conferir) console.log(`  conferir ${c}`);
  if (process.argv.includes('--detalhe')) for (const p of prontos) console.log(`  - [${p.area}] ${p.titulo} (${p.itens.length})`);

  // Formato compacto: dicionário de descrições + pacotes. O SQL remonta os itens.
  const dic: Record<string, string> = {};
  const compactos = prontos.map((p, n) => [p.titulo, p.area, p.itens.map((i) => {
    const igual = !i.conferir && (dic[i.codigo] === undefined || dic[i.codigo] === i.descricao);
    if (igual) dic[i.codigo] = i.descricao;
    const extra: Record<string, unknown> = { ...i, codigo: undefined, anexos: undefined, principal: undefined, descricao: igual ? undefined : i.descricao };
    const limpo = Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined));
    return Object.keys(limpo).length ? [i.codigo, (i.anexos ?? []).join(','), limpo] : [i.codigo, (i.anexos ?? []).join(',')];
  }), observacoes[n]]);
  // Kit → pacote sugerido. Só preenche o que está vazio: não desfaz a escolha da equipe.
  const ligacoes = Object.entries(comp.kits_cnaes ?? {})
    .map(([kit, titulo]) => {
      if (!prontos.some((p) => p.titulo === titulo)) throw new Error(`Pacote de CNAE não encontrado para o kit ${kit}.`);
      return `update public.comercial_kits set cnae_pacote_id = (select id from public.comercial_cnae_pacotes where titulo = ${sql(titulo)} and origem = 'planilha' order by ordem limit 1) where chave = ${sql(kit)} and cnae_pacote_id is null;`;
    })
    .join('\n');
  return `with d as (select ${json(dic)} as dic), p as (
  select x.v ->> 0 as titulo, x.v ->> 1 as area, x.v -> 2 as itens, x.v ->> 3 as observacao, x.ordem
  from jsonb_array_elements(${json(compactos)}) with ordinality as x(v, ordem))
insert into public.comercial_cnae_pacotes (titulo, area, observacao, origem, ordem, itens, criado_por)
select p.titulo, p.area, p.observacao, 'planilha', p.ordem,
  (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
     'codigo', i.v ->> 0,
     'descricao', d.dic ->> (i.v ->> 0),
     'anexos', case when i.v ->> 1 <> '' then to_jsonb(string_to_array(i.v ->> 1, ',')) end,
     'principal', case when i.n = 1 then true end)) || coalesce(i.v -> 2, '{}'::jsonb) order by i.n)
   from jsonb_array_elements(p.itens) with ordinality as i(v, n)), null
from p, d
where not exists (select 1 from public.comercial_cnae_pacotes c where c.origem = 'planilha' and c.titulo = p.titulo);
${ligacoes}`;
}

/* ------------------------------------------------------------------ */
/* Questionário de maturidade                                          */
/* ------------------------------------------------------------------ */
const CURTOS = ['Marketing e captação', 'Comercial e relacionamento', 'Operação assistencial', 'Gestão adm. e financeira', 'Contabilidade e custos', 'Gestão estratégica', 'RH e Depto. Pessoal'];

function questionario(wb: ExcelJS.Workbook, comp: Complementos): string {
  const niveis = wb.worksheets.find((w) => /escala/i.test(w.name))!;
  const perguntas = wb.worksheets.find((w) => /^diagn/i.test(w.name))!;
  const reflexao = wb.worksheets.find((w) => /reflex/i.test(w.name))!;

  const escala = [4, 5, 6, 7].map((n) => ({ nota: numero(niveis, `A${n}`)!, texto: texto(niveis, `B${n}`) }));
  const teto = numero(niveis, 'C14')!;
  const faixas = [10, 11, 12, 13, 14].map((n) => ({ nome: texto(niveis, `B${n}`), caracteristica: texto(niveis, `D${n}`), ate: Math.round((numero(niveis, `C${n}`)! / teto) * 10000) / 100 }));

  const dimensoes: { id: string; nome: string; curto: string; objetivo: string; perguntas: { id: string; texto: string; acao: string }[] }[] = [];
  for (let n = 1; n <= perguntas.rowCount; n += 1) {
    const a = texto(perguntas, `A${n}`);
    const b = texto(perguntas, `B${n}`);
    const titulo = /^dimens[ãa]o\s+(\d)\s*[.\-–]\s*(.+)$/i.exec(a);
    if (titulo) {
      dimensoes.push({ id: titulo[1]!, nome: titulo[2]!.trim(), curto: CURTOS[Number(titulo[1]) - 1] ?? titulo[2]!, objetivo: texto(perguntas, `A${n + 1}`).replace(/^objetivo:\s*/i, ''), perguntas: [] });
    } else if (/^\d[.,]\d$/.test(a) && b) {
      const id = a.replace(',', '.');
      dimensoes[dimensoes.length - 1]!.perguntas.push({ id, texto: b, acao: comp.acoes?.[id] ?? '' });
    }
  }
  const total = dimensoes.reduce((t, d) => t + d.perguntas.length, 0);
  confere('questionário: máximo de pontos', total * Math.max(...escala.map((e) => e.nota)), teto);

  const reflexoes: string[] = [];
  let conclusao = '';
  for (let n = 1; n <= reflexao.rowCount; n += 1) {
    const a = texto(reflexao, `A${n}`);
    const p = /^\d\.\s*(.+)$/.exec(a);
    if (p) reflexoes.push(p[1]!);
    else if (/^conclus/i.test(a)) {
      const c = a.replace(/^conclus[ãa]o:\s*/i, '');
      conclusao = c.charAt(0).toUpperCase() + c.slice(1);
    }
  }
  const segmento = /segmento:?\s*(.+)$/i.exec([1, 2, 3].flatMap((n) => ['A', 'B', 'C', 'D'].map((c) => texto(perguntas, `${c}${n}`))).find((t) => /segmento/i.test(t)) ?? '')?.[1]?.replace(/["“”]/g, '').trim() || 'Clínica de Estética – Dermatologia';
  const base = { escala, niveis: faixas, situacoes: { critico_ate: 40, atencao_ate: 70 } };
  const modelos: { nome: string; segmento: string | null; descricao: string; origem: string; ordem: number; estrutura: Record<string, unknown> }[] = [{ nome: 'Clínica de estética e dermatologia', segmento, descricao: 'Questionário original da planilha de Diagnóstico de Maturidade Empresarial.', origem: 'planilha', ordem: 1, estrutura: { ...base, dimensoes, reflexoes, conclusao } }];
  const g = comp.modelo_geral;
  if (g) {
    modelos.push({ nome: g.nome, segmento: null, descricao: g.descricao, origem: 'portal', ordem: 2,
      estrutura: { ...base, dimensoes: g.dimensoes.map((d) => ({ ...d, perguntas: d.perguntas.map(([id, t, acao]) => ({ id, texto: t, acao })) })), reflexoes: g.reflexoes, conclusao: g.conclusao } });
  }
  console.log(`Questionário: ${dimensoes.length} dimensões, ${total} perguntas, ${reflexoes.length} reflexões, ${modelos.length} modelos (${segmento})`);
  return modelos
    .map((m) => `insert into public.comercial_diagnostico_modelos (nome, segmento, descricao, origem, ordem, estrutura, criado_por)\nselect ${sql(m.nome)}, ${sql(m.segmento)}, ${sql(m.descricao)}, ${sql(m.origem)}, ${m.ordem}, ${json(m.estrutura)}, null\nwhere not exists (select 1 from public.comercial_diagnostico_modelos where nome = ${sql(m.nome)});`)
    .join('\n\n');
}

async function main() {
  const comp: Complementos = fs.existsSync(COMPLEMENTOS) ? JSON.parse(fs.readFileSync(COMPLEMENTOS, 'utf8')) : {};
  const propostas = new ExcelJS.Workbook();
  await propostas.xlsx.readFile(PROPOSTAS);
  const diagnostico = new ExcelJS.Workbook();
  await diagnostico.xlsx.readFile(DIAGNOSTICO);
  const aba = (nome: RegExp) => {
    const w = propostas.worksheets.find((x) => nome.test(x.name));
    if (!w) throw new Error(`Aba não encontrada: ${nome}`);
    return w;
  };

  const arquivos: [string, string][] = [
    ['01_precos_e_kits.sql', precos(aba(/^SN LP/i), comp)],
    ['02_textos.sql', textos(aba(/^textos$/i), comp)],
    ['03_questionarios.sql', questionario(diagnostico, comp)],
    ['04_cnaes.sql', cnaes(aba(/^cnae/i), comp)],
  ];
  if (falhas.length) {
    console.error(`\n${falhas.length} conferência(s) não bateram. Nada foi gravado:\n${falhas.join('\n')}`);
    process.exit(1);
  }
  fs.mkdirSync(SAIDA, { recursive: true });
  for (const [nome, conteudo] of arquivos) {
    fs.writeFileSync(path.join(SAIDA, nome), `${conteudo}\n`);
    console.log(`→ supabase/seed/comercial/${nome} (${Math.round(conteudo.length / 1024)} KB)`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
