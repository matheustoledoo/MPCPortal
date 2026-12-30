import { redirect } from 'next/navigation';

import { NovaProposta } from '@/app/(portal)/comercial/propostas/NovaProposta';
import { SEM_ANEXOS, type AnexosVinculo } from '@/app/(portal)/comercial/propostas/EditorProposta';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { AvisoCaixa } from '@/components/comercial/Pecas';
import { MOTIVOS, dataCurta, hojeIso, reais } from '@/lib/comercial/comum';
import {
  CLIENTE_VAZIO, carregarDiagnostico, carregarOrgaos, carregarPessoas, carregarPlanejamento, carregarProposta, carregarSimulacao, carregarTabela, carregarTextos, clienteDaEmpresa, clienteDoLead,
  type ClienteComercial,
} from '@/lib/comercial/dados';
import { formularioDuplicado, formularioNovo } from '@/lib/comercial/formulario';
import { fecharEm } from '@/lib/comercial/propostas';
import { acessoComercial } from '@/lib/comercial/servidor';
import type { CnaeProposta, MotivoProposta, PacoteCnae, RegimeComercial } from '@/types/comercial';

export const metadata = { title: 'Nova proposta' };

type Params = Partial<Record<'lead' | 'empresa' | 'diagnostico' | 'simulacao' | 'planejamento' | 'duplicar' | 'motivo' | 'pacote' | 'kit' | 'cnaes' | 'honorario', string>>;
const UUID = /^[0-9a-f-]{36}$/i;
const REGIME_DO_CENARIO: Record<string, RegimeComercial> = { mei: 'mei', real: 'real' };

/** Cenário do simulador → regime da proposta. "Pessoa física" não é regime de empresa. */
function regimeDoCenario(id: unknown): RegimeComercial | null {
  const s = String(id ?? '');
  return REGIME_DO_CENARIO[s] ?? (s.startsWith('simples') ? 'simples' : s.startsWith('presumido') ? 'presumido' : null);
}

/**
 * Proposta nova. Chega vazia ou já preenchida a partir de um lead, de uma
 * empresa da carteira, de um estudo do próprio Comercial ou de outra proposta.
 */
