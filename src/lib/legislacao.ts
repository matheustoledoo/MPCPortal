/**
 * Legislação e ajuda (menu Apoio, migration 0041).
 *
 * O portal guarda o que a equipe cadastrar — texto, link oficial e anexos —
 * e não interpreta a norma. A situação (vigente, revogada…) é informada por
 * quem cadastra e deve ser conferida na fonte oficial.
 */

import type { AnexoArquivo } from '@/types/banco';

export type TipoNorma =
  | 'constituicao' | 'emenda_constitucional' | 'lei_complementar' | 'lei' | 'medida_provisoria' | 'decreto'
  | 'instrucao_normativa' | 'resolucao' | 'portaria' | 'ato_declaratorio' | 'solucao_consulta' | 'parecer'
  | 'convenio' | 'ajuste_sinief' | 'deliberacao' | 'norma_contabil' | 'jurisprudencia'
  | 'manual' | 'orientacao_interna' | 'modelo' | 'outro';

export type EsferaNorma = 'federal' | 'estadual' | 'municipal' | 'interna' | 'outra';
export type SituacaoNorma = 'vigente' | 'alterada' | 'revogada' | 'suspensa' | 'em_consulta' | 'nao_informada';

export interface Norma {
  id: string;
  titulo: string;
  tipo: TipoNorma;
  numero: string | null;
  data_publicacao: string | null;
  vigencia_inicio: string | null;
  esfera: EsferaNorma;
  uf: string | null;
  municipio: string | null;
  orgao: string | null;
  situacao: SituacaoNorma;
  ementa: string;
  conteudo: string;
  nota_interna: string;
  link_oficial: string | null;
  assuntos: string[];
  areas: string[];
  anexos: AnexoArquivo[];
  fixada: boolean;
  visualizacoes: number;
  texto_busca: string;
  criado_por: string | null;
  criado_por_nome: string | null;
  atualizado_por_nome: string | null;
  excluida_em: string | null;
  created_at: string;
  updated_at: string;
}

/** O que a lista carrega (o texto completo só ao abrir o item). */
export const CAMPOS_LISTA =
  'id, titulo, tipo, numero, data_publicacao, vigencia_inicio, esfera, uf, municipio, orgao, situacao, ementa, link_oficial, assuntos, areas, anexos, fixada, visualizacoes, criado_por, criado_por_nome, atualizado_por_nome, excluida_em, created_at, updated_at';

/** A lista não traz o texto completo nem o índice de busca (que inclui o texto): a busca no texto vai ao banco. */
export type ResumoNorma = Omit<Norma, 'conteudo' | 'nota_interna' | 'texto_busca'>;

/** O que dá para procurar sem ir ao banco: tudo do item, menos o texto completo. */
export function textoLocal(n: ResumoNorma): string {
  return normalizar(
    [n.titulo, n.numero, n.orgao, n.municipio, n.uf, n.ementa, citacao(n), rotuloTipoNorma(n.tipo), ...n.assuntos, ...n.areas, ...n.anexos.map((a) => a.nome)]
      .filter(Boolean)
      .join(' '),
  );
}

/** Grupos só organizam o seletor; a ordem é a de uso no escritório. */
export const TIPOS_NORMA: { valor: TipoNorma; rotulo: string; grupo: 'Legislação' | 'Atos da administração' | 'Ajuda e uso interno' }[] = [
  { valor: 'lei', rotulo: 'Lei', grupo: 'Legislação' },
  { valor: 'lei_complementar', rotulo: 'Lei Complementar', grupo: 'Legislação' },
  { valor: 'decreto', rotulo: 'Decreto', grupo: 'Legislação' },
  { valor: 'medida_provisoria', rotulo: 'Medida Provisória', grupo: 'Legislação' },
  { valor: 'constituicao', rotulo: 'Constituição', grupo: 'Legislação' },
  { valor: 'emenda_constitucional', rotulo: 'Emenda Constitucional', grupo: 'Legislação' },
  { valor: 'instrucao_normativa', rotulo: 'Instrução Normativa', grupo: 'Atos da administração' },
  { valor: 'resolucao', rotulo: 'Resolução', grupo: 'Atos da administração' },
  { valor: 'portaria', rotulo: 'Portaria', grupo: 'Atos da administração' },
  { valor: 'ato_declaratorio', rotulo: 'Ato Declaratório', grupo: 'Atos da administração' },
  { valor: 'solucao_consulta', rotulo: 'Solução de Consulta', grupo: 'Atos da administração' },
  { valor: 'parecer', rotulo: 'Parecer', grupo: 'Atos da administração' },
  { valor: 'convenio', rotulo: 'Convênio (CONFAZ)', grupo: 'Atos da administração' },
  { valor: 'ajuste_sinief', rotulo: 'Ajuste SINIEF', grupo: 'Atos da administração' },
  { valor: 'deliberacao', rotulo: 'Deliberação', grupo: 'Atos da administração' },
  { valor: 'norma_contabil', rotulo: 'Norma contábil (NBC/CPC)', grupo: 'Atos da administração' },
  { valor: 'jurisprudencia', rotulo: 'Jurisprudência', grupo: 'Atos da administração' },
  { valor: 'manual', rotulo: 'Manual / guia', grupo: 'Ajuda e uso interno' },
  { valor: 'orientacao_interna', rotulo: 'Orientação interna', grupo: 'Ajuda e uso interno' },
  { valor: 'modelo', rotulo: 'Modelo / formulário', grupo: 'Ajuda e uso interno' },
  { valor: 'outro', rotulo: 'Outro', grupo: 'Ajuda e uso interno' },
];

