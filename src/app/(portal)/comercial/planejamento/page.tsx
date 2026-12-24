import { ListaPlanejamentos, type PlanejamentoLista } from '@/app/(portal)/comercial/planejamento/ListaPlanejamentos';
import { carregarProposta, clienteDaEmpresa, clienteDoLead } from '@/lib/comercial/dados';
import { hojeIso } from '@/lib/comercial/comum';
import { acessoComercial } from '@/lib/comercial/servidor';

export const metadata = { title: 'Planejamento Lucro Real' };

const UUID = /^[0-9a-f-]{36}$/i;

/** `?novo=1&lead=…|empresa=…|proposta=…` já abre a criação com o cliente escolhido. */
export default async function PaginaPlanejamentos({ searchParams }: { searchParams: Promise<{ novo?: string; lead?: string; empresa?: string; proposta?: string }> }) {
  const { permissoes, supabase: s } = await acessoComercial();
  const q = await searchParams;
  const id = (v: string | undefined) => (v && UUID.test(v) ? v : null);
  const [{ data, error }, proposta] = await Promise.all([
    s.from('comercial_planejamentos').select('id, titulo, cliente_nome, ano, lead_id, empresa_id, resultado, criado_por_nome, atualizado_por_nome, updated_at').is('excluida_em', null).order('updated_at', { ascending: false }).limit(500),
    id(q.proposta) ? carregarProposta(s, q.proposta!) : null,
  ]);
  const lead = id(q.lead) ?? proposta?.lead_id ?? null;
  const empresa = id(q.empresa) ?? (lead ? null : proposta?.empresa_id ?? null);
  const cliente = lead ? await clienteDoLead(s, lead) : empresa ? await clienteDaEmpresa(s, empresa) : null;
  return (
    <ListaPlanejamentos
      iniciais={(data ?? []) as PlanejamentoLista[]} erro={Boolean(error)} permissoes={permissoes} abrirNovo={q.novo === '1' && permissoes.editar} cliente={cliente}
      nomeSugerido={proposta?.cliente_nome ?? ''} proposta={proposta ? { id: proposta.id, codigo: proposta.codigo } : null} hoje={hojeIso()}
    />
  );
}
