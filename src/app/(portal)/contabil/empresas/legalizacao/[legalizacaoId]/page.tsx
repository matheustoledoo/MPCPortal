import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ArrowLeft } from 'lucide-react';

import { EstadoVazio } from '@/components/ui';
import { criarClienteServidor } from '@/lib/supabase/server';

export const metadata = { title: 'Empresa no Contábil' };

/**
 * Atalho vindo da Legalização: acha o cadastro do Contábil ligado à empresa
 * (`contabil_id_da_legalizacao` já respeita o acesso de quem abre) e leva à
 * Ficha 360. Se não houver, explica e oferece o caminho de volta.
 */
export default async function PaginaEmpresaPelaLegalizacao({ params }: { params: Promise<{ legalizacaoId: string }> }) {
  const { legalizacaoId } = await params;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.rpc('contabil_id_da_legalizacao', { p_legalizacao: legalizacaoId });
  if (data) redirect(`/contabil/empresas/${data as string}`);

  return (
    <div className="p-7">
      <EstadoVazio
        titulo="Empresa ainda não está no Contábil"
        descricao="Esta empresa da Legalização não tem cadastro na matriz do Contábil, ou ele não está liberado para você. As empresas que faltam aparecem como pendência na Planilha Contábil."
        acao={
          <div className="flex flex-wrap justify-center gap-4">
            <Link href={`/legalizacao?empresa=${legalizacaoId}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-marca-700 hover:underline">
              <ArrowLeft className="h-4 w-4" /> Voltar à Legalização
            </Link>
            <Link href="/contabil?pendencias=1" className="text-sm font-medium text-marca-700 hover:underline">
              Ver pendências do Contábil
            </Link>
          </div>
        }
      />
    </div>
  );
}