export default async function PaginaNovaProposta({ searchParams }: { searchParams: Promise<Params> }) {
  const { perfil, permissoes, supabase: s } = await acessoComercial();
  if (!permissoes.editar) redirect('/comercial/propostas');
  const q = await searchParams;
  const id = (v: string | undefined) => (v && UUID.test(v) ? v : null);

  const [tabela, textos, orgaos, pessoas, original, simulacao, diagnostico, planejamento, pacote] = await Promise.all([
    carregarTabela(s), carregarTextos(s), carregarOrgaos(s), carregarPessoas(s),
    id(q.duplicar) ? carregarProposta(s, q.duplicar!) : null,
    id(q.simulacao) ? carregarSimulacao(s, q.simulacao!) : null,
    id(q.diagnostico) ? carregarDiagnostico(s, q.diagnostico!) : null,
    id(q.planejamento) ? carregarPlanejamento(s, q.planejamento!) : null,
    id(q.pacote) ? s.from('comercial_cnae_pacotes').select('*').eq('id', q.pacote!).maybeSingle().then(({ data }) => data as PacoteCnae | null) : null,
  ]);

  const estudo = simulacao ?? diagnostico ?? planejamento;
  const lead = id(q.lead) ?? estudo?.lead_id ?? null;
  const empresa = id(q.empresa) ?? (lead ? null : estudo?.empresa_id ?? null);
  let cliente: ClienteComercial | null = lead ? await clienteDoLead(s, lead) : empresa ? await clienteDaEmpresa(s, empresa) : null;
  // Sem acesso à Prospecção ou à Legalização a ficha não abre, mas o vínculo e o nome do estudo valem.
  if (!cliente && estudo) cliente = { ...CLIENTE_VAZIO, origem: lead ? 'lead' : empresa ? 'empresa' : 'novo', lead_id: lead, empresa_id: empresa, nome: estudo.cliente_nome ?? '', segmento: diagnostico?.segmento ?? null };

  const hoje = hojeIso();
  const motivo = MOTIVOS.some((m) => m.valor === q.motivo) ? (q.motivo as MotivoProposta) : null;
  const kit = tabela.kits.find((k) => k.ativo && (k.id === q.kit || (pacote && k.cnae_pacote_id === pacote.id))) ?? null;
  // O kit traz os CNAEs do pacote ligado a ele, igual a escolhê-lo dentro da proposta.
  const doKit = !pacote && !q.cnaes && kit?.cnae_pacote_id
    ? await s.from('comercial_cnae_pacotes').select('*').eq('id', kit.cnae_pacote_id).maybeSingle().then(({ data }) => data as PacoteCnae | null)
    : null;
  const cnaes: CnaeProposta[] = ((pacote ?? doKit)?.itens ?? []).map((i, k) => ({ codigo: i.codigo.replace(/\D/g, ''), descricao: i.descricao, anexo: i.anexos?.length ? `Anexo ${i.anexos.join(', ')}` : undefined, principal: i.principal ?? k === 0 }));
  // CNAEs marcados um a um na tela de CNAEs: o navegador completa a descrição com a lista do IBGE.
  const cnaesMarcados = cnaes.length ? [] : [...new Set((q.cnaes ?? '').split('-').filter((c) => /^\d{7}$/.test(c)))].slice(0, 60);
  const entrada = (simulacao?.entrada ?? {}) as { faturamento?: number };
  const planejado = (planejamento?.resultado ?? {}) as { receita?: number; regimes?: { id: string; nome: string }[]; melhor?: string | null };

  const inicial = original
    ? formularioDuplicado(original, hoje, perfil.id)
    : formularioNovo({
        tabela, textos, orgaos, meuId: perfil.id, hoje, cliente: cliente ?? { ...CLIENTE_VAZIO }, motivo, kit, cnaes,
        regime: regimeDoCenario(simulacao?.resultado.melhor_id) ?? regimeDoCenario(planejado.regimes?.find((r) => r.nome === planejado.melhor)?.id),
        faturamento_mensal: entrada.faturamento || (planejado.receita ? Math.round((planejado.receita / 12) * 100) / 100 : null),
        restrita: motivo === 'reajuste' && permissoes.admin,
        simulacao_id: simulacao?.id, diagnostico_id: diagnostico?.id, planejamento_id: planejamento?.id,
      });
  // Reajuste vindo da Carteira: o honorário simulado já entra distribuído, e o de hoje aparece só para o administrador.
  const alvo = Number(q.honorario);
  if (motivo === 'reajuste' && permissoes.admin && Number.isFinite(alvo) && alvo > 0) inicial.itens = fecharEm(inicial.itens, 'mensal', alvo) ?? inicial.itens;
  const { data: atual } = motivo === 'reajuste' && permissoes.admin && empresa
    ? await s.from('legalizacao_dados_administrativos').select('valor_honorario, competencia_label').eq('empresa_id', empresa).maybeSingle()
    : { data: null };
  const honorarioAtual = Number((atual as { valor_honorario: number | null } | null)?.valor_honorario ?? 0);
  const anexados: AnexosVinculo = original ? SEM_ANEXOS : {
    simulacao: simulacao ? { id: simulacao.id, titulo: `${simulacao.titulo} · ${dataCurta(simulacao.updated_at)}` } : null,
    diagnostico: diagnostico ? { id: diagnostico.id, titulo: `${diagnostico.cliente_nome} · ${dataCurta(diagnostico.data)}` } : null,
    planejamento: planejamento ? { id: planejamento.id, titulo: `${planejamento.titulo} · ${dataCurta(planejamento.updated_at)}` } : null,
  };

  return (
    <>
      <CabecalhoPagina titulo="Nova proposta" descricao={original ? `Cópia da proposta ${original.codigo}. Confira os valores: eles vieram da original, não da tabela de hoje.` : 'Escolha o cliente e o que será feito: a tabela de honorários monta o resto.'} />
      <div className="space-y-4 p-5 sm:p-7">
        {honorarioAtual > 0 && (
          <AvisoCaixa tom="info">
            Honorário de hoje: <b>{reais(honorarioAtual)}</b>{(atual as { competencia_label: string | null }).competencia_label ? ` (${(atual as { competencia_label: string | null }).competencia_label})` : ''}. Este valor não vai para a proposta e só administradores o veem.
          </AvisoCaixa>
        )}
        <NovaProposta inicial={inicial} tabela={tabela} textos={textos} orgaos={orgaos} pessoas={pessoas} permissoes={permissoes} anexados={anexados} meuId={perfil.id} cnaesMarcados={cnaesMarcados} />
      </div>
    </>
  );
}
