'use client';

import { useEffect, useRef } from 'react';

import { usePathname, useSearchParams } from 'next/navigation';

import { INTERVALO_PULSO_MS, LIMITE_OCIOSO_MS, analisarNavegador, limparRota, limparTitulo, rotuloSeguro, type EstadoAtividade } from '@/lib/monitoramento';
import { consumirLoginAtividade, gravarSessaoAtividade, lerSessaoAtividade } from '@/lib/rastreamento';
import { criarClienteNavegador } from '@/lib/supabase/client';

interface EventoFila {
  tipo: 'pagina' | 'clique' | 'erro';
  em: string;
  rota: string;
  rotulo?: string;
  detalhe?: Record<string, string | number | boolean>;
}

/** Elementos clicáveis cujo clique vale registrar. */
const CLICAVEIS = 'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="switch"], [role="checkbox"], summary, input[type="checkbox"], input[type="radio"], select';
/** Dentro de tabelas/planilhas o texto do elemento é dado de cliente: não se registra. */
const TABELA = 'td, th, tr, [role="gridcell"], [role="cell"], [role="row"], [role="grid"]';
const MAX_FILA = 200;
const MAX_POR_PULSO = 60;
const MAX_ERROS_POR_TELA = 5;

/**
 * Rastreador de atividade do portal (invisível).
 *
 * Uma "sessão de atividade" por aba. A cada 30 s envia um pulso dizendo se a
 * pessoa está usando (interagiu nos últimos 2 min), ociosa (aba visível sem
 * interação) ou com o portal em segundo plano — o banco guarda isso por minuto.
 * Junto vão as telas abertas, os cliques (só o rótulo do botão/link) e erros.
 *
 * NUNCA registra: o que é digitado, conteúdo de mensagens, valores de células
 * de planilha, nem nada dentro de elementos marcados com `data-sem-rastreio`.
 * Qualquer falha aqui é silenciosa: o portal funciona igual sem o rastreador.
 */
