'use client';

import { useEffect, useState } from 'react';

import { cn } from '@/components/ui';
import { corDaPessoa, iniciais, urlsAssinadas } from '@/lib/forum';
import { criarClienteNavegador } from '@/lib/supabase/client';

/** Avisa o topo e o menu que a foto mudou (sem recarregar a página). */
export const EVENTO_FOTO_PERFIL = 'perfil:foto';

const TAMANHOS = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-24 w-24 text-3xl',
};

/**
 * Foto da pessoa (bucket privado "portal", URL assinada com cache) ou as
 * iniciais na cor dela. Funciona fora do Fórum — topo, menu e Meu perfil.
 */
export function FotoPessoa({
  pessoa,
  tamanho = 'sm',
  previa,
  semFoto = 'cor',
  className,
}: {
  pessoa: { id: string; nome: string; avatar_path?: string | null };
  tamanho?: keyof typeof TAMANHOS;
  /** Imagem ainda não enviada (escolhida agora). */
  previa?: string | null;
  /** Sem foto: iniciais na cor da pessoa ou no tom da marca (topo e menu, como sempre foi). */
  semFoto?: 'cor' | 'marca';
  className?: string;
}) {
  const [caminho, setCaminho] = useState(pessoa.avatar_path ?? null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => setCaminho(pessoa.avatar_path ?? null), [pessoa.avatar_path]);

  useEffect(() => {
    const aoMudar = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; caminho: string | null }>).detail;
      if (d?.id === pessoa.id) setCaminho(d.caminho);
    };
    window.addEventListener(EVENTO_FOTO_PERFIL, aoMudar);
    return () => window.removeEventListener(EVENTO_FOTO_PERFIL, aoMudar);
  }, [pessoa.id]);

  useEffect(() => {
    let ativo = true;
    if (!caminho) {
      setUrl(null);
      return;
    }
    void urlsAssinadas(criarClienteNavegador(), [caminho]).then((u) => {
      if (ativo) setUrl(u[caminho] ?? null);
    });
    return () => {
      ativo = false;
    };
  }, [caminho]);

  const imagem = previa === undefined ? url : previa;
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold',
        semFoto === 'marca' && !imagem ? 'bg-marca-100 text-marca-800' : 'text-white',
        TAMANHOS[tamanho],
        className,
      )}
      style={{ background: imagem || semFoto === 'marca' ? undefined : corDaPessoa(pessoa.id) }}
      aria-hidden
    >
      {imagem ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imagem} alt="" className="h-full w-full object-cover" />
      ) : (
        iniciais(pessoa.nome) || '?'
      )}
    </span>
  );
}
