'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CalendarDays, ChevronLeft, ChevronRight, Lock, LockOpen, RotateCcw } from 'lucide-react';

import { Botao, ModalConfirmacao, Popover, cn, useAvisos } from '@/components/ui';
import { MESES_EXTENSO_CAP, anoDe, lerMes, numMes, rotuloMes, somarMes } from '@/lib/contabil-mes';
import { criarClienteNavegador } from '@/lib/supabase/client';

/* -------------------------------------------------------------------------- */
/* Confirmação de ações (todas as telas do Contábil)                            */
/* -------------------------------------------------------------------------- */

export interface PedidoConfirmacao {
  titulo: string;
  mensagem: ReactNode;
  rotuloConfirmar?: string;
  perigoso?: boolean;
}

type Confirmar = (p: PedidoConfirmacao) => Promise<boolean>;

/* -------------------------------------------------------------------------- */
/* Mês do Contábil                                                              */
/* -------------------------------------------------------------------------- */

interface InfoMes {
  competencia: string;
  travada: boolean;
  travada_por: string | null;
  travada_em: string | null;
  valores: number;
}

interface ContextoContabil {
  /** Mês escolhido (AAAA-MM): vem de ?mes= e, sem ele, do mês em trabalho. */
  mes: string;
  /** Mês em trabalho (o último com fechamento lançado). */
  emTrabalho: string;
  admin: boolean;
  mudarMes: (m: string) => void;
  confirmar: Confirmar;
  /** Meses do ano escolhido (travas e quantos valores lançados). */
  meses: InfoMes[];
  recarregarMeses: () => void;
  travado: boolean;
}

const Contexto = createContext<ContextoContabil | null>(null);

