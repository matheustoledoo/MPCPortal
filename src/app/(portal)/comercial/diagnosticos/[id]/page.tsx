import { notFound } from 'next/navigation';

import { DiagnosticoApp, type DiagnosticoAnterior } from '@/app/(portal)/comercial/diagnosticos/DiagnosticoApp';
import { carregarDiagnostico, carregarPessoas, carregarTextos, clienteDaEmpresa, clienteDoLead } from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';

export const metadata = { title: 'Diagnóstico' };

export default async function PaginaDiagnostico({ params }: { params: Promise<{ id: string }> }) {
  const { perfil, permissoes, supabase: s } = await acessoComercial();
  const { id } = await params;
  const d = /^[0-9a-f-]{36}$/i.test(id) ? await carregarDiagnostico(s, id) : null;
  if (!d) notFound();

  // Diagnósticos mais antigos do mesmo cliente mostram a evolução.
  const dono = d.lead_id ? { coluna: 'lead_id', valor: d.lead_id } : d.empresa_id ? { coluna: 'empresa_id', valor: d.empresa_id } : null;
  const [anteriores, propostas, cliente, textos, pessoas] = await Promise.all([
    dono
      ? s.from('comercial_diagnosticos').select('id, data, estrutura, respostas, percentual, nivel').eq(dono.coluna, dono.valor).neq('id', d.id).is('excluida_em', null).lt('created_at', d.created_at).gt('respondidas', 0)
          .order('data', { ascending: false }).order('created_at', { ascending: false }).limit(5)
      : null,
    s.from('comercial_propostas').select('id, codigo').eq('diagnostico_id', d.id).is('excluida_em', null).order('created_at', { ascending: false }).limit(3),
    d.lead_id ? clienteDoLead(s, d.lead_id) : d.empresa_id ? clienteDaEmpresa(s, d.empresa_id) : null,
    carregarTextos(s),
    carregarPessoas(s),
  ]);

  return (
    <DiagnosticoApp
      key={d.id} inicial={d} anteriores={((anteriores?.data ?? []) as DiagnosticoAnterior[]).map((x) => ({ ...x, percentual: Number(x.percentual) }))} propostas={(propostas.data ?? []) as { id: string; codigo: string }[]}
      cliente={cliente} textos={textos} pessoas={pessoas} permissoes={permissoes} meuId={perfil.id} meuNome={perfil.nome} rodape={textos.find((t) => t.chave === 'proposta_rodape' && t.ativo)?.corpo ?? ''}
    />
  );
}
