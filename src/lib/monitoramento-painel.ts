/**
 * Monitoramento — tipos das respostas das RPCs `monitor_*` e agregações puras
 * usadas pelo painel (por time, por pessoa, por dia, por tela, por módulo).
 * Unidades: tempos de uso em MINUTOS (uma linha de `atividade_minutos` = 1 min).
 */

import type { Area, Role } from '@/types/banco';

import { type EstadoAtividade, type Expediente, moduloDaRota, moduloDaTabela, rotuloRota } from './monitoramento';

export interface PessoaResumo {
  id: string;
  nome: string;
  email: string;
  area: Area | null;
  role: Role;
  ativo: boolean;
  cargo: string | null;
  ultimo_acesso: string | null;
  ultimo_visto: string | null;
  online: boolean;
  estado: EstadoAtividade | null;
  rota: string | null;
  online_desde: string | null;
  dispositivo: string | null;
  ativos: number;
  ociosos: number;
  fundo: number;
  dias: number;
  chegada_s: number | null;
  saida_s: number | null;
  sessoes: number;
  logins: number;
  paginas: number;
  cliques: number;
  erros: number;
  falhas: number;
  criou: number;
  editou: number;
  excluiu: number;
  exportou: number;
  importou: number;
  confidencial: number;
  acoes: number;
  mensagens: number;
  posts: number;
  tarefas: number;
}

export interface Resumo {
  de: string;
  ate: string;
  gerado_em: string;
  expediente: Expediente | null;
  pessoas: PessoaResumo[];
  /** Por pessoa e dia: a = ativos, o = ociosos, f = fundo (min); p/ul = primeiro/último minuto (HH:MI). */
  serie: { u: string; d: string; a: number; o: number; f: number; p: string; ul: string }[];
  /** Minutos ativos por pessoa, dia da semana ISO (w) e hora (h). */
  calor: { u: string; w: number; h: number; n: number }[];
  /** Minutos por pessoa e tela: a = ativos, m = total com o portal aberto. */
  telas: { u: string; r: string; a: number; m: number }[];
  /** Vezes que a pessoa abriu cada tela. */
  visitas: { u: string; r: string; n: number }[];
  /** Alterações de dados (auditoria) por pessoa, tabela e ação. */
  modulos: { u: string; t: string; a: string; n: number }[];
  /** Último dia do período em blocos de 15 min (0–95): maior estado do bloco. */
  faixas: { u: string; b: number; e: EstadoAtividade }[];
}

export interface PessoaOnline {
  usuario_id: string;
  nome: string;
  area: Area | null;
  estado: EstadoAtividade;
  abas: number;
  rota: string | null;
  desde: string;
  ultimo_pulso: string;
  dispositivo: string | null;
  navegador: string | null;
  sistema: string | null;
  ip: string | null;
}

export interface Registro {
  chave: string;
  em: string;
  usuario_id: string | null;
  nome: string | null;
  area: Area | null;
  /** login, logout, abriu, pagina, clique, erro, login_falhou — ou "dados" (auditoria). */
  tipo: string;
  rota: string | null;
  rotulo: string | null;
  ip: string | null;
  detalhe: Record<string, unknown> | null;
  acao: string | null;
  tabela: string | null;
  registro_id: string | null;
  campos: string[] | null;
  audit_id: number | null;
}

export interface PaginaRegistros {
  itens: Registro[];
  mais: boolean;
  proximo: string | null;
}

export interface Alerta {
  tipo: 'login_falhou' | 'fora_expediente' | 'novo_aparelho' | 'novo_ip' | 'ips_simultaneos' | 'exclusoes' | 'exportacao' | 'confidencial' | 'erros';
  gravidade: 'alta' | 'media' | 'baixa';
  usuario_id: string | null;
  nome: string | null;
  area: Area | null;
  em: string;
  titulo: string;
  detalhe: Record<string, unknown> | null;
}

export interface SessaoDia {
  id: string;
  inicio: string;
  fim: string | null;
  aberta: boolean;
  motivo: 'logout' | 'inatividade' | null;
  login: boolean;
  ip: string | null;
  navegador: string | null;
  sistema: string | null;
  dispositivo: string | null;
  tela: string | null;
  ativos: number;
  ociosos: number;
  fundo: number;
  paginas: number;
}

