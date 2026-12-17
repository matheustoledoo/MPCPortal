'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { Activity, LayoutGrid, RefreshCw, ScrollText, ShieldAlert, Users } from 'lucide-react';

import { Carregando, EstadoErro, Cartao, cn } from '@/components/ui';
import { ListaRegistros } from '@/components/monitoramento/ListaRegistros';
import { Seguranca } from '@/components/monitoramento/Seguranca';
import { SeletorPeriodo } from '@/components/monitoramento/SeletorPeriodo';
import { VisaoGeral } from '@/components/monitoramento/VisaoGeral';
import { VisaoTimes } from '@/components/monitoramento/VisaoTimes';
import { lerPeriodo } from '@/lib/monitoramento';
import { pessoasVisiveis, type Alerta, type PessoaOnline, type Resumo } from '@/lib/monitoramento-painel';
import { criarClienteNavegador } from '@/lib/supabase/client';

type Aba = 'geral' | 'times' | 'registros' | 'seguranca';
const ABAS: { valor: Aba; rotulo: string; icone: typeof Activity }[] = [
  { valor: 'geral', rotulo: 'Visão geral', icone: LayoutGrid },
  { valor: 'times', rotulo: 'Times e pessoas', icone: Users },
  { valor: 'registros', rotulo: 'Registros', icone: ScrollText },
  { valor: 'seguranca', rotulo: 'Segurança', icone: ShieldAlert },
];

/**
 * Painel de monitoramento do administrador. Tudo vem de RPCs `monitor_*`,
 * que conferem `is_admin()` no banco — a página só monta a visão.
 */
