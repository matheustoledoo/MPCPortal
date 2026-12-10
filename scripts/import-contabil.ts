/**
 * PortalMPC — importação da planilha do Contábil (CHECK_LIST_MATRIZ)
 * ===================================================================
 *
 *   npx tsx scripts/import-contabil.ts estrutura
 *       → gera supabase/migrations/0034_contabil_estrutura.sql (abas e colunas;
 *         sem dado de cliente, pode ir para o git)
 *
 *   npx tsx scripts/import-contabil.ts dados data/planilhas/CHECK_LIST_MATRIZ.xlsx
 *       → gera supabase/seed/contabil/*.sql com as empresas e as linhas de cada
 *         aba (dados reais: a pasta está no .gitignore)
 *
 *   CONTABIL_EMAIL=... CONTABIL_SENHA=... npx tsx scripts/import-contabil.ts enviar <planilha.xlsx>
 *       → envia estrutura e dados direto ao Supabase, autenticado como um
 *         administrador do portal (a RLS exige; nenhuma chave secreta é usada).
 *         Em rede com proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca>.
 *         Depois rode no banco: select public.contabil_ligar_legalizacao();
 *
 * Regras:
 *  - a aba FECHAMENTO é a matriz: uma empresa por linha, ligada à Legalização
 *    pelo CNPJ (14 dígitos);
 *  - LUCROS-REINF, FATURAMENTO e SENHAS se ligam à matriz pelo código (e, na
 *    falta, pelo CNPJ); TRANSFERIDAS, BAIXADAS e PATRIMÔNIOS são listas que
 *    citam a empresa da matriz quando ela existe;
 *  - a cor da linha (aba LEGENDAS) vira a situação da empresa; as demais cores
 *    são preservadas como destaque da linha;
 *  - comentários de célula viram notas; fórmulas são recalculadas pelo portal
 *    (soma do faturamento, prazos das baixadas, "com/sem movimento").
 */

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import ExcelJS from 'exceljs';
import JSZip from 'jszip';

import { ABAS, type AbaPlanta, type ColunaPlanta } from './contabil-estrutura';

const RAIZ = path.resolve(__dirname, '..');
const sql = (v: string | null | undefined) => (v === null || v === undefined ? 'null' : `'${v.replace(/'/g, "''")}'`);
const json = (v: unknown) => `$cx$${JSON.stringify(v)}$cx$::jsonb`;

/* -------------------------------------------------------------------------- */
/* Estrutura                                                                   */
/* -------------------------------------------------------------------------- */

function gerarEstrutura() {
  const linhas: string[] = [
    '-- =====================================================================',
    '-- PortalMPC — 0034: estrutura inicial das abas do Contábil',
    '-- Gerado por scripts/import-contabil.ts a partir da CHECK_LIST_MATRIZ 2026.',
    '-- Só estrutura (abas e colunas): nenhum dado de cliente.',
    '-- Depois da carga, o administrador do Contábil ajusta pela tela.',
    '-- =====================================================================',
    '',
  ];
  ABAS.forEach((aba, i) => {
    linhas.push(
      `insert into public.contabil_abas (id, nome, descricao, ordem, tipo, restrita, conteudo) values (${sql(aba.id)}, ${sql(aba.nome)}, ${sql(aba.descricao)}, ${(i + 1) * 10}, ${sql(aba.tipo)}, ${aba.restrita ? 'true' : 'false'}, ${json(aba.conteudo ?? [])})`,
      `on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo = excluded.tipo, restrita = excluded.restrita, conteudo = excluded.conteudo;`,
    );
    aba.colunas.forEach((c, j) => {
      linhas.push(
        `insert into public.contabil_colunas (aba_id, chave, rotulo, tipo, grupo, descricao, opcoes, largura, ordem, fixa, campo_empresa, referencia, formula, visivel_padrao) values (` +
          [
            sql(aba.id), sql(c.chave), sql(c.rotulo), sql(c.tipo), sql(c.grupo ?? null), sql(c.descricao ?? null),
            c.opcoes?.length ? `array[${c.opcoes.map(sql).join(', ')}]::text[]` : `'{}'::text[]`,
            String(c.largura ?? 140), String((j + 1) * 10), c.fixa ? 'true' : 'false',
            sql(c.campo_empresa ?? null), sql(c.referencia ?? null), c.formula ? json(c.formula) : 'null',
            c.visivel_padrao === false ? 'false' : 'true',
          ].join(', ') +
          `) on conflict (aba_id, chave) do nothing;`,
      );
    });
    linhas.push('');
  });
  const destino = path.join(RAIZ, 'supabase/migrations/0034_contabil_estrutura.sql');
  writeFileSync(destino, linhas.join('\n'));
  console.log(`Estrutura: ${ABAS.length} abas, ${ABAS.reduce((s, a) => s + a.colunas.length, 0)} colunas → ${path.relative(RAIZ, destino)}`);
}

