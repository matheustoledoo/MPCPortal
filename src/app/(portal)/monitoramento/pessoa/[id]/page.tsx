import { redirect } from 'next/navigation';

import { hojeNoFuso } from '@/lib/monitoramento';
import { ehAdmin } from '@/lib/permissoes';
import { obterPerfilAtual } from '@/lib/supabase/server';

import { PessoaMonitoramento } from './PessoaMonitoramento';

export const metadata = { title: 'Monitoramento — pessoa' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tudo sobre o uso do portal por uma pessoa — exclusivo do administrador geral. */
export default async function PaginaPessoaMonitoramento({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!ehAdmin(perfil)) redirect('/sem-acesso');

  const { id } = await params;
  if (!UUID.test(id)) redirect('/monitoramento');
  const q = await searchParams;
  const texto = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  return <PessoaMonitoramento id={id} hoje={hojeNoFuso()} inicial={{ de: texto(q.de), ate: texto(q.ate), dia: texto(q.dia) }} />;
}