export function ProvedorContabil({ emTrabalho, admin, children }: { emTrabalho: string; admin: boolean; children: ReactNode }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const mes = lerMes(params.get('mes')) ?? emTrabalho;

  const mudarMes = useCallback(
    (m: string) => {
      const novo = new URLSearchParams(params.toString());
      if (m === emTrabalho) novo.delete('mes');
      else novo.set('mes', m);
      const q = novo.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [params, router, pathname, emTrabalho],
  );

  const [meses, setMeses] = useState<InfoMes[]>([]);
  const ano = anoDe(mes);
  const recarregarMeses = useCallback(() => {
    void criarClienteNavegador()
      .rpc('contabil_meses', { p_ano: ano })
      .then(({ data }) => setMeses((data as InfoMes[] | null) ?? []));
  }, [ano]);
  useEffect(() => recarregarMeses(), [recarregarMeses]);

  const [pedido, setPedido] = useState<(PedidoConfirmacao & { resolver: (ok: boolean) => void }) | null>(null);
  const confirmar = useCallback<Confirmar>((p) => new Promise((resolver) => setPedido({ ...p, resolver })), []);
  const responder = (ok: boolean) => {
    pedido?.resolver(ok);
    setPedido(null);
  };

  const travado = meses.find((m) => m.competencia === mes)?.travada ?? false;
  const valor = useMemo(
    () => ({ mes, emTrabalho, admin, mudarMes, confirmar, meses, recarregarMeses, travado }),
    [mes, emTrabalho, admin, mudarMes, confirmar, meses, recarregarMeses, travado],
  );

  return (
    <Contexto.Provider value={valor}>
      {children}
      <ModalConfirmacao
        aberto={!!pedido}
        aoFechar={() => responder(false)}
        aoConfirmar={() => responder(true)}
        titulo={pedido?.titulo ?? ''}
        mensagem={pedido?.mensagem ?? ''}
        rotuloConfirmar={pedido?.rotuloConfirmar ?? 'Confirmar'}
        perigoso={pedido?.perigoso ?? false}
      />
    </Contexto.Provider>
  );
}

/** Mês e confirmação do módulo. Fora do Contábil, devolve o mês atual e um confirmar nativo. */
export function useContabil(): ContextoContabil {
  const c = useContext(Contexto);
  if (c) return c;
  const hoje = new Date();
  const m = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  return {
    mes: m,
    emTrabalho: m,
    admin: false,
    mudarMes: () => undefined,
    confirmar: async (p) => window.confirm(`${p.titulo}\n\n${typeof p.mensagem === 'string' ? p.mensagem : ''}`),
    meses: [],
    recarregarMeses: () => undefined,
    travado: false,
  };
}

/* -------------------------------------------------------------------------- */
/* Seletor                                                                      */
/* -------------------------------------------------------------------------- */

export function SeletorMes({ className }: { className?: string }) {
  const { mes, emTrabalho, mudarMes, meses, admin, recarregarMeses, travado } = useContabil();
  const { avisar } = useAvisos();
  const ancora = useRef<HTMLButtonElement>(null);
  const [aberto, setAberto] = useState(false);
  const [ano, setAno] = useState(anoDe(mes));
  const [travando, setTravando] = useState<boolean | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => setAno(anoDe(mes)), [mes]);
  const [mesesDoAno, setMesesDoAno] = useState<InfoMes[]>([]);
  useEffect(() => {
    if (!aberto) return;
    if (ano === anoDe(mes)) return setMesesDoAno(meses);
    void criarClienteNavegador()
      .rpc('contabil_meses', { p_ano: ano })
      .then(({ data }) => setMesesDoAno((data as InfoMes[] | null) ?? []));
  }, [aberto, ano, mes, meses]);

  async function travar(t: boolean) {
    setSalvando(true);
    const { error } = await criarClienteNavegador().rpc('contabil_travar_mes', { p_competencia: mes, p_travar: t, p_observacao: null });
    setSalvando(false);
    setTravando(null);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', t ? `${rotuloMes(mes, true)} travado: as colunas do mês ficam só para leitura.` : `${rotuloMes(mes, true)} destravado.`);
    recarregarMeses();
    window.dispatchEvent(new Event('contabil:recarregar'));
  }

  return (
    <div className={cn('flex shrink-0 items-center gap-1', className)}>
      <Botao variante="fantasma" tamanho="icone" onClick={() => mudarMes(somarMes(mes, -1))} aria-label="Mês anterior" title="Mês anterior">
        <ChevronLeft className="h-4 w-4" />
      </Botao>
      <button
        ref={ancora}
        type="button"
        onClick={() => setAberto((v) => !v)}
        className={cn(
          'inline-flex h-9 min-w-[11.5rem] items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors',
          mes === emTrabalho ? 'border-marca-200 bg-marca-50 text-marca-800 hover:bg-marca-100' : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100',
        )}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        title="Escolher o mês do Contábil"
      >
        <CalendarDays className="h-4 w-4" />
        {rotuloMes(mes, true)}
        {travado && <Lock className="h-3.5 w-3.5" aria-label="Mês travado" />}
      </button>
      <Botao variante="fantasma" tamanho="icone" onClick={() => mudarMes(somarMes(mes, 1))} aria-label="Próximo mês" title="Próximo mês">
        <ChevronRight className="h-4 w-4" />
      </Botao>
      {mes !== emTrabalho && (
        <button onClick={() => mudarMes(emTrabalho)} className="ml-1 hidden items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-marca-700 hover:bg-marca-50 lg:inline-flex" title="Voltar ao mês em trabalho">
          <RotateCcw className="h-3.5 w-3.5" /> mês em trabalho
        </button>
      )}

      <Popover ancora={ancora} aberto={aberto} aoFechar={() => setAberto(false)} largura={300} alinhamento="fim">
        <div className="p-3">
          <div className="mb-2 flex items-center justify-between">
            <Botao variante="fantasma" tamanho="icone" onClick={() => setAno((a) => a - 1)} aria-label="Ano anterior"><ChevronLeft className="h-4 w-4" /></Botao>
            <span className="text-sm font-semibold tabular-nums text-texto">{ano}</span>
            <Botao variante="fantasma" tamanho="icone" onClick={() => setAno((a) => a + 1)} aria-label="Próximo ano"><ChevronRight className="h-4 w-4" /></Botao>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {MESES_EXTENSO_CAP.map((nome, i) => {
              const m = `${ano}-${String(i + 1).padStart(2, '0')}`;
              const info = mesesDoAno.find((x) => x.competencia === m);
              const escolhido = m === mes;
              return (
                <button
                  key={m}
                  onClick={() => {
                    mudarMes(m);
                    setAberto(false);
                  }}
                  className={cn(
                    'relative flex flex-col items-center rounded-lg border px-1 py-2 text-xs transition-colors',
                    escolhido ? 'border-marca-600 bg-marca-700 text-white' : 'border-borda hover:bg-superficie',
                  )}
                  title={info?.travada ? `Travado${info.travada_por ? ` por ${info.travada_por}` : ''}` : info?.valores ? `${info.valores} empresa(s) com lançamentos` : 'Sem lançamentos'}
                >
                  <span className="font-medium">{nome.slice(0, 3)}</span>
                  <span className={cn('mt-0.5 text-[10px] tabular-nums', escolhido ? 'text-white/80' : 'text-texto-fraco')}>
                    {info?.valores ? info.valores : '—'}
                  </span>
                  {info?.travada && <Lock className={cn('absolute right-1 top-1 h-3 w-3', escolhido ? 'text-white' : 'text-texto-fraco')} />}
                  {m === emTrabalho && <span className={cn('absolute left-1 top-1 h-1.5 w-1.5 rounded-full', escolhido ? 'bg-white' : 'bg-marca-600')} title="Mês em trabalho" />}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-texto-suave">
            O número é quantas empresas têm algo lançado no mês. Cada mês começa zerado nas colunas por período; o cadastro vale para todos.
          </p>
          {admin && (
            <div className="mt-3 border-t border-borda pt-3">
              <Botao variante="secundario" tamanho="sm" className="w-full" onClick={() => setTravando(!travado)}>
                {travado ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                {travado ? `Destravar ${rotuloMes(mes)}` : `Travar ${rotuloMes(mes)}`}
              </Botao>
            </div>
          )}
        </div>
      </Popover>

      <ModalConfirmacao
        aberto={travando !== null}
        aoFechar={() => setTravando(null)}
        aoConfirmar={() => void travar(!!travando)}
        carregando={salvando}
        perigoso={!!travando}
        titulo={travando ? `Travar ${rotuloMes(mes)}?` : `Destravar ${rotuloMes(mes)}?`}
        mensagem={
          travando
            ? 'Com o mês travado ninguém altera as colunas por período (fechamento, conciliações, faturamento…) nem as linhas das abas de lista desse mês. O cadastro das empresas continua editável. Dá para destravar depois.'
            : 'As colunas do mês voltam a aceitar alterações de quem tem permissão de edição.'
        }
        rotuloConfirmar={travando ? 'Travar mês' : 'Destravar'}
      />
    </div>
  );
}

/** Mês por extenso em destaque, para cabeçalhos ("Setembro de 2026"). */
export function useRotuloMes() {
  const { mes } = useContabil();
  return { mes, rotulo: rotuloMes(mes, true), numero: numMes(mes), ano: anoDe(mes) };
}