/* -------------------------------------------------------------------------- */
/* Leitura da planilha                                                         */
/* -------------------------------------------------------------------------- */

/** O ExcelJS não entende filtro por cor em tabelas: tira esse nó antes de ler. */
async function abrir(arquivo: string): Promise<ExcelJS.Workbook> {
  const zip = await JSZip.loadAsync(readFileSync(arquivo));
  for (const nome of Object.keys(zip.files).filter((n) => n.startsWith('xl/tables/'))) {
    const xml = await zip.file(nome)!.async('string');
    zip.file(nome, xml.replace(/<filterColumn[^>]*>\s*<colorFilter[^>]*\/>\s*<\/filterColumn>/g, ''));
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await zip.generateAsync({ type: 'nodebuffer' })) as unknown as ExcelJS.Buffer);
  return wb;
}

/** Cores do tema do Office (aproximação) — só para preservar o destaque visual. */
const TEMA: Record<string, string> = {
  'tema0-0.25': '#BFBFBF', 'tema2-0.25': '#AEAAAA', 'tema2-0.50': '#757171', 'tema3+0.50': '#ACB9CA',
  'tema5+0.80': '#DDEBF7', 'tema7+0.60': '#FFE699', 'tema8+0.60': '#C9C9C9',
};

function corDaCelula(cell: ExcelJS.Cell): string | null {
  const f = cell.fill as ExcelJS.FillPattern | undefined;
  if (!f || f.type !== 'pattern' || f.pattern === 'none') return null;
  const c = f.fgColor as { argb?: string; theme?: number; tint?: number } | undefined;
  if (!c) return null;
  if (c.argb && c.argb.length === 8) return `#${c.argb.slice(2).toUpperCase()}`;
  if (c.theme !== undefined) {
    const chave = `tema${c.theme}${c.tint ? (c.tint > 0 ? '+' : '') + c.tint.toFixed(2) : ''}`;
    return TEMA[chave] ?? null;
  }
  return null;
}

/** Valor bruto da célula, resolvendo fórmulas (usa o último resultado salvo). */
function bruto(cell: ExcelJS.Cell): unknown {
  const v = cell.value as unknown;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: string; hyperlink?: string; error?: string };
    if ('result' in o) return o.result instanceof Object && 'error' in (o.result as object) ? null : o.result;
    if (o.richText) return o.richText.map((r) => r.text).join('');
    if (o.text !== undefined) return o.text;
    if (o.error) return null;
  }
  return v;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoData = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const deSerial = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000);

