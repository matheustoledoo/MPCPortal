import { redirect } from 'next/navigation';

import { CarteiraApp } from '@/app/(portal)/comercial/carteira/CarteiraApp';
import type { LimitesRegime } from '@/lib/comercial/carteira';
import { hojeIso } from '@/lib/comercial/comum';
import { carregarTabela, carregarTabelasLegais } from '@/lib/comercial/dados';
import { acessoComercial } from '@/lib/comercial/servidor';
import { tabelasDoAno } from '@/lib/comercial/simulador';
import type { ClienteCarteira } from '@/types/comercial';

export const metadata = { title: 'Carteira de clientes' };

/** Honorários são restritos: a rota é só do administrador e a função do banco confere de novo. */
export default async function PaginaCarteira() {
  const { permissoes, supabase: s } = await acessoComercial();
  if (!permissoes.admin) redirect('/sem-acesso');
  const hoje = hojeIso();
  const [{ data, error }, tabela, legais] = await Promise.all([s.rpc('comercial_carteira'), carregarTabela(s), carregarTabelasLegais(s)]);
  const t = tabelasDoAno(legais, Number(hoje.slice(0, 4))).tabelas;
  const limites: LimitesRegime = { simples: t?.simples.limite ?? 0, sublimite: t?.simples.sublimite ?? 0, mei: t?.mei.limite_anual ?? 0 };
  const clientes = ((data ?? []) as ClienteCarteira[]).map((c) => ({ ...c, honorario: c.honorario === null ? null : Number(c.honorario), faturamento: c.faturamento === null ? null : Number(c.faturamento) }));
  return <CarteiraApp clientes={clientes} erro={Boolean(error)} tabela={tabela} limites={limites} hoje={hoje} />;
}