export const ESFERAS: { valor: EsferaNorma; rotulo: string }[] = [
  { valor: 'federal', rotulo: 'Federal' },
  { valor: 'estadual', rotulo: 'Estadual' },
  { valor: 'municipal', rotulo: 'Municipal' },
  { valor: 'interna', rotulo: 'Interna (escritório)' },
  { valor: 'outra', rotulo: 'Outra' },
];

export const SITUACOES: { valor: SituacaoNorma; rotulo: string; tom: 'sucesso' | 'alerta' | 'erro' | 'neutro' | 'info' }[] = [
  { valor: 'vigente', rotulo: 'Vigente', tom: 'sucesso' },
  { valor: 'alterada', rotulo: 'Alterada', tom: 'alerta' },
  { valor: 'revogada', rotulo: 'Revogada', tom: 'erro' },
  { valor: 'suspensa', rotulo: 'Suspensa', tom: 'alerta' },
  { valor: 'em_consulta', rotulo: 'Em consulta pública', tom: 'info' },
  { valor: 'nao_informada', rotulo: 'Situação não informada', tom: 'neutro' },
];

/** Sugestões; a pessoa pode digitar outra área. */
export const AREAS_SUGERIDAS = ['Fiscal', 'Contábil', 'Departamento Pessoal', 'Legalização', 'Societário', 'Tributário', 'Previdenciário', 'Atendimento', 'Geral'];

export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

export const rotuloTipoNorma = (t: string) => TIPOS_NORMA.find((x) => x.valor === t)?.rotulo ?? t;
export const rotuloEsfera = (e: string) => ESFERAS.find((x) => x.valor === e)?.rotulo ?? e;
export const situacaoDe = (s: string) => SITUACOES.find((x) => x.valor === s) ?? SITUACOES[SITUACOES.length - 1];

/** Tipos de ajuda interna não levam "nº". */
const SEM_NUMERO: TipoNorma[] = ['manual', 'orientacao_interna', 'modelo', 'outro', 'jurisprudencia', 'constituicao'];

/**
 * Como a norma é citada: "Lei Complementar nº 123/2006". Sem número, só o
 * tipo; o ano da publicação entra quando o número não traz ano.
 */
export function citacao(n: Pick<Norma, 'tipo' | 'numero' | 'data_publicacao'>): string {
  const tipo = rotuloTipoNorma(n.tipo).replace(/ \(.*\)$/, '').replace(' / guia', '').replace(' / formulário', '');
  const numero = (n.numero ?? '').trim();
  if (!numero) return tipo;
  const temAno = /\/\s*\d{2,4}$/.test(numero) || /\bde\s+\d{4}$/.test(numero);
  const ano = !temAno && n.data_publicacao ? `/${n.data_publicacao.slice(0, 4)}` : '';
  // "ICMS 142/2018", "RFB nº 2.110": quem cadastrou já escreveu como se cita.
  const prefixo = SEM_NUMERO.includes(n.tipo) || /^[a-zA-Zº°]/.test(numero) ? '' : 'nº ';
  return `${tipo} ${prefixo}${numero}${ano}`;
}

/** Onde vale: "Federal", "Estadual · SP", "Municipal · São Paulo/SP". */
export function abrangencia(n: Pick<Norma, 'esfera' | 'uf' | 'municipio'>): string {
  if (n.esfera === 'municipal') return ['Municipal', [n.municipio, n.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ');
  if (n.esfera === 'estadual') return ['Estadual', n.uf].filter(Boolean).join(' · ');
  return rotuloEsfera(n.esfera);
}

/** Igual a `texto_normalizado()` do banco: minúsculas e sem acento. */
export function normalizar(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Todas as palavras do termo precisam aparecer (em qualquer ordem). */
export function combinaBusca(n: { texto_busca: string }, termo: string): boolean {
  const palavras = normalizar(termo).split(/\s+/).filter(Boolean);
  return palavras.every((p) => n.texto_busca.includes(p));
}

/** Trechos do texto em volta de cada ocorrência do termo (para mostrar onde achou). */
export function trechosComTermo(texto: string, termo: string, max = 3, raio = 90): string[] {
  const palavras = normalizar(termo).split(/\s+/).filter((p) => p.length >= 2);
  if (!palavras.length || !texto) return [];
  const base = normalizar(texto);
  const trechos: string[] = [];
  let ultimoFim = -1;
  let i = base.indexOf(palavras[0]);
  while (i >= 0 && trechos.length < max) {
    const ini = Math.max(0, i - raio);
    const fim = Math.min(texto.length, i + palavras[0].length + raio);
    if (ini > ultimoFim) {
      trechos.push(`${ini > 0 ? '…' : ''}${texto.slice(ini, fim).replace(/\s+/g, ' ').trim()}${fim < texto.length ? '…' : ''}`);
      ultimoFim = fim;
    }
    i = base.indexOf(palavras[0], i + palavras[0].length);
  }
  return trechos;
}

/** Só http(s): impede `javascript:` e afins em links cadastrados. */
export function linkSeguro(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** "01/03/2026" a partir de "2026-03-01" (sem fuso: é só uma data). */
export function dataCurta(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Lista de assuntos a partir do que foi digitado ("simples, icms; pis"). */
export function separarAssuntos(texto: string): string[] {
  return [...new Set(texto.split(/[,;\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 30);
}

/** Nome do print colado da área de transferência. */
export function nomeDoPrint(agora = new Date(), tipo = 'image/png'): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const ext = tipo === 'image/jpeg' ? 'jpg' : tipo === 'image/webp' ? 'webp' : tipo === 'image/gif' ? 'gif' : 'png';
  return `print-${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}-${p(agora.getHours())}${p(agora.getMinutes())}${p(agora.getSeconds())}.${ext}`;
}
