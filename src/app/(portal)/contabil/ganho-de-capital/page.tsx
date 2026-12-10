import { CalculadoraGanhoCapital } from '@/app/(portal)/ferramentas/ganho-de-capital/CalculadoraGanhoCapital';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { hojeIso } from '@/lib/atribuicoes';
import { tabelasVigentes } from '@/lib/ferramentas/definicoes';
import { criarClienteServidor } from '@/lib/supabase/server';
import type { TabelaFerramenta } from '@/types/banco';

export const metadata = { title: 'Ganho de capital — Contábil' };

/**
 * A mesma calculadora das Ferramentas, dentro do módulo Contábil (a tela
 * das Ferramentas continua onde estava). A tabela legal vem de
 * `contabil_tabelas()`, que libera a leitura para quem tem o Contábil.
 */
export default async function PaginaGanhoCapitalContabil() {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.rpc('contabil_tabelas');
  const tabela = tabelasVigentes(((data ?? []) as TabelaFerramenta[]).filter((t) => t.chave === 'ganho_capital'), hojeIso()).ganho_capital ?? null;

  return (
    <>
      <CabecalhoPagina
        titulo="Ganho de capital — imobilizado"
        descricao="IRPJ e CSLL na venda de bens do ativo imobilizado, no Simples, Presumido ou Real, à vista ou a prazo. Busque a empresa na matriz do Contábil."
      />
      <div className="p-5 sm:p-7">
        <CalculadoraGanhoCapital tabela={tabela} buscaContabil />
      </div>
    </>
  );
}
