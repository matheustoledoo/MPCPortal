/**
 * Diagnóstico de maturidade (funções puras).
 *
 * O resultado que vale é o que o banco calcula ao salvar
 * (`comercial_diagnostico_resumo`); aqui está a mesma conta para a tela
 * mostrar o efeito de cada resposta na hora.
 */

import { chaveTexto, novoId } from './comum';
import type { AcaoPlano, DimensaoDiagnostico, EstruturaDiagnostico, PerguntaDiagnostico, ResultadoDiagnostico, ResultadoDimensao } from '@/types/comercial';

const duasCasas = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export const notaMaxima = (e: EstruturaDiagnostico) => (e.escala?.length ? Math.max(...e.escala.map((x) => x.nota)) : 3);

export function calcularDiagnostico(e: EstruturaDiagnostico, respostas: Record<string, number>): ResultadoDiagnostico {
  const topo = notaMaxima(e);
  const critico = e.situacoes?.critico_ate ?? 40;
  const atencao = e.situacoes?.atencao_ate ?? 70;
  const dimensoes: ResultadoDimensao[] = (e.dimensoes ?? []).map((d) => {
    let pontos = 0; let respondidas = 0;
    for (const q of d.perguntas ?? []) {
      const n = respostas[q.id];
      if (typeof n === 'number' && Number.isFinite(n)) { pontos += Math.min(topo, Math.max(0, n)); respondidas++; }
    }
    const maximo = (d.perguntas?.length ?? 0) * topo;
    const percentual = maximo > 0 ? duasCasas((pontos * 100) / maximo) : 0;
    return {
      id: d.id, nome: d.curto || d.nome, pontos, maximo, percentual, respondidas, perguntas: d.perguntas?.length ?? 0,
      situacao: respondidas === 0 ? 'sem_resposta' : percentual <= critico ? 'critico' : percentual <= atencao ? 'atencao' : 'adequado',
    };
  });
  const s = (k: 'pontos' | 'maximo' | 'respondidas' | 'perguntas') => dimensoes.reduce((t, d) => t + d[k], 0);
  const percentual = s('maximo') > 0 ? duasCasas((s('pontos') * 100) / s('maximo')) : 0;
  const nivel = [...(e.niveis ?? [])].sort((a, b) => a.ate - b.ate).find((n) => percentual <= n.ate) ?? null;
  return {
    pontos: s('pontos'), maximo: s('maximo'), percentual, respondidas: s('respondidas'), perguntas: s('perguntas'),
    nivel: s('respondidas') > 0 ? nivel?.nome ?? null : null, caracteristica: s('respondidas') > 0 ? nivel?.caracteristica ?? null : null, dimensoes,
  };
}

export interface PontoPrioritario { dimensao: DimensaoDiagnostico; pergunta: PerguntaDiagnostico; nota: number; percentual: number }

/**
 * O que atacar primeiro: áreas com menor aproveitamento e, dentro delas, as
 * perguntas com menor nota (0 e 1). É o que a planilha pede no relatório:
 * "as áreas que deverão ter prioridade na alavancagem".
 */
export function prioridades(e: EstruturaDiagnostico, respostas: Record<string, number>, limite = 10): PontoPrioritario[] {
  const r = calcularDiagnostico(e, respostas);
  const lista: PontoPrioritario[] = [];
  for (const d of e.dimensoes) {
    const res = r.dimensoes.find((x) => x.id === d.id);
    for (const q of d.perguntas) {
      const n = respostas[q.id];
      if (typeof n === 'number' && n <= 1) lista.push({ dimensao: d, pergunta: q, nota: n, percentual: res?.percentual ?? 0 });
    }
  }
  return lista.sort((a, b) => a.nota - b.nota || a.percentual - b.percentual).slice(0, limite);
}

