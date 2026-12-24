import { TabelasApp, type AbaTabelas } from '@/app/(portal)/comercial/tabelas/TabelasApp';
import { hojeIso } from '@/lib/comercial/comum';
import { arrumarProposta, carregarModelos, carregarTabela, carregarTextos } from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';

export const metadata = { title: 'Tabelas do Comercial' };

const ABAS: AbaTabelas[] = ['honorarios', 'kits', 'textos', 'questionarios'];

/** `?aba=` escolhe a aba e `?texto=<chave>` já abre o texto. */
export default async function PaginaTabelas({ searchParams }: { searchParams: Promise<{ aba?: string; texto?: string }> }) {
  const { perfil, permissoes, supabase: s } = await acessoComercial();
  const q = await searchParams;
  const [tabela, textos, modelos, pacotes, ultima] = await Promise.all([
    carregarTabela(s),
    carregarTextos(s),
    carregarModelos(s, false),
    s.from('comercial_cnae_pacotes').select('id, titulo').eq('ativo', true).order('titulo').limit(500),
    s.from('comercial_propostas').select('*').is('excluida_em', null).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  return (
    <TabelasApp
      abaInicial={ABAS.find((a) => a === q.aba) ?? 'honorarios'} texto={q.texto ?? null} tabela={tabela} textos={textos} modelos={modelos} pacotes={(pacotes.data ?? []) as { id: string; titulo: string }[]}
      exemplo={ultima.data ? arrumarProposta(ultima.data) : null} permissoes={permissoes} meuNome={perfil.nome} ano={Number(hojeIso().slice(0, 4))}
    />
  );
}