/** Converte para o formato guardado em `dados` conforme o tipo da coluna. */
function converter(valor: unknown, c: ColunaPlanta): string | number | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    if (valor.getUTCFullYear() < 1901) return null; // "data zero" do Excel (célula com 0 formatada como data)
    if (c.tipo === 'mes') return isoData(valor).slice(0, 7);
    if (c.tipo === 'data') return isoData(valor);
    return isoData(valor).split('-').reverse().join('/');
  }
  if (typeof valor === 'number') {
    if (c.tipo === 'moeda' || c.tipo === 'numero') return Math.round(valor * 100) / 100;
    if ((c.tipo === 'data' || c.tipo === 'mes' || c.tipo === 'longo') && valor > 30000 && valor < 60000) {
      const d = deSerial(valor);
      return c.tipo === 'data' ? isoData(d) : c.tipo === 'mes' ? isoData(d).slice(0, 7) : isoData(d).split('-').reverse().join('/');
    }
    return String(valor);
  }
  let t = String(valor).replace(/ /g, ' ').replace(/[ \t]+/g, ' ').trim();
  if (!t) return null;
  if (c.tipo === 'moeda' || c.tipo === 'numero') {
    const limpo = t.replace(/^R\$\s*/, '');
    if (/^-?[\d.,]+$/.test(limpo)) {
      const n = Number(limpo.includes(',') && limpo.lastIndexOf(',') > limpo.lastIndexOf('.') ? limpo.replace(/\./g, '').replace(',', '.') : limpo.replace(/,/g, ''));
      if (Number.isFinite(n)) return Math.round(n * 100) / 100;
    }
  }
  if (c.tipo === 'data') {
    const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  }
  if (c.campo_empresa === 'razao_social') t = t.toUpperCase();
  return t;
}

const soDigitos = (v: unknown) => {
  const d = String(v ?? '').replace(/\D/g, '');
  return d && Number(d) > 0 ? d.padStart(14, '0').slice(-14) : null;
};

/** Situação na carteira a partir do texto de prioridade e da cor da linha (aba LEGENDAS). */
function categoria(prioridade: string, cor: string | null, tributacao: string): string {
  const p = prioridade.toUpperCase();
  if (p.includes('TRANSFER')) return 'transferida';
  if (p.includes('SUSPEN')) return 'suspensa';
  if (p.includes('BAIXAD')) return 'baixada';
  if (p.includes('NÃO FAZER') || p.includes('NAO FAZER')) return 'nao_fazemos';
  if (cor === '#7030A0') return 'suspensa';
  if (cor === '#FF0000') return 'baixada';
  if (cor === '#FFC000') return 'nao_fazemos';
  if (cor === '#00B0F0') return 'demandas_mensais';
  if (cor === '#BFBFBF' || cor === '#AEAAAA') return 'transferida';
  if (tributacao.toUpperCase() === 'MEI' || cor === '#DDEBF7') return 'mei';
  return 'ativa';
}

/* -------------------------------------------------------------------------- */
/* Dados                                                                       */
/* -------------------------------------------------------------------------- */

interface EmpresaMatriz {
  id: string;
  codigo: string | null;
  cnpj: string | null;
}

interface Registros {
  empresas: Record<string, unknown>[];
  linhas: Record<string, unknown>[];
}

