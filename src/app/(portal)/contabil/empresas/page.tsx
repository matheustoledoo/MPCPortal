import { CarteiraContabil } from '@/app/(portal)/contabil/empresas/CarteiraContabil';
import type { CategoriaContabil } from '@/lib/contabil';
import { obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Empresas do Contábil' };

/** Carteira do Contábil em cartões, com o ano de fechamento de cada empresa à vista. `?situacao=` filtra. */
export default async function PaginaEmpresasContabil({ searchParams }: { searchParams: Promise<{ situacao?: string; q?: string }> }) {
  const perfil = await obterPerfilAtual();
  const { situacao, q } = await searchParams;
  return <CarteiraContabil nome={perfil?.nome ?? ''} situacaoInicial={(situacao as CategoriaContabil) ?? null} buscaInicial={q ?? ''} />;
}
