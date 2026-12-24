import { NavegacaoComercial } from '@/components/comercial/NavegacaoComercial';
import { contarRetornos } from '@/lib/comercial/dados';
import { PERMISSOES, ehAdmin, pode } from '@/lib/permissoes';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';

/**
 * A Prospecção continua a mesma. Quem também tem o Comercial vê aqui as abas
 * do módulo, para ir do lead à proposta sem voltar ao menu.
 */
export default async function LayoutProspeccao({ children }: { children: React.ReactNode }) {
  const perfil = await obterPerfilAtual();
  if (!perfil || !pode(perfil, PERMISSOES.telaProspeccao) || !pode(perfil, PERMISSOES.telaComercial)) return children;
  const retornos = await contarRetornos(await criarClienteServidor());
  return (
    <>
      <NavegacaoComercial prospeccao carteira={ehAdmin(perfil)} retornos={retornos} />
      {children}
    </>
  );
}