async function gerarDados(arquivo: string, gravarArquivos = true): Promise<Registros> {
  const registros: Registros = { empresas: [], linhas: [] };
  const wb = await abrir(arquivo);
  const saida: string[] = [];
  const relatorio: string[] = [];
  const matriz: EmpresaMatriz[] = [];
  const porCodigo = new Map<string, EmpresaMatriz>();
  const porCnpj = new Map<string, EmpresaMatriz>();

  const lerLinhas = (aba: AbaPlanta) => {
    const ws = wb.getWorksheet(aba.planilha!);
    if (!ws) throw new Error(`Aba "${aba.planilha}" não encontrada na planilha.`);
    // O cabeçalho é a linha que começa com "CÓD" e "EMPRESA"; os dados vêm depois dela.
    let cabecalho = 0;
    ws.eachRow({ includeEmpty: false }, (row, numero) => {
      if (cabecalho) return;
      const a = String(bruto(row.getCell(1)) ?? '').trim().toUpperCase();
      const b = String(bruto(row.getCell(2)) ?? '').trim().toUpperCase();
      if (/^C[ÓO]D/.test(a) && b.startsWith('EMPRESA')) cabecalho = numero;
    });
    if (!cabecalho) throw new Error(`Cabeçalho não encontrado na aba "${aba.planilha}".`);
    const linhas: ExcelJS.Row[] = [];
    ws.eachRow({ includeEmpty: false }, (row, numero) => {
      if (numero <= cabecalho) return;
      const a = bruto(row.getCell(1));
      const b = bruto(row.getCell(2));
      if ((a === null || String(a).trim() === '') && (b === null || String(b).trim() === '')) return;
      linhas.push(row);
    });
    return linhas;
  };

  const montarDados = (row: ExcelJS.Row, aba: AbaPlanta) => {
    const dados: Record<string, string | number> = {};
    const notas: Record<string, string> = {};
    for (const c of aba.colunas) {
      if (c.origem === undefined || c.campo_empresa) continue;
      const cell = row.getCell(c.origem + 1);
      const v = converter(bruto(cell), c);
      if (v !== null && v !== '') dados[c.chave] = v;
      const nota = (cell as unknown as { note?: string | { texts?: { text: string }[] } }).note;
      const texto = typeof nota === 'string' ? nota : nota?.texts?.map((t) => t.text).join('') ?? '';
      if (texto.trim()) notas[c.chave] = texto.replace(/^[^:\n]{1,40}:\n/, '').trim();
    }
    return { dados, notas };
  };

  /* --- matriz (FECHAMENTO) --- */
  const abaMatriz = ABAS.find((a) => a.tipo === 'matriz')!;
  const contagemCategoria: Record<string, number> = {};
  saida.push(
    `do $$ begin if exists (select 1 from public.contabil_empresas) then raise exception 'O Contábil já tem empresas: a carga inicial não deve ser repetida.'; end if; end $$;`,
  );
  lerLinhas(abaMatriz).forEach((row, i) => {
    const razao = String(bruto(row.getCell(2)) ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!razao) return;
    const codigoBruto = bruto(row.getCell(1));
    const codigo = codigoBruto === null ? null : String(codigoBruto).trim() || null;
    let cnpj = soDigitos(bruto(row.getCell(3)));
    if (cnpj && porCnpj.has(cnpj)) {
      relatorio.push(`CNPJ repetido na matriz (mantida a primeira): ${cnpj} — ${razao}`);
      cnpj = null;
    }
    const responsavel = String(bruto(row.getCell(14)) ?? '').trim().toUpperCase() || null;
    const { dados, notas } = montarDados(row, abaMatriz);
    const cor = corDaCelula(row.getCell(2)) ?? corDaCelula(row.getCell(1));
    const cat = categoria(String(dados.prioridade ?? ''), cor, String(dados.tributacao ?? ''));
    contagemCategoria[cat] = (contagemCategoria[cat] ?? 0) + 1;
    const e: EmpresaMatriz = { id: randomUUID(), codigo, cnpj };
    matriz.push(e);
    if (codigo && codigo !== '??' && !porCodigo.has(codigo)) porCodigo.set(codigo, e);
    if (cnpj) porCnpj.set(cnpj, e);
    const corLinha = cor && cor !== '#FFFFFF' ? cor : null;
    registros.empresas.push({ id: e.id, codigo, razao_social: razao, cnpj, categoria: cat, responsavel, dados, notas, cor: corLinha, ordem: i + 1 });
    saida.push(
      `insert into public.contabil_empresas (id, empresa_id, codigo, razao_social, cnpj, categoria, responsavel, dados, notas, cor, ordem) values (` +
        `${sql(e.id)}, ${cnpj ? `(select id from public.legalizacao_empresas where cnpj = ${sql(cnpj)} limit 1)` : 'null'}, ${sql(codigo)}, ${sql(razao)}, ${sql(cnpj)}, ${sql(cat)}, ${sql(responsavel)}, ${json(dados)}, ${json(notas)}, ${sql(cor && !['#FFFFFF'].includes(cor) ? cor : null)}, ${i + 1});`,
    );
  });
  relatorio.push(`Matriz: ${matriz.length} empresas · situações: ${JSON.stringify(contagemCategoria)}`);

  /* --- abas por empresa e listas --- */
  for (const aba of ABAS.filter((a) => a.tipo === 'empresas' || a.tipo === 'lista')) {
    let ligadas = 0;
    let soltas = 0;
    const repetidas: string[] = [];
    const usadas = new Set<string>();
    lerLinhas(aba).forEach((row, i) => {
      const codigo = String(bruto(row.getCell(1)) ?? '').trim();
      const cnpjCol = aba.colunas.find((c) => c.chave === 'cnpj' && c.origem !== undefined)?.origem;
      const cnpj = soDigitos(cnpjCol !== undefined ? bruto(row.getCell(cnpjCol + 1)) : null);
      const alvo = (codigo && codigo !== '??' ? porCodigo.get(codigo) : undefined) ?? (cnpj ? porCnpj.get(cnpj) : undefined);
      const { dados, notas } = montarDados(row, aba);
      if (aba.tipo === 'lista') {
        // Nas listas a identificação fica na própria linha.
        for (const c of aba.colunas.filter((x) => x.origem !== undefined && ['codigo', 'razao_social', 'cnpj'].includes(x.chave))) {
          const v = c.chave === 'cnpj' ? (cnpj ?? converter(bruto(row.getCell(c.origem! + 1)), c)) : converter(bruto(row.getCell(c.origem! + 1)), c);
          if (v !== null) dados[c.chave] = c.chave === 'razao_social' ? String(v).toUpperCase() : v;
        }
      }
      const temConteudo = Object.keys(dados).some((k) => !['codigo', 'razao_social', 'cnpj'].includes(k));
      if (aba.tipo === 'empresas') {
        if (!alvo) {
          if (temConteudo) relatorio.push(`[${aba.nome}] linha ${row.number} sem empresa correspondente na matriz: ${codigo} ${String(bruto(row.getCell(2)) ?? '').slice(0, 50)}`);
          soltas++;
          return;
        }
        if (usadas.has(alvo.id)) {
          repetidas.push(`${codigo}`);
          return;
        }
        usadas.add(alvo.id);
        if (!temConteudo && !Object.keys(notas).length && !corDaCelula(row.getCell(2))) return; // linha sem anotação: nasce quando alguém preencher
        ligadas++;
      } else if (alvo) ligadas++;
      else soltas++;
      const cor = corDaCelula(row.getCell(2)) ?? corDaCelula(row.getCell(1));
      registros.linhas.push({ aba_id: aba.id, contabil_empresa_id: alvo?.id ?? null, dados, notas, cor, ordem: i + 1 });
      saida.push(
        `insert into public.contabil_linhas (aba_id, contabil_empresa_id, dados, notas, cor, ordem) values (${sql(aba.id)}, ${alvo ? sql(alvo.id) : 'null'}, ${json(dados)}, ${json(notas)}, ${sql(cor)}, ${i + 1});`,
      );
    });
    relatorio.push(`${aba.nome}: ${ligadas} linha(s) ligadas à matriz · ${soltas} ${aba.tipo === 'lista' ? 'sem empresa na matriz (mantidas na lista)' : 'sem correspondência (não importadas)'}${repetidas.length ? ` · repetidas ignoradas: ${repetidas.join(', ')}` : ''}`);
  }

  console.log(relatorio.join('\n'));
  if (!gravarArquivos) return registros;
  // Lotes de ~250 KB para caber numa chamada ao banco.
  const destino = path.join(RAIZ, 'supabase/seed/contabil');
  mkdirSync(destino, { recursive: true });
  const lotes: string[][] = [[]];
  let tamanho = 0;
  for (const linha of saida) {
    if (tamanho + linha.length > 250_000 && lotes[lotes.length - 1].length) {
      lotes.push([]);
      tamanho = 0;
    }
    lotes[lotes.length - 1].push(linha);
    tamanho += linha.length;
  }
  lotes.forEach((l, i) => writeFileSync(path.join(destino, `lote_${String(i + 1).padStart(2, '0')}.sql`), l.join('\n') + '\n'));
  writeFileSync(path.join(destino, 'relatorio.txt'), relatorio.join('\n') + '\n');
  console.log(`\n${saida.length} comandos em ${lotes.length} lote(s) → ${path.relative(RAIZ, destino)}`);
  return registros;
}

