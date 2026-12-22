'use client';

import { Fragment, useCallback, useState, type ClipboardEvent, type DragEvent, type ReactNode } from 'react';

import { Clipboard, Paperclip, UploadCloud } from 'lucide-react';

import { Botao, cn, useAvisos } from '@/components/ui';
import { ACEITA_INPUT, enviarArquivo } from '@/lib/arquivos';
import { nomeDoPrint, normalizar, type Norma, type ResumoNorma } from '@/lib/legislacao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { AnexoArquivo } from '@/types/banco';

/** Tira da linha o que a lista não guarda (texto completo e índice de busca). */
export function paraResumo(n: Norma | ResumoNorma): ResumoNorma {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { conteudo, nota_interna, texto_busca, ...resto } = n as Norma;
  return resto;
}

/** Arquivos vindos de um Ctrl+V: prints ganham nome com data e hora. */
export function arquivosDaColagem(e: ClipboardEvent): File[] {
  const arquivos: File[] = [];
  for (const item of Array.from(e.clipboardData?.items ?? [])) {
    if (item.kind !== 'file') continue;
    const f = item.getAsFile();
    if (!f) continue;
    if (f.type.startsWith('image/') && (!f.name || /^image\.\w+$/i.test(f.name))) {
      arquivos.push(new File([f], nomeDoPrint(new Date(), f.type), { type: f.type }));
    } else {
      arquivos.push(f);
    }
  }
  return arquivos;
}

/**
 * Envio de arquivos para legislacao/<item>/…: botão, arrastar e soltar e
 * Ctrl+V (prints). Cada arquivo é validado e enviado; os prontos voltam
 * juntos em `aoEnviar`.
 */
export function useEnvioLegislacao(donoId: string, aoEnviar: (anexos: AnexoArquivo[]) => void | Promise<void>) {
  const { avisar } = useAvisos();
  const [enviando, setEnviando] = useState(0);

  const enviar = useCallback(
    async (arquivos: File[]) => {
      const lista = arquivos.slice(0, 20);
      if (!lista.length) return;
      setEnviando(lista.length);
      const supabase = criarClienteNavegador();
      const prontos: AnexoArquivo[] = [];
      for (const arquivo of lista) {
        try {
          prontos.push(await enviarArquivo(supabase, 'legislacao', donoId, arquivo));
        } catch (e) {
          avisar('erro', (e as Error).message);
        }
        setEnviando((n) => Math.max(0, n - 1));
      }
      setEnviando(0);
      if (prontos.length) await aoEnviar(prontos);
    },
    [donoId, aoEnviar, avisar],
  );

  return { enviar, enviando };
}

/** Área de arquivos: escolher, arrastar e soltar ou colar um print (Ctrl+V). */
export function ZonaArquivos({
  enviando,
  aoEscolher,
  compacta = false,
}: {
  enviando: number;
  aoEscolher: (arquivos: File[]) => void;
  compacta?: boolean;
}) {
  const [sobre, setSobre] = useState(false);
  const id = `zona-${compacta ? 'c' : 'g'}`;

  function soltar(e: DragEvent) {
    e.preventDefault();
    setSobre(false);
    aoEscolher(Array.from(e.dataTransfer.files ?? []));
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={soltar}
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-lg border-2 border-dashed px-4 text-sm transition',
        compacta ? 'py-2.5' : 'py-4',
        sobre ? 'border-marca-400 bg-marca-50' : 'border-borda bg-superficie/50',
      )}
    >
      <UploadCloud className={cn('shrink-0 text-texto-fraco', compacta ? 'h-5 w-5' : 'h-6 w-6')} />
      <div className="min-w-0 flex-1 text-texto-suave">
        {enviando > 0 ? (
          <span className="font-medium text-marca-800">Enviando {enviando} {enviando === 1 ? 'arquivo' : 'arquivos'}…</span>
        ) : (
          <>
            <span className="font-medium text-texto">Arraste arquivos aqui</span>, escolha no computador ou{' '}
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <Clipboard className="h-3.5 w-3.5" /> cole um print com <kbd className="rounded border border-borda bg-white px-1 text-[11px]">Ctrl</kbd>+<kbd className="rounded border border-borda bg-white px-1 text-[11px]">V</kbd>
            </span>
            {!compacta && <span className="block text-xs text-texto-fraco">PDF, Word, Excel, imagens, vídeo e outros até 25 MB cada.</span>}
          </>
        )}
      </div>
      <input
        id={id}
        type="file"
        multiple
        accept={ACEITA_INPUT}
        className="hidden"
        onChange={(e) => {
          aoEscolher(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <Botao type="button" variante="secundario" tamanho="sm" carregando={enviando > 0} onClick={() => document.getElementById(id)?.click()}>
        {enviando === 0 && <Paperclip className="h-4 w-4" />} Escolher arquivos
      </Botao>
    </div>
  );
}

/** Marca as palavras procuradas (sem diferenciar acento nem maiúscula). */
export function Destaque({ texto, termo }: { texto: string; termo: string }): ReactNode {
  const palavras = [...new Set(normalizar(termo).split(/\s+/).filter((p) => p.length >= 2))];
  if (!palavras.length || !texto) return texto;
  // Mapa índice-a-índice entre o texto normalizado e o original (NFD pode mudar o tamanho).
  const base: string[] = [];
  const origem: number[] = [];
  for (let i = 0; i < texto.length; i++) {
    const n = normalizar(texto[i]);
    for (const c of n) {
      base.push(c);
      origem.push(i);
    }
  }
  const plano = base.join('');
  const marcas: [number, number][] = [];
  for (const p of palavras) {
    let i = plano.indexOf(p);
    while (i >= 0 && marcas.length < 2000) {
      marcas.push([origem[i], origem[i + p.length - 1] + 1]);
      i = plano.indexOf(p, i + p.length);
    }
  }
  if (!marcas.length) return texto;
  marcas.sort((a, b) => a[0] - b[0]);
  const partes: ReactNode[] = [];
  let pos = 0;
  marcas.forEach(([ini, fim], k) => {
    if (ini < pos) return;
    if (ini > pos) partes.push(<Fragment key={`t${k}`}>{texto.slice(pos, ini)}</Fragment>);
    partes.push(
      <mark key={`m${k}`} className="rounded bg-amber-200/80 px-0.5 text-texto">
        {texto.slice(ini, fim)}
      </mark>,
    );
    pos = fim;
  });
  if (pos < texto.length) partes.push(<Fragment key="fim">{texto.slice(pos)}</Fragment>);
  return partes;
}
