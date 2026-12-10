'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Building2,
  CalendarClock,
  Calculator,
  FileSpreadsheet,
  KanbanSquare,
  LayoutDashboard,
  ShieldCheck,
} from 'lucide-react';

import { cn } from '@/components/ui';

export interface AbaModulo {
  rotulo: string;
  href: string;
  icone: typeof Building2;
  /** Só a rota exata acende a aba (a planilha mora em /contabil). */
  exato?: boolean;
  aviso?: number;
}

/** As abas do módulo Contábil — as mesmas páginas do grupo "Contábil" do menu lateral. */
export function abasDoModulo({ admin, ganhoCapital }: { admin: boolean; ganhoCapital: boolean }): AbaModulo[] {
  return [
    { rotulo: 'Painel', href: '/contabil/painel', icone: LayoutDashboard },
    { rotulo: 'Planilha', href: '/contabil', icone: FileSpreadsheet, exato: true },
    { rotulo: 'Fechamento mensal', href: '/contabil/fechamento', icone: KanbanSquare },
    { rotulo: 'Obrigações e prazos', href: '/contabil/obrigacoes', icone: CalendarClock },
    { rotulo: 'Empresas', href: '/contabil/empresas', icone: Building2 },
    ...(ganhoCapital ? [{ rotulo: 'Ganho de capital', href: '/contabil/ganho-de-capital', icone: Calculator }] : []),
    ...(admin ? [{ rotulo: 'Acessos', href: '/contabil/acessos', icone: ShieldCheck }] : []),
  ];
}

/**
 * Faixa de abas do módulo, no topo de todas as telas do Contábil. Mantém a
 * pessoa "dentro" do módulo como acontece na Legalização pelo menu lateral.
 */
export function NavegacaoContabil({ admin, ganhoCapital, pendencias }: { admin: boolean; ganhoCapital: boolean; pendencias: number }) {
  const pathname = usePathname();
  const abas = abasDoModulo({ admin, ganhoCapital }).map((a) => (a.href === '/contabil' ? { ...a, aviso: pendencias } : a));

  return (
    <nav className="sem-impressao border-b border-borda bg-white" aria-label="Abas do Contábil">
      <div className="flex items-center gap-3 overflow-x-auto px-3 sm:px-5">
        <span className="hidden shrink-0 items-center gap-2 py-2.5 pr-2 text-sm font-semibold text-texto md:inline-flex">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-marca-700 text-white">
            <Building2 className="h-4 w-4" />
          </span>
          Contábil
        </span>
        <span className="hidden h-6 w-px shrink-0 bg-borda md:block" aria-hidden />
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
                    <span className="rounded-full bg-alerta px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white" title={`${a.aviso} empresa(s) da Legalização sem cadastro no Contábil`}>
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
