'use client';

import { useMemo, useRef, useState, type MouseEvent as EventoMouse, type ReactNode } from 'react';

import { Monitor, Smartphone, Tablet } from 'lucide-react';

import { Cartao, cn } from '@/components/ui';
import {
  DIAS_SEMANA,
  ESTADOS,
  dentroDoExpediente,
  formatarDuracao,
  formatarHoraDoDia,
  formatarHoras,
  minutosDoHorario,
  rotuloRota,
  type EstadoAtividade,
  type Expediente,
} from '@/lib/monitoramento';
import { trechosDoDia, type EventoDia, type SessaoDia } from '@/lib/monitoramento-painel';

/**
 * Visuais do monitoramento. Uma escala só (o vinho da marca, do claro ao
 * escuro) para intensidade de uso: ativo = escuro, ocioso = claro, segundo
 * plano = cinza. Verde/âmbar ficam reservados para o status "online agora",
 * sempre acompanhados do texto.
 */

export const COR_ESTADO: Record<EstadoAtividade, { bg: string; fill: string }> = {
  3: { bg: 'bg-marca-600', fill: 'fill-marca-600' },
  2: { bg: 'bg-marca-300', fill: 'fill-marca-300' },
  1: { bg: 'bg-slate-300', fill: 'fill-slate-300' },
};

const ROTULO_ESTADO_CURTO: Record<EstadoAtividade, string> = { 3: 'Ativo', 2: 'Ocioso', 1: 'Segundo plano' };

/* -------------------------------------------------------------------------- */
/* Peças básicas                                                               */
/* -------------------------------------------------------------------------- */

