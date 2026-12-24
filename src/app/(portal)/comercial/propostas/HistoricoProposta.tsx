'use client';

import { useState } from 'react';

import {
  Ban, CalendarClock, CircleCheck, CircleX, Eye, FilePlus2, MessageSquareText, NotebookPen, PencilLine, Rocket, RotateCcw, Send,
} from 'lucide-react';

import { Botao, cn } from '@/components/ui';
import { dataHora, rotuloCanal } from '@/lib/comercial/comum';
import type { EventoProposta, TipoEventoProposta } from '@/types/comercial';

const TIPOS: Record<TipoEventoProposta, { icone: typeof Send; rotulo: string; cor: string }> = {
  criada: { icone: FilePlus2, rotulo: 'Criada', cor: 'text-texto-suave bg-superficie' },
  alterada: { icone: PencilLine, rotulo: 'Valores alterados', cor: 'text-alerta bg-alerta-suave' },
  enviada: { icone: Send, rotulo: 'Enviada', cor: 'text-info bg-info-suave' },
  contato: { icone: MessageSquareText, rotulo: 'Contato', cor: 'text-marca-700 bg-marca-50' },
  retorno: { icone: CalendarClock, rotulo: 'Retorno', cor: 'text-texto-suave bg-superficie' },
  nota: { icone: NotebookPen, rotulo: 'Anotação', cor: 'text-texto-suave bg-superficie' },
  aceita: { icone: CircleCheck, rotulo: 'Aceita', cor: 'text-sucesso bg-sucesso-suave' },
  recusada: { icone: CircleX, rotulo: 'Recusada', cor: 'text-erro bg-erro-suave' },
  cancelada: { icone: Ban, rotulo: 'Cancelada', cor: 'text-texto-suave bg-superficie' },
  reaberta: { icone: RotateCcw, rotulo: 'Reaberta', cor: 'text-info bg-info-suave' },
  implantacao: { icone: Rocket, rotulo: 'Implantação', cor: 'text-sucesso bg-sucesso-suave' },
};


/** Linha do tempo da proposta. Cada envio guarda a cópia do que o cliente recebeu. */
export function HistoricoProposta({ eventos, aoVerVersao }: { eventos: EventoProposta[]; aoVerVersao: (e: EventoProposta) => void }) {
  const [todos, setTodos] = useState(false);
  const lista = todos ? eventos : eventos.slice(0, 8);
  if (eventos.length === 0) return <p className="text-sm text-texto-fraco">Sem histórico ainda.</p>;
  return (
    <>
      <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-px before:bg-borda">
        {lista.map((e) => {
          const t = TIPOS[e.tipo] ?? TIPOS.nota;
          const Icone = t.icone;
          const canal = e.tipo === 'contato' ? (e.dados.canal as string | undefined) : undefined;
          return (
            <li key={e.id} className="relative flex gap-3">
              <span className={cn('z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-4 ring-white', t.cor)}><Icone className="h-3.5 w-3.5" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-texto">{t.rotulo}{canal ? ` · ${canal === 'ligacao' ? 'Ligação' : canal === 'visita' ? 'Visita' : rotuloCanal(canal)}` : ''}</p>
                {e.descricao && <p className="whitespace-pre-line break-words text-sm text-texto-suave">{e.descricao}</p>}
                <p className="mt-0.5 text-xs text-texto-fraco">{dataHora(e.created_at)}{e.criado_por_nome ? ` · ${e.criado_por_nome}` : ''}</p>
                {e.tipo === 'enviada' && Array.isArray(e.dados.itens) && (
                  <button type="button" onClick={() => aoVerVersao(e)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-marca-700 hover:underline"><Eye className="h-3.5 w-3.5" /> Ver o que foi enviado</button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {eventos.length > 8 && <Botao variante="fantasma" tamanho="sm" className="mt-3" onClick={() => setTodos((v) => !v)}>{todos ? 'Mostrar menos' : `Ver todo o histórico (${eventos.length})`}</Botao>}
    </>
  );
}
