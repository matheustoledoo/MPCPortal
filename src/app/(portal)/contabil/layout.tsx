import { redirect } from 'next/navigation';

import { NavegacaoContabil } from '@/components/contabil/NavegacaoContabil';
import { PERMISSOES, ehAdminContabil, pode } from '@/lib/permissoes';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';

/**
 * Casca do módulo Contábil: as abas do módulo ficam em todas as telas dele.
 * Cada página continua conferindo a própria permissão (e o banco, as regras).
 */
export default async function LayoutContabil({ children }: { children: React.ReactNode }) {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!pode(perfil, PERMISSOES.telaContabil)) redirect('/sem-acesso');

  const supabase = await criarClienteServidor();
  const { count } = await supabase.rpc('contabil_pendencias', {}, { count: 'exact', head: true });

  return (
    <>
      <NavegacaoContabil admin={ehAdminContabil(perfil)} ganhoCapital pendencias={count ?? 0} />
      {children}
    </>
  );
}
