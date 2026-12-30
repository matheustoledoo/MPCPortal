import { ListaDiagnosticos, type DiagnosticoLista } from '@/app/(portal)/comercial/diagnosticos/ListaDiagnosticos';
import { hojeIso } from '@/lib/comercial/comum';
import { carregarModelos, carregarPessoas, carregarProposta, carregarTextos, clienteDaEmpresa, clienteDoLead } from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';

export const metadata = { title: 'Diagnósticos' };

const UUID = /^[0-9a-f-]{36}$/i;

/** `?novo=1&lead=…|empresa=…|proposta=…` já abre a criação com o cliente escolhido. */
export default async function PaginaDiagnosticos({ searchParams }: { searchParams: Promise<{ novo?: string; lead?: string; empresa?: string; proposta?: string }> }) {
  const { perfil, permissoes, supabase: s } = await acessoComercial();
  const q = await searchParams;
  const id = (v: string | undefined) => (v && UUID.test(v) ? v : null);
  const [{ data, error }, modelos, pessoas, textos, proposta] = await Promise.all([
    s.from('comercial_diagnosticos').select('id, modelo_id, cliente_nome, segmento, data, status, responsavel_id, pontos, maximo, percentual, nivel, respondidas, perguntas, resultado, lead_id, empresa_id, updated_at').is('excluida_em', null).order('data', { ascending: false }).order('created_at', { ascending: false }).limit(500),
    carregarModelos(s),
    carregarPessoas(s),
    carregarTextos(s),
    id(q.proposta) ? carregarProposta(s, q.proposta!) : null,
  ]);
  const lead = id(q.lead) ?? proposta?.lead_id ?? null;
  const empresa = id(q.empresa) ?? (lead ? null : proposta?.empresa_id ?? null);
  const cliente = lead ? await clienteDoLead(s, lead) : empresa ? await clienteDaEmpresa(s, empresa) : null;
  return (
    <ListaDiagnosticos
      iniciais={((data ?? []) as DiagnosticoLista[]).map((d) => ({ ...d, percentual: Number(d.percentual) }))} erro={Boolean(error)} modelos={modelos} pessoas={pessoas} permissoes={permissoes} abrirNovo={q.novo === '1' && permissoes.editar} cliente={cliente}
      nomeSugerido={proposta?.cliente_nome ?? ''} proposta={proposta ? { id: proposta.id, codigo: proposta.codigo } : null} hoje={hojeIso()} meuId={perfil.id} rodape={textos.find((t) => t.chave === 'proposta_rodape' && t.ativo)?.corpo ?? ''}
    />
  );
}
