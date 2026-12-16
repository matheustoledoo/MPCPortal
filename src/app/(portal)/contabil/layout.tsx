import { Suspense } from 'react';

import { redirect } from 'next/navigation';

import { ProvedorContabil } from '@/components/contabil/MesContabil';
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
  const [{ count }, { data: emTrabalho }] = await Promise.all([
    supabase.rpc('contabil_pendencias', {}, { count: 'exact', head: true }),
    supabase.rpc('contabil_mes_em_trabalho'),
  ]);
  const hoje = new Date();
  const mesPadrao =
    typeof emTrabalho === 'string' && /^\d{4}-\d{2}$/.test(emTrabalho)
      ? emTrabalho
      : `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  const admin = ehAdminContabil(perfil);

  // Todas as telas do Contábil trabalham sobre um mês (?mes=AAAA-MM); sem ele, o mês em trabalho.
  return (
    <Suspense>
      <ProvedorContabil emTrabalho={mesPadrao} admin={admin}>
        <NavegacaoContabil admin={admin} ganhoCapital pendencias={count ?? 0} />
        {children}
      </ProvedorContabil>
    </Suspense>
  );
}
