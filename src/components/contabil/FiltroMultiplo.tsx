'use client';

import { useMemo, useRef, useState } from 'react';

import { Check, ChevronDown, X } from 'lucide-react';

import { Popover } from '@/components/ui/Popover';
import { cn } from '@/lib/cn';
import { normalizar } from '@/lib/contabil';

/**
 * Lista de opções com caixa de marcar, para filtrar por QUANTAS opções a
 * pessoa quiser (como o filtro do Excel). Cada clique liga/desliga uma
 * opção; "só esta" deixa apenas ela; "Marcar todas" marca as que a busca
 * está mostrando.
 *
 * Quem usa deve calcular `valores` a partir das linhas que passam nos OUTROS
 * filtros — e não nas já filtradas por este —, senão as demais opções
 * somem da lista logo depois de marcar a primeira.
 */
export function ListaMarcavel({
  titulo,
  valores,
  selecionados,
  aoMudar,
}: {
  titulo: string;
  /** [opção, quantidade de linhas]. */
  valores: [string, number][];
  selecionados: string[];
  aoMudar: (v: string[]) => void;
}) {
  const [busca, setBusca] = useState('');

  // As marcadas que não aparecem mais (outro filtro escondeu as linhas)
  // continuam na lista, com 0, para poderem ser desmarcadas.
  const todos = useMemo(() => {
    const presentes = new Set(valores.map(([v]) => v));
    return [...valores, ...selecionados.filter((s) => !presentes.has(s)).map((s) => [s, 0] as [string, number])];
  }, [valores, selecionados]);
  const termo = normalizar(busca.trim());
  const visiveis = termo ? todos.filter(([v]) => normalizar(v).includes(termo)) : todos;
  const marcado = new Set(selecionados);
  const todasVisiveisMarcadas = visiveis.length > 0 && visiveis.every(([v]) => marcado.has(v));

  const alternar = (v: string) => aoMudar(marcado.has(v) ? selecionados.filter((x) => x !== v) : [...selecionados, v]);
  const marcarVisiveis = () => {
    if (todasVisiveisMarcadas) {
      const tirar = new Set(visiveis.map(([v]) => v));
      aoMudar(selecionados.filter((s) => !tirar.has(s)));
    } else {
      aoMudar([...new Set([...selecionados, ...visiveis.map(([v]) => v)])]);
    }
  };

  return (
    <>
      <div className="border-b border-borda p-2">
        <p className="px-1 text-xs font-semibold text-texto">{titulo}</p>
        <p className="mb-1.5 px-1 text-[11px] text-texto-fraco">Marque quantas opções quiser.</p>
        <input
          autoFocus
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar valor…"
          aria-label={`Buscar em ${titulo}`}
          className="h-8 w-full rounded-md border border-borda-forte px-2 text-xs outline-none focus:border-marca-500"
        />
      </div>
      {visiveis.length > 1 && (
        <button
          type="button"
          onClick={marcarVisiveis}
          className="flex w-full items-center gap-2 border-b border-borda px-3 py-1.5 text-left text-xs font-medium text-texto-suave hover:bg-superficie"
        >
          <Caixa marcada={todasVisiveisMarcadas} parcial={!todasVisiveisMarcadas && visiveis.some(([v]) => marcado.has(v))} />
          {termo ? `Marcar as ${visiveis.length} encontradas` : 'Marcar todas'}
        </button>
      )}
      <ul className="max-h-64 min-h-0 flex-1 overflow-y-auto py-1">
        {visiveis.map(([v, n]) => (
          <li key={v} className="group/op relative">
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={marcado.has(v)}
              onClick={() => alternar(v)}
              className="flex w-full items-center gap-2 py-1.5 pl-3 pr-14 text-left text-xs hover:bg-superficie"
            >
              <Caixa marcada={marcado.has(v)} />
              <span className="min-w-0 flex-1 truncate" title={v}>
                {v}
              </span>
            </button>
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs tabular-nums text-texto-fraco group-hover/op:opacity-0">{n}</span>
            <button
              type="button"
              onClick={() => aoMudar([v])}
              className="absolute right-1.5 top-1/2 hidden -translate-y-1/2 rounded px-1.5 py-0.5 text-[11px] font-medium text-marca-700 hover:bg-marca-50 focus:block group-hover/op:block"
              title={`Mostrar só “${v}”`}
            >
              só esta
            </button>
          </li>
        ))}
        {!visiveis.length && <li className="px-3 py-2 text-xs text-texto-fraco">Nenhum valor encontrado.</li>}
      </ul>
      {selecionados.length > 0 && (
        <div className="flex items-center justify-between border-t border-borda p-2 text-xs">
          <span className="text-texto-suave">
            {selecionados.length} {selecionados.length === 1 ? 'marcada' : 'marcadas'}
          </span>
          <button type="button" onClick={() => aoMudar([])} className="flex items-center gap-1 font-medium text-marca-700 hover:underline">
            <X className="h-3 w-3" /> Limpar filtro
          </button>
        </div>
      )}
    </>
  );
}

function Caixa({ marcada, parcial = false }: { marcada: boolean; parcial?: boolean }) {
  return (
    <span
      className={cn(
        'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border',
        marcada || parcial ? 'border-marca-600 bg-marca-600 text-white' : 'border-borda-forte bg-white',
      )}
    >
      {marcada ? <Check className="h-2.5 w-2.5" /> : parcial ? <span className="h-0.5 w-2 rounded bg-white" /> : null}
    </span>
  );
}

/** Campo da barra de ferramentas (ex.: Responsável) que abre a lista de marcar. */
export function FiltroMultiplo({
  rotulo,
  valores,
  selecionados,
  aoMudar,
  className,
}: {
  rotulo: string;
  valores: [string, number][];
  selecionados: string[];
  aoMudar: (v: string[]) => void;
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const texto = !selecionados.length ? rotulo : selecionados.length === 1 ? selecionados[0] : `${selecionados[0]} +${selecionados.length - 1}`;

  return (
    <div ref={caixa} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-haspopup="true"
        title={selecionados.length ? `${rotulo}: ${selecionados.join(', ')}` : `Filtrar por ${rotulo.toLowerCase()} (pode marcar vários)`}
        className={cn(
          'flex h-8 w-full items-center rounded-lg border bg-white pl-2 pr-12 text-left text-xs transition-colors hover:border-marca-300',
          selecionados.length ? 'border-marca-300 font-medium text-marca-800' : 'border-borda-forte text-texto-fraco',
          aberto && 'border-marca-500',
        )}
      >
        <span className="min-w-0 flex-1 truncate">{texto}</span>
      </button>
      <div className="pointer-events-none absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
        {selecionados.length > 0 && (
          <button
            type="button"
            onClick={() => aoMudar([])}
            className="pointer-events-auto rounded p-1 text-texto-fraco hover:bg-superficie hover:text-texto"
            aria-label={`Limpar ${rotulo}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <ChevronDown className={cn('h-4 w-4 text-texto-fraco transition-transform', aberto && 'rotate-180')} />
      </div>
      <Popover ancora={caixa} aberto={aberto} aoFechar={() => setAberto(false)} largura={260}>
        <ListaMarcavel titulo={rotulo} valores={valores} selecionados={selecionados} aoMudar={aoMudar} />
      </Popover>
    </div>
  );
}
