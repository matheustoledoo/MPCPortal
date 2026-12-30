/**
 * CNAEs: busca na lista oficial do IBGE (public/dados/cnae.json) e nos
 * pacotes que o escritório já montou.
 */

import { chaveTexto } from './comum';
import type { ItemCnae, PacoteCnae } from '@/types/comercial';

export interface Subclasse { codigo: string; descricao: string; atividades: string[]; busca: string }

/** 8630503 → 8630-5/03 */
export function formatarCnae(codigo: string): string {
  const d = codigo.replace(/\D/g, '');
  return d.length === 7 ? `${d.slice(0, 4)}-${d.slice(4, 5)}/${d.slice(5)}` : codigo;
}
export const soDigitos = (s: string) => s.replace(/\D/g, '');

/** Página oficial da CNAE no IBGE para conferir notas explicativas. */
export const linkIbge = (codigo: string) =>
  `https://concla.ibge.gov.br/busca-online-cnae.html?subclasse=${soDigitos(codigo)}&tipo=cnae&versao=10&view=subclasse`;

export function prepararSubclasses(itens: [string, string, string][]): Subclasse[] {
  return itens.map(([codigo, descricao, atividades]) => {
    const lista = atividades ? atividades.split('|') : [];
    return { codigo, descricao, atividades: lista, busca: `${codigo} ${chaveTexto(descricao)} ${chaveTexto(lista.join(' '))}` };
  });
}

/** Palavras do dia a dia → termo que a lista oficial usa. */
const SINONIMOS: Record<string, string[]> = {
  dentista: ['odontolog'], medico: ['medica'], psicologo: ['psicolog'], psicologa: ['psicolog'], nutricionista: ['nutric'], fisioterapeuta: ['fisioterap'],
  advogado: ['advocat'], advocacia: ['advocat'], contador: ['contabil'], programador: ['programas de computador', 'software'], desenvolvedor: ['programas de computador', 'software'],
  site: ['internet', 'computador'], app: ['programas de computador', 'software'], influencer: ['promocao', 'publicidade'], uber: ['transporte rodoviario de passageiros', 'taxi'],
  motoboy: ['entrega rapida'], ifood: ['fornecimento de alimentos', 'entrega'], delivery: ['fornecimento de alimentos', 'entrega'], marmita: ['fornecimento de alimentos'],
  barbearia: ['cabeleireiro'], barbeiro: ['cabeleireiro'], salao: ['cabeleireiro', 'beleza'], manicure: ['manicure', 'pedicure'], mercadinho: ['minimercado'], mercado: ['mercado'],
  padaria: ['panificac', 'padaria'], loja: ['varejista'], roupa: ['vestuario'], roupas: ['vestuario'], celular: ['telefonia', 'comunicacao'], eletricista: ['eletrica'],
  encanador: ['hidraulic'], pedreiro: ['construcao', 'alvenaria'], obra: ['construcao', 'obras'], faxina: ['limpeza'], limpeza: ['limpeza'], jardineiro: ['jardin', 'paisagis'],
  academia: ['condicionamento fisico'], personal: ['condicionamento fisico'], escola: ['ensino', 'educacao'], curso: ['ensino', 'treinamento'], professor: ['ensino'],
  imobiliaria: ['imobiliari', 'corretagem'], corretor: ['corretagem'], arquiteto: ['arquitetura'], engenheiro: ['engenharia'], veterinario: ['veterinari'],
  fotografo: ['fotograf'], marketing: ['publicidade', 'marketing'], transportadora: ['transporte rodoviario de carga'], frete: ['transporte rodoviario de carga'],
  oficina: ['manutencao e reparacao', 'automotor'], mecanico: ['manutencao e reparacao mecanica'], restaurante: ['restaurante'], bar: ['bares'], holding: ['holding', 'participac'],
};

const parecido = (palavra: string) => (palavra.length > 5 ? palavra.slice(0, Math.max(5, palavra.length - 2)) : palavra);

/**
 * Busca por código ou por palavras. Título vale mais que atividade; todas as
 * palavras precisam aparecer (ou um sinônimo delas).
 */
