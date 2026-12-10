'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { PlanilhaContabil } from '@/lib/contabil';
import { criarClienteNavegador } from '@/lib/supabase/client';

export type PlanilhasContabil = Record<string, PlanilhaContabil | null>;

/**
 * Carrega várias abas do Contábil de uma vez, sempre por `contabil_planilha()`
 * — o banco devolve só o que a pessoa pode ver. Aba sem acesso volta `null`
 * (a tela some com o bloco, sem erro). Recarrega ao voltar para a janela.
 */
export function usePlanilhasContabil(abas: string[]) {
  const [dados, setDados] = useState<PlanilhasContabil>({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const chave = abas.join(',');
  const ultima = useRef(0);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    const supabase = criarClienteNavegador();
    const lista = chave.split(',').filter(Boolean);
    const respostas = await Promise.all(lista.map((aba) => supabase.rpc('contabil_planilha', { p_aba: aba })));
    const novo: PlanilhasContabil = {};
    let falha: string | null = null;
    respostas.forEach((r, i) => {
      if (r.error) {
        // 42501 = aba sem acesso para esta pessoa: não é erro de tela.
        if (r.error.code !== '42501') falha = r.error.message;
        novo[lista[i]] = null;
      } else {
        novo[lista[i]] = r.data as PlanilhaContabil;
      }
    });
    ultima.current = Date.now();
    setDados(novo);
    setErro(falha);
    setCarregando(false);
  }, [chave]);

  useEffect(() => {
    void carregar();
    const aoFocar = () => {
      if (Date.now() - ultima.current > 60_000) void carregar();
    };
    window.addEventListener('focus', aoFocar);
    return () => window.removeEventListener('focus', aoFocar);
  }, [carregar]);

  return { dados, setDados, carregando, erro, recarregar: carregar };
}
