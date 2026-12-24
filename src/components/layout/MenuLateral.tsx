'use client';

import { useEffect, useRef, useState } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Bell,
  BookOpen,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  FileSignature,
  FileSpreadsheet,
  Handshake,
  KanbanSquare,
  Home,
  LayoutDashboard,
  Link2,
  ListChecks,
  LogOut,
  MessageCircle,
  MessagesSquare,
  PieChart,
  Receipt,
  ScrollText,
  Settings,
  Sheet,
  ShieldCheck,
  Target,
  TrendingUp,
  Wrench,
  UserCircle,
  Users,
  X,
  Scale,
} from 'lucide-react';

import { MarcaMPC } from '@/components/MarcaMPC';
import { Selo, cn } from '@/components/ui';
import { criarClienteNavegador } from '@/lib/supabase/client';
import { PERMISSOES, pode, rotuloArea, rotuloRole } from '@/lib/permissoes';
import { encerrarAtividade } from '@/lib/rastreamento';
import { FotoPessoa } from '@/components/perfil/FotoPessoa';
import type { PerfilComPermissoes } from '@/types/banco';

interface ItemMenu {
  rotulo: string;
  href: string;
  icone: typeof Home;
  /** Permissão exigida — a mesma chave que o admin marca no checkbox. */
  /** Vazio = livre para quem tem sessão (ex.: notificações). */
  permissao: string;
  grupo: 'principal' | 'legalizacao' | 'contabil' | 'rotina' | 'comercial' | 'apoio' | 'administracao' | 'areas' | 'conta';
  selo?: string;
  /** Só a rota exata acende o item (ex.: /contabil, que tem subpáginas próprias no menu). */
  exato?: boolean;
}

/**
 * O menu é derivado das permissões, não de `role`/`area`. Conceder uma
 * permissão faz o item aparecer; revogar faz sumir — sem tocar em código.
 */
