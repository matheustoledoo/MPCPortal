'use client';

import { useEffect, useRef, useState } from 'react';

import { cn } from '@/components/ui';
import { documentoNaTela } from '@/lib/comercial/impressao';

/**
 * Mostra o documento exatamente como ele sai na impressão. Fica num quadro
 * isolado e sem scripts: o estilo do papel não mistura com o do portal.
 */
export function PreviaDocumento({ html, titulo, className }: { html: string; titulo: string; className?: string }) {
  const quadro = useRef<HTMLIFrameElement>(null);
  const [altura, setAltura] = useState(900);

  useEffect(() => {
    const el = quadro.current;
    if (!el) return;
    const medir = () => {
      const corpo = el.contentDocument?.body;
      if (corpo) setAltura(Math.min(30_000, Math.max(300, corpo.scrollHeight)));
    };
    el.addEventListener('load', medir);
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    medir();
    return () => {
      el.removeEventListener('load', medir);
      observador.disconnect();
    };
  }, [html]);

  return (
    <iframe
      ref={quadro}
      title={titulo}
      sandbox="allow-same-origin"
      srcDoc={documentoNaTela(html)}
      style={{ height: altura }}
      className={cn('block w-full rounded-lg border border-borda bg-white', className)}
    />
  );
}
