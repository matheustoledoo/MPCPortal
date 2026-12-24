import { PainelComercialApp, type PassoInicial } from '@/app/(portal)/comercial/PainelComercialApp';
import { hojeIso } from '@/lib/comercial/comum';
import { carregarPessoas } from '@/lib/comercial/dados';
import { PERIODOS, intervaloDoPainel, type PeriodoPainel } from '@/lib/comercial/painel';
import { acessoComercial } from '@/lib/comercial/servidor';
import type { IndicadoresComercial } from '@/types/comercial';

export const metadata = { title: 'Comercial' };

/** Painel do Comercial. `?periodo=mes|trimestre|ano|12m` (padrão: este mês). */
export default async function PaginaComercial({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { perfil, permissoes, supabase: s } = await acessoComercial();
  const q = await searchParams;
  const periodo: PeriodoPainel = PERIODOS.find((p) => p.valor === q.periodo)?.valor ?? 'mes';
  const hoje = hojeIso();
  const { inicio, fim } = intervaloDoPainel(periodo, hoje);
  const [{ data, error }, pessoas, textos, precos] = await Promise.all([
    s.rpc('comercial_indicadores', { p_inicio: inicio, p_fim: fim }),
    carregarPessoas(s),
    permissoes.tabelas ? s.from('comercial_textos').select('chave, sugestao, corpo').eq('ativo', true) : null,
    permissoes.tabelas ? s.from('comercial_precos').select('updated_at, servico_id').eq('ativo', true).limit(1) : null,
  ]);
  const i = data as IndicadoresComercial | null;

  // Primeiros passos: sai do que está mesmo no banco e some quando tudo foi feito.
  const linhas = (textos?.data ?? []) as { chave: string; sugestao: boolean; corpo: string }[];
  const vazio = (chave: string) => !linhas.find((t) => t.chave === chave)?.corpo.trim();
  const revisar = linhas.filter((t) => t.sugestao && t.corpo.trim()).length;
  const passos: PassoInicial[] = !i ? [] : [
    ...(permissoes.tabelas ? [
      { rotulo: 'Cadastrar a tabela de honorários', detalhe: 'O valor de cada serviço, por regime.', feito: (precos?.data ?? []).length > 0, href: '/comercial/tabelas' },
      { rotulo: 'Escrever o rodapé dos documentos', detalhe: 'Endereço, telefone e CRC que saem na proposta impressa.', feito: !vazio('proposta_rodape'), href: '/comercial/tabelas?aba=textos&texto=proposta_rodape' },
      { rotulo: 'Colar o modelo de contrato', detalhe: 'O portal preenche com os dados de cada proposta.', feito: !vazio('contrato_modelo'), href: '/comercial/tabelas?aba=textos&texto=contrato_modelo' },
      { rotulo: 'Revisar os textos sugeridos', detalhe: revisar ? `${revisar} ${revisar === 1 ? 'texto espera' : 'textos esperam'} a aprovação do escritório.` : 'Todos aprovados.', feito: revisar === 0, href: '/comercial/tabelas?aba=textos' },
    ] : []),
    ...(permissoes.editar ? [{ rotulo: 'Criar a primeira proposta', detalhe: 'Escolha o cliente e a tabela monta os valores.', feito: i.total > 0, href: '/comercial/propostas/nova' }] : []),
    ...(permissoes.admin ? [{ rotulo: 'Definir a meta do mês', detalhe: 'Aparece no gráfico de honorários novos.', feito: i.por_mes.some((m) => m.meta), href: '#meta' }] : []),
  ];

  return <PainelComercialApp dados={i} erro={Boolean(error)} periodo={periodo} pessoas={pessoas} permissoes={permissoes} hoje={hoje} primeiroNome={perfil.nome.split(' ')[0]} passos={passos} />;
}
