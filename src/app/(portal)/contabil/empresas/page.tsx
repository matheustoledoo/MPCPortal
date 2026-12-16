import { redirect } from 'next/navigation';

/**
 * A antiga tela "Empresas do Contábil" saiu do módulo: a carteira fica na
 * Planilha. Links antigos (?situacao=, ?q=) continuam funcionando.
 * A Ficha 360 (/contabil/empresas/[id]) segue no mesmo lugar.
 */
export default async function PaginaEmpresasContabil({ searchParams }: { searchParams: Promise<{ situacao?: string; q?: string; mes?: string }> }) {
  const { situacao, q, mes } = await searchParams;
  const params = new URLSearchParams();
  if (situacao) params.set('situacao', situacao);
  if (q) params.set('busca', q);
  if (mes) params.set('mes', mes);
  const qs = params.toString();
  redirect(qs ? `/contabil?${qs}` : '/contabil');
}
