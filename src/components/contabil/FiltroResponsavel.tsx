'use client';

import { UserRound } from 'lucide-react';

import { cn } from '@/components/ui';
import { normalizar, type LinhaContabil } from '@/lib/contabil';

/** Responsáveis presentes nas linhas, do maior para o menor. */
export function responsaveisDe(linhas: LinhaContabil[]): { nome: string; total: number }[] {
  const mapa = new Map<string, number>();
  for (const l of linhas) {
    const n = String(l.responsavel ?? '').trim().toUpperCase();
    if (n && n !== 'N/A') mapa.set(n, (mapa.get(n) ?? 0) + 1);
  }
  return [...mapa.entries()].map(([nome, total]) => ({ nome, total })).sort((a, b) => b.total - a.total);
}

/** O responsável da planilha que corresponde a quem está logado (o nome da planilha é o início do nome da pessoa). */
export function meuResponsavel(nomePerfil: string, nomes: string[]): string | null {
  const eu = normalizar(nomePerfil).trim();
  if (!eu) return null;
  return nomes.filter((n) => eu.startsWith(normalizar(n))).sort((a, b) => b.length - a.length)[0] ?? null;
}

/** Pílulas "Todas · Minha carteira · SABRINA · LUZIA…" — filtram o painel inteiro. */
export function FiltroResponsavel({
  linhas,
  valor,
  aoMudar,
  nomePerfil,
}: {
  linhas: LinhaContabil[];
  valor: string | null;
  aoMudar: (v: string | null) => void;
  nomePerfil: string;
}) {
  const lista = responsaveisDe(linhas);
  const meu = meuResponsavel(nomePerfil, lista.map((l) => l.nome));
  if (lista.length < 2) return null;

  const pilula = (ativo: boolean) =>
    cn(
      'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition',
      ativo ? 'border-marca-600 bg-marca-700 text-white shadow-sm' : 'border-borda bg-white text-texto-suave hover:border-borda-forte hover:text-texto',
    );

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
      <button type="button" className={pilula(valor === null)} onClick={() => aoMudar(null)}>
        Todo o setor
      </button>
      {meu && (
        <button type="button" className={pilula(valor === meu)} onClick={() => aoMudar(meu)}>
          <UserRound className="h-3.5 w-3.5" /> Minha carteira
        </button>
      )}
      {lista
        .filter((l) => l.nome !== meu)
        .map((l) => (
          <button key={l.nome} type="button" className={pilula(valor === l.nome)} onClick={() => aoMudar(l.nome)}>
            {l.nome}
            <span className={cn('tabular-nums', valor === l.nome ? 'text-white/75' : 'text-texto-fraco')}>{l.total}</span>
          </button>
        ))}
    </div>
  );
}
