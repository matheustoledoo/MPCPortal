/** Textos prontos: variáveis entre chaves duplas, assunto de e-mail e links de envio. */

import { dataCurta, reais, rotuloMotivo, rotuloRegime } from './comum';
import { dataPorExtenso, reaisPorExtenso } from './extenso';
import { resumoValores } from './propostas';
import { linkWhatsApp } from '@/lib/prospeccao';
import type { Proposta, TextoComercial } from '@/types/comercial';

export const VARIAVEIS: { nome: string; descricao: string }[] = [
  { nome: 'contato', descricao: 'Primeiro nome do contato' },
  { nome: 'empresa', descricao: 'Nome do cliente' },
  { nome: 'numero', descricao: 'Número da proposta (0001/2026)' },
  { nome: 'resumo', descricao: 'Valores da proposta, linha a linha' },
  { nome: 'validade', descricao: 'Data de validade' },
  { nome: 'responsavel', descricao: 'Quem está enviando' },
  { nome: 'valor_mensal', descricao: 'Honorário mensal' },
  { nome: 'valor_pontual', descricao: 'Total cobrado uma vez' },
  { nome: 'itens', descricao: 'Lista dos serviços incluídos' },
  { nome: 'motivo', descricao: 'Abertura, transferência…' },
  { nome: 'regime', descricao: 'Regime tributário' },
  { nome: 'cnpj', descricao: 'CNPJ do cliente' },
  { nome: 'cidade', descricao: 'Cidade / UF' },
  { nome: 'data', descricao: 'Data de hoje' },
  { nome: 'representante', descricao: 'Nome completo do contato' },
  { nome: 'valor_mensal_extenso', descricao: 'Honorário mensal por extenso' },
  { nome: 'valor_pontual_extenso', descricao: 'Total de uma vez por extenso' },
  { nome: 'data_extenso', descricao: 'Data de hoje por extenso' },
];

/** Troca {{variavel}} pelo valor. O que não tiver valor fica marcado e volta em `faltando`. */
export function preencherTexto(corpo: string, valores: Record<string, string>): { texto: string; faltando: string[] } {
  const faltando = new Set<string>();
  const texto = corpo.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (tudo, nome: string) => {
    const v = valores[nome.toLowerCase()];
    if (v === undefined || v === '') { faltando.add(nome.toLowerCase()); return tudo; }
    return v;
  });
  return { texto, faltando: [...faltando] };
}

/** Texto pronto para copiar: variável sem valor some (com a vírgula ou o traço que a cercava). */
export function semVariaveisVazias(texto: string): string {
  return texto
    .replace(/,\s*\{\{\s*[\w-]+\s*\}\}(?=[!.?])/g, '')
    .replace(/\*?\{\{\s*[\w-]+\s*\}\}\*?/g, '')
    .replace(/[ \t]+([,.!?;:])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const primeiroNome = (nome: string | null | undefined) => (nome ?? '').trim().split(/\s+/)[0] ?? '';

type DadosTexto = Pick<
  Proposta,
  'codigo' | 'cliente_nome' | 'cliente_cnpj' | 'contato' | 'cidade' | 'uf' | 'validade' | 'mensal' | 'mensal_tabela' | 'pontual' | 'pontual_tabela' | 'motivo' | 'regime' | 'itens' | 'mostrar'
>;

export function valoresDaProposta(p: DadosTexto, responsavel: string, canal: TextoComercial['canal'], hoje: string): Record<string, string> {
  const incluidos = p.itens.filter((i) => !i.opcional && i.descricao.trim());
  return {
    contato: primeiroNome(p.contato),
    empresa: p.cliente_nome,
    numero: p.codigo,
    resumo: resumoValores(p, { negrito: canal === 'whatsapp', desconto: p.mostrar.desconto !== false }),
    validade: p.validade ? dataCurta(p.validade) : '',
    responsavel,
    valor_mensal: reais(p.mensal),
    valor_pontual: reais(p.pontual),
    itens: incluidos.map((i) => `• ${i.descricao}`).join('\n'),
    motivo: rotuloMotivo(p.motivo),
    regime: rotuloRegime(p.regime),
    cnpj: p.cliente_cnpj ?? '',
    cidade: [p.cidade, p.uf].filter(Boolean).join(' / '),
    data: dataCurta(hoje),
    representante: (p.contato ?? '').trim(),
    valor_mensal_extenso: reaisPorExtenso(p.mensal),
    valor_pontual_extenso: reaisPorExtenso(p.pontual),
    data_extenso: dataPorExtenso(hoje),
  };
}

/** Na primeira linha, "Assunto: …" vira o assunto do e-mail. */
export function separarAssunto(texto: string): { assunto: string; corpo: string } {
  const m = /^\s*assunto:\s*(.+)\r?\n+/i.exec(texto);
  return m ? { assunto: m[1].trim(), corpo: texto.slice(m[0].length) } : { assunto: '', corpo: texto };
}

/** Conversa do WhatsApp já com a mensagem escrita. */
export function linkMensagem(numero: string | null | undefined, texto: string): string | null {
  const link = linkWhatsApp(numero);
  return link ? `${link}?text=${encodeURIComponent(texto)}` : null;
}

export function linkEmail(email: string | null | undefined, texto: string): string | null {
  if (!email) return null;
  const { assunto, corpo } = separarAssunto(texto);
  return `mailto:${encodeURIComponent(email).replace('%40', '@')}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo.replace(/\n/g, '\r\n'))}`;
}
