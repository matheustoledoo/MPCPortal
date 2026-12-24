import { CnaesApp } from '@/app/(portal)/comercial/cnaes/CnaesApp';
import { carregarPacotes } from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';

export const metadata = { title: 'CNAEs' };

/** `?pacote=<id>` abre o pacote; `?q=` já chega pesquisando. */
export default async function PaginaCnaes({ searchParams }: { searchParams: Promise<{ pacote?: string; q?: string }> }) {
  const { permissoes, supabase: s } = await acessoComercial();
  const q = await searchParams;
  const [pacotes, kits] = await Promise.all([
    carregarPacotes(s, !permissoes.tabelas),
    s.from('comercial_kits').select('nome, cnae_pacote_id').eq('ativo', true).not('cnae_pacote_id', 'is', null),
  ]);
  return <CnaesApp iniciais={pacotes} kits={(kits.data ?? []) as { nome: string; cnae_pacote_id: string }[]} permissoes={permissoes} abrir={q.pacote ?? null} buscaInicial={(q.q ?? '').slice(0, 80)} />;
}
