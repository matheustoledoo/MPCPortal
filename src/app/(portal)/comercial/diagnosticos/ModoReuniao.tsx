'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ArrowLeft, ArrowRight, CircleCheck, X } from 'lucide-react';

import { Botao, cn } from '@/components/ui';
import { porcento } from '@/lib/comercial/comum';
import { calcularDiagnostico } from '@/lib/comercial/diagnostico';
import type { EstruturaDiagnostico } from '@/types/comercial';

/**
 * Tela cheia para responder junto com o cliente: uma pergunta por vez, com
 * letras grandes. As teclas 0 a 3 respondem e as setas navegam.
 */
export function ModoReuniao({ cliente, estrutura: e, respostas, comentarios, inicio, aoResponder, aoComentar, aoFechar }: {
  cliente: string;
  estrutura: EstruturaDiagnostico;
  respostas: Record<string, number>;
  comentarios: Record<string, string>;
  inicio: string | null;
  aoResponder: (id: string, nota: number) => void;
  aoComentar: (id: string, texto: string) => void;
  aoFechar: (terminou: boolean) => void;
}) {
  const perguntas = useMemo(() => e.dimensoes.flatMap((d) => d.perguntas.map((q, i) => ({ d, q, i }))), [e]);
  const escala = useMemo(() => [...e.escala].sort((a, b) => a.nota - b.nota), [e]);
  const [k, setK] = useState(() => {
    const pedida = perguntas.findIndex((x) => x.q.id === inicio);
    if (pedida >= 0) return pedida;
    const falta = perguntas.findIndex((x) => respostas[x.q.id] === undefined);
    return falta >= 0 ? falta : 0;
  });
  const avanco = useRef<ReturnType<typeof setTimeout> | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const atual = perguntas[k];
  const fim = k >= perguntas.length;
  const feitas = perguntas.filter((x) => respostas[x.q.id] !== undefined).length;

  const ir = useCallback((n: number) => {
    if (avanco.current) clearTimeout(avanco.current);
    setK(Math.max(0, Math.min(perguntas.length, n)));
  }, [perguntas.length]);

  const responder = useCallback((nota: number) => {
    if (!atual) return;
    aoResponder(atual.q.id, nota);
    // Um instante para ver a marca antes de passar para a próxima.
    if (avanco.current) clearTimeout(avanco.current);
    avanco.current = setTimeout(() => setK((x) => Math.min(perguntas.length, x + 1)), 280);
  }, [atual, aoResponder, perguntas.length]);

  useEffect(() => {
    const teclar = (ev: KeyboardEvent) => {
      const digitando = (ev.target as HTMLElement | null)?.tagName === 'TEXTAREA';
      if (ev.key === 'Escape') { if (digitando) (ev.target as HTMLElement).blur(); else aoFechar(false); return; }
      if (digitando || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === 'ArrowRight') ir(k + 1);
      else if (ev.key === 'ArrowLeft') ir(k - 1);
      else if (escala.some((x) => String(x.nota) === ev.key)) responder(Number(ev.key));
    };
    window.addEventListener('keydown', teclar);
    return () => window.removeEventListener('keydown', teclar);
  }, [k, ir, responder, escala, aoFechar]);

  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    caixa.current?.focus();
    return () => { document.body.style.overflow = antes; if (avanco.current) clearTimeout(avanco.current); };
  }, []);

  const r = fim ? calcularDiagnostico(e, respostas) : null;

  return (
    <div ref={caixa} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Modo reunião" className="fixed inset-0 z-50 flex flex-col bg-white outline-none">
      <header className="border-b border-borda px-5 py-3 sm:px-8">
        <div className="flex items-center gap-4">
          <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold text-texto">{cliente}</span><span className="block text-xs text-texto-suave">{feitas} de {perguntas.length} respondidas</span></span>
          <Botao variante="secundario" tamanho="sm" onClick={() => aoFechar(false)}><X className="h-3.5 w-3.5" /> Sair</Botao>
        </div>
        <div className="-mx-2.5 mt-2 hidden flex-wrap gap-1 sm:flex" role="group" aria-label="Áreas">
          {e.dimensoes.map((d) => {
            const inicioArea = perguntas.findIndex((x) => x.d.id === d.id);
            const completas = d.perguntas.filter((q) => respostas[q.id] !== undefined).length;
            return (
              <button key={d.id} type="button" onClick={() => ir(inicioArea)} className={cn('rounded-lg px-2.5 py-1 text-xs', atual?.d.id === d.id ? 'bg-marca-50 font-semibold text-marca-800' : 'text-texto-suave hover:bg-superficie')}>
                {d.curto || d.nome} <span className="tabular-nums opacity-60">{completas}/{d.perguntas.length}</span>
              </button>
            );
          })}
        </div>
      </header>
      <div className="h-1 bg-superficie" aria-hidden><div className="h-full bg-marca-600 transition-[width] duration-300" style={{ width: `${(Math.min(k, perguntas.length) / Math.max(1, perguntas.length)) * 100}%` }} /></div>

      <div className="flex flex-1 items-center overflow-y-auto">
        {atual ? (
          <div className="mx-auto w-full max-w-4xl px-5 py-8 sm:px-8">
            <p className="text-sm font-medium text-marca-700">{atual.d.nome} · {atual.i + 1} de {atual.d.perguntas.length}</p>
            <h1 className="mt-3 text-2xl font-semibold leading-snug tracking-tight text-texto sm:text-[34px]">{atual.q.texto}</h1>
            <div className="mt-8 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Resposta">
              {escala.map((x) => {
                const marcada = respostas[atual.q.id] === x.nota;
                return (
                  <button key={x.nota} type="button" role="radio" aria-checked={marcada} onClick={() => responder(x.nota)} className={cn('flex items-center gap-4 rounded-2xl border-2 px-5 py-4 text-left transition-colors', marcada ? 'border-marca-600 bg-marca-50' : 'border-borda hover:border-marca-300')}>
                    <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl font-semibold tabular-nums', marcada ? 'bg-marca-700 text-white' : 'bg-superficie text-texto')}>{x.nota}</span>
                    <span className="text-lg text-texto">{x.texto}</span>
                  </button>
                );
              })}
            </div>
            <textarea value={comentarios[atual.q.id] ?? ''} maxLength={1000} rows={2} onChange={(ev) => aoComentar(atual.q.id, ev.target.value)} placeholder="Anotação da conversa (opcional)" aria-label="Anotação" className="mt-6 w-full rounded-xl border border-borda bg-white px-4 py-3 text-base text-texto placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500" />
          </div>
        ) : r && (
          <div className="mx-auto max-w-xl px-5 py-10 text-center">
            <CircleCheck className="mx-auto h-12 w-12 text-sucesso" />
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-texto">{r.pontos} de {r.maximo} pontos</h1>
            <p className="mt-1 text-lg text-texto-suave">{porcento(r.percentual)}{r.nivel ? ` · nível ${r.nivel}` : ''}</p>
            {r.respondidas < r.perguntas && <p className="mt-4 text-sm text-alerta">Faltam {r.perguntas - r.respondidas} {r.perguntas - r.respondidas === 1 ? 'pergunta' : 'perguntas'}. Sem resposta conta como zero.</p>}
            <div className="mt-7 flex justify-center gap-3">
              {r.respondidas < r.perguntas && <Botao variante="secundario" tamanho="lg" onClick={() => ir(perguntas.findIndex((x) => respostas[x.q.id] === undefined))}>Responder o que falta</Botao>}
              <Botao tamanho="lg" onClick={() => aoFechar(true)}>Ver o resultado</Botao>
            </div>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between border-t border-borda px-5 py-3 sm:px-8">
        <Botao variante="fantasma" disabled={k === 0} onClick={() => ir(k - 1)}><ArrowLeft className="h-4 w-4" /> Anterior</Botao>
        <span className="hidden text-xs text-texto-fraco sm:block">Teclas {escala[0]?.nota} a {escala[escala.length - 1]?.nota} respondem. Setas navegam.</span>
        <Botao variante="fantasma" disabled={fim} onClick={() => ir(k + 1)}>{atual && respostas[atual.q.id] === undefined ? 'Pular' : 'Próxima'} <ArrowRight className="h-4 w-4" /></Botao>
      </footer>
    </div>
  );
}