export function PainelMonitoramento({ hoje, inicial }: { hoje: string; inicial: { de?: string; ate?: string; aba?: string; time?: string } }) {
  const p0 = lerPeriodo(inicial.de, inicial.ate, hoje);
  const [de, setDe] = useState(p0.de);
  const [ate, setAte] = useState(p0.ate);
  const [aba, setAba] = useState<Aba>(ABAS.some((a) => a.valor === inicial.aba) ? (inicial.aba as Aba) : 'geral');
  const [time, setTime] = useState<string | null>(inicial.time || null);

  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [agora, setAgora] = useState<PessoaOnline[]>([]);
  const [alertas, setAlertas] = useState<Alerta[] | null>(null);
  const [erroAlertas, setErroAlertas] = useState<string | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);

  // URL acompanha o que está na tela (dá para salvar/compartilhar o link entre administradores).
  useEffect(() => {
    const q = new URLSearchParams();
    if (de !== hoje || ate !== hoje) {
      q.set('de', de);
      q.set('ate', ate);
    }
    if (aba !== 'geral') q.set('aba', aba);
    if (time && aba === 'times') q.set('time', time);
    const s = q.toString();
    window.history.replaceState(null, '', s ? `?${s}` : window.location.pathname);
  }, [de, ate, aba, time, hoje]);

  const carregarResumo = useCallback(
    async (silencioso = false) => {
      if (!silencioso) setCarregando(true);
      const { data, error } = await criarClienteNavegador().rpc('monitor_resumo', { p_de: de, p_ate: ate });
      if (!silencioso) setCarregando(false);
      if (error) {
        if (!silencioso) setErro(error.message);
        return;
      }
      setErro(null);
      setResumo(data as Resumo);
      setAtualizadoEm(new Date());
    },
    [de, ate],
  );

  const carregarAgora = useCallback(async () => {
    const { data, error } = await criarClienteNavegador().rpc('monitor_agora');
    if (!error) setAgora((data as PessoaOnline[]) ?? []);
  }, []);

  const carregarAlertas = useCallback(async () => {
    setErroAlertas(null);
    const { data, error } = await criarClienteNavegador().rpc('monitor_alertas', { p_de: de, p_ate: ate });
    if (error) setErroAlertas(error.message);
    else setAlertas((data as Alerta[]) ?? []);
  }, [de, ate]);

  useEffect(() => {
    void carregarResumo();
    setAlertas(null);
    void carregarAlertas();
  }, [carregarResumo, carregarAlertas]);

  // Ao vivo: quem está online a cada 30 s; o resumo do dia a cada 60 s (só com a aba visível).
  useEffect(() => {
    void carregarAgora();
    const t1 = setInterval(() => document.visibilityState === 'visible' && void carregarAgora(), 30_000);
    const t2 = setInterval(() => document.visibilityState === 'visible' && ate === hoje && void carregarResumo(true), 60_000);
    return () => {
      clearInterval(t1);
      clearInterval(t2);
    };
  }, [carregarAgora, carregarResumo, ate, hoje]);

  const online = useMemo(() => new Map(agora.map((a) => [a.usuario_id, a])), [agora]);
  const pessoas = useMemo(() => (resumo ? pessoasVisiveis(resumo.pessoas) : []), [resumo]);
  const altas = (alertas ?? []).filter((a) => a.gravidade === 'alta').length;

  return (
    <div className="space-y-5 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SeletorPeriodo
          de={de}
          ate={ate}
          hoje={hoje}
          aoMudar={(d, a) => {
            const p = lerPeriodo(d, a, hoje);
            setDe(p.de);
            setAte(p.ate);
          }}
        />
        <button
          type="button"
          onClick={() => {
            void carregarResumo();
            void carregarAgora();
            void carregarAlertas();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-texto-suave hover:bg-white hover:text-texto"
          title="Atualizar agora"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', carregando && 'animate-spin')} />
          {atualizadoEm ? `Atualizado às ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Atualizando…'}
        </button>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-borda" role="tablist">
        {ABAS.map((a) => {
          const Icone = a.icone;
          const on = aba === a.valor;
          return (
            <button
              key={a.valor}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setAba(a.valor)}
              className={cn(
                '-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                on ? 'border-marca-700 text-marca-800' : 'border-transparent text-texto-suave hover:text-texto',
              )}
            >
              <Icone className="h-4 w-4" />
              {a.rotulo}
              {a.valor === 'times' && agora.length > 0 && <span className="rounded-full bg-sucesso-suave px-1.5 text-[10px] font-semibold text-sucesso">{agora.length}</span>}
              {a.valor === 'seguranca' && alertas && alertas.length > 0 && (
                <span className={cn('rounded-full px-1.5 text-[10px] font-semibold', altas ? 'bg-erro text-white' : 'bg-alerta-suave text-alerta')}>{alertas.length}</span>
              )}
            </button>
          );
        })}
      </div>

      {aba === 'registros' ? (
        <Cartao className="p-5">
          <ListaRegistros key={`${de}-${ate}`} de={de} ate={ate} pessoas={pessoas} />
        </Cartao>
      ) : aba === 'seguranca' ? (
        <Seguranca alertas={alertas} carregando={!alertas && !erroAlertas} erro={erroAlertas} expediente={resumo?.expediente ?? null} de={de} ate={ate} aoRecarregar={() => {
          void carregarAlertas();
          void carregarResumo(true);
        }} />
      ) : erro ? (
        <Cartao>
          <EstadoErro mensagem={erro} aoTentarNovamente={() => void carregarResumo()} />
        </Cartao>
      ) : !resumo ? (
        <Carregando texto="Montando o painel…" />
      ) : aba === 'times' ? (
        <VisaoTimes resumo={resumo} pessoas={pessoas} online={online} time={time} aoEscolher={setTime} />
      ) : (
        <VisaoGeral
          resumo={resumo}
          pessoas={pessoas}
          agora={agora}
          online={online}
          aoAbrirTime={(t) => {
            setTime(t);
            setAba('times');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          alertas={alertas}
          aoAbrirSeguranca={() => {
            setAba('seguranca');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}
    </div>
  );
}
