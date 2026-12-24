import Link from 'next/link';

import { ArrowLeft } from 'lucide-react';

import { FichaEmpresa, type DadosFicha, type ProcessoFicha, type TarefaFicha } from '@/app/(portal)/contabil/empresas/[id]/FichaEmpresa';
import { EstadoVazio } from '@/components/ui';
import { lerMes } from '@/lib/contabil-mes';
import { PERMISSOES, pode } from '@/lib/permissoes';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';

export const metadata = { title: 'Ficha da empresa — Contábil' };

/**
 * Ficha 360 de uma empresa do Contábil: tudo o que a pessoa pode ver dela em
 * todas as abas (`contabil_ficha()` aplica as regras de acesso), mais o que
 * a Legalização, o Controle Legalização e as Tarefas têm sobre ela.
 */
export default async function PaginaFichaEmpresa({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string }> }) {
  const { id } = await params;
  const { mes } = await searchParams;
  const perfil = await obterPerfilAtual();
  const supabase = await criarClienteServidor();
  // O mês escolhido no topo do Contábil; sem ele, o banco usa o mês em trabalho.
  const { data: emTrabalho } = lerMes(mes) ? { data: null } : await supabase.rpc('contabil_mes_em_trabalho');
  const competencia = lerMes(mes) ?? (typeof emTrabalho === 'string' ? emTrabalho : null);
  const { data, error } = await supabase.rpc('contabil_ficha', competencia ? { p_id: id, p_competencia: competencia } : { p_id: id });

  if (error || !data) {
    return (
      <div className="p-7">
        <EstadoVazio
          titulo="Empresa não encontrada"
          descricao="Ela não existe na matriz do Contábil ou não está liberada para você."
          acao={
            <Link href="/contabil" className="inline-flex items-center gap-1.5 text-sm font-medium text-marca-700 hover:underline">
              <ArrowLeft className="h-4 w-4" /> Voltar à planilha
            </Link>
          }
        />
      </div>
    );
  }

  const ficha = data as DadosFicha;
  const legId = ficha.empresa.legalizacao_id;
  const [processos, tarefas] = await Promise.all([
    legId && perfil && pode(perfil, PERMISSOES.telaProcessos)
      ? supabase.from('legalizacao_processos').select('id, tipo_servico, status, orgao, protocolo, prazo, responsavel, updated_at').eq('empresa_id', legId).order('updated_at', { ascending: false }).limit(10)
      : Promise.resolve({ data: null }),
    legId && perfil && pode(perfil, PERMISSOES.telaTarefas)
      ? supabase.from('tarefas').select('id, titulo, status, vencimento, prioridade').eq('empresa_id', legId).order('vencimento', { ascending: true, nullsFirst: false }).limit(10)
      : Promise.resolve({ data: null }),
  ]);

  return (
    <FichaEmpresa
      ficha={ficha}
      processos={(processos.data ?? null) as ProcessoFicha[] | null}
      tarefas={(tarefas.data ?? null) as TarefaFicha[] | null}
      podeLegalizacao={!!perfil && pode(perfil, PERMISSOES.telaLegalizacao)}
      comercial={perfil && pode(perfil, PERMISSOES.telaComercial) ? { editar: pode(perfil, PERMISSOES.editarComercial) } : null}
    />
  );
}
