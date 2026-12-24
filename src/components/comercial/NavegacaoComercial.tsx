'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Calculator, ChartNoAxesCombined, ClipboardCheck, FileSignature, Hash, LayoutDashboard, Tags, Target, TrendingUp, WalletCards } from 'lucide-react';

import { cn } from '@/components/ui';

export interface AbaComercial {
  rotulo: string;
  href: string;
  icone: typeof Target;
  exato?: boolean;
  aviso?: number;
}

/**
 * Faixa de abas do Comercial. Aparece em todas as telas do módulo e também na
 * Prospecção (para quem tem o Comercial): o lead, a proposta e o simulador
 * ficam a um clique um do outro.
 */
export function NavegacaoComercial({ prospeccao, carteira, retornos }: { prospeccao: boolean; carteira: boolean; retornos: number }) {
  const pathname = usePathname();
  const faixa = useRef<HTMLDivElement>(null);

  // No celular as abas não cabem na faixa: a atual rola para dentro da tela.
  useEffect(() => {
    const f = faixa.current;
    const a = f?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!f || !a) return;
    const [caixa, aba] = [f.getBoundingClientRect(), a.getBoundingClientRect()];
    if (aba.left < caixa.left || aba.right > caixa.right) f.scrollLeft += aba.left - caixa.left - (caixa.width - aba.width) / 2;
  }, [pathname]);

  const abas: AbaComercial[] = [
    { rotulo: 'Painel', href: '/comercial', icone: LayoutDashboard, exato: true },
    ...(prospeccao ? [{ rotulo: 'Prospecção', href: '/prospeccao', icone: Target }] : []),
    { rotulo: 'Propostas', href: '/comercial/propostas', icone: FileSignature, aviso: retornos },
    { rotulo: 'Simulador', href: '/comercial/simulador', icone: Calculator },
    { rotulo: 'Planejamento', href: '/comercial/planejamento', icone: ChartNoAxesCombined },
    { rotulo: 'Diagnóstico', href: '/comercial/diagnosticos', icone: ClipboardCheck },
    { rotulo: 'CNAEs', href: '/comercial/cnaes', icone: Hash },
    ...(carteira ? [{ rotulo: 'Carteira', href: '/comercial/carteira', icone: WalletCards }] : []),
    { rotulo: 'Tabelas', href: '/comercial/tabelas', icone: Tags },
  ];

  return (
    <nav className="sem-impressao border-b border-borda bg-white" aria-label="Abas do Comercial">
      <div ref={faixa} className="flex min-w-0 items-center gap-3 overflow-x-auto px-3 sm:px-5">
        <span className="hidden shrink-0 items-center gap-2 py-2.5 pr-2 text-sm font-semibold text-texto 2xl:inline-flex">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-marca-700 text-white">
            <TrendingUp className="h-4 w-4" />
          </span>
          Comercial
        </span>
        <span className="hidden h-6 w-px shrink-0 bg-borda 2xl:block" aria-hidden />
        <ul className="flex items-stretch gap-1">
          {abas.map((a) => {
            const ativo = a.exato ? pathname === a.href : pathname === a.href || pathname.startsWith(`${a.href}/`);
            const Icone = a.icone;
            return (
              <li key={a.href} className="flex">
                <Link
                  href={a.href}
                  aria-current={ativo ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-3 text-sm font-medium transition-colors',
                    ativo ? 'text-marca-800' : 'text-texto-suave hover:text-texto',
                  )}
                >
                  <Icone className={cn('h-4 w-4', ativo ? 'text-marca-600' : 'text-texto-fraco')} />
                  {a.rotulo}
                  {!!a.aviso && (
                    <span className="rounded-full bg-erro px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white" title={`${a.aviso} proposta(s) com retorno para hoje ou atrasado`}>
                      {a.aviso > 99 ? '99+' : a.aviso}
                    </span>
                  )}
                  <span className={cn('absolute inset-x-2 bottom-0 h-0.5 rounded-full transition-colors', ativo ? 'bg-marca-600' : 'bg-transparent')} aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
