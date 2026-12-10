import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ArrowLeft } from 'lucide-react';

import { PainelAcessosContabil } from '@/app/(portal)/contabil/acessos/PainelAcessosContabil';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { ehAdminContabil } from '@/lib/permissoes';
import { obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Acessos do Contábil' };

/**
 * Acessos da planilha do Contábil: o administrador do Contábil escolhe, para
 * cada pessoa com a tela do Contábil, as abas, colunas e empresas que ela vê
 * e o que pode fazer. Quem aplica as regras é o banco (`contabil_planilha`).
 */
export default async function PaginaAcessosContabil() {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!ehAdminContabil(perfil)) redirect('/sem-acesso');

  return (
    <>
      <CabecalhoPagina
        titulo="Acessos do Contábil"
        descricao="Defina o que cada pessoa vê e faz na planilha do Contábil: abas, colunas, empresas e ações."
        acoes={
          <Link href="/contabil" className="inline-flex items-center gap-1.5 rounded-lg border border-borda bg-white px-3 py-2 text-sm font-medium text-texto hover:bg-slate-50">
            <ArrowLeft className="h-4 w-4" /> Voltar à planilha
          </Link>
        }
      />
      <PainelAcessosContabil souAdminGeral={perfil.role === 'admin'} />
    </>
  );
}
