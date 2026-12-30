'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { Check, CloudOff, Loader2, PencilLine } from 'lucide-react';

import { AvisoCaixa } from '@/components/comercial/Pecas';
import { Botao } from '@/components/ui';
import { mensagemErro } from '@/lib/comercial/comum';
import { criarClienteNavegador } from '@/lib/supabase/client';

export type EstadoGravacao = 'salvo' | 'pendente' | 'salvando' | 'erro' | 'conflito';
const ESPERA_MS = 1200;
/** Mesmo com mudanças seguidas (respostas rápidas na reunião), nada espera mais que isto. */
const MAXIMO_MS = 4000;

/**
 * Salvamento automático de um documento (planejamento, diagnóstico). Junta as
 * mudanças, grava pouco depois da última tecla e confere a versão: se outra
 * pessoa salvou nesse meio-tempo, para e pergunta em vez de passar por cima.
 */
export function useGravacao({ tabela, id, atualizadoEm, ativo }: { tabela: 'comercial_planejamentos' | 'comercial_diagnosticos'; id: string; atualizadoEm: string; ativo: boolean }) {
  const [estado, setEstado] = useState<EstadoGravacao>('salvo');
  const [erro, setErro] = useState('');
  const versao = useRef(atualizadoEm);
  const fila = useRef<Record<string, unknown> | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const desde = useRef<number | null>(null);
  const andamento = useRef<Promise<boolean> | null>(null);
  const travado = useRef(false);

  const gravar = useCallback(async (porCima = false): Promise<boolean> => {
    if (relogio.current) { clearTimeout(relogio.current); relogio.current = null; }
    // Uma gravação por vez: a seguinte espera e leva só o que mudou depois.
    if (andamento.current) await andamento.current;
    const patch = fila.current;
    if (!patch) return !travado.current;
    if (travado.current && !porCima) return false;
    fila.current = null;
    desde.current = null;
    setEstado('salvando');
    const tarefa = (async () => {
      let q = criarClienteNavegador().from(tabela).update(patch).eq('id', id);
      if (!porCima) q = q.eq('updated_at', versao.current);
      const { data, error } = await q.select('updated_at');
      const linha = (data as { updated_at: string }[] | null)?.[0];
      if (error || !linha) {
        fila.current = { ...patch, ...(fila.current ?? {}) };
        travado.current = !error;
        setErro(error ? mensagemErro(error) : '');
        setEstado(error ? 'erro' : 'conflito');
        return false;
      }
      versao.current = linha.updated_at;
      travado.current = false;
      setEstado(fila.current ? 'pendente' : 'salvo');
      return true;
    })();
    andamento.current = tarefa;
    const ok = await tarefa;
    andamento.current = null;
    return ok;
  }, [tabela, id]);

  const mudar = useCallback((patch: Record<string, unknown>) => {
    if (!ativo) return;
    fila.current = { ...(fila.current ?? {}), ...patch };
    if (travado.current) return;
    setEstado('pendente');
    if (relogio.current) clearTimeout(relogio.current);
    desde.current ??= Date.now();
    relogio.current = setTimeout(() => void gravar(), Math.min(ESPERA_MS, Math.max(0, desde.current + MAXIMO_MS - Date.now())));
  }, [ativo, gravar]);

  useEffect(() => {
    const sair = (e: BeforeUnloadEvent) => {
      if (!fila.current && !andamento.current) return;
      void gravar();
      e.preventDefault();
    };
    // Trocou de aba, bloqueou o celular: grava já, sem esperar o relógio.
    const esconder = () => { if (document.hidden && fila.current && !travado.current) void gravar(); };
    window.addEventListener('beforeunload', sair);
    document.addEventListener('visibilitychange', esconder);
    return () => {
      window.removeEventListener('beforeunload', sair);
      document.removeEventListener('visibilitychange', esconder);
      // Saiu pela navegação do portal: grava o que faltava.
      if (fila.current && !travado.current) void gravar();
    };
  }, [gravar]);

  return { estado, erro, mudar, gravar };
}

export type Gravacao = ReturnType<typeof useGravacao>;

/** "Salvo", "Salvando…" ao lado do título. */
export function EstadoSalvo({ g }: { g: Gravacao }) {
  const { estado } = g;
  if (estado === 'erro' || estado === 'conflito') return <span className="inline-flex items-center gap-1.5 text-xs font-medium text-erro"><CloudOff className="h-3.5 w-3.5" /> Não salvo</span>;
  if (estado === 'salvando') return <span className="inline-flex items-center gap-1.5 text-xs text-texto-suave"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Salvando…</span>;
  if (estado === 'pendente') return <span className="inline-flex items-center gap-1.5 text-xs text-texto-suave"><PencilLine className="h-3.5 w-3.5" /> Alterado</span>;
  return <span className="inline-flex items-center gap-1.5 text-xs text-texto-suave" role="status"><Check className="h-3.5 w-3.5 text-sucesso" /> Salvo</span>;
}

/** Faixa que aparece quando não deu para salvar. */
export function AvisoGravacao({ g, className }: { g: Gravacao; className?: string }) {
  if (g.estado === 'erro') {
    return <AvisoCaixa tom="alerta" className={className} acoes={<Botao tamanho="sm" onClick={() => void g.gravar()}>Tentar de novo</Botao>}>Não foi possível salvar: {g.erro}</AvisoCaixa>;
  }
  if (g.estado === 'conflito') {
    return (
      <AvisoCaixa
        tom="alerta" className={className}
        acoes={<><Botao tamanho="sm" variante="secundario" onClick={() => void g.gravar(true)}>Manter o meu</Botao><Botao tamanho="sm" onClick={() => window.location.reload()}>Ver a versão nova</Botao></>}
      >
        Este documento foi alterado em outra tela enquanto você editava. “Manter o meu” grava por cima; “Ver a versão nova” descarta o que você mudou agora.
      </AvisoCaixa>
    );
  }
  return null;
}
