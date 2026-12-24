'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { Hash, Layers, Loader2, Plus, Search, X } from 'lucide-react';

import { Selo, cn } from '@/components/ui';
import {
  atividadeQueCasa, buscarSubclasses, formatarCnae, prepararSubclasses, rotuloAnexos, soDigitos, usoNosPacotes, type Subclasse, type UsoAnexo,
} from '@/lib/comercial/cnae';
import { chaveTexto } from '@/lib/comercial/comum';
import { carregarPacotes } from '@/lib/comercial/dados';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { CnaeProposta, PacoteCnae } from '@/types/comercial';

/* A lista do IBGE tem 1.332 linhas e não muda no dia a dia: uma leitura por sessão basta. */
let listaIbge: Promise<Subclasse[]> | null = null;
export function carregarIbge(): Promise<Subclasse[]> {
  listaIbge ??= fetch('/dados/cnae.json')
    .then((r) => {
      if (!r.ok) throw new Error('lista indisponível');
      return r.json() as Promise<{ itens: [string, string, string][] }>;
    })
    .then((d) => prepararSubclasses(d.itens))
    .catch((e) => {
      listaIbge = null;
      throw e;
    });
  return listaIbge;
}

export function useCnaes(pacotesIniciais?: PacoteCnae[]) {
  const [ibge, setIbge] = useState<Subclasse[]>([]);
  const [pacotes, setPacotes] = useState<PacoteCnae[]>(pacotesIniciais ?? []);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const temPacotes = Boolean(pacotesIniciais);

  useEffect(() => {
    let vivo = true;
    void Promise.allSettled([carregarIbge(), temPacotes ? Promise.resolve(null) : carregarPacotes(criarClienteNavegador())]).then(([a, b]) => {
      if (!vivo) return;
      if (a.status === 'fulfilled') setIbge(a.value);
      else setErro('Não foi possível abrir a lista oficial de CNAEs. Recarregue a página.');
      if (b.status === 'fulfilled' && b.value) setPacotes(b.value);
      setCarregando(false);
    });
    return () => { vivo = false; };
  }, [temPacotes]);

  const uso = useMemo(() => usoNosPacotes(pacotes), [pacotes]);
  return { ibge, pacotes, setPacotes, uso, erro, carregando };
}

export const cnaesDoPacote = (p: PacoteCnae): CnaeProposta[] =>
  p.itens.map((i, k) => ({ codigo: soDigitos(i.codigo), descricao: i.descricao, anexo: rotuloAnexos(i.anexos), principal: i.principal ?? (k === 0 && !p.itens.some((x) => x.principal)) }));

export function SeloAnexo({ uso, className }: { uso: UsoAnexo | undefined; className?: string }) {
  if (!uso?.anexos.length) return null;
  return (
    <span title={`Anexo que o escritório usou em ${uso.pacotes} pacote(s)${uso.varia ? '. Varia entre os pacotes: confira o caso.' : '.'}`} className={className}>
      <Selo tom={uso.varia ? 'alerta' : 'marca'} className="text-[10px]">{rotuloAnexos(uso.anexos)}</Selo>
    </span>
  );
}

/**
 * Procura CNAE pelo código ou por palavras do dia a dia ("dentista", "obra").
 * Traz primeiro os pacotes que o escritório já montou e depois a lista do IBGE.
 */
