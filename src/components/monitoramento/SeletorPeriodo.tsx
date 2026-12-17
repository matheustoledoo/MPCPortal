'use client';

import { CalendarRange } from 'lucide-react';

import { cn } from '@/components/ui';
import { PRESETS, diasNoPeriodo, formatarDia, periodoDoPreset, presetDoPeriodo } from '@/lib/monitoramento';

/** Atalhos de período + intervalo personalizado (no máximo 1 ano, nunca no futuro). */
export function SeletorPeriodo({ de, ate, hoje, aoMudar }: { de: string; ate: string; hoje: string; aoMudar: (de: string, ate: string) => void }) {
  const atual = presetDoPeriodo(de, ate, hoje);
  const dias = diasNoPeriodo(de, ate);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex flex-wrap rounded-lg border border-borda bg-white p-0.5 shadow-sm" role="group" aria-label="Período">
        {PRESETS.map((p) => (
          <button
            key={p.valor}
            type="button"
            onClick={() => {
              const r = periodoDoPreset(p.valor, hoje);
              aoMudar(r.de, r.ate);
            }}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              atual === p.valor ? 'bg-marca-700 text-white shadow-sm' : 'text-texto-suave hover:bg-superficie hover:text-texto',
            )}
            aria-pressed={atual === p.valor}
          >
            {p.rotulo}
          </button>
        ))}
      </div>
      <div className={cn('inline-flex items-center gap-1.5 rounded-lg border bg-white px-2 py-1 shadow-sm', atual ? 'border-borda' : 'border-marca-300 ring-1 ring-marca-100')}>
        <CalendarRange className="h-3.5 w-3.5 text-texto-fraco" aria-hidden />
        <input
          type="date"
          value={de}
          max={ate}
          onChange={(e) => e.target.value && aoMudar(e.target.value, ate)}
          className="w-[7.4rem] bg-transparent text-xs text-texto outline-none"
          aria-label="De"
        />
        <span className="text-xs text-texto-fraco">até</span>
        <input
          type="date"
          value={ate}
          min={de}
          max={hoje}
          onChange={(e) => e.target.value && aoMudar(de, e.target.value)}
          className="w-[7.4rem] bg-transparent text-xs text-texto outline-none"
          aria-label="Até"
        />
      </div>
      <span className="text-xs text-texto-fraco">
        {dias === 1 ? formatarDia(de, true) : `${dias} dias · ${formatarDia(de)} a ${formatarDia(ate)}`}
      </span>
    </div>
  );
}
