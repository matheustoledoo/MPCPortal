import { notFound } from 'next/navigation';

import { PlanejamentoApp } from '@/app/(portal)/comercial/planejamento/PlanejamentoApp';
import { regimeDaTributacao } from '@/lib/comercial/comum';
import { carregarPlanejamento, carregarTabelasLegais, carregarTextos } from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';

export const metadata = { title: 'Planejamento Lucro Real' };

export default async function PaginaPlanejamento({ params }: { params: Promise<{ id: string }> }) {
  const { perfil, permissoes, supabase: s } = await acessoComercial();
  const { id } = await params;
  const p = /^[0-9a-f-]{36}$/i.test(id) ? await carregarPlanejamento(s, id) : null;
  if (!p) notFound();

  const [tabelas, textos, empresa, propostas] = await Promise.all([
    carregarTabelasLegais(s),
    carregarTextos(s),
    p.empresa_id ? s.from('legalizacao_empresas').select('tributacao').eq('id', p.empresa_id).maybeSingle() : null,
    s.from('comercial_propostas').select('id, codigo').eq('planejamento_id', p.id).is('excluida_em', null).order('created_at', { ascending: false }).limit(3),
  ]);
  const regime = regimeDaTributacao((empresa?.data as { tributacao: string | null } | null)?.tributacao);

  return (
    <PlanejamentoApp
      key={p.id} inicial={p} tabelas={tabelas} rodape={textos.find((t) => t.chave === 'proposta_rodape' && t.ativo)?.corpo ?? ''} regimeAtual={regime === 'mei' ? null : regime}
      propostas={(propostas.data ?? []) as { id: string; codigo: string }[]} permissoes={permissoes} meuNome={perfil.nome}
    />
  );
}
