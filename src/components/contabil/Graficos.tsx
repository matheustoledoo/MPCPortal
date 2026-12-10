'use client';

import { useState, type ReactNode } from 'react';

import { cn } from '@/components/ui';

/**
 * Gráficos leves do Contábil, no mesmo visual dos painéis da Legalização:
 * barras finas com cantos de 4px, 2px de respiro entre segmentos, rótulos
 * só onde ajudam e uma dica (tooltip) em cada barra ao passar o mouse.
 */

export interface Segmento {
  rotulo: string;
  valor: number;
  /** Classe de fundo (tokens do portal: bg-sucesso, bg-info…). */
  cor: string;
}

export interface ColunaEmpilhada {
  chave: string;
  rotulo: string;
  segmentos: Segmento[];
  destaque?: boolean;
  /** Texto acima da barra (ex.: "72%"). */
  topo?: string;
  aoClicar?: () => void;
}

function Dica({ titulo, linhas }: { titulo: string; linhas: { rotulo: string; valor: string; cor?: string }[] }) {
  return (
    <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-max min-w-40 max-w-64 -translate-x-1/2 rounded-lg border border-borda bg-white px-3 py-2 text-left shadow-lg">
      <p className="text-xs font-semibold text-texto">{titulo}</p>
      <ul className="mt-1 space-y-0.5">
        {linhas.map((l) => (
          <li key={l.rotulo} className="flex items-center gap-2 text-[11px] text-texto-suave">
            {l.cor && <span className={cn('h-2 w-2 shrink-0 rounded-sm', l.cor)} />}
            <span className="flex-1">{l.rotulo}</span>
            <span className="font-semibold tabular-nums text-texto">{l.valor}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barras verticais empilhadas (ex.: posição do fechamento mês a mês). */
export function BarrasEmpilhadas({ colunas, altura = 150, legenda }: { colunas: ColunaEmpilhada[]; altura?: number; legenda?: Segmento[] }) {
  const [foco, setFoco] = useState<string | null>(null);
  const maior = Math.max(1, ...colunas.map((c) => c.segmentos.reduce((s, x) => s + x.valor, 0)));

  return (
    <div>
      <div className="flex items-end gap-1.5" style={{ height: altura + 34 }}>
        {colunas.map((c) => {
          const total = c.segmentos.reduce((s, x) => s + x.valor, 0);
          const h = total ? Math.max(6, (total / maior) * altura) : 3;
          return (
            <button
              key={c.chave}
              type="button"
              onClick={c.aoClicar}
              onMouseEnter={() => setFoco(c.chave)}
              onMouseLeave={() => setFoco((f) => (f === c.chave ? null : f))}
              onFocus={() => setFoco(c.chave)}
              onBlur={() => setFoco(null)}
              className={cn(
                'group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-lg pb-0.5 transition-colors',
                c.destaque ? 'bg-marca-50/70 ring-1 ring-marca-200' : 'hover:bg-superficie',
                !c.aoClicar && 'cursor-default',
              )}
              aria-label={`${c.rotulo}: ${c.segmentos.map((s) => `${s.valor} ${s.rotulo}`).join(', ')}`}
            >
              {foco === c.chave && total > 0 && (
                <Dica titulo={c.rotulo} linhas={c.segmentos.filter((s) => s.valor > 0).map((s) => ({ rotulo: s.rotulo, valor: String(s.valor), cor: s.cor }))} />
              )}
              <span className="text-[10px] font-semibold tabular-nums text-texto-suave">{c.topo ?? (total || '')}</span>
              <div className="flex w-full max-w-9 flex-col-reverse gap-[2px]" style={{ height: h }}>
                {total === 0 ? (
                  <div className="h-full rounded bg-slate-100" />
                ) : (
                  c.segmentos.map((s, i) =>
                    s.valor > 0 ? (
                      <div
                        key={s.rotulo}
                        className={cn(s.cor, i === c.segmentos.length - 1 || c.segmentos.slice(i + 1).every((x) => !x.valor) ? 'rounded-t' : '')}
                        style={{ height: `${(s.valor / total) * 100}%`, minHeight: 2 }}
                      />
                    ) : null,
                  )
                )}
              </div>
              <span className={cn('text-[10px]', c.destaque ? 'font-semibold text-marca-700' : 'text-texto-fraco')}>{c.rotulo}</span>
            </button>
          );
        })}
      </div>
      {legenda && (
        <div className="mt-2 flex flex-wrap justify-end gap-3 text-[11px] text-texto-suave">
          {legenda.map((l) => (
            <span key={l.rotulo} className="inline-flex items-center gap-1.5">
              <span className={cn('h-2.5 w-2.5 rounded-sm', l.cor)} /> {l.rotulo}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Barras verticais de uma série só (ex.: faturamento lançado por mês). */
export function BarrasSimples({
  itens,
  formatar,
  altura = 150,
  detalhe,
}: {
  itens: { chave: string; rotulo: string; titulo?: string; valor: number; destaque?: boolean }[];
  formatar: (v: number) => string;
  altura?: number;
  detalhe?: (chave: string) => string | undefined;
}) {
  const [foco, setFoco] = useState<string | null>(null);
  const maior = Math.max(1, ...itens.map((i) => i.valor));
  const pico = itens.reduce<string | null>((p, i) => (i.valor > 0 && (!p || i.valor > (itens.find((x) => x.chave === p)?.valor ?? 0)) ? i.chave : p), null);

  return (
    <div className="flex items-end gap-1.5" style={{ height: altura + 34 }}>
      {itens.map((i) => {
        const h = i.valor > 0 ? Math.max(4, (i.valor / maior) * altura) : 3;
        return (
          <div
            key={i.chave}
            onMouseEnter={() => setFoco(i.chave)}
            onMouseLeave={() => setFoco((f) => (f === i.chave ? null : f))}
            className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-lg pb-0.5 hover:bg-superficie"
          >
            {foco === i.chave && (
              <Dica titulo={i.titulo ?? i.rotulo} linhas={[{ rotulo: 'Total', valor: formatar(i.valor), cor: 'bg-marca-500' }, ...(detalhe?.(i.chave) ? [{ rotulo: detalhe(i.chave)!, valor: '' }] : [])]} />
            )}
            <span className="whitespace-nowrap text-[10px] font-semibold tabular-nums text-texto-suave">{i.chave === pico ? formatar(i.valor) : ''}</span>
            <div className={cn('w-full max-w-9 rounded-t', i.valor > 0 ? (i.destaque ? 'bg-marca-600' : 'bg-marca-400') : 'rounded bg-slate-100')} style={{ height: h }} />
            <span className={cn('text-[10px]', i.destaque ? 'font-semibold text-marca-700' : 'text-texto-fraco')}>{i.rotulo}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Barra horizontal segmentada (ex.: fechamento de uma pessoa). */
export function BarraSegmentada({ segmentos, className }: { segmentos: Segmento[]; className?: string }) {
  const total = segmentos.reduce((s, x) => s + x.valor, 0);
  return (
    <div className={cn('flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100', className)} title={segmentos.filter((s) => s.valor).map((s) => `${s.rotulo}: ${s.valor}`).join(' · ')}>
      {total > 0 &&
        segmentos.map((s) => (s.valor > 0 ? <div key={s.rotulo} className={cn('h-full first:rounded-l-full last:rounded-r-full', s.cor)} style={{ width: `${(s.valor / total) * 100}%` }} /> : null))}
    </div>
  );
}

/** Anel de progresso (0 a 1) com o número no meio. */
export function Anel({ valor, tamanho = 64, espessura = 7, cor = 'text-sucesso', children }: { valor: number; tamanho?: number; espessura?: number; cor?: string; children?: ReactNode }) {
  const r = (tamanho - espessura) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, valor));
  return (
    <div className="relative shrink-0" style={{ width: tamanho, height: tamanho }}>
      <svg width={tamanho} height={tamanho} className="-rotate-90" aria-hidden>
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" strokeWidth={espessura} className="stroke-slate-100" />
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={r}
          fill="none"
          strokeWidth={espessura}
          strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
          className={cn('stroke-current transition-[stroke-dasharray] duration-700', cor)}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-center">{children ?? <span className="text-sm font-semibold tabular-nums text-texto">{Math.round(v * 100)}%</span>}</div>
    </div>
  );
}
