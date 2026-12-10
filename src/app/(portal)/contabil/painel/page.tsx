import { PainelContabil } from '@/app/(portal)/contabil/painel/PainelContabil';
import { hojeIso } from '@/lib/atribuicoes';
import { tabelasVigentes } from '@/lib/ferramentas/definicoes';
import type { LimitesFaturamento } from '@/lib/contabil-painel';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';
import type { TabelaFerramenta } from '@/types/banco';

export const metadata = { title: 'Painel do Contábil' };

/** Teto anual do MEI e do Simples, lidos das tabelas vigentes das Ferramentas (nada fixo no código). */
function limitesDasTabelas(tabelas: TabelaFerramenta[]): LimitesFaturamento {
  const vig = tabelasVigentes(tabelas, hojeIso());
  const mei = Number((vig.mei?.dados as { limite_anual?: number } | undefined)?.limite_anual) || null;
  const anexos = (vig.simples_nacional?.dados as { anexos?: Record<string, { faixas?: { ate?: number }[] }> } | undefined)?.anexos ?? {};
  const tetos = Object.values(anexos).map((a) => Number(a.faixas?.at(-1)?.ate) || 0).filter(Boolean);
  return { mei, simples: tetos.length ? Math.max(...tetos) : null };
}

export default async function PaginaPainelContabil() {
  const perfil = await obterPerfilAtual();
  const supabase = await criarClienteServidor();
  const [{ data: tabelas }, { count }] = await Promise.all([
    supabase.rpc('contabil_tabelas'),
    supabase.rpc('contabil_pendencias', {}, { count: 'exact', head: true }),
  ]);

  return (
    <PainelContabil
      nome={perfil?.nome ?? ''}
      limites={limitesDasTabelas((tabelas ?? []) as TabelaFerramenta[])}
      pendenciasLegalizacao={count ?? 0}
    />
  );
}
