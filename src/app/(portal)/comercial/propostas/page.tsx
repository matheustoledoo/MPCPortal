import { ListaPropostas } from '@/app/(portal)/comercial/propostas/ListaPropostas';
import { carregarPessoas, carregarPropostas } from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';

export const metadata = { title: 'Propostas' };

/** `?filtro=retorno|vencendo|implantar|abertas…` abre a lista já filtrada (links do painel e da agenda). */
export default async function PaginaPropostas({ searchParams }: { searchParams: Promise<{ filtro?: string; responsavel?: string }> }) {
  const { perfil, permissoes, supabase } = await acessoComercial();
  const { filtro, responsavel } = await searchParams;
  const [{ linhas, erro }, pessoas] = await Promise.all([carregarPropostas(supabase), carregarPessoas(supabase)]);
  return <ListaPropostas iniciais={linhas} erroInicial={erro} pessoas={pessoas} permissoes={permissoes} meuId={perfil.id} filtroInicial={filtro ?? ''} responsavelInicial={responsavel ?? ''} />;
}
