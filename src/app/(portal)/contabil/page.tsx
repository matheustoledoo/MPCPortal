import { redirect } from 'next/navigation';

import { ContabilApp } from '@/app/(portal)/contabil/ContabilApp';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import type { AbaContabil, AcessoContabil, CategoriaContabil } from '@/lib/contabil';
import { PERMISSOES, pode } from '@/lib/permissoes';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Planilha Contábil' };

const SITUACOES: CategoriaContabil[] = ['ativa', 'demandas_mensais', 'suspensa', 'baixada', 'mei', 'nao_fazemos', 'transferida'];

/**
 * Planilha do Contábil (antiga CHECK_LIST_MATRIZ): matriz de empresas e abas
 * ligadas a ela. O banco entrega a cada pessoa só as abas, colunas e empresas
 * que o administrador do Contábil liberou para ela.
 *
 * `?aba=<id>` abre uma aba · `?pendencias=1` abre a lista de empresas da
 * Legalização ainda sem cadastro no Contábil (link das notificações) ·
 * `?situacao=` / `?busca=` / `?resp=` já abrem filtrada · `?mes=AAAA-MM` escolhe o mês.
 */
export default async function PaginaContabil({ searchParams }: { searchParams: Promise<{ aba?: string; pendencias?: string; empresa?: string; situacao?: string; busca?: string; resp?: string }> }) {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!pode(perfil, PERMISSOES.telaContabil)) redirect('/sem-acesso');

  const { aba, pendencias, empresa, situacao, busca, resp } = await searchParams;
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
        titulo="Planilha Contábil"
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
        situacaoInicial={SITUACOES.includes(situacao as CategoriaContabil) ? (situacao as CategoriaContabil) : null}
        buscaInicial={busca?.slice(0, 120) ?? ''}
        responsavelInicial={resp?.slice(0, 80) ?? null}
      />
    </>
  );
}
