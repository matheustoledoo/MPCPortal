import { notFound } from 'next/navigation';

import { PropostaApp } from '@/app/(portal)/comercial/propostas/PropostaApp';
import {
  carregarDiagnostico, carregarEventos, carregarOrgaos, carregarPessoas, carregarPlanejamento, carregarProposta, carregarSimulacao, carregarTabela, carregarTextos, carregarVinculos,
} from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';

export const metadata = { title: 'Proposta' };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function PaginaProposta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ editar?: string; implantar?: string }> }) {
  const { permissoes, supabase: s } = await acessoComercial();
  const [{ id }, { editar, implantar }] = await Promise.all([params, searchParams]);
  const p = UUID.test(id) ? await carregarProposta(s, id) : null;
  if (!p) notFound();

  const [eventos, vinculos, simulacao, diagnostico, planejamento, tabela, textos, orgaos, pessoas] = await Promise.all([
    carregarEventos(s, p.id),
    carregarVinculos(s, p.lead_id, p.empresa_id),
    p.simulacao_id ? carregarSimulacao(s, p.simulacao_id) : null,
    p.diagnostico_id ? carregarDiagnostico(s, p.diagnostico_id) : null,
    p.planejamento_id ? carregarPlanejamento(s, p.planejamento_id) : null,
    carregarTabela(s),
    carregarTextos(s),
    carregarOrgaos(s),
    carregarPessoas(s),
  ]);

  return (
    <PropostaApp
      key={p.id} inicial={p} eventosIniciais={eventos} vinculosIniciais={vinculos} simulacao={simulacao} diagnostico={diagnostico} planejamento={planejamento}
      tabela={tabela} textos={textos} orgaos={orgaos} pessoas={pessoas} permissoes={permissoes} editarJa={editar === '1'} implantarJa={implantar === '1'}
    />
  );
}
