import { redirect } from 'next/navigation';

import { ContabilApp } from '@/app/(portal)/contabil/ContabilApp';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import type { AbaContabil, AcessoContabil } from '@/lib/contabil';
import { PERMISSOES, pode } from '@/lib/permissoes';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Contábil' };

/**
 * Planilha do Contábil (antiga CHECK_LIST_MATRIZ): matriz de empresas e abas
 * ligadas a ela. O banco entrega a cada pessoa só as abas, colunas e empresas
 * que o administrador do Contábil liberou para ela.
 *
 * `?aba=<id>` abre uma aba · `?pendencias=1` abre a lista de empresas da
 * Legalização ainda sem cadastro no Contábil (link das notificações).
 */
export default async function PaginaContabil({ searchParams }: { searchParams: Promise<{ aba?: string; pendencias?: string; empresa?: string }> }) {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!pode(perfil, PERMISSOES.telaContabil)) redirect('/sem-acesso');

  const { aba, pendencias, empresa } = await searchParams;
  const supabase = await criarClienteServidor();
  const [{ data: abas }, { data: acesso }, { count }] = await Promise.all([
    supabase.rpc('contabil_minhas_abas'),
    supabase.rpc('contabil_acesso_efetivo'),
    supabase.rpc('contabil_pendencias', {}, { count: 'exact', head: true }),
  ]);
  const lista = (abas ?? []) as AbaContabil[];

  return (
    <>
      <CabecalhoPagina
        titulo="Contábil"
        descricao="Fechamento contábil das empresas: matriz de cadastro, conciliações, Reinf, faturamento, transferidas e baixadas — ligada à Legalização."
      />
      <ContabilApp
        abas={lista}
        acesso={(acesso ?? { ativo: true, admin: false }) as AcessoContabil}
        abaInicial={lista.some((a) => a.id === aba) ? aba! : (lista[0]?.id ?? null)}
        pendenciasIniciais={count ?? 0}
        abrirPendencias={pendencias === '1'}
        empresaInicial={empresa ?? null}
        podeLegalizacao={pode(perfil, PERMISSOES.telaLegalizacao)}
        podeFerramentas={pode(perfil, PERMISSOES.telaFerramentas)}
      />
    </>
  );
}
