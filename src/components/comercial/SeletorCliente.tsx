'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import Link from 'next/link';
import { ArrowUpRight, Building2, Loader2, Search, Target, UserPlus, X } from 'lucide-react';

import { cn } from '@/components/ui';
import { mascararDocumento } from '@/lib/comercial/comum';
import { CLIENTE_VAZIO, clienteDaEmpresa, clienteDoLead, type ClienteComercial } from '@/lib/comercial/dados';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { EmpresaSugerida } from '@/types/banco';
import type { PermissoesComercial } from '@/types/comercial';

interface Opcao { chave: string; tipo: 'lead' | 'empresa' | 'novo'; id: string; titulo: string; detalhe: string }

/**
 * Quem é o cliente: um lead da Prospecção, uma empresa da carteira ou alguém
 * novo. Procura nos dois lugares ao mesmo tempo e devolve a ficha pronta.
 */
export function SeletorCliente({
  rotulo = 'Cliente *', cliente, aoMudar, permissoes, disabled, erro, autoFocus, permiteNovo = true,
}: {
  rotulo?: string;
  cliente: ClienteComercial;
  aoMudar: (c: ClienteComercial) => void;
  permissoes: Pick<PermissoesComercial, 'prospeccao' | 'legalizacao'>;
  disabled?: boolean;
  erro?: string;
  autoFocus?: boolean;
  permiteNovo?: boolean;
}) {
  const id = useId();
  const supabase = useRef(criarClienteNavegador());
  const caixa = useRef<HTMLDivElement>(null);
  const [texto, setTexto] = useState(cliente.nome);
  const [opcoes, setOpcoes] = useState<Opcao[]>([]);
  const [aberto, setAberto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [indice, setIndice] = useState(0);
  const vinculado = Boolean(cliente.lead_id || cliente.empresa_id);

  useEffect(() => setTexto(cliente.nome), [cliente.nome]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  useEffect(() => {
    const termo = texto.trim();
    if (!aberto || vinculado || termo.length < 2) { setOpcoes([]); return; }
    let vivo = true;
    const espera = setTimeout(async () => {
      setBuscando(true);
      const limpo = termo.replace(/[,()\\%*]/g, ' ').trim();
      const digitos = termo.replace(/\D/g, '');
      const [leads, empresas] = await Promise.all([
        permissoes.prospeccao
          ? supabase.current
              .from('prospeccao_leads')
              .select('id, empresa, contato, cidade, cnpj')
              .or([`empresa.ilike.%${limpo}%`, `contato.ilike.%${limpo}%`, ...(digitos.length >= 3 ? [`cnpj.like.${digitos}%`] : [])].join(','))
              .order('updated_at', { ascending: false })
              .limit(6)
          : Promise.resolve({ data: [] }),
        permissoes.legalizacao ? supabase.current.rpc('buscar_empresas_para_processo', { p_termo: termo }) : Promise.resolve({ data: [] }),
      ]);
      if (!vivo) return;
      setOpcoes([
        ...((leads.data ?? []) as { id: string; empresa: string; contato: string | null; cidade: string | null; cnpj: string | null }[]).map((l) => ({
          chave: `l${l.id}`, tipo: 'lead' as const, id: l.id, titulo: l.empresa, detalhe: ['Lead da Prospecção', l.contato, l.cidade].filter(Boolean).join(' · '),
        })),
        ...((empresas.data ?? []) as unknown as EmpresaSugerida[]).slice(0, 8).map((e) => ({
          chave: `e${e.id}`, tipo: 'empresa' as const, id: e.id, titulo: e.razao_social, detalhe: ['Cliente da carteira', mascararDocumento(e.cnpj), e.cidade].filter(Boolean).join(' · '),
        })),
        ...(permiteNovo ? [{ chave: 'novo', tipo: 'novo' as const, id: '', titulo: `Usar “${termo}” como cliente novo`, detalhe: 'Ainda não está na Prospecção nem na carteira' }] : []),
      ]);
      setIndice(0);
      setBuscando(false);
    }, 250);
    return () => { vivo = false; clearTimeout(espera); setBuscando(false); };
  }, [texto, aberto, vinculado, permissoes.prospeccao, permissoes.legalizacao, permiteNovo]);

  async function escolher(o: Opcao) {
    setAberto(false);
    if (o.tipo === 'novo') { aoMudar({ ...cliente, origem: 'novo', lead_id: null, empresa_id: null, nome: texto.trim() }); return; }
    setBuscando(true);
    const c = o.tipo === 'lead' ? await clienteDoLead(supabase.current, o.id) : await clienteDaEmpresa(supabase.current, o.id);
    setBuscando(false);
    if (c) aoMudar(c);
  }

  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAberto(true); setIndice((i) => Math.min(opcoes.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndice((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' && aberto && opcoes[indice]) { e.preventDefault(); void escolher(opcoes[indice]); }
    else if (e.key === 'Escape' && aberto) { e.stopPropagation(); setAberto(false); }
  }

  if (vinculado) {
    const Icone = cliente.origem === 'empresa' || !cliente.lead_id ? Building2 : Target;
    return (
      <div className="w-full">
        <span className="mb-1.5 block text-sm font-medium text-texto-suave">{rotulo}</span>
        <div className="flex min-h-10 items-center gap-2.5 rounded-lg border border-marca-200 bg-marca-50/60 px-3 py-2">
          <Icone className="h-4 w-4 shrink-0 text-marca-700" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-texto">{cliente.nome}</span>
            <span className="block text-xs text-texto-suave">
              {cliente.lead_id ? 'Lead da Prospecção' : 'Cliente da carteira'}
              {cliente.lead_id && cliente.empresa_id ? ' · já tem empresa na Legalização' : ''}
            </span>
          </span>
          {((cliente.lead_id && permissoes.prospeccao) || (cliente.empresa_id && permissoes.legalizacao)) && (
            <Link
              href={cliente.lead_id && permissoes.prospeccao ? `/prospeccao?lead=${cliente.lead_id}` : `/legalizacao?empresa=${cliente.empresa_id}`}
              target="_blank"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-marca-700 hover:underline"
            >
              Abrir ficha <ArrowUpRight className="h-3 w-3" />
            </Link>
          )}
          {!disabled && (
            <button type="button" onClick={() => aoMudar({ ...CLIENTE_VAZIO })} className="shrink-0 rounded p-1 text-texto-fraco hover:bg-white hover:text-erro" aria-label="Trocar cliente" title="Trocar cliente">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full" ref={caixa}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-texto-suave">{rotulo}</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
        <input
          id={id}
          value={texto}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete="off"
          maxLength={160}
          role="combobox"
          aria-expanded={aberto}
          aria-controls={`${id}-lista`}
          aria-invalid={Boolean(erro)}
          placeholder={permissoes.prospeccao || permissoes.legalizacao ? 'Procure um lead ou cliente, ou digite um nome novo' : 'Nome do cliente'}
          onFocus={() => setAberto(true)}
          onKeyDown={aoTeclar}
          onChange={(e) => {
            setTexto(e.target.value);
            setAberto(true);
            aoMudar({ ...cliente, origem: 'novo', lead_id: null, empresa_id: null, nome: e.target.value });
          }}
          className={cn('h-10 w-full rounded-lg border bg-white pl-9.5 pr-9 text-sm text-texto transition-colors placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500 disabled:bg-superficie', erro ? 'border-erro' : 'border-borda-forte')}
        />
        {buscando && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-marca-600" />}
        {aberto && opcoes.length > 0 && (
          <ul id={`${id}-lista`} role="listbox" className="animar-surgir absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-borda bg-superficie-elevada py-1 shadow-lg">
            {opcoes.map((o, i) => {
              const Icone = o.tipo === 'lead' ? Target : o.tipo === 'empresa' ? Building2 : UserPlus;
              return (
                <li key={o.chave} role="option" aria-selected={i === indice}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void escolher(o)}
                    onMouseEnter={() => setIndice(i)}
                    className={cn('flex w-full items-start gap-2.5 px-3 py-2 text-left', i === indice ? 'bg-marca-50' : 'hover:bg-superficie', o.tipo === 'novo' && i > 0 && 'border-t border-borda')}
                  >
                    <Icone className="mt-0.5 h-4 w-4 shrink-0 text-marca-600" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-texto">{o.titulo}</span>
                      <span className="block truncate text-[11px] text-texto-suave">{o.detalhe}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {erro && <p className="mt-1.5 text-xs font-medium text-erro">{erro}</p>}
    </div>
  );
}
