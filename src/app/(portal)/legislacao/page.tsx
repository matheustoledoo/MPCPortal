import { redirect } from 'next/navigation';

import { CentralLegislacao } from '@/app/(portal)/legislacao/CentralLegislacao';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { CAMPOS_LISTA, type ResumoNorma } from '@/lib/legislacao';
import { PERMISSOES, pode } from '@/lib/permissoes';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Legislação e ajuda' };

/** Central de consulta: leis, normas, manuais e orientações com texto, link e arquivos. */
export default async function PaginaLegislacao() {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!pode(perfil, PERMISSOES.telaLegislacao)) redirect('/sem-acesso');

  const podeExcluir = pode(perfil, PERMISSOES.excluirLegislacao);
  const supabase = await criarClienteServidor();
  // A RLS já esconde a lixeira de quem não pode excluir.
  const [{ data: normas }, { data: favoritos }] = await Promise.all([
    supabase.from('legislacao_normas').select(CAMPOS_LISTA).order('updated_at', { ascending: false }).limit(5000),
    supabase.from('legislacao_favoritos').select('norma_id').eq('usuario_id', perfil.id),
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo="Legislação e ajuda"
        descricao="Leis, normas, manuais e orientações do escritório num lugar só — com o texto, o link oficial e os arquivos (PDF, prints, planilhas)."
      />
      <div className="p-5 sm:p-7">
        <CentralLegislacao
          meuId={perfil.id}
          podeEditar={pode(perfil, PERMISSOES.editarLegislacao)}
          podeExcluir={podeExcluir}
          normasIniciais={(normas ?? []) as unknown as ResumoNorma[]}
          favoritosIniciais={((favoritos ?? []) as { norma_id: string }[]).map((f) => f.norma_id)}
        />
      </div>
    </>
  );
}