export interface EventoDia {
  id: number;
  tipo: string;
  rota: string | null;
  rotulo: string | null;
  ip: string | null;
  detalhe: Record<string, unknown> | null;
  em: string;
}

export interface DadoDia {
  id: number;
  acao: string;
  tabela: string;
  registro_id: string | null;
  campos: string[] | null;
  em: string;
}

export interface DiaPessoa {
  dia: string;
  /** i = minuto do dia (0–1439), e = estado, r = rota. */
  minutos: { i: number; e: EstadoAtividade; r: string | null }[];
  sessoes: SessaoDia[];
  eventos: EventoDia[];
  dados: DadoDia[];
}

export interface AparelhosPessoa {
  aparelhos: { dispositivo: string | null; navegador: string | null; sistema: string | null; tela: string | null; sessoes: number; primeiro: string; ultimo: string }[];
  ips: { ip: string; vezes: number; primeiro: string; ultimo: string }[];
}

/** Endereço da página de uma pessoa no painel, mantendo o período. */
export function linkPessoa(id: string, de: string, ate: string): string {
  return `/monitoramento/pessoa/${id}?de=${de}&ate=${ate}`;
}

/* -------------------------------------------------------------------------- */
/* Agregações                                                                  */
/* -------------------------------------------------------------------------- */

export interface Totais {
  pessoas: number;
  /** Pessoas que usaram o portal no período (minutos registrados ou login). */
  usaram: number;
  ativos: number;
  ociosos: number;
  fundo: number;
  pessoaDias: number;
  logins: number;
  falhas: number;
  paginas: number;
  cliques: number;
  erros: number;
  criou: number;
  editou: number;
  excluiu: number;
  exportou: number;
  importou: number;
  confidencial: number;
  acoes: number;
  mensagens: number;
  /** Chegada/saída média ponderada pelos dias de uso (segundos do dia). */
  chegada_s: number | null;
  saida_s: number | null;
}

export function totaisDe(pessoas: PessoaResumo[]): Totais {
  const t: Totais = {
    pessoas: pessoas.length,
    usaram: 0,
    ativos: 0,
    ociosos: 0,
    fundo: 0,
    pessoaDias: 0,
    logins: 0,
    falhas: 0,
    paginas: 0,
    cliques: 0,
    erros: 0,
    criou: 0,
    editou: 0,
    excluiu: 0,
    exportou: 0,
    importou: 0,
    confidencial: 0,
    acoes: 0,
    mensagens: 0,
    chegada_s: null,
    saida_s: null,
  };
  let somaCheg = 0;
  let somaSai = 0;
  let diasHorario = 0;
  for (const p of pessoas) {
    if (p.ativos + p.ociosos + p.fundo > 0 || p.logins > 0 || p.acoes > 0) t.usaram += 1;
    t.ativos += p.ativos;
    t.ociosos += p.ociosos;
    t.fundo += p.fundo;
    t.pessoaDias += p.dias;
    t.logins += p.logins;
    t.falhas += p.falhas;
    t.paginas += p.paginas;
    t.cliques += p.cliques;
    t.erros += p.erros;
    t.criou += p.criou;
    t.editou += p.editou;
    t.excluiu += p.excluiu;
    t.exportou += p.exportou;
    t.importou += p.importou;
    t.confidencial += p.confidencial;
    t.acoes += p.acoes;
    t.mensagens += p.mensagens;
    if (p.dias > 0 && p.chegada_s != null && p.saida_s != null) {
      somaCheg += p.chegada_s * p.dias;
      somaSai += p.saida_s * p.dias;
      diasHorario += p.dias;
    }
  }
  if (diasHorario > 0) {
    t.chegada_s = Math.round(somaCheg / diasHorario);
    t.saida_s = Math.round(somaSai / diasHorario);
  }
  return t;
}

/** Minutos ativos por dia de uso (0 quando não houve uso). */
export function mediaAtivaPorDia(p: { ativos: number; dias: number }): number {
  return p.dias > 0 ? p.ativos / p.dias : 0;
}

