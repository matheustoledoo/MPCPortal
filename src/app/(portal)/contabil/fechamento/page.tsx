import { QuadroFechamento } from '@/app/(portal)/contabil/fechamento/QuadroFechamento';
import { obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Fechamento mensal — Contábil' };

/**
 * Quadro do fechamento mensal: a coluna "Fechamento" da matriz no mês
 * escolhido no topo do Contábil vira um quadro (arrastar e soltar) e um mapa
 * do ano. `?mes=AAAA-MM` abre um mês (aceita também fech_AAAA_MM) ·
 * `?resp=NOME` filtra o responsável.
 */
export default async function PaginaFechamento({ searchParams }: { searchParams: Promise<{ resp?: string }> }) {
  const perfil = await obterPerfilAtual();
  const { resp } = await searchParams;
  return <QuadroFechamento nome={perfil?.nome ?? ''} responsavelInicial={resp ?? null} />;
}