export function pontosFortes(r: ResultadoDiagnostico) {
  return r.dimensoes.filter((d) => d.respondidas > 0 && d.situacao === 'adequado').sort((a, b) => b.percentual - a.percentual);
}
export function areasPrioritarias(r: ResultadoDiagnostico) {
  return r.dimensoes.filter((d) => d.respondidas > 0 && d.situacao !== 'adequado').sort((a, b) => a.percentual - b.percentual);
}

const lista = (nomes: string[]) => (nomes.length <= 1 ? nomes[0] ?? '' : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`);
const p1 = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/** Rascunho do parecer, só com o que as respostas mostram. A equipe completa. */
export function rascunhoParecer(nome: string, r: ResultadoDiagnostico): string {
  if (r.respondidas === 0) return '';
  const fracos = areasPrioritarias(r).slice(0, 3);
  const fortes = pontosFortes(r).slice(0, 3);
  const partes = [
    `${nome} somou ${r.pontos} de ${r.maximo} pontos (${p1(r.percentual)})${r.nivel ? `, no nível ${r.nivel}` : ''}.${r.caracteristica ? ` ${r.caracteristica.replace(/\.?$/, '.')}` : ''}`,
  ];
  if (r.respondidas < r.perguntas) partes.push(`Foram respondidas ${r.respondidas} de ${r.perguntas} perguntas; as demais contam como zero.`);
  if (fracos.length) partes.push(`As áreas que pedem prioridade são ${lista(fracos.map((d) => `${d.nome} (${p1(d.percentual)})`))}.`);
  if (fortes.length) partes.push(`Os pontos fortes são ${lista(fortes.map((d) => `${d.nome} (${p1(d.percentual)})`))}.`);
  return partes.join('\n\n');
}

/** Plano de ação sugerido a partir das prioridades; não repete o que já está no plano. */
export function planoSugerido(e: EstruturaDiagnostico, respostas: Record<string, number>, atual: AcaoPlano[], limite = 6): AcaoPlano[] {
  const tem = new Set(atual.map((a) => a.pergunta).filter(Boolean));
  return prioridades(e, respostas, 100)
    .filter((x) => !tem.has(x.pergunta.id) && (x.pergunta.acao ?? '').trim())
    .slice(0, limite)
    .map((x) => ({ id: novoId(), dimensao: x.dimensao.id, pergunta: x.pergunta.id, acao: x.pergunta.acao!.trim(), prazo: null, responsavel_id: null, tarefa_id: null }));
}

/** O questionário está pronto para uso? Devolve o que falta. */
const SAUDE = /saude|medic|clinic|estetic|dermat|odonto|dentist|biomed|fisioter|nutri|psico/;

/**
 * Questionário que mais combina com o segmento do cliente: o do mesmo
 * segmento; senão, um que tenha palavra em comum; senão, o de clínica para
 * quem é da saúde; senão, o que serve para qualquer empresa.
 */
export function sugerirModelo<M extends { nome: string; segmento: string | null }>(modelos: M[], segmento: string | null | undefined): M | undefined {
  const geral = modelos.find((m) => !m.segmento) ?? modelos[0];
  const alvo = chaveTexto(segmento);
  if (!alvo) return geral;
  const comSegmento = modelos.filter((m) => m.segmento);
  const palavras = (t: string) => chaveTexto(t).split(/[^a-z0-9]+/).filter((p) => p.length > 3);
  const doCliente = new Set(palavras(alvo));
  return comSegmento.find((m) => chaveTexto(m.segmento) === alvo)
    ?? comSegmento.find((m) => palavras(`${m.segmento} ${m.nome}`).some((p) => doCliente.has(p)))
    ?? (SAUDE.test(alvo) ? comSegmento.find((m) => SAUDE.test(chaveTexto(`${m.segmento} ${m.nome}`))) : undefined)
    ?? geral;
}

export function problemasDoModelo(e: EstruturaDiagnostico): string[] {
  const p: string[] = [];
  if (!e.dimensoes.length) p.push('Inclua ao menos uma área.');
  if (e.dimensoes.some((d) => !d.nome.trim())) p.push('Há área sem nome.');
  if (e.dimensoes.some((d) => !d.perguntas.length)) p.push('Há área sem perguntas.');
  if (e.dimensoes.some((d) => d.perguntas.some((q) => !q.texto.trim()))) p.push('Há pergunta em branco.');
  if (e.escala.length < 2) p.push('A escala precisa de pelo menos duas notas.');
  const n = [...e.niveis].sort((a, b) => a.ate - b.ate);
  if (!n.length || n[n.length - 1].ate < 100) p.push('O último nível precisa ir até 100%.');
  return p;
}

/** Copia a estrutura com novos identificadores (duplicar para outro segmento). */
export function copiarEstrutura(e: EstruturaDiagnostico): EstruturaDiagnostico {
  return {
    ...structuredClone(e),
    dimensoes: e.dimensoes.map((d) => ({ ...d, id: novoId(), perguntas: d.perguntas.map((q) => ({ ...q, id: novoId() })) })),
  };
}

/* -------------------------------------------------------------------------- */
/* Planilha preenchida pelo cliente                                            */
/* -------------------------------------------------------------------------- */

export interface LeituraDiagnostico {
  respostas: Record<string, number>;
  lidas: number;
  cliente: string;
  data: string | null;
  naoReconhecidas: string[];
}

/** Compara sem acento, pontuação e espaços: a planilha e o modelo podem diferir em vírgulas. */
const compacto = (s: unknown) => chaveTexto(s).replace(/[^a-z0-9]/g, '');

/**
 * Lê a aba "Diagnóstico" preenchida: a pergunta na coluna B e a nota na D.
 * As notas entram pela pergunta, não pela posição, então linhas a mais ou
 * fora de ordem não trocam respostas.
 */
export function lerPlanilhaDiagnostico(celulas: unknown[][], e: EstruturaDiagnostico): LeituraDiagnostico | { erro: string } {
  const porTexto = new Map<string, string>();
  for (const d of e.dimensoes) for (const q of d.perguntas) porTexto.set(compacto(q.texto), q.id);
  const topo = notaMaxima(e);
  const respostas: Record<string, number> = {};
  const naoReconhecidas: string[] = [];
  let achadas = 0;
  for (const l of celulas) {
    const texto = String(l?.[1] ?? '').trim();
    if (!texto) continue;
    const id = porTexto.get(compacto(texto));
    if (!id) {
      if (/\?\s*$/.test(texto)) naoReconhecidas.push(texto);
      continue;
    }
    achadas++;
    const bruto = l[3];
    const n = typeof bruto === 'number' ? bruto : /^\s*\d+([.,]\d+)?\s*$/.test(String(bruto ?? '')) ? Number(String(bruto).replace(',', '.')) : NaN;
    if (Number.isFinite(n) && n >= 0 && n <= topo) respostas[id] = Math.round(n);
  }
  if (achadas === 0) return { erro: 'As perguntas desta planilha não são as do questionário escolhido.' };
  let cliente = ''; let data: string | null = null;
  for (const l of celulas.slice(0, 5)) {
    (l ?? []).forEach((v, k) => {
      const depois = [l[k + 1], l[k + 2]].find((x) => x !== null && x !== undefined && String(x).trim() !== '');
      if (/^(clinica|empresa|cliente)\s*:?$/.test(chaveTexto(v)) && depois) cliente = String(depois).trim();
      if (/^data\s*:?$/.test(chaveTexto(v)) && depois) {
        if (depois instanceof Date && !Number.isNaN(depois.getTime())) data = depois.toISOString().slice(0, 10);
        else { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(depois).trim()); if (m) data = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
      }
    });
  }
  return { respostas, lidas: Object.keys(respostas).length, cliente, data, naoReconhecidas };
}