/** Proporção do tempo com o portal aberto em que a pessoa estava de fato usando. */
export function aproveitamento(p: { ativos: number; ociosos: number; fundo: number }): number | null {
  const total = p.ativos + p.ociosos + p.fundo;
  return total > 0 ? p.ativos / total : null;
}

function filtro(ids?: Set<string> | null) {
  return (u: string) => !ids || ids.has(u);
}

export interface PontoDia {
  dia: string;
  a: number;
  o: number;
  f: number;
  /** Pessoas com uso no dia. */
  pessoas: number;
}

/** Soma a série por dia (todos os dias do período, inclusive os vazios). */
export function seriePorDia(serie: Resumo['serie'], dias: string[], ids?: Set<string> | null): PontoDia[] {
  const ok = filtro(ids);
  const mapa = new Map<string, PontoDia>(dias.map((d) => [d, { dia: d, a: 0, o: 0, f: 0, pessoas: 0 }]));
  for (const s of serie) {
    if (!ok(s.u)) continue;
    const p = mapa.get(s.d);
    if (!p) continue;
    p.a += s.a;
    p.o += s.o;
    p.f += s.f;
    p.pessoas += 1;
  }
  return dias.map((d) => mapa.get(d)!);
}

/** Mapa de calor: chave "w-h" → minutos ativos. */
export function calorDe(calor: Resumo['calor'], ids?: Set<string> | null): Map<string, number> {
  const ok = filtro(ids);
  const m = new Map<string, number>();
  for (const c of calor) {
    if (!ok(c.u)) continue;
    const k = `${c.w}-${c.h}`;
    m.set(k, (m.get(k) ?? 0) + c.n);
  }
  return m;
}

/** Minutos ativos por hora do dia (0–23), somando os dias da semana. */
export function ativosPorHora(calor: Resumo['calor'], ids?: Set<string> | null): number[] {
  const ok = filtro(ids);
  const horas = Array.from({ length: 24 }, () => 0);
  for (const c of calor) if (ok(c.u) && c.h >= 0 && c.h < 24) horas[c.h] += c.n;
  return horas;
}

export interface TelaAgregada {
  rotulo: string;
  modulo: string;
  ativos: number;
  minutos: number;
  visitas: number;
  pessoas: number;
}

/** Telas agrupadas pelo nome (rotas diferentes da mesma tela somam juntas). */
export function telasDe(telas: Resumo['telas'], visitas: Resumo['visitas'], ids?: Set<string> | null): TelaAgregada[] {
  const ok = filtro(ids);
  const mapa = new Map<string, TelaAgregada & { quem: Set<string> }>();
  const pegar = (rota: string) => {
    const rotulo = rotuloRota(rota);
    let t = mapa.get(rotulo);
    if (!t) {
      t = { rotulo, modulo: moduloDaRota(rota), ativos: 0, minutos: 0, visitas: 0, pessoas: 0, quem: new Set() };
      mapa.set(rotulo, t);
    }
    return t;
  };
  for (const t of telas) {
    if (!ok(t.u)) continue;
    const x = pegar(t.r);
    x.ativos += t.a;
    x.minutos += t.m;
    x.quem.add(t.u);
  }
  for (const v of visitas) {
    if (!ok(v.u)) continue;
    const x = pegar(v.r);
    x.visitas += v.n;
    x.quem.add(v.u);
  }
  return [...mapa.values()]
    .map(({ quem, ...t }) => ({ ...t, pessoas: quem.size }))
    .sort((a, b) => b.ativos - a.ativos || b.minutos - a.minutos || b.visitas - a.visitas);
}

export interface ModuloAgregado {
  modulo: string;
  criou: number;
  editou: number;
  excluiu: number;
  outros: number;
  total: number;
}

