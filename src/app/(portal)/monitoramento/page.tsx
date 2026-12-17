import { redirect } from 'next/navigation';

import { ShieldCheck } from 'lucide-react';

import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Selo } from '@/components/ui';
import { hojeNoFuso } from '@/lib/monitoramento';
import { ehAdmin } from '@/lib/permissoes';
import { obterPerfilAtual } from '@/lib/supabase/server';

import { PainelMonitoramento } from './PainelMonitoramento';

export const metadata = { title: 'Monitoramento' };

/**
 * Monitoramento de atividade — exclusivo do administrador geral.
 * A página confere o papel e o banco confere de novo (`is_admin()`) em cada RPC.
 */
export default async function PaginaMonitoramento({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!ehAdmin(perfil)) redirect('/sem-acesso');

  const q = await searchParams;
  const texto = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  return (
    <>
      <CabecalhoPagina
        titulo="Monitoramento"
        descricao="Quem está usando o portal, por quanto tempo, onde e o que fez — por time e por pessoa."
        acoes={
          <Selo tom="marca">
            <ShieldCheck className="h-3.5 w-3.5" /> Só administrador
          </Selo>
        }
      />
      <PainelMonitoramento hoje={hojeNoFuso()} inicial={{ de: texto(q.de), ate: texto(q.ate), aba: texto(q.aba), time: texto(q.time) }} />
    </>
  );
}
