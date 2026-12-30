import { NavegacaoComercial } from '@/components/comercial/NavegacaoComercial';
import { acessoComercial } from '@/lib/comercial/servidor';
import { contarRetornos } from '@/lib/comercial/dados';

/**
 * Casca do módulo Comercial: as abas ficam em todas as telas dele. Cada
 * página confere de novo a permissão (e o banco, as regras).
 */
export default async function LayoutComercial({ children }: { children: React.ReactNode }) {
  const { permissoes, supabase } = await acessoComercial();
  const retornos = await contarRetornos(supabase);
  return (
    <div className="bordas-coloridas contents">
      <NavegacaoComercial prospeccao={permissoes.prospeccao} carteira={permissoes.admin} retornos={retornos} />
      {children}
    </div>
  );
}
