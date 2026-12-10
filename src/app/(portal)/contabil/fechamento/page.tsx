import { QuadroFechamento } from '@/app/(portal)/contabil/fechamento/QuadroFechamento';
import { obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Fechamento mensal — Contábil' };

/**
 * Quadro do fechamento mensal: as colunas "Posição do fechamento" da matriz
 * viram um quadro por competência (arrastar e soltar) e um mapa do ano.
 * `?mes=fech_AAAA_MM` abre um mês · `?resp=NOME` filtra o responsável.
 */
export default async function PaginaFechamento({ searchParams }: { searchParams: Promise<{ mes?: string; resp?: string }> }) {
  const perfil = await obterPerfilAtual();
  const { mes, resp } = await searchParams;
  return <QuadroFechamento nome={perfil?.nome ?? ''} mesInicial={mes ?? null} responsavelInicial={resp ?? null} />;
}
