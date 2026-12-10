import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ArrowLeft } from 'lucide-react';

import { CalculadoraGanhoCapital } from '@/app/(portal)/ferramentas/ganho-de-capital/CalculadoraGanhoCapital';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { hojeIso } from '@/lib/atribuicoes';
import { tabelasVigentes } from '@/lib/ferramentas/definicoes';
import { PERMISSOES, pode } from '@/lib/permissoes';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';
import type { TabelaFerramenta } from '@/types/banco';

export const metadata = { title: 'Ganho de capital' };

/**
 * Calculadora de ganho de capital na venda do imobilizado (feita pelo setor
 * Contábil). A busca de empresas usa a matriz do Contábil, respeitando o
 * acesso de cada pessoa.
 */
export default async function PaginaGanhoCapital() {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!pode(perfil, PERMISSOES.telaFerramentas)) redirect('/sem-acesso');

  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from('ferramentas_tabelas')
    .select('id, chave, vigencia_inicio, titulo, dados, fonte, fonte_url, observacao, conferido_em, updated_at')
    .eq('chave', 'ganho_capital');
  const tabela = tabelasVigentes((data ?? []) as TabelaFerramenta[], hojeIso()).ganho_capital ?? null;

  return (
    <>
      <CabecalhoPagina
        titulo="Ganho de capital — imobilizado"
        descricao="IRPJ e CSLL na venda de bens do ativo imobilizado, no Simples, Presumido ou Real, à vista ou a prazo."
        acoes={
          <Link href="/ferramentas" className="inline-flex items-center gap-1.5 rounded-lg border border-borda bg-white px-3 py-2 text-sm font-medium text-texto hover:bg-slate-50">
            <ArrowLeft className="h-4 w-4" /> Ferramentas
          </Link>
        }
      />
      <div className="p-5 sm:p-7">
        <CalculadoraGanhoCapital tabela={tabela} buscaContabil={pode(perfil, PERMISSOES.telaContabil)} />
      </div>
    </>
  );
}