/** Alterações de dados por módulo do portal. */
export function modulosDe(modulos: Resumo['modulos'], ids?: Set<string> | null): ModuloAgregado[] {
  const ok = filtro(ids);
  const mapa = new Map<string, ModuloAgregado>();
  for (const m of modulos) {
    if (!ok(m.u)) continue;
    const nome = moduloDaTabela(m.t);
    let x = mapa.get(nome);
    if (!x) {
      x = { modulo: nome, criou: 0, editou: 0, excluiu: 0, outros: 0, total: 0 };
      mapa.set(nome, x);
    }
    const acao = m.a.toUpperCase();
    if (acao === 'INSERT') x.criou += m.n;
    else if (acao === 'UPDATE' || acao === 'ADMIN_UPDATE') x.editou += m.n;
    else if (acao === 'DELETE') x.excluiu += m.n;
    else x.outros += m.n;
    x.total += m.n;
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total);
}

/** Blocos de 15 min do último dia do período para uma pessoa (índice 0–95 → estado). */
export function faixaDe(faixas: Resumo['faixas'], id: string): (EstadoAtividade | 0)[] {
  const blocos: (EstadoAtividade | 0)[] = Array.from({ length: 96 }, () => 0);
  for (const f of faixas) if (f.u === id && f.b >= 0 && f.b < 96) blocos[f.b] = f.e;
  return blocos;
}

/** Minutos ativos de uma pessoa em cada dia do período (para a minissérie do cartão). */
export function serieDaPessoa(serie: Resumo['serie'], dias: string[], id: string): number[] {
  const mapa = new Map<string, number>();
  for (const s of serie) if (s.u === id) mapa.set(s.d, s.a);
  return dias.map((d) => mapa.get(d) ?? 0);
}

/** Agrupa as pessoas por time (área), na ordem dos times do portal. Sem área → "sem_time". */
export function pessoasPorTime(pessoas: PessoaResumo[], ordem: string[]): { time: string; pessoas: PessoaResumo[] }[] {
  const mapa = new Map<string, PessoaResumo[]>();
  for (const p of pessoas) {
    const k = p.area ?? 'sem_time';
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k)!.push(p);
  }
  const chaves = [...ordem.filter((o) => mapa.has(o)), ...[...mapa.keys()].filter((k) => !ordem.includes(k))];
  return chaves.map((time) => ({ time, pessoas: mapa.get(time)! }));
}

/** Quem conta no painel: ativos sempre; desativados só se tiveram algum registro no período. */
export function pessoasVisiveis(pessoas: PessoaResumo[]): PessoaResumo[] {
  return pessoas.filter((p) => p.ativo || p.ativos + p.ociosos + p.fundo + p.logins + p.acoes + p.paginas > 0);
}

/**
 * Faixa de 1440 minutos → trechos contínuos do mesmo estado (para desenhar a
 * linha do tempo com poucos retângulos). Minutos sem registro ficam de fora.
 */
export function trechosDoDia(minutos: { i: number; e: EstadoAtividade }[]): { ini: number; fim: number; e: EstadoAtividade }[] {
  const ord = [...minutos].sort((a, b) => a.i - b.i);
  const trechos: { ini: number; fim: number; e: EstadoAtividade }[] = [];
  for (const m of ord) {
    const ult = trechos[trechos.length - 1];
    if (ult && ult.e === m.e && m.i === ult.fim) ult.fim = m.i + 1;
    else trechos.push({ ini: m.i, fim: m.i + 1, e: m.e });
  }
  return trechos;
}

/** Totais de um dia a partir dos minutos (min). */
export function totaisDoDia(minutos: { i: number; e: EstadoAtividade }[]): { a: number; o: number; f: number; primeiro: number | null; ultimo: number | null } {
  let a = 0;
  let o = 0;
  let f = 0;
  let primeiro: number | null = null;
  let ultimo: number | null = null;
  for (const m of minutos) {
    if (m.e === 3) a += 1;
    else if (m.e === 2) o += 1;
    else f += 1;
    primeiro = primeiro == null ? m.i : Math.min(primeiro, m.i);
    ultimo = ultimo == null ? m.i : Math.max(ultimo, m.i);
  }
  return { a, o, f, primeiro, ultimo };
}

/* -------------------------------------------------------------------------- */
/* Texto do feed                                                               */
/* -------------------------------------------------------------------------- */

export type TomRegistro = 'neutro' | 'info' | 'alerta' | 'erro';

