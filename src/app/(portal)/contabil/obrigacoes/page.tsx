import { ObrigacoesContabil } from '@/app/(portal)/contabil/obrigacoes/ObrigacoesContabil';
import { PERMISSOES, pode } from '@/lib/permissoes';
import { obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Obrigações e prazos — Contábil' };

/**
 * Prazos do Contábil num lugar só: declarações de encerramento das baixadas
 * (DEFIS/DASN-SIMEI, ECD, ECF — também publicadas no Calendário), Reinf
 * trimestral e a posição das obrigações anuais da matriz.
 */
export default async function PaginaObrigacoes() {
  const perfil = await obterPerfilAtual();
  return <ObrigacoesContabil podeCalendario={!!perfil && pode(perfil, PERMISSOES.telaCalendario)} />;
}