export function Dica({ titulo, linhas, className }: { titulo: ReactNode; linhas: { rotulo: string; valor?: string; cor?: string }[]; className?: string }) {
  return (
    <div className={cn('pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 w-max min-w-40 max-w-72 -translate-x-1/2 rounded-lg border border-borda bg-white px-3 py-2 text-left shadow-lg', className)}>
      <p className="text-xs font-semibold text-texto">{titulo}</p>
      {linhas.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {linhas.map((l, i) => (
            <li key={`${l.rotulo}-${i}`} className="flex items-center gap-2 text-[11px] text-texto-suave">
              {l.cor && <span className={cn('h-2 w-2 shrink-0 rounded-sm', l.cor)} />}
              <span className="flex-1">{l.rotulo}</span>
              {l.valor && <span className="font-semibold tabular-nums text-texto">{l.valor}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LegendaEstados({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3 text-[11px] text-texto-suave', className)}>
      {([3, 2, 1] as EstadoAtividade[]).map((e) => (
        <span key={e} className="inline-flex items-center gap-1.5" title={ESTADOS[e].descricao}>
          <span className={cn('h-2.5 w-2.5 rounded-sm', COR_ESTADO[e].bg)} /> {ROTULO_ESTADO_CURTO[e]}
        </span>
      ))}
    </div>
  );
}

/** Status ao vivo: verde = usando agora, âmbar = ocioso, cinza = segundo plano. Sempre com texto ao lado quando `comTexto`. */
export function PontoEstado({ estado, online, comTexto = false, pequeno = false, className }: { estado: EstadoAtividade | null | undefined; online: boolean; comTexto?: boolean; pequeno?: boolean; className?: string }) {
  const info = !online
    ? { cor: 'bg-white ring-1 ring-inset ring-slate-300', texto: 'Offline' }
    : estado === 3
      ? { cor: 'bg-sucesso', texto: 'Usando agora' }
      : estado === 2
        ? { cor: 'bg-alerta', texto: 'Ocioso' }
        : { cor: 'bg-slate-400', texto: 'Em segundo plano' };
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span className={cn('relative inline-flex shrink-0 rounded-full', pequeno ? 'h-2 w-2' : 'h-2.5 w-2.5', info.cor)}>
        {online && estado === 3 && <span className="absolute inset-0 animate-ping rounded-full bg-sucesso opacity-40" />}
      </span>
      {comTexto && <span className="text-xs text-texto-suave">{info.texto}</span>}
      {!comTexto && <span className="sr-only">{info.texto}</span>}
    </span>
  );
}

export function Avatar({ nome, estado, online, tamanho = 'md' }: { nome: string; estado?: EstadoAtividade | null; online?: boolean; tamanho?: 'sm' | 'md' | 'lg' }) {
  const iniciais = nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  const tam = { sm: 'h-7 w-7 text-[10px]', md: 'h-9 w-9 text-xs', lg: 'h-14 w-14 text-lg' }[tamanho];
  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center rounded-full bg-marca-100 font-semibold text-marca-800', tam)}>
      {iniciais || '?'}
      {online !== undefined && (
        <span className={cn('absolute flex rounded-full bg-white p-[1.5px]', tamanho === 'sm' ? '-bottom-1 -right-1' : '-bottom-0.5 -right-0.5')}>
          <PontoEstado estado={estado} online={online} pequeno={tamanho !== 'lg'} />
        </span>
      )}
    </span>
  );
}

export function IconeDispositivo({ dispositivo, className }: { dispositivo: string | null | undefined; className?: string }) {
  if (dispositivo === 'celular') return <Smartphone className={cn('h-3.5 w-3.5', className)} aria-label="Celular" />;
  if (dispositivo === 'tablet') return <Tablet className={cn('h-3.5 w-3.5', className)} aria-label="Tablet" />;
  return <Monitor className={cn('h-3.5 w-3.5', className)} aria-label="Computador" />;
}

export function Kpi({ rotulo, valor, detalhe, icone, destaque }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; icone?: ReactNode; destaque?: boolean }) {
  return (
    <Cartao className={cn('p-4', destaque && 'ring-1 ring-marca-200')}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium tracking-wide text-texto-suave uppercase">{rotulo}</p>
        {icone && <span className="text-texto-fraco">{icone}</span>}
      </div>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-texto">{valor}</p>
      {detalhe && <div className="mt-0.5 text-xs text-texto-suave">{detalhe}</div>}
    </Cartao>
  );
}

/** Barra horizontal ativo/ocioso/segundo plano (proporção do tempo com o portal aberto). */
export function BarraEstados({ a, o, f, className }: { a: number; o: number; f: number; className?: string }) {
  const total = a + o + f;
  const partes: [EstadoAtividade, number][] = [
    [3, a],
    [2, o],
    [1, f],
  ];
  return (
    <div
      className={cn('flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100', className)}
      title={total ? `Ativo ${formatarDuracao(a * 60)} · Ocioso ${formatarDuracao(o * 60)} · Segundo plano ${formatarDuracao(f * 60)}` : 'Sem uso no período'}
    >
      {total > 0 && partes.map(([e, v]) => (v > 0 ? <div key={e} className={cn('h-full first:rounded-l-full last:rounded-r-full', COR_ESTADO[e].bg)} style={{ width: `${(v / total) * 100}%` }} /> : null))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Uso por dia (barras empilhadas)                                             */
/* -------------------------------------------------------------------------- */

export interface PontoBarras {
  chave: string;
  rotulo: string;
  titulo: string;
  a: number;
  o: number;
  f: number;
  extra?: { rotulo: string; valor: string }[];
  destaque?: boolean;
  /** Dia sem expediente (fim de semana): rótulo mais apagado. */
  apagado?: boolean;
}

/** Minutos por dia: ativo na base (o que mais importa), ocioso e segundo plano acima. */
export function BarrasUso({ pontos, altura = 150, aoClicar, selecionado, vazio }: { pontos: PontoBarras[]; altura?: number; aoClicar?: (chave: string) => void; selecionado?: string | null; vazio?: string }) {
  const [foco, setFoco] = useState<string | null>(null);
  const maior = Math.max(1, ...pontos.map((p) => p.a + p.o + p.f));
  const pico = pontos.reduce<PontoBarras | null>((m, p) => (p.a > 0 && (!m || p.a > m.a) ? p : m), null);
  const passoRotulo = pontos.length > 40 ? 7 : pontos.length > 20 ? 3 : pontos.length > 14 ? 2 : 1;

  const semDados = pontos.every((p) => p.a + p.o + p.f === 0);
  return (
    <div className="relative">
      {semDados && vazio && (
        <p className="pointer-events-none absolute inset-x-0 top-1/3 z-10 mx-auto w-fit max-w-md rounded-lg bg-white/90 px-3 py-1.5 text-center text-xs text-texto-suave shadow-sm ring-1 ring-borda">{vazio}</p>
      )}
      <div className="flex items-end gap-[3px]" style={{ height: altura + 36 }} role="list">
        {pontos.map((p, idx) => {
          const total = p.a + p.o + p.f;
          const h = total ? Math.max(4, (total / maior) * altura) : 2;
          const ativo = selecionado === p.chave;
          const conteudo = (
            <>
              {foco === p.chave && (
                <Dica
                  titulo={p.titulo}
                  linhas={[
                    { rotulo: 'Ativo', valor: formatarDuracao(p.a * 60), cor: COR_ESTADO[3].bg },
                    { rotulo: 'Ocioso', valor: formatarDuracao(p.o * 60), cor: COR_ESTADO[2].bg },
                    { rotulo: 'Segundo plano', valor: formatarDuracao(p.f * 60), cor: COR_ESTADO[1].bg },
                    ...(p.extra ?? []),
                  ]}
                />
              )}
              <span className="h-3.5 whitespace-nowrap text-[10px] font-semibold tabular-nums text-texto-suave">{pico?.chave === p.chave ? formatarHoras(p.a) : ''}</span>
              <div className="flex w-full max-w-8 flex-col-reverse gap-[2px]" style={{ height: h }}>
                {total === 0 ? (
                  <div className="h-full rounded bg-slate-100" />
                ) : (
                  ([
                    [3, p.a],
                    [2, p.o],
                    [1, p.f],
                  ] as [EstadoAtividade, number][]).map(([e, v], i, arr) =>
                    v > 0 ? (
                      <div
                        key={e}
                        className={cn(COR_ESTADO[e].bg, arr.slice(i + 1).every(([, x]) => !x) && 'rounded-t')}
                        style={{ height: `${(v / total) * 100}%`, minHeight: 2 }}
                      />
                    ) : null,
                  )
                )}
              </div>
              <span className={cn('h-3 whitespace-nowrap text-[10px]', ativo || p.destaque ? 'font-semibold text-marca-700' : p.apagado ? 'text-slate-300' : 'text-texto-fraco')}>
                {idx % passoRotulo === 0 || ativo ? p.rotulo : ''}
              </span>
            </>
          );
          const classes = cn(
            'relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md pb-0.5 transition-colors',
            ativo ? 'bg-marca-50 ring-1 ring-marca-200' : 'hover:bg-superficie',
          );
          const eventos = {
            onMouseEnter: () => setFoco(p.chave),
            onMouseLeave: () => setFoco((f) => (f === p.chave ? null : f)),
          };
          return aoClicar ? (
            <button
              key={p.chave}
              type="button"
              role="listitem"
              className={classes}
              onClick={() => aoClicar(p.chave)}
              onFocus={() => setFoco(p.chave)}
              onBlur={() => setFoco(null)}
              aria-label={`${p.titulo}: ${formatarDuracao(p.a * 60)} ativo`}
              {...eventos}
            >
              {conteudo}
            </button>
          ) : (
            <div key={p.chave} role="listitem" className={classes} aria-label={`${p.titulo}: ${formatarDuracao(p.a * 60)} ativo`} {...eventos}>
              {conteudo}
            </div>
          );
        })}
      </div>
      <LegendaEstados className="mt-2 justify-end" />
    </div>
  );
}

/** Minutos ativos por hora do dia (para períodos de um dia só). */
export function BarrasHora({ valores, expediente, altura = 130, dia }: { valores: number[]; expediente: Expediente; altura?: number; dia?: number }) {
  const [foco, setFoco] = useState<number | null>(null);
  const maior = Math.max(1, ...valores);
  const pico = valores.reduce((m, v, i) => (v > (valores[m] ?? 0) ? i : m), 0);
  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height: altura + 36 }}>
        {valores.map((v, h) => {
          const dentro = dia ? dentroDoExpediente(expediente, dia, h) : minutosDoHorario(expediente.inicio) <= h * 60 + 30 && h * 60 + 30 < minutosDoHorario(expediente.fim);
          return (
            <div
              key={h}
              className={cn('relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md pb-0.5', dentro ? 'bg-slate-50' : '', 'hover:bg-superficie')}
              onMouseEnter={() => setFoco(h)}
              onMouseLeave={() => setFoco((f) => (f === h ? null : f))}
              aria-label={`${h}h: ${formatarDuracao(v * 60)} ativo`}
            >
              {foco === h && <Dica titulo={`${String(h).padStart(2, '0')}h–${String(h + 1).padStart(2, '0')}h`} linhas={[{ rotulo: 'Tempo ativo (somado)', valor: formatarDuracao(v * 60), cor: 'bg-marca-500' }]} />}
              <span className="h-3.5 text-[10px] font-semibold tabular-nums text-texto-suave">{h === pico && v > 0 ? formatarDuracao(v * 60) : ''}</span>
              <div className={cn('w-full max-w-7', v > 0 ? 'rounded-t bg-marca-500' : 'rounded bg-slate-100')} style={{ height: v > 0 ? Math.max(3, (v / maior) * altura) : 2 }} />
              <span className="h-3 text-[10px] text-texto-fraco">{h % 3 === 0 ? `${h}h` : ''}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-right text-[11px] text-texto-fraco">
        Faixa cinza = expediente ({expediente.inicio}–{expediente.fim})
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Mapa de calor: dia da semana × hora                                         */
/* -------------------------------------------------------------------------- */

const ESCALA_CALOR = ['bg-slate-100', 'bg-marca-100', 'bg-marca-200', 'bg-marca-300', 'bg-marca-500', 'bg-marca-700'];

export function MapaCalor({ mapa, expediente }: { mapa: Map<string, number>; expediente: Expediente }) {
  const [foco, setFoco] = useState<string | null>(null);
  const maior = Math.max(1, ...mapa.values());
  const nivel = (n: number) => (n <= 0 ? 0 : Math.min(5, Math.ceil((n / maior) * 5)));
  const horas = Array.from({ length: 24 }, (_, h) => h);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px]">
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: '34px repeat(24, minmax(0, 1fr))' }}>
          <span />
          {horas.map((h) => (
            <span key={h} className="text-center text-[10px] text-texto-fraco">
              {h % 3 === 0 ? `${h}h` : ''}
            </span>
          ))}
          {[1, 2, 3, 4, 5, 6, 7].map((w) => (
            <div key={w} className="contents">
              <span className={cn('pr-1 text-right text-[11px] leading-5', expediente.dias.includes(w) ? 'text-texto-suave' : 'text-texto-fraco')}>{DIAS_SEMANA[w]}</span>
              {horas.map((h) => {
                const k = `${w}-${h}`;
                const n = mapa.get(k) ?? 0;
                const dentro = dentroDoExpediente(expediente, w, h);
                return (
                  <div
                    key={k}
                    className={cn('relative h-5 rounded-[3px]', ESCALA_CALOR[nivel(n)], !dentro && n > 0 && 'ring-1 ring-inset ring-alerta/60')}
                    onMouseEnter={() => setFoco(k)}
                    onMouseLeave={() => setFoco((f) => (f === k ? null : f))}
                    aria-label={`${DIAS_SEMANA[w]} ${h}h: ${formatarDuracao(n * 60)} ativo`}
                  >
                    {foco === k && (
                      <Dica
                        titulo={`${DIAS_SEMANA[w]}, ${String(h).padStart(2, '0')}h–${String(h + 1).padStart(2, '0')}h`}
                        linhas={[{ rotulo: 'Tempo ativo', valor: formatarDuracao(n * 60) }, ...(!dentro ? [{ rotulo: 'Fora do expediente' }] : [])]}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-texto-suave">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-marca-300 ring-1 ring-inset ring-alerta/60" /> contorno = uso fora do expediente ({expediente.inicio}–{expediente.fim})
          </span>
          <span className="inline-flex items-center gap-1">
            menos
            {ESCALA_CALOR.map((c) => (
              <span key={c} className={cn('h-2.5 w-3 rounded-[3px]', c)} />
            ))}
            mais
          </span>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Miniaturas                                                                  */
/* -------------------------------------------------------------------------- */

/** O dia em 96 blocos de 15 min (cartões das pessoas). */
export function FaixaDia({ blocos, rotulo }: { blocos: (EstadoAtividade | 0)[]; rotulo?: string }) {
  const temUso = blocos.some(Boolean);
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-[3px] bg-slate-100" role="img" aria-label={rotulo ?? 'Uso do dia em blocos de 15 minutos'}>
        {temUso &&
          blocos.map((e, i) => (
            <div
              key={i}
              className={cn('h-full flex-1', e ? COR_ESTADO[e].bg : '', i % 4 === 0 && 'border-l border-white/60')}
              title={`${formatarHoraDoDia(i * 900)}–${formatarHoraDoDia((i + 1) * 900)} · ${e ? ROTULO_ESTADO_CURTO[e] : 'sem uso'}`}
            />
          ))}
      </div>
      <div className="mt-0.5 flex justify-between text-[9px] text-texto-fraco">
        <span>0h</span>
        <span>6h</span>
        <span>12h</span>
        <span>18h</span>
        <span>24h</span>
      </div>
    </div>
  );
}

/** Minissérie de barras (minutos ativos por dia). */
export function MiniBarras({ valores, rotulos, altura = 28 }: { valores: number[]; rotulos?: string[]; altura?: number }) {
  const maior = Math.max(1, ...valores);
  return (
    <div className="flex items-end gap-[2px]" style={{ height: altura }} aria-hidden>
      {valores.map((v, i) => (
        <div
          key={i}
          className={cn('min-w-[2px] flex-1', v > 0 ? (i === valores.length - 1 ? 'rounded-t-[2px] bg-marca-600' : 'rounded-t-[2px] bg-marca-300') : 'rounded-[2px] bg-slate-100')}
          style={{ height: v > 0 ? Math.max(3, (v / maior) * altura) : 2 }}
          title={rotulos ? `${rotulos[i]}: ${formatarDuracao(v * 60)} ativo` : undefined}
        />
      ))}
    </div>
  );
}

/** Lista com barras horizontais (telas, módulos). */
export function BarrasHorizontais({
  itens,
  vazio = 'Nada no período.',
}: {
  itens: { chave: string; rotulo: ReactNode; valor: number; texto: string; sub?: ReactNode }[];
  vazio?: string;
}) {
  const maior = Math.max(1, ...itens.map((i) => i.valor));
  if (itens.length === 0) return <p className="py-6 text-center text-sm text-texto-fraco">{vazio}</p>;
  return (
    <ul className="space-y-2.5">
      {itens.map((i) => (
        <li key={i.chave}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-texto">{i.rotulo}</span>
            <span className="shrink-0 tabular-nums text-xs font-semibold text-texto">{i.texto}</span>
          </div>
          <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-marca-500" style={{ width: `${Math.max(2, (i.valor / maior) * 100)}%` }} />
          </div>
          {i.sub && <div className="mt-0.5 text-[11px] text-texto-fraco">{i.sub}</div>}
        </li>
      ))}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/* Linha do tempo do dia (minuto a minuto)                                     */
/* -------------------------------------------------------------------------- */

function minutoDoDia(iso: string, dia: string): number {
  // Hora local de São Paulo do instante, relativa ao dia escolhido.
  const d = new Date(iso);
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? '00';
  const data = `${v('year')}-${v('month')}-${v('day')}`;
  const m = Number(v('hour')) * 60 + Number(v('minute'));
  if (data < dia) return 0;
  if (data > dia) return 1440;
  return m;
}

export function LinhaDoTempo({
  dia,
  minutos,
  sessoes,
  eventos,
  expediente,
  agora,
}: {
  dia: string;
  minutos: { i: number; e: EstadoAtividade; r: string | null }[];
  sessoes: SessaoDia[];
  eventos: EventoDia[];
  expediente: Expediente;
  agora: Date;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const porMinuto = useMemo(() => new Map(minutos.map((m) => [m.i, m])), [minutos]);
  const trechos = useMemo(() => trechosDoDia(minutos), [minutos]);
  const [a, m, d] = dia.split('-').map(Number);
  const isodow = ((new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7) + 1;
  const temExpediente = expediente.dias.includes(isodow);
  const expIni = minutosDoHorario(expediente.inicio);
  const expFim = minutosDoHorario(expediente.fim);

  const barrasSessao = useMemo(
    () =>
      sessoes.map((s) => {
        const ini = minutoDoDia(s.inicio, dia);
        const fim = s.fim ? minutoDoDia(s.fim, dia) : minutoDoDia(agora.toISOString(), dia);
        return { s, ini, fim: Math.max(ini + 1, fim) };
      }),
    [sessoes, dia, agora],
  );
  const marcas = useMemo(
    () =>
      eventos
        .filter((e) => e.tipo === 'pagina' || e.tipo === 'login' || e.tipo === 'logout' || e.tipo === 'erro')
        .map((e) => ({ e, m: minutoDoDia(e.em, dia) })),
    [eventos, dia],
  );

  // Janela visível: do primeiro ao último sinal do dia, sempre cobrindo o expediente; em horas cheias.
  const sinais = [...minutos.map((x) => x.i), ...barrasSessao.flatMap((b) => [b.ini, b.fim]), ...marcas.map((x) => x.m)];
  const ini = Math.max(0, Math.floor((Math.min(temExpediente ? expIni : 24 * 60, ...sinais) - 30) / 60) * 60);
  const fim = Math.min(1440, Math.ceil((Math.max(temExpediente ? expFim : 0, ...sinais) + 30) / 60) * 60);
  const janela = Math.max(60, fim - ini);
  const x = (min: number) => ((Math.max(ini, Math.min(fim, min)) - ini) / janela) * 100;
  const horas: number[] = [];
  const passo = janela > 14 * 60 ? 2 : 1;
  for (let h = Math.ceil(ini / 60); h <= fim / 60; h += passo) horas.push(h);

  const aoMover = (ev: EventoMouse) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const t = Math.round(ini + ((ev.clientX - r.left) / r.width) * janela);
    setCursor(Math.max(ini, Math.min(fim - 1, t)));
  };
  const noCursor = cursor != null ? porMinuto.get(cursor) : undefined;
  const sessaoNoCursor = cursor != null ? barrasSessao.find((b) => cursor >= b.ini && cursor < b.fim) : undefined;

  return (
    <div className="select-none">
      <div ref={ref} className="relative" onMouseMove={aoMover} onMouseLeave={() => setCursor(null)}>
        {/* Expediente ao fundo */}
        {temExpediente && <div className="absolute inset-y-0 rounded bg-slate-50" style={{ left: `${x(expIni)}%`, width: `${x(expFim) - x(expIni)}%` }} aria-hidden />}
        {/* Grade de horas */}
        {horas.map((h) => (
          <div key={h} className="absolute inset-y-0 border-l border-dashed border-slate-200" style={{ left: `${x(h * 60)}%` }} aria-hidden />
        ))}

        <div className="relative space-y-2 py-2">
          {/* Faixa de uso */}
          <div>
            <p className="mb-1 text-[10px] font-medium tracking-wide text-texto-fraco uppercase">Uso</p>
            <svg viewBox={`0 0 ${janela} 28`} preserveAspectRatio="none" className="block h-7 w-full overflow-visible" role="img" aria-label="Uso minuto a minuto">
              <rect x={0} y={0} width={janela} height={28} rx={0} className="fill-slate-100/70" />
              {trechos.map((t) => (
                <rect key={`${t.ini}-${t.e}`} x={Math.max(0, t.ini - ini)} y={t.e === 3 ? 0 : t.e === 2 ? 6 : 12} width={Math.max(0.8, t.fim - t.ini)} height={t.e === 3 ? 28 : t.e === 2 ? 22 : 16} className={COR_ESTADO[t.e].fill} />
              ))}
            </svg>
          </div>

          {/* Sessões (abas) */}
          <div>
            <p className="mb-1 text-[10px] font-medium tracking-wide text-texto-fraco uppercase">Sessões</p>
            <div className="relative" style={{ height: Math.max(10, Math.min(4, barrasSessao.length) * 9) }}>
              {barrasSessao.map((b, i) => (
                <div
                  key={b.s.id}
                  className={cn('absolute h-1.5 rounded-full', b.s.aberta ? 'bg-texto-suave' : 'bg-slate-400')}
                  style={{ left: `${x(b.ini)}%`, width: `${Math.max(0.4, x(b.fim) - x(b.ini))}%`, top: (i % 4) * 9 }}
                />
              ))}
              {barrasSessao.length === 0 && <p className="text-[11px] text-texto-fraco">Nenhuma sessão neste dia.</p>}
            </div>
          </div>

          {/* Marcas: telas, entradas/saídas e erros */}
          <div>
            <p className="mb-1 text-[10px] font-medium tracking-wide text-texto-fraco uppercase">Telas e acessos</p>
            <div className="relative h-4">
              {marcas.map(({ e, m: mm }) => (
                <span
                  key={e.id}
                  className={cn(
                    'absolute top-0 w-[2px] rounded-full',
                    e.tipo === 'pagina' && 'h-3 bg-slate-400',
                    e.tipo === 'login' && 'h-4 bg-info',
                    e.tipo === 'logout' && 'h-4 bg-texto',
                    e.tipo === 'erro' && 'h-4 bg-erro',
                  )}
                  style={{ left: `${x(mm)}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Cursor */}
        {cursor != null && (
          <div className="pointer-events-none absolute inset-y-0" style={{ left: `${x(cursor)}%` }}>
            <div className="absolute inset-y-0 w-px bg-texto/50" />
            <div className={cn('absolute top-0 z-30 w-max max-w-64 rounded-lg border border-borda bg-white px-3 py-2 text-left shadow-lg', x(cursor) > 70 ? 'right-2' : 'left-2')}>
              <p className="text-xs font-semibold tabular-nums text-texto">{formatarHoraDoDia(cursor * 60)}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-texto-suave">
                {noCursor ? <span className={cn('h-2 w-2 rounded-sm', COR_ESTADO[noCursor.e].bg)} /> : <span className="h-2 w-2 rounded-sm bg-slate-100 ring-1 ring-slate-200" />}
                {noCursor ? ROTULO_ESTADO_CURTO[noCursor.e] : 'Sem portal aberto'}
              </p>
              {noCursor?.r && <p className="text-[11px] text-texto-suave">{rotuloRota(noCursor.r)}</p>}
              {sessaoNoCursor && (
                <p className="mt-0.5 text-[11px] text-texto-fraco">
                  Sessão {formatarHoraDoDia(sessaoNoCursor.ini * 60)}–{sessaoNoCursor.s.aberta ? 'agora' : formatarHoraDoDia(sessaoNoCursor.fim * 60)} · {[sessaoNoCursor.s.navegador, sessaoNoCursor.s.sistema].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Eixo */}
      <div className="relative mt-1 h-4">
        {horas.map((h) => (
          <span key={h} className="absolute -translate-x-1/2 text-[10px] tabular-nums text-texto-fraco" style={{ left: `${x(h * 60)}%` }}>
            {String(h).padStart(2, '0')}h
          </span>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <LegendaEstados />
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-texto-suave">
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[2px] rounded-full bg-slate-400" /> abriu tela</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[2px] rounded-full bg-info" /> login</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[2px] rounded-full bg-texto" /> logout</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-[2px] rounded-full bg-erro" /> erro</span>
          {temExpediente && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-4 rounded-sm bg-slate-50 ring-1 ring-slate-200" /> expediente</span>}
        </div>
      </div>
    </div>
  );
}