/**
 * A cada login o portal grava `profiles.ultimo_acesso`, e a auditoria registra
 * isso como edição. Não é alteração feita pela pessoa: fica fora das contagens.
 */
export function ehRegistroDeUltimoAcesso(r: { tabela?: string | null; acao?: string | null; campos?: string[] | null }): boolean {
  const campos = r.campos ?? [];
  return r.tabela === 'profiles' && (r.acao ?? '').toUpperCase() === 'UPDATE' && campos.length > 0 && campos.every((c) => c === 'ultimo_acesso' || c === 'updated_at');
}

/** Frase curta do que aconteceu, para o feed de registros. */
export function descreverRegistro(r: Pick<Registro, 'tipo' | 'rota' | 'rotulo' | 'detalhe' | 'acao' | 'tabela' | 'campos'>): { texto: string; tom: TomRegistro; complemento?: string } {
  const det = (r.detalhe ?? {}) as Record<string, unknown>;
  const tela = r.rota ? rotuloRota(r.rota) : null;
  switch (r.tipo) {
    case 'login': {
      const ap = [det.dispositivo, det.navegador, det.sistema].filter(Boolean).join(' · ');
      return { texto: det.historico ? 'Entrou no portal (registro do login)' : 'Entrou no portal (login)', tom: 'info', complemento: ap || undefined };
    }
    case 'logout':
      return { texto: 'Saiu do portal (logout)', tom: 'neutro' };
    case 'abriu':
      return { texto: 'Abriu o portal em uma aba', tom: 'neutro', complemento: tela ?? undefined };
    case 'pagina':
      return { texto: `Abriu ${tela ?? r.rotulo ?? 'uma tela'}`, tom: 'neutro', complemento: r.rotulo && r.rotulo !== tela ? r.rotulo : undefined };
    case 'clique': {
      const destino = typeof det.destino === 'string' ? (det.destino.startsWith('/') ? rotuloRota(det.destino) : det.destino) : null;
      return { texto: `Clicou em “${r.rotulo ?? 'item'}”`, tom: 'neutro', complemento: [tela ? `em ${tela}` : null, destino ? `→ ${destino}` : null].filter(Boolean).join(' ') || undefined };
    }
    case 'erro':
      return { texto: `Erro na tela${tela ? ` ${tela}` : ''}`, tom: 'erro', complemento: r.rotulo ?? undefined };
    case 'login_falhou':
      return {
        texto: `Tentativa de login falhou${typeof det.email === 'string' ? ` (${det.email})` : ''}`,
        tom: 'erro',
        complemento: det.conhecido === false ? 'e-mail que não pertence a nenhum usuário' : undefined,
      };
    case 'dados': {
      const acao = (r.acao ?? '').toUpperCase();
      if (ehRegistroDeUltimoAcesso(r)) return { texto: 'Registrou o último acesso (faz parte do login)', tom: 'neutro' };
      const modulo = moduloDaTabela(r.tabela);
      const verbo =
        acao === 'INSERT' ? 'Criou registro em' :
        acao === 'UPDATE' ? 'Editou' :
        acao === 'DELETE' ? 'Excluiu registro de' :
        acao === 'EXPORT' ? 'Exportou' :
        acao === 'IMPORT' ? 'Importou em' :
        acao === 'ADMIN_READ' ? 'Abriu dado confidencial em' :
        acao === 'ADMIN_UPDATE' ? 'Editou dado confidencial em' : 'Alterou';
      const tom: TomRegistro = acao === 'DELETE' ? 'erro' : acao.startsWith('ADMIN') ? 'alerta' : acao === 'EXPORT' || acao === 'IMPORT' ? 'info' : 'neutro';
      const campos = (r.campos ?? []).filter((c) => c !== 'updated_at' && c !== 'updated_by');
      return {
        texto: `${verbo} ${modulo}`,
        tom,
        complemento: campos.length ? `campos: ${campos.slice(0, 5).join(', ')}${campos.length > 5 ? ` +${campos.length - 5}` : ''}` : undefined,
      };
    }
    default:
      return { texto: r.rotulo ?? r.tipo, tom: 'neutro' };
  }
}