export function RastreadorAtividade() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const busca = searchParams?.toString() ?? '';

  const rotaRef = useRef('');
  const filaRef = useRef<EventoFila[]>([]);
  const errosNaTelaRef = useRef(0);
  const enfileirarRef = useRef<(e: Omit<EventoFila, 'em' | 'rota'> & { rota?: string }) => void>(() => {});

  // Tela aberta (inclusive troca só de parâmetros, ex.: ?mes=2026-12).
  useEffect(() => {
    const rota = limparRota(pathname ?? '/', busca);
    if (rota === rotaRef.current) return;
    rotaRef.current = rota;
    errosNaTelaRef.current = 0;
    // O título da página é trocado pelo Next logo após a navegação.
    const t = setTimeout(() => {
      enfileirarRef.current({ tipo: 'pagina', rota, rotulo: limparTitulo(document.title) || undefined });
    }, 600);
    return () => clearTimeout(t);
  }, [pathname, busca]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const supabase = criarClienteNavegador();
    let sessao: string | null = null;
    let iniciando: Promise<void> | null = null;
    let pulsando = false;
    let parado = false;
    let token: string | null = null;
    let loginPendente = false;
    let ultimaInteracao = Date.now();
    let ultimoPulso = Date.now();

    const enfileirar = (e: Omit<EventoFila, 'em' | 'rota'> & { rota?: string }) => {
      const fila = filaRef.current;
      fila.push({ ...e, rota: e.rota ?? rotaRef.current, em: new Date().toISOString() });
      if (fila.length > MAX_FILA) fila.splice(0, fila.length - MAX_FILA);
    };
    enfileirarRef.current = enfileirar;

    const estadoVisivel = (): EstadoAtividade => (Date.now() - ultimaInteracao < LIMITE_OCIOSO_MS ? 3 : 2);
    const estadoAtual = (): EstadoAtividade => (document.visibilityState === 'hidden' ? 1 : estadoVisivel());

    async function iniciar(forcarNova: boolean): Promise<void> {
      // A marca de login só é descartada quando a sessão é criada de fato.
      loginPendente = loginPendente || consumirLoginAtividade();
      const login = loginPendente;
      const existente = forcarNova || login ? null : lerSessaoAtividade();
      if (existente) {
        sessao = existente;
        return;
      }
      const ap = analisarNavegador(navigator.userAgent);
      const { data, error } = await supabase.rpc('atividade_iniciar', {
        p_info: {
          login,
          rota: rotaRef.current || limparRota(window.location.pathname, window.location.search),
          user_agent: navigator.userAgent.slice(0, 400),
          navegador: ap.navegador,
          sistema: ap.sistema,
          dispositivo: ap.dispositivo,
          tela: `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`,
        },
      });
      if (error || !data) {
        // Perfil inativo ou sem sessão: não há o que rastrear nesta aba.
        if (!error) parado = true;
        return;
      }
      sessao = String(data);
      loginPendente = false;
      gravarSessaoAtividade(sessao);
      ultimoPulso = Date.now();
    }

    function garantirSessao(forcarNova = false): Promise<void> {
      if (!iniciando) {
        iniciando = iniciar(forcarNova).finally(() => {
          iniciando = null;
        });
      }
      return iniciando;
    }

    function montarPulso(estado: EstadoAtividade) {
      const agora = Date.now();
      const segundos = Math.max(0, Math.min(120, Math.round((agora - ultimoPulso) / 1000)));
      const eventos = filaRef.current.splice(0, MAX_POR_PULSO);
      return { agora, eventos, corpo: { p_sessao: sessao, p_estado: estado, p_segundos: segundos, p_rota: rotaRef.current || null, p_eventos: eventos } };
    }

    async function pulsar(estado: EstadoAtividade = estadoAtual()): Promise<void> {
      if (parado || pulsando) return;
      pulsando = true;
      try {
        if (!sessao) await garantirSessao();
        if (!sessao) return;
        const { agora, eventos, corpo } = montarPulso(estado);
        const { data, error } = await supabase.rpc('atividade_pulso', corpo);
        if (error) {
          // Devolve os eventos para a próxima tentativa.
          filaRef.current.unshift(...eventos);
          return;
        }
        ultimoPulso = agora;
        if ((data as { nova?: boolean } | null)?.nova) {
          // Sessão encerrada (computador dormiu, outra pessoa, logout): começa outra.
          // Os eventos deste pulso não foram gravados; voltam para a fila.
          filaRef.current.unshift(...eventos);
          sessao = null;
          gravarSessaoAtividade(null);
          await garantirSessao(true);
        }
      } catch {
        /* rede: tenta no próximo pulso */
      } finally {
        pulsando = false;
      }
    }

    // Último pulso ao fechar/recarregar a aba: fetch com keepalive sobrevive ao descarregamento.
    function pulsoFinal() {
      if (parado || !sessao || !token) return;
      const { corpo } = montarPulso(document.visibilityState === 'hidden' ? 1 : estadoVisivel());
      try {
        void fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/atividade_pulso`, {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(corpo),
        });
      } catch {
        /* nada a fazer no descarregamento */
      }
    }

    const { data: assinatura } = supabase.auth.onAuthStateChange((evento, s) => {
      if (s?.access_token) token = s.access_token;
      if (evento === 'SIGNED_OUT') {
        parado = true;
        token = null;
      }
    });

    const aoInteragir = () => {
      ultimaInteracao = Date.now();
    };

    const aoClicar = (ev: MouseEvent) => {
      const alvo = ev.target instanceof Element ? ev.target : null;
      if (!alvo || alvo.closest('[data-sem-rastreio]')) return;
      const el = alvo.closest(CLICAVEIS);
      if (!el) return;
      const naTabela = Boolean(el.closest(TABELA));
      const tag = el.tagName.toLowerCase();
      let rotulo = '';
      const cabecalho = el.closest('th, [role="columnheader"]');
      if (cabecalho) {
        // Cabeçalho de coluna é estrutura, não dado de cliente.
        rotulo = `Coluna: ${rotuloSeguro((cabecalho as HTMLElement).innerText) || 'sem nome'}`;
      } else if (naTabela) {
        rotulo = rotuloSeguro(el.getAttribute('aria-label')) || 'Item de tabela';
      } else if (tag === 'select' || tag === 'input') {
        const id = el.getAttribute('id');
        const rotuloCampo = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent : null;
        rotulo = rotuloSeguro(el.getAttribute('aria-label') || rotuloCampo || el.getAttribute('name')) || 'Campo de seleção';
      } else {
        rotulo =
          rotuloSeguro(el.getAttribute('aria-label')) ||
          rotuloSeguro(el.getAttribute('title')) ||
          rotuloSeguro((el as HTMLElement).innerText) ||
          (tag === 'a' ? 'Link' : 'Botão');
      }
      const detalhe: Record<string, string> = { elemento: naTabela ? 'tabela' : tag === 'a' ? 'link' : tag === 'button' ? 'botao' : tag };
      if (tag === 'a') {
        const href = el.getAttribute('href') ?? '';
        if (href.startsWith('/')) {
          const [caminho, q = ''] = href.split('?');
          detalhe.destino = limparRota(caminho, q);
        } else if (/^https?:/i.test(href)) {
          try {
            detalhe.destino = new URL(href).host;
          } catch {
            /* link inválido */
          }
        }
      }
      enfileirar({ tipo: 'clique', rotulo, detalhe });
    };

    const aoErro = (ev: ErrorEvent) => {
      if (errosNaTelaRef.current >= MAX_ERROS_POR_TELA) return;
      errosNaTelaRef.current += 1;
      enfileirar({
        tipo: 'erro',
        rotulo: String(ev.message || 'Erro de script').slice(0, 160),
        detalhe: { fonte: String(ev.filename ?? '').split('/').slice(-1)[0].slice(0, 80), linha: Number(ev.lineno) || 0 },
      });
    };
    const aoRejeicao = (ev: PromiseRejectionEvent) => {
      if (errosNaTelaRef.current >= MAX_ERROS_POR_TELA) return;
      errosNaTelaRef.current += 1;
      const motivo = ev.reason instanceof Error ? ev.reason.message : String(ev.reason ?? '');
      enfileirar({ tipo: 'erro', rotulo: (motivo || 'Promessa rejeitada').slice(0, 160), detalhe: { fonte: 'promessa' } });
    };

    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'hidden') {
        // O tempo até aqui foi com a aba visível.
        void pulsar(estadoVisivel());
      } else {
        // O tempo até aqui foi em segundo plano; voltar à aba conta como interação.
        void pulsar(1);
        ultimaInteracao = Date.now();
      }
    };

    const opcoes = { capture: true, passive: true } as const;
    const interacoes = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'mousemove', 'scroll'] as const;
    interacoes.forEach((tipo) => document.addEventListener(tipo, aoInteragir, opcoes));
    document.addEventListener('click', aoClicar, true);
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    window.addEventListener('error', aoErro);
    window.addEventListener('unhandledrejection', aoRejeicao);
    window.addEventListener('pagehide', pulsoFinal);

    void supabase.auth.getSession().then(({ data }) => {
      token = data.session?.access_token ?? null;
    });
    void garantirSessao().then(() => {
      // Primeiro pulso logo no início: a pessoa aparece "online" na hora.
      setTimeout(() => void pulsar(), 3000);
    });
    const intervalo = setInterval(() => void pulsar(), INTERVALO_PULSO_MS);

    return () => {
      parado = true;
      clearInterval(intervalo);
      assinatura.subscription.unsubscribe();
      interacoes.forEach((tipo) => document.removeEventListener(tipo, aoInteragir, opcoes));
      document.removeEventListener('click', aoClicar, true);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      window.removeEventListener('error', aoErro);
      window.removeEventListener('unhandledrejection', aoRejeicao);
      window.removeEventListener('pagehide', pulsoFinal);
      enfileirarRef.current = () => {};
    };
  }, []);

  return null;
}
