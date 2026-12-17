/**
 * Pontos de contato do rastreador de atividade fora do próprio componente:
 * a tela de login (marca que a próxima sessão começa com um login) e o botão
 * "Sair" (encerra a sessão de atividade antes do signOut).
 *
 * Tudo aqui é tolerante a falha: monitoramento nunca pode impedir alguém de
 * entrar ou sair do portal.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

/** Id da sessão de atividade desta aba (sessionStorage: uma por aba). */
export const CHAVE_SESSAO_ATIVIDADE = 'portalmpc:atividade';
/** Marca "acabou de fazer login" para a primeira sessão registrar o login. */
export const CHAVE_LOGIN_ATIVIDADE = 'portalmpc:login';

function armazenamento(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function lerSessaoAtividade(): string | null {
  try {
    return armazenamento()?.getItem(CHAVE_SESSAO_ATIVIDADE) ?? null;
  } catch {
    return null;
  }
}

export function gravarSessaoAtividade(id: string | null): void {
  try {
    const s = armazenamento();
    if (!s) return;
    if (id) s.setItem(CHAVE_SESSAO_ATIVIDADE, id);
    else s.removeItem(CHAVE_SESSAO_ATIVIDADE);
  } catch {
    /* navegador sem armazenamento: segue sem rastrear a aba */
  }
}

/** Chamado pela tela de login logo antes de entrar no portal. */
export function marcarLoginAtividade(): void {
  try {
    const s = armazenamento();
    s?.removeItem(CHAVE_SESSAO_ATIVIDADE);
    s?.setItem(CHAVE_LOGIN_ATIVIDADE, '1');
  } catch {
    /* sem armazenamento: o login ainda aparece pelo histórico de sessões */
  }
}

/** Lê e apaga a marca de login (só a primeira sessão depois do login a usa). */
export function consumirLoginAtividade(): boolean {
  try {
    const s = armazenamento();
    if (s?.getItem(CHAVE_LOGIN_ATIVIDADE) !== '1') return false;
    s.removeItem(CHAVE_LOGIN_ATIVIDADE);
    return true;
  } catch {
    return false;
  }
}

/** Registra a saída (logout) desta aba. Nunca lança erro; espera no máximo 1,5 s. */
export async function encerrarAtividade(supabase: SupabaseClient): Promise<void> {
  const id = lerSessaoAtividade();
  gravarSessaoAtividade(null);
  if (!id) return;
  try {
    await Promise.race([
      supabase.rpc('atividade_encerrar', { p_sessao: id, p_motivo: 'logout' }),
      new Promise((resolver) => setTimeout(resolver, 1500)),
    ]);
  } catch {
    /* falha de rede: a sessão fecha sozinha por falta de pulso */
  }
}

/** Tentativa de login recusada (e-mail ou senha errados). Nunca lança erro. */
export async function registrarLoginFalhou(supabase: SupabaseClient, email: string): Promise<void> {
  try {
    await Promise.race([
      supabase.rpc('atividade_login_falhou', { p_email: email, p_user_agent: navigator.userAgent.slice(0, 300) }),
      new Promise((resolver) => setTimeout(resolver, 1500)),
    ]);
  } catch {
    /* sem rede: nada a registrar */
  }
}
