import { redirect } from 'next/navigation';

import { PERMISSOES, ehAdmin, pode } from '@/lib/permissoes';
import { criarClienteServidor, obterPerfilAtual } from '@/lib/supabase/server';
import type { PermissoesComercial } from '@/types/comercial';

/** O que a pessoa pode fazer no Comercial e nos módulos ligados a ele. O banco confere o mesmo. */
export async function acessoComercial() {
  const perfil = await obterPerfilAtual();
  if (!perfil) redirect('/login');
  if (!pode(perfil, PERMISSOES.telaComercial)) redirect('/sem-acesso');
  const permissoes: PermissoesComercial = {
    editar: pode(perfil, PERMISSOES.editarComercial),
    excluir: pode(perfil, PERMISSOES.excluirComercial),
    tabelas: pode(perfil, PERMISSOES.tabelasComercial),
    admin: ehAdmin(perfil),
    prospeccao: pode(perfil, PERMISSOES.telaProspeccao),
    editarProspeccao: pode(perfil, PERMISSOES.telaProspeccao) && pode(perfil, PERMISSOES.editarProspeccao),
    legalizacao: pode(perfil, PERMISSOES.telaLegalizacao),
    criarEmpresas: pode(perfil, PERMISSOES.criarEmpresas),
    processos: pode(perfil, PERMISSOES.telaProcessos),
    criarProcessos: pode(perfil, PERMISSOES.criarProcessos),
    integracao: pode(perfil, PERMISSOES.telaIntegracao),
    tarefas: pode(perfil, PERMISSOES.telaTarefas),
    contabil: pode(perfil, PERMISSOES.telaContabil),
    ferramentas: pode(perfil, PERMISSOES.telaFerramentas),
    opcoes: pode(perfil, PERMISSOES.gerenciarOpcoes),
  };
  return { perfil, permissoes, supabase: await criarClienteServidor() };
}