const ITENS: ItemMenu[] = [
  { rotulo: 'Início', href: '/inicio', icone: Home, grupo: 'principal', permissao: PERMISSOES.telaInicio },
  { rotulo: 'Notificações', href: '/notificacoes', icone: Bell, grupo: 'principal', permissao: '' },
  { rotulo: 'Dashboard', href: '/dashboard', icone: LayoutDashboard, grupo: 'principal', permissao: PERMISSOES.telaDashboard },
  { rotulo: 'Mensagens', href: '/chat', icone: MessageCircle, grupo: 'principal', permissao: PERMISSOES.telaChat },
  { rotulo: 'Fórum da Meta', href: '/forum', icone: MessagesSquare, grupo: 'principal', permissao: PERMISSOES.telaForum },

  { rotulo: 'Planilha Legalização', href: '/legalizacao', icone: FileSpreadsheet, grupo: 'legalizacao', permissao: PERMISSOES.telaLegalizacao },
  { rotulo: 'Controle Legalização', href: '/controle-legalizacao', icone: ClipboardList, grupo: 'legalizacao', permissao: PERMISSOES.telaProcessos },
  { rotulo: 'Planilha ADM', href: '/administrativo', icone: Receipt, grupo: 'legalizacao', permissao: PERMISSOES.telaAdministrativo, selo: 'Restrito' },
  { rotulo: 'Consultas por cidade', href: '/referencias', icone: Link2, grupo: 'legalizacao', permissao: PERMISSOES.telaReferencias },

  { rotulo: 'Painel do Contábil', href: '/contabil/painel', icone: PieChart, grupo: 'contabil', permissao: PERMISSOES.telaContabil },
  { rotulo: 'Planilha Contábil', href: '/contabil', icone: Sheet, grupo: 'contabil', permissao: PERMISSOES.telaContabil, exato: true },
  { rotulo: 'Fechamento mensal', href: '/contabil/fechamento', icone: ListChecks, grupo: 'contabil', permissao: PERMISSOES.telaContabil },
  { rotulo: 'Obrigações e prazos', href: '/contabil/obrigacoes', icone: CalendarClock, grupo: 'contabil', permissao: PERMISSOES.telaContabil },
  { rotulo: 'Ganho de capital', href: '/contabil/ganho-de-capital', icone: Calculator, grupo: 'contabil', permissao: PERMISSOES.telaContabil },
  { rotulo: 'Acessos do Contábil', href: '/contabil/acessos', icone: ShieldCheck, grupo: 'contabil', permissao: PERMISSOES.adminContabil, selo: 'Admin' },

  { rotulo: 'Calendário', href: '/calendario', icone: CalendarDays, grupo: 'rotina', permissao: PERMISSOES.telaCalendario },
  { rotulo: 'Tarefas e lembretes', href: '/tarefas', icone: KanbanSquare, grupo: 'rotina', permissao: PERMISSOES.telaTarefas },
  { rotulo: 'Integração de Clientes', href: '/integracao-clientes', icone: Handshake, grupo: 'rotina', permissao: PERMISSOES.telaIntegracao },
  { rotulo: 'Atribuições', href: '/atribuicoes', icone: CalendarCheck, grupo: 'rotina', permissao: PERMISSOES.telaAtribuicoes },

  { rotulo: 'Painel comercial', href: '/comercial', icone: TrendingUp, grupo: 'comercial', permissao: PERMISSOES.telaComercial, exato: true },
  { rotulo: 'Prospecção', href: '/prospeccao', icone: Target, grupo: 'comercial', permissao: PERMISSOES.telaProspeccao },
  { rotulo: 'Propostas', href: '/comercial/propostas', icone: FileSignature, grupo: 'comercial', permissao: PERMISSOES.telaComercial },
  { rotulo: 'Simulador tributário', href: '/comercial/simulador', icone: Calculator, grupo: 'comercial', permissao: PERMISSOES.telaComercial },
  { rotulo: 'Planejamento Lucro Real', href: '/comercial/planejamento', icone: ChartNoAxesCombined, grupo: 'comercial', permissao: PERMISSOES.telaComercial },
  { rotulo: 'Diagnóstico de maturidade', href: '/comercial/diagnosticos', icone: ClipboardCheck, grupo: 'comercial', permissao: PERMISSOES.telaComercial },

  { rotulo: 'Aprendizagem e procedimentos', href: '/conhecimento', icone: BookOpen, grupo: 'apoio', permissao: PERMISSOES.telaConhecimento },
  { rotulo: 'Ferramentas', href: '/ferramentas', icone: Wrench, grupo: 'apoio', permissao: PERMISSOES.telaFerramentas },
  { rotulo: 'Legislação e ajuda', href: '/legislacao', icone: Scale, grupo: 'apoio', permissao: PERMISSOES.telaLegislacao },

  { rotulo: 'Usuários', href: '/usuarios', icone: Users, grupo: 'administracao', permissao: PERMISSOES.gerenciarUsuarios },
  { rotulo: 'Auditoria', href: '/auditoria', icone: ScrollText, grupo: 'administracao', permissao: PERMISSOES.telaAuditoria },
  { rotulo: 'Configurações', href: '/configuracoes', icone: Settings, grupo: 'administracao', permissao: PERMISSOES.telaConfiguracoes },
  { rotulo: 'Monitoramento', href: '/monitoramento', icone: Activity, grupo: 'administracao', permissao: PERMISSOES.monitoramento, selo: 'Admin' },

  { rotulo: 'Fiscal', href: '/fiscal', icone: Calculator, grupo: 'areas', permissao: PERMISSOES.telaFiscal },
  { rotulo: 'Departamento Pessoal', href: '/departamento-pessoal', icone: Users, grupo: 'areas', permissao: PERMISSOES.telaDp },
];

/** Itens do menu que a pessoa pode abrir — usado também pela busca global. */
export function itensDoMenu(perfil: PerfilComPermissoes): { rotulo: string; href: string }[] {
  return ITENS.filter((item) => !item.permissao || pode(perfil, item.permissao)).map(({ rotulo, href }) => ({ rotulo, href }));
}

