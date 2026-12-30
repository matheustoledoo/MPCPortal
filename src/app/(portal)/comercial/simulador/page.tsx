import { SimuladorApp, type SimulacaoSalva } from '@/app/(portal)/comercial/simulador/SimuladorApp';
import { hojeIso } from '@/lib/comercial/comum';
import { carregarProposta, carregarSimulacao, carregarTabelasLegais, carregarTextos, clienteDaEmpresa, clienteDoLead, CLIENTE_VAZIO, type ClienteComercial } from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';
import type { PacoteCnae } from '@/types/comercial';

export const metadata = { title: 'Simulador tributário' };

const UUID = /^[0-9a-f-]{36}$/i;
type Params = Partial<Record<'simulacao' | 'lead' | 'empresa' | 'pacote' | 'proposta', string>>;

/**
 * Compara os regimes para um cliente. `?lead=`/`?empresa=` já trazem a ficha,
 * `?proposta=` anexa a simulação salva à proposta e `?pacote=` usa o anexo dos
 * CNAEs escolhidos.
 */
export default async function PaginaSimulador({ searchParams }: { searchParams: Promise<Params> }) {
  const { perfil, permissoes, supabase: s } = await acessoComercial();
  const q = await searchParams;
  const id = (v: string | undefined) => (v && UUID.test(v) ? v : null);

  const [tabelas, textos, salva, proposta, pacote, recentes] = await Promise.all([
    carregarTabelasLegais(s),
    carregarTextos(s),
    id(q.simulacao) ? carregarSimulacao(s, q.simulacao!) : null,
    id(q.proposta) ? carregarProposta(s, q.proposta!) : null,
    id(q.pacote) ? s.from('comercial_cnae_pacotes').select('*').eq('id', q.pacote!).maybeSingle().then(({ data }) => data as PacoteCnae | null) : null,
    s.from('comercial_simulacoes').select('id, titulo, cliente_nome, ano, lead_id, empresa_id, resultado, updated_at, criado_por_nome').is('excluida_em', null).order('updated_at', { ascending: false }).limit(200),
  ]);

  const lead = id(q.lead) ?? salva?.lead_id ?? proposta?.lead_id ?? null;
  const empresa = id(q.empresa) ?? (lead ? null : salva?.empresa_id ?? proposta?.empresa_id ?? null);
  let cliente: ClienteComercial | null = lead ? await clienteDoLead(s, lead) : empresa ? await clienteDaEmpresa(s, empresa) : null;
  if (!cliente && (salva || proposta)) {
    cliente = { ...CLIENTE_VAZIO, origem: lead ? 'lead' : empresa ? 'empresa' : 'novo', lead_id: lead, empresa_id: empresa, nome: salva?.cliente_nome ?? proposta?.cliente_nome ?? '', segmento: proposta?.segmento ?? null };
  }

  return (
    <SimuladorApp
      key={`${salva?.id ?? 'nova'}-${lead ?? empresa ?? ''}-${pacote?.id ?? ''}`}
      tabelas={tabelas}
      rodape={textos.find((t) => t.chave === 'proposta_rodape' && t.ativo)?.corpo ?? ''}
      salva={salva}
      cliente={cliente}
      proposta={proposta ? { id: proposta.id, codigo: proposta.codigo, faturamento: proposta.faturamento_mensal, regime: proposta.regime, aberta: ['rascunho', 'enviada', 'em_negociacao'].includes(proposta.status) } : null}
      pacote={pacote}
      recentes={(recentes.data ?? []) as SimulacaoSalva[]}
      permissoes={permissoes}
      meuNome={perfil.nome}
      hoje={hojeIso()}
    />
  );
}
