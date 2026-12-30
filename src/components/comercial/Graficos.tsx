'use client';

import { useId, useMemo, useRef, useState } from 'react';

import { cn } from '@/components/ui';
import { porcento, reaisCompacto } from '@/lib/comercial/comum';

/**
 * Gráficos do Comercial, no mesmo desenho dos painéis do portal: traço fino,
 * um eixo só, dica ao passar o mouse e o nome da série escrito ao lado dela.
 */

/* -------------------------------------------------------------------------- */
/* Linhas (ponto de virada do simulador)                                       */
/* -------------------------------------------------------------------------- */

export interface SerieLinha { chave: string; rotulo: string; cor: string }

/** Marcas "redondas" para o eixo. */
function marcas(max: number, quantas = 4): number[] {
  if (!(max > 0)) return [0];
  const bruto = max / quantas;
  const base = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * base).find((p) => p >= bruto) ?? bruto;
  const lista: number[] = [];
  for (let v = 0; v <= max + passo * 0.001; v += passo) lista.push(v);
  return lista;
}

export function LinhasRegime({
  series, pontos, marcador, altura = 260, tetoY,
}: {
  series: SerieLinha[];
  pontos: { x: number; valores: Record<string, number | undefined> }[];
  /** Faturamento do cliente, marcado na horizontal. */
  marcador?: number;
  altura?: number;
  /** Corta valores acima disso (o Lucro Real com margem alta estoura a escala). */
  tetoY?: number;
}) {
  const L = 640;
  const m = { e: 40, d: 92, t: 14, b: 30 };
  const caixa = useRef<SVGSVGElement>(null);
  const recorte = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [foco, setFoco] = useState<number | null>(null);

  const { x, y, eixoX, eixoY, maxY } = useMemo(() => {
    const maxX = Math.max(...pontos.map((p) => p.x), 1);
    const topo = Math.max(1, ...pontos.flatMap((p) => series.map((s) => p.valores[s.chave] ?? 0)));
    const mY = Math.min(topo * 1.08, tetoY ?? Infinity);
    return {
      maxY: mY,
      x: (v: number) => m.e + (v / maxX) * (L - m.e - m.d),
      y: (v: number) => m.t + (1 - v / mY) * (altura - m.t - m.b),
      eixoX: marcas(maxX, 5).filter((v) => v > 0),
      eixoY: marcas(mY, 4),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pontos, series, altura, tetoY]);

  if (pontos.length < 2) return null;

  // Nome no fim de cada linha, afastando os que ficariam um em cima do outro.
  const fins = series
    .map((s) => {
      const ultimo = [...pontos].reverse().find((p) => p.valores[s.chave] !== undefined);
      return ultimo ? { ...s, px: x(ultimo.x), py: y(Math.min(maxY, ultimo.valores[s.chave]!)), ate: ultimo.x } : null;
    })
    .filter((f): f is NonNullable<typeof f> => !!f)
    .sort((a, b) => a.py - b.py);
  for (let i = 1; i < fins.length; i++) if (fins[i].py - fins[i - 1].py < 13) fins[i].py = fins[i - 1].py + 13;

  function aoMover(e: React.PointerEvent) {
    const r = caixa.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((e.clientX - r.left) / r.width) * L;
    let melhor = 0;
    pontos.forEach((p, i) => { if (Math.abs(x(p.x) - px) < Math.abs(x(pontos[melhor].x) - px)) melhor = i; });
    setFoco(melhor);
  }

  const f = foco === null ? null : pontos[foco];
  const ordem = f ? series.filter((s) => f.valores[s.chave] !== undefined).sort((a, b) => f.valores[a.chave]! - f.valores[b.chave]!) : [];

  return (
    <div className="relative">
      <svg
        ref={caixa}
        viewBox={`0 0 ${L} ${altura}`}
        className="w-full touch-pan-y select-none"
        role="img"
        aria-label="Percentual pago em cada regime conforme o faturamento mensal"
        onPointerMove={aoMover}
        onPointerLeave={() => setFoco(null)}
      >
        <clipPath id={`c${recorte}`}><rect x={m.e} y={m.t - 4} width={L - m.e - m.d + 4} height={altura - m.t - m.b + 6} /></clipPath>
        {eixoY.map((v) => (
          <g key={v}>
            <line x1={m.e} x2={L - m.d} y1={y(v)} y2={y(v)} className="stroke-borda" strokeWidth={1} />
            <text x={m.e - 6} y={y(v) + 3.5} textAnchor="end" className="fill-texto-suave text-[10px] tabular-nums">{porcento(v, 0)}</text>
          </g>
        ))}
        {eixoX.map((v) => (
          <text key={v} x={x(v)} y={altura - 12} textAnchor="middle" className="fill-texto-suave text-[10px] tabular-nums">{reaisCompacto(v)}</text>
        ))}
        {marcador !== undefined && marcador > 0 && marcador <= Math.max(...pontos.map((p) => p.x)) && (
          <g>
            <line x1={x(marcador)} x2={x(marcador)} y1={m.t} y2={altura - m.b} className="stroke-texto-fraco" strokeDasharray="3 3" />
            <text x={x(marcador)} y={m.t - 4} textAnchor="middle" className="fill-texto text-[10px] font-semibold">este cliente</text>
          </g>
        )}
        <g clipPath={`url(#c${recorte})`}>
          {series.map((s) => {
            let aberto = false;
            const d = pontos.map((p) => {
              const v = p.valores[s.chave];
              if (v === undefined) { aberto = false; return ''; }
              const cmd = `${aberto ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(v).toFixed(1)}`;
              aberto = true;
              return cmd;
            }).join(' ');
            return <path key={s.chave} d={d} fill="none" stroke={s.cor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />;
          })}
        </g>
        {fins.map((s) => (
          <g key={s.chave}>
            <line x1={s.px + 4} x2={s.px + 12} y1={s.py} y2={s.py} stroke={s.cor} strokeWidth={2} strokeLinecap="round" />
            <text x={s.px + 16} y={s.py + 3.5} className="fill-texto text-[10.5px] font-medium">{s.rotulo}</text>
          </g>
        ))}
        {f && (
          <g>
            <line x1={x(f.x)} x2={x(f.x)} y1={m.t} y2={altura - m.b} className="stroke-borda-forte" />
            {ordem.map((s) => f.valores[s.chave]! <= maxY && (
              <circle key={s.chave} cx={x(f.x)} cy={y(f.valores[s.chave]!)} r={4} fill={s.cor} stroke="#fff" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {f && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-max min-w-44 rounded-lg border border-borda bg-white px-3 py-2 shadow-lg"
          style={x(f.x) > L / 2 ? { right: `${100 - (x(f.x) / L) * 100 + 2}%` } : { left: `${(x(f.x) / L) * 100 + 2}%` }}
        >
          <p className="text-xs font-semibold tabular-nums text-texto">{reaisCompacto(f.x)} por mês</p>
          <ul className="mt-1 space-y-0.5">
            {ordem.map((s, i) => (
              <li key={s.chave} className="flex items-center gap-2 text-[11px] text-texto-suave">
                <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: s.cor }} />
                <span className={cn('flex-1', i === 0 && 'font-semibold text-texto')}>{s.rotulo}</span>
                <span className="font-semibold tabular-nums text-texto">{porcento(f.valores[s.chave]!)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-texto-suave">
        {series.map((s) => (
          <li key={s.chave} className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: s.cor }} /> {s.rotulo}</li>
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Radar (diagnóstico)                                                         */
/* -------------------------------------------------------------------------- */

/** Aproveitamento de cada área (0 a 100%). Com comparação, o anterior fica tracejado. */
/** Rótulo comprido vira duas linhas, quebrado no espaço mais perto do meio. */
function emLinhas(t: string, maximo = 15): string[] {
  if (t.length <= maximo) return [t];
  const espacos = [...t.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - t.length / 2) - Math.abs(b - t.length / 2));
  return espacos.length ? [t.slice(0, espacos[0]), t.slice(espacos[0] + 1)] : [t];
}

export function Radar({ eixos, tamanho = 420, className }: { eixos: { rotulo: string; valor: number; anterior?: number | null }[]; tamanho?: number; className?: string }) {
  const [foco, setFoco] = useState<number | null>(null);
  const n = eixos.length;
  if (n < 3) return null;
  const c = 200;
  const cy = 150;
  const r = 98;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const ponto = (i: number, v: number) => [c + Math.cos(ang(i)) * r * (v / 100), cy + Math.sin(ang(i)) * r * (v / 100)] as const;
  const poligono = (v: (i: number) => number) => eixos.map((_, i) => ponto(i, v(i)).map((k) => k.toFixed(1)).join(',')).join(' ');
  const comparar = eixos.some((e) => typeof e.anterior === 'number');

  return (
    <div className={cn('relative mx-auto', className)} style={{ maxWidth: tamanho }}>
      <svg viewBox="0 0 400 300" className="w-full overflow-visible" role="img" aria-label={`Aproveitamento por área: ${eixos.map((e) => `${e.rotulo} ${porcento(e.valor, 0)}`).join(', ')}`}>
        {[25, 50, 75, 100].map((v) => (
          <polygon key={v} points={poligono(() => v)} className="fill-none stroke-borda" strokeWidth={1} />
        ))}
        {eixos.map((_, i) => { const [px, py] = ponto(i, 100); return <line key={i} x1={c} y1={cy} x2={px} y2={py} className="stroke-borda" strokeWidth={1} />; })}
        {[50, 100].map((v) => <text key={v} x={c + 4} y={cy - (r * v) / 100 - 3} className="fill-texto-fraco text-[9px]">{v}%</text>)}
        {comparar && <polygon points={poligono((i) => eixos[i].anterior ?? 0)} className="fill-none stroke-texto-suave" strokeWidth={1.5} strokeDasharray="4 3" />}
        <polygon points={poligono((i) => eixos[i].valor)} className="fill-marca-500/15 stroke-marca-600" strokeWidth={2} strokeLinejoin="round" />
        {eixos.map((e, i) => {
          const [px, py] = ponto(i, e.valor);
          const cos = Math.cos(ang(i));
          const sen = Math.sin(ang(i));
          const nome = emLinhas(e.rotulo);
          // Em cima o bloco cresce para cima; embaixo, para baixo; nos lados fica centrado.
          const altura = nome.length * 13;
          const [tx, ty] = [c + cos * (r + 14), cy + sen * (r + 14) + (sen < -0.9 ? -altura : sen > 0.5 ? 9 : -altura / 2 + 4)];
          const lado = Math.abs(cos) < 0.3 ? 'middle' : cos > 0 ? 'start' : 'end';
          return (
            <g key={e.rotulo} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
              <circle cx={px} cy={py} r={14} fill="transparent" />
              <circle cx={px} cy={py} r={foco === i ? 5.5 : 4} className="fill-marca-600 stroke-white" strokeWidth={2} />
              {nome.map((t, k) => <text key={k} x={tx} y={ty + k * 13} textAnchor={lado} className="fill-texto text-[12px] font-medium">{t}</text>)}
              <text x={tx} y={ty + altura} textAnchor={lado} className="fill-texto-suave text-[12px] tabular-nums">
                {porcento(e.valor, 0)}{typeof e.anterior === 'number' ? ` (era ${porcento(e.anterior, 0)})` : ''}
              </text>
            </g>
          );
        })}
      </svg>
      {comparar && (
        <p className="mt-1 flex justify-center gap-4 text-[11px] text-texto-suave">
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-marca-600" /> este diagnóstico</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-texto-suave" /> o anterior</span>
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Barras horizontais                                                          */
/* -------------------------------------------------------------------------- */

export interface ItemBarra { chave: string; rotulo: string; valor: number; detalhe?: string; cor?: string; destaque?: boolean; aoClicar?: () => void }

/** Lista com barra proporcional: para comparar poucas categorias com nome comprido. */
export function BarrasHorizontais({ itens, formatar, maximo, vazio = 'Sem dados no período.' }: { itens: ItemBarra[]; formatar: (v: number) => string; maximo?: number; vazio?: string }) {
  const topo = maximo ?? Math.max(...itens.map((i) => i.valor), 0);
  if (!itens.length) return <p className="py-6 text-center text-sm text-texto-fraco">{vazio}</p>;
  return (
    <ul className="space-y-2.5">
      {itens.map((i) => {
        const Linha = i.aoClicar ? 'button' : 'div';
        return (
          <li key={i.chave}>
            <Linha {...(i.aoClicar ? { type: 'button' as const, onClick: i.aoClicar } : {})} className={cn('block w-full rounded-md text-left', i.aoClicar && 'hover:bg-superficie')} title={i.detalhe}>
              <span className="flex items-baseline justify-between gap-3 text-xs">
                <span className={cn('min-w-0 truncate', i.destaque ? 'font-semibold text-texto' : 'text-texto-suave')}>{i.rotulo}</span>
                <span className="shrink-0 tabular-nums text-texto"><strong className="font-semibold">{formatar(i.valor)}</strong>{i.detalhe && <span className="ml-1.5 text-texto-fraco">{i.detalhe}</span>}</span>
              </span>
              <span className="mt-1 block h-2 overflow-hidden rounded-full bg-slate-100">
                <span className={cn('block h-full rounded-full transition-[width] duration-500', i.cor ?? 'bg-marca-500')} style={{ width: `${topo > 0 ? Math.max(i.valor > 0 ? 1.5 : 0, (i.valor / topo) * 100) : 0}%` }} />
              </span>
            </Linha>
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/* Colunas com meta                                                            */
/* -------------------------------------------------------------------------- */

export interface ColunaMeta { chave: string; rotulo: string; titulo: string; valor: number; meta: number | null; detalhe?: string }

/** Um valor por mês e, quando existe, a meta como um traço sobre a coluna. */
export function ColunasMeta({ itens, formatar, nome, altura = 170 }: { itens: ColunaMeta[]; formatar: (v: number) => string; nome: string; altura?: number }) {
  const [foco, setFoco] = useState<string | null>(null);
  const topo = Math.max(1, ...itens.flatMap((i) => [i.valor, i.meta ?? 0]));
  const temMeta = itens.some((i) => i.meta);
  const alt = (v: number) => (v / topo) * altura;
  return (
    <div>
      <div className="flex items-end gap-2" style={{ height: altura + 62 }}>
        {itens.map((i, k) => {
          const bateu = Boolean(i.meta && i.valor >= i.meta);
          // O valor fica logo acima da coluna; se a linha da meta passar ali, sobe para cima dela.
          const coluna = i.valor > 0 ? Math.max(4, alt(i.valor)) : 3;
          const linhaMeta = i.meta ? alt(i.meta) : null;
          const rotuloEm = linhaMeta !== null && linhaMeta > coluna - 3 && linhaMeta < coluna + 21 ? linhaMeta + 5 : coluna + 4;
          return (
            <div key={i.chave} tabIndex={0} role="img" aria-label={`${i.titulo}: ${formatar(i.valor)}${i.meta ? `, meta ${formatar(i.meta)}` : ''}`} onMouseEnter={() => setFoco(i.chave)} onMouseLeave={() => setFoco(null)} onFocus={() => setFoco(i.chave)} onBlur={() => setFoco(null)}
              className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-lg outline-offset-2 hover:bg-superficie">
              {foco === i.chave && (
                <div className={cn('pointer-events-none absolute bottom-full z-20 mb-1 w-max max-w-56 rounded-lg border border-borda bg-white px-3 py-2 text-xs shadow-lg', k < 2 ? 'left-0' : k > itens.length - 3 ? 'right-0' : 'left-1/2 -translate-x-1/2')}>
                  <p className="font-semibold text-texto">{i.titulo}</p>
                  <p className="mt-1 flex justify-between gap-4 text-texto-suave">{nome} <b className="tabular-nums text-texto">{formatar(i.valor)}</b></p>
                  {i.meta !== null && i.meta > 0 && <p className="flex justify-between gap-4 text-texto-suave">Meta <b className="tabular-nums text-texto">{formatar(i.meta)}</b></p>}
                  {i.detalhe && <p className="mt-1 text-texto-suave">{i.detalhe}</p>}
                </div>
              )}
              <span className="relative flex w-full max-w-14 shrink-0 items-end justify-center" style={{ height: altura + 22 }}>
                <span className={cn('block w-4/5 rounded-t', i.valor > 0 ? 'bg-marca-500' : 'rounded bg-slate-100')} style={{ height: coluna }} />
                {linhaMeta !== null && <span aria-hidden className="absolute inset-x-0 h-0.5 rounded-full bg-texto" style={{ bottom: linhaMeta }} />}
                {i.valor > 0 && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold leading-4 tabular-nums text-texto" style={{ bottom: rotuloEm }}>{formatar(i.valor)}</span>}
              </span>
              <span className={cn('mt-1.5 text-[11px]', k === itens.length - 1 ? 'font-semibold text-texto' : 'text-texto-suave')}>{i.rotulo}</span>
              <span className="h-3 text-[10px] leading-3 text-sucesso">{bateu ? 'na meta' : ''}</span>
            </div>
          );
        })}
      </div>
      {temMeta && <p className="mt-1 flex gap-4 text-[11px] text-texto-suave"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-marca-500" /> {nome}</span><span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-texto" /> Meta</span></p>}
    </div>
  );
}