export function buscarSubclasses(lista: Subclasse[], termo: string, limite = 40): Subclasse[] {
  const t = chaveTexto(termo);
  if (!t) return [];
  const digitos = soDigitos(t);
  if (digitos.length >= 2 && /^[\d\s./-]+$/.test(t)) return lista.filter((s) => s.codigo.startsWith(digitos)).slice(0, limite);
  const palavras = t.split(/[^a-z0-9]+/).filter((p) => p.length > 1 && !['de', 'da', 'do', 'das', 'dos', 'em', 'para', 'com', 'e', 'ou'].includes(p));
  if (!palavras.length) return [];
  // Com sinônimo conhecido, ele vem na frente: "programador" não é "programadora" de TV.
  const alternativas = palavras.map((p) => [...(SINONIMOS[p] ?? []), p, parecido(p)]);
  const pontuados: { s: Subclasse; nota: number }[] = [];
  for (const s of lista) {
    const titulo = chaveTexto(s.descricao);
    let nota = 0; let ok = true;
    for (const alts of alternativas) {
      const noTitulo = alts.findIndex((a) => titulo.includes(a));
      if (noTitulo >= 0) nota += 10 - Math.min(noTitulo, 3) + (titulo.startsWith(alts[noTitulo]) ? 1.5 : 0);
      else {
        const naBusca = alts.findIndex((a) => s.busca.includes(a));
        if (naBusca < 0) { ok = false; break; }
        nota += 3 - Math.min(naBusca, 2);
      }
    }
    if (ok) pontuados.push({ s, nota: nota - titulo.length / 200 });
  }
  return pontuados.sort((a, b) => b.nota - a.nota || a.s.codigo.localeCompare(b.s.codigo)).slice(0, limite).map((x) => x.s);
}

/** Atividade do IBGE que casa com o termo (mostra por que o CNAE apareceu). */
export function atividadeQueCasa(s: Subclasse, termo: string): string | null {
  const palavras = chaveTexto(termo).split(/[^a-z0-9]+/).filter((p) => p.length > 2);
  if (!palavras.length) return null;
  const alts = palavras.flatMap((p) => [parecido(p), ...(SINONIMOS[p] ?? [])]);
  const titulo = chaveTexto(s.descricao);
  if (palavras.every((p) => titulo.includes(parecido(p)))) return null;
  return s.atividades.find((a) => { const k = chaveTexto(a); return alts.some((p) => k.includes(p)); }) ?? null;
}

export interface UsoAnexo { anexos: string[]; pacotes: number; varia: boolean; dispensa: boolean; rt: string; crea: string; conferir: string }

/** O que o escritório já usou para cada CNAE, a partir dos pacotes. */
export function usoNosPacotes(pacotes: Pick<PacoteCnae, 'itens' | 'ativo'>[]): Map<string, UsoAnexo> {
  const mapa = new Map<string, { conjuntos: Set<string>; anexos: Set<string>; pacotes: number; dispensa: boolean; rt: string; crea: string; conferir: string }>();
  for (const p of pacotes) {
    if (p.ativo === false) continue;
    for (const i of p.itens) {
      const k = soDigitos(i.codigo);
      const a = mapa.get(k) ?? { conjuntos: new Set(), anexos: new Set(), pacotes: 0, dispensa: false, rt: '', crea: '', conferir: '' };
      a.pacotes++;
      if (i.anexos?.length) { a.conjuntos.add([...i.anexos].sort().join('/')); i.anexos.forEach((x) => a.anexos.add(x)); }
      a.dispensa ||= !!i.dispensa;
      a.rt ||= i.rt ?? '';
      a.crea ||= i.crea ?? '';
      a.conferir ||= i.conferir ?? '';
      mapa.set(k, a);
    }
  }
  const ordem = ['I', 'II', 'III', 'IV', 'V'];
  return new Map([...mapa].map(([k, a]) => [k, {
    anexos: [...a.anexos].sort((x, y) => ordem.indexOf(x) - ordem.indexOf(y)), pacotes: a.pacotes, varia: a.conjuntos.size > 1,
    dispensa: a.dispensa, rt: a.rt, crea: a.crea, conferir: a.conferir,
  }]));
}

export const rotuloAnexos = (anexos: string[] | undefined) => {
  const a = anexos ?? [];
  if (!a.length) return '';
  if (a.includes('V')) return a.includes('III') ? 'Anexo III ou V (Fator R)' : 'Anexo V (III com Fator R)';
  return `Anexo ${a.join(' ou ')}`;
};

export const cnaePrincipal = (itens: ItemCnae[]) => itens.find((i) => i.principal) ?? itens[0] ?? null;

/** Lista para colar no DBE, na Junta ou no contrato social. */
export function textoCnaes(itens: Pick<ItemCnae, 'codigo' | 'descricao' | 'principal'>[]): string {
  return itens.map((i, k) => `${formatarCnae(i.codigo)} — ${i.descricao}${i.principal || (k === 0 && !itens.some((x) => x.principal)) ? ' (principal)' : ''}`).join('\n');
}