/* -------------------------------------------------------------------------- */
/* Envio direto (como administrador autenticado)                              */
/* -------------------------------------------------------------------------- */

async function enviar(arquivo: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://moozepskoneteaszhfkz.supabase.co';
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const email = process.env.CONTABIL_EMAIL;
  const senha = process.env.CONTABIL_SENHA;
  if (!chave || !email || !senha) throw new Error('Defina NEXT_PUBLIC_SUPABASE_ANON_KEY, CONTABIL_EMAIL e CONTABIL_SENHA.');

  const login = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: senha }),
  });
  if (!login.ok) throw new Error(`Login recusado (${login.status}).`);
  const token = ((await login.json()) as { access_token: string }).access_token;
  const cab = { apikey: chave, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const post = async (tabela: string, linhas: unknown[], extra = '', prefer = 'return=minimal') => {
    for (let i = 0; i < linhas.length; i += 150) {
      const r = await fetch(`${url}/rest/v1/${tabela}${extra}`, { method: 'POST', headers: { ...cab, Prefer: prefer }, body: JSON.stringify(linhas.slice(i, i + 150)) });
      if (!r.ok) throw new Error(`${tabela}: ${r.status} ${await r.text()}`);
    }
    console.log(`  ${tabela}: ${linhas.length} registro(s)`);
  };

  const vazio = await fetch(`${url}/rest/v1/contabil_empresas?select=id&limit=1`, { headers: cab });
  if (!vazio.ok) throw new Error(`Sem acesso às tabelas do Contábil (${vazio.status}): a conta precisa ser administradora.`);
  if (((await vazio.json()) as unknown[]).length) throw new Error('O Contábil já tem empresas: a carga inicial não deve ser repetida.');

  console.log('Estrutura:');
  await post('contabil_abas', ABAS.map((a, i) => ({ id: a.id, nome: a.nome, descricao: a.descricao, ordem: (i + 1) * 10, tipo: a.tipo, restrita: Boolean(a.restrita), conteudo: a.conteudo ?? [] })), '', 'resolution=merge-duplicates,return=minimal');
  await post('contabil_colunas', ABAS.flatMap((a) => a.colunas.map((c, j) => ({
    aba_id: a.id, chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, grupo: c.grupo ?? null, descricao: c.descricao ?? null,
    opcoes: c.opcoes ?? [], largura: c.largura ?? 140, ordem: (j + 1) * 10, fixa: Boolean(c.fixa),
    campo_empresa: c.campo_empresa ?? null, referencia: c.referencia ?? null, formula: c.formula ?? null, visivel_padrao: c.visivel_padrao !== false,
  }))), '?on_conflict=aba_id,chave', 'resolution=ignore-duplicates,return=minimal');

  const { empresas, linhas } = await gerarDados(arquivo, false);
  console.log('Dados:');
  await post('contabil_empresas', empresas);
  await post('contabil_linhas', linhas);
  console.log('Pronto. Rode no banco: select public.contabil_ligar_legalizacao();');
}

const [modo, arquivo] = process.argv.slice(2);
if (modo === 'estrutura') gerarEstrutura();
else if (modo === 'dados' && arquivo) void gerarDados(arquivo).catch((e) => { console.error(e); process.exit(1); });
else if (modo === 'enviar' && arquivo) void enviar(arquivo).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
else {
  console.error('Uso: tsx scripts/import-contabil.ts estrutura | dados <planilha.xlsx> | enviar <planilha.xlsx>');
  process.exit(1);
}