export function BuscaCnae({ jaTem, aoAdicionar, disabled }: { jaTem: string[]; aoAdicionar: (c: CnaeProposta[], pacote?: PacoteCnae) => void; disabled?: boolean }) {
  const { ibge, pacotes, uso, erro, carregando } = useCnaes();
  const caixa = useRef<HTMLDivElement>(null);
  const [termo, setTermo] = useState('');
  const [aberto, setAberto] = useState(false);
  const tem = useMemo(() => new Set(jaTem.map(soDigitos)), [jaTem]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  const resultados = useMemo(() => (termo.trim().length >= 2 ? buscarSubclasses(ibge, termo, 25) : []), [ibge, termo]);
  const achados = useMemo(() => {
    const t = chaveTexto(termo);
    if (t.length < 2) return [];
    const d = soDigitos(t);
    return pacotes.filter((p) => chaveTexto(p.titulo).includes(t) || p.texto_busca.includes(t) || (d.length >= 4 && p.texto_busca.includes(d)))
      .sort((a, b) => Number(!chaveTexto(a.titulo).includes(t)) - Number(!chaveTexto(b.titulo).includes(t)) || a.ordem - b.ordem)
      .slice(0, 6);
  }, [pacotes, termo]);

  return (
    <div className="relative" ref={caixa}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
        <input
          value={termo}
          disabled={disabled}
          onChange={(e) => { setTermo(e.target.value); setAberto(true); }}
          onFocus={() => setAberto(true)}
          onKeyDown={(e) => { if (e.key === 'Escape' && aberto) { e.stopPropagation(); setAberto(false); } }}
          placeholder="Procure por atividade ou código: dentista, obra, 8630…"
          aria-label="Procurar CNAE"
          className="h-10 w-full rounded-lg border border-borda-forte bg-white pl-9.5 pr-9 text-sm text-texto placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500"
        />
        {carregando ? <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-marca-600" />
          : termo && <button type="button" onClick={() => setTermo('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-texto-fraco hover:text-texto" aria-label="Limpar busca"><X className="h-4 w-4" /></button>}
      </div>
      {erro && <p className="mt-1.5 text-xs text-erro">{erro}</p>}
      {aberto && termo.trim().length >= 2 && (
        <div className="animar-surgir absolute z-30 mt-1 max-h-96 w-full overflow-y-auto rounded-lg border border-borda bg-superficie-elevada py-1 shadow-lg">
          {achados.length > 0 && <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">Pacotes do escritório</p>}
          {achados.map((p) => (
            <button key={p.id} type="button" onClick={() => { aoAdicionar(cnaesDoPacote(p), p); setTermo(''); setAberto(false); }} className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-marca-50">
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-marca-600" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-texto">{p.titulo}</span>
                <span className="block text-[11px] text-texto-suave">{p.itens.length} CNAEs{p.area ? ` · ${p.area}` : ''}</span>
              </span>
              <span className="shrink-0 text-xs font-medium text-marca-700">Usar pacote</span>
            </button>
          ))}
          <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">Lista oficial do IBGE</p>
          {resultados.length === 0 && <p className="px-3 pb-2 text-sm text-texto-suave">{carregando ? 'Carregando…' : 'Nada encontrado. Tente outra palavra.'}</p>}
          {resultados.map((s) => {
            const tenho = tem.has(s.codigo);
            const atividade = atividadeQueCasa(s, termo);
            return (
              <button
                key={s.codigo}
                type="button"
                disabled={tenho}
                onClick={() => aoAdicionar([{ codigo: s.codigo, descricao: s.descricao, anexo: rotuloAnexos(uso.get(s.codigo)?.anexos) }])}
                className={cn('flex w-full items-start gap-2.5 px-3 py-2 text-left', tenho ? 'opacity-50' : 'hover:bg-marca-50')}
              >
                <Hash className="mt-0.5 h-4 w-4 shrink-0 text-texto-fraco" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-texto"><span className="font-semibold tabular-nums">{formatarCnae(s.codigo)}</span> {s.descricao}</span>
                  {atividade && <span className="block truncate text-[11px] text-texto-suave">Inclui: {atividade}</span>}
                </span>
                <SeloAnexo uso={uso.get(s.codigo)} className="shrink-0" />
                {tenho ? <span className="shrink-0 text-[11px] text-texto-fraco">já está</span> : <Plus className="mt-0.5 h-4 w-4 shrink-0 text-marca-600" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
