'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { PlanilhaContabil } from '@/lib/contabil';
import { MOLDES, aplicarSerie, anoDe, type MoldeSerie, type PontoSerie } from '@/lib/contabil-mes';
import { criarClienteNavegador } from '@/lib/supabase/client';

export type PlanilhasContabil = Record<string, PlanilhaContabil | null>;

/** Colunas por mês/trimestre que os indicadores leem no formato antigo (fech_AAAA_MM…). */
function moldesDa(aba: string, p: PlanilhaContabil): MoldeSerie[] {
  if (aba === 'fechamento') return [MOLDES.fechamento];
  if (aba === 'faturamento') return [MOLDES.faturamento];
  if (aba === 'lucros_reinf') return [MOLDES.reinf(p.aba.config?.prazos_trimestre), MOLDES.distribuicao];
  return [];
}

/**
 * Carrega várias abas do Contábil de uma vez, sempre por `contabil_planilha()`
 * — o banco devolve só o que a pessoa pode ver. Aba sem acesso volta `null`
 * (a tela some com o bloco, sem erro). Recarrega ao voltar para a janela.
 *
 * `competencia` (AAAA-MM) pede a planilha daquele mês. Com `serie`, também
 * traz os valores do ano inteiro e remonta as colunas mês a mês
 * (fech_AAAA_MM, fat_AAAA_MM, reinf_Ntri) usadas pelos indicadores.
 */
export function usePlanilhasContabil(abas: string[], opcoes: { competencia?: string; serie?: boolean } = {}) {
  const [dados, setDados] = useState<PlanilhasContabil>({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const chave = abas.join(',');
  const { competencia, serie } = opcoes;
  const ultima = useRef(0);
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    setCarregando(true);
    setErro(null);
    const supabase = criarClienteNavegador();
    const lista = chave.split(',').filter(Boolean);
    const respostas = await Promise.all(
      lista.map((aba) => supabase.rpc('contabil_planilha', competencia ? { p_aba: aba, p_competencia: competencia } : { p_aba: aba })),
    );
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

    if (serie && competencia) {
      const ano = anoDe(competencia);
      await Promise.all(
        lista.map(async (aba) => {
          const p = novo[aba];
          if (!p) return;
          const moldes = moldesDa(aba, p).filter((m) => p.colunas.some((c) => c.chave === m.coluna));
          if (!moldes.length) return;
          const { data, error } = await supabase.rpc('contabil_serie', { p_aba: aba, p_ano: ano, p_colunas: moldes.map((m) => m.coluna) });
          if (error) {
            if (error.code !== '42501') falha = error.message;
            return;
          }
          novo[aba] = aplicarSerie(p, (data as PontoSerie[] | null) ?? [], ano, moldes);
        }),
      );
    }

    if (meu !== pedido.current) return; // chegou resposta de um mês que já não está na tela
    ultima.current = Date.now();
    setDados(novo);
    setErro(falha);
    setCarregando(false);
  }, [chave, competencia, serie]);

  useEffect(() => {
    void carregar();
    const aoFocar = () => {
      if (Date.now() - ultima.current > 60_000) void carregar();
    };
    const aoPedir = () => void carregar();
    window.addEventListener('focus', aoFocar);
    window.addEventListener('contabil:recarregar', aoPedir);
    return () => {
      window.removeEventListener('focus', aoFocar);
      window.removeEventListener('contabil:recarregar', aoPedir);
    };
  }, [carregar]);

  return { dados, setDados, carregando, erro, recarregar: carregar };
}