const TITULOS_GRUPO: Record<ItemMenu['grupo'], string | null> = {
  principal: null,
  legalizacao: 'Legalização',
  contabil: 'Contábil',
  rotina: 'Rotina',
  comercial: 'Comercial',
  apoio: 'Apoio',
  administracao: 'Administração',
  areas: 'Outras áreas',
  conta: 'Conta',
};

/** A barra superior abre o menu no celular por este evento. */
export const EVENTO_ABRIR_MENU = 'portalmpc:abrir-menu';

export function MenuLateral({
  perfil,
  avisos = {},
}: {
  perfil: PerfilComPermissoes;
  /** Contagem por rota, ex.: `{ '/controle-legalizacao': 3 }` para processos atrasados. */
  avisos?: Record<string, number>;
}) {
  const [abertoMobile, setAbertoMobile] = useState(false);
  const [recolhido, setRecolhido] = useState(false);
  const pathname = usePathname();
  const lista = useRef<HTMLElement>(null);

  // Quem chega por atalho ou pela busca vê no menu onde está. Se o item já aparece, nada se move.
  useEffect(() => {
    const menu = lista.current;
    const atual = menu?.querySelector('[aria-current="page"]');
    if (!menu || !atual) return;
    const m = menu.getBoundingClientRect();
    const a = atual.getBoundingClientRect();
    if (a.top < m.top || a.bottom > m.bottom) menu.scrollTop += a.top - m.top - menu.clientHeight / 3;
  }, [pathname, abertoMobile]);

  // Lembra se a pessoa prefere o menu recolhido.
  useEffect(() => {
    try {
      setRecolhido(localStorage.getItem('portalmpc:menu-recolhido') === '1');
    } catch {
      /* navegador sem armazenamento: segue aberto */
    }
    const abrir = () => setAbertoMobile(true);
    window.addEventListener(EVENTO_ABRIR_MENU, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_MENU, abrir);
  }, []);

  function alternarRecolhido() {
    setRecolhido((v) => {
      try {
        localStorage.setItem('portalmpc:menu-recolhido', v ? '0' : '1');
      } catch {
        /* sem armazenamento */
      }
      return !v;
    });
  }

  return (
    <>
      {abertoMobile && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setAbertoMobile(false)}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          'sem-impressao fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-borda bg-superficie-elevada transition-transform duration-200',
          'lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
          abertoMobile ? 'translate-x-0' : '-translate-x-full',
          recolhido && 'lg:w-[74px]',
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-borda px-4">
          {recolhido ? (
            <div className="mx-auto hidden lg:block">
              <MarcaMPC tamanho="sm" somenteSimbolo />
            </div>
          ) : (
            <MarcaMPC tamanho="sm" />
          )}

          <button
            onClick={() => setAbertoMobile(false)}
            className="rounded-lg p-1.5 text-texto-fraco hover:bg-superficie lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>

          <button
            onClick={alternarRecolhido}
            className={cn(
              'hidden rounded-lg p-1.5 text-texto-fraco transition-colors hover:bg-superficie hover:text-texto lg:block',
              recolhido && 'absolute right-1.5',
            )}
            aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
          >
            <ChevronLeft className={cn('h-4 w-4 transition-transform', recolhido && 'rotate-180')} />
          </button>
        </div>

        <nav ref={lista} className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Menu principal">
          {(['principal', 'legalizacao', 'contabil', 'rotina', 'comercial', 'apoio', 'administracao', 'areas'] as const).map((grupo) => {
            const itens = ITENS.filter(
              (item) => item.grupo === grupo && (!item.permissao || pode(perfil, item.permissao)),
            );
            if (itens.length === 0) return null;

            return (
              <div key={grupo}>
                {TITULOS_GRUPO[grupo] && !recolhido && (
                  <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-texto-fraco">
                    {TITULOS_GRUPO[grupo]}
                  </p>
                )}
                <ul className="space-y-0.5">
                  {itens.map((item) => (
                    <li key={item.href}>
                      <ItemNavegacao
                        item={item}
                        recolhido={recolhido}
                        aviso={avisos[item.href] ?? 0}
                        aoNavegar={() => setAbertoMobile(false)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          <div>
            {!recolhido && (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-texto-fraco">
                Conta
              </p>
            )}
            <ul className="space-y-0.5">
              <li>
                <ItemNavegacao
                  item={{
                    rotulo: 'Meu perfil',
                    href: '/perfil',
                    icone: UserCircle,
                    grupo: 'conta',
                    permissao: '',
                  }}
                  recolhido={recolhido}
                  aoNavegar={() => setAbertoMobile(false)}
                />
              </li>
            </ul>
          </div>
        </nav>

        <RodapeMenu perfil={perfil} recolhido={recolhido} />
      </aside>
    </>
  );
}

function ItemNavegacao({
  item,
  recolhido,
  aviso = 0,
  aoNavegar,
}: {
  item: ItemMenu;
  recolhido: boolean;
  /** Pendência que merece atenção: processos atrasados, notificações não lidas. */
  aviso?: number;
  aoNavegar: () => void;
}) {
  const pathname = usePathname();
  const ativo = item.exato ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
  const Icone = item.icone;

  return (
    <Link
      href={item.href}
      onClick={aoNavegar}
      title={recolhido ? `${item.rotulo}${aviso > 0 ? ` — ${aviso} pendente(s)` : ''}` : undefined}
      aria-current={ativo ? 'page' : undefined}
      className={cn(
        'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        ativo ? 'bg-marca-50 text-marca-800' : 'text-texto-suave hover:bg-superficie hover:text-texto',
        recolhido && 'lg:justify-center lg:px-2',
      )}
    >
      <span className="relative shrink-0">
        <Icone className={cn('h-4.5 w-4.5', ativo ? 'text-marca-600' : 'text-texto-fraco')} />
        {/* Recolhido não há espaço para o número: um ponto avisa que há algo. */}
        {aviso > 0 && recolhido && (
          <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-erro" aria-hidden />
        )}
      </span>
      {!recolhido && (
        <>
          <span className="flex-1 truncate">{item.rotulo}</span>
          {aviso > 0 && (
            <span
              className="shrink-0 rounded-full bg-erro px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white"
              title={`${aviso} pendente(s)`}
            >
              {aviso > 99 ? '99+' : aviso}
            </span>
          )}
          {item.selo && (
            <Selo tom="alerta" className="shrink-0 text-[10px]">
              {item.selo}
            </Selo>
          )}
        </>
      )}
    </Link>
  );
}

function RodapeMenu({ perfil, recolhido }: { perfil: PerfilComPermissoes; recolhido: boolean }) {
  const [saindo, setSaindo] = useState(false);

  async function sair() {
    setSaindo(true);
    const supabase = criarClienteNavegador();
    // Registra a saída antes de perder a sessão (nunca bloqueia o logout).
    await encerrarAtividade(supabase);
    await supabase.auth.signOut();
    // Load completo garante que o servidor deixe de ver a sessão encerrada.
    window.location.assign('/login');
  }

  return (
    <div className="shrink-0 border-t border-borda p-3">
      {!recolhido && (
        <Link href="/perfil" className="mb-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-superficie" title="Meu perfil">
          <FotoPessoa pessoa={perfil} semFoto="marca" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-texto">{perfil.nome}</p>
            <p className="flex items-center gap-1 truncate text-xs text-texto-fraco">
              {perfil.role === 'admin' && <ShieldCheck className="h-3 w-3 text-marca-600" />}
              {rotuloRole(perfil.role)} · {rotuloArea(perfil.area)}
            </p>
          </div>
        </Link>
      )}

      <button
        onClick={sair}
        disabled={saindo}
        title={recolhido ? 'Sair' : undefined}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-texto-suave transition-colors hover:bg-erro-suave hover:text-erro disabled:opacity-60',
          recolhido && 'lg:justify-center lg:px-2',
        )}
      >
        <LogOut className="h-4.5 w-4.5 shrink-0" />
        {!recolhido && <span>{saindo ? 'Saindo…' : 'Sair'}</span>}
      </button>
    </div>
  );
}
