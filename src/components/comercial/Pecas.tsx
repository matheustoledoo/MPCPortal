'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import Link from 'next/link';
import { Check, Ellipsis, Info, Lightbulb, TriangleAlert } from 'lucide-react';

import { Botao, Popover, Selo, cn } from '@/components/ui';
import { STATUS_PROPOSTA, hojeIso, lerNumero, paraCampo } from '@/lib/comercial/comum';
import type { StatusProposta } from '@/types/comercial';

/* -------------------------------------------------------------------------- */
/* Campos numéricos                                                            */
/* -------------------------------------------------------------------------- */

interface PropsNumero {
  rotulo?: string;
  valor: number | null;
  aoMudar: (v: number | null) => void;
  prefixo?: string;
  sufixo?: string;
  casas?: number;
  dica?: ReactNode;
  erro?: string;
  placeholder?: string;
  disabled?: boolean;
  compacto?: boolean;
  className?: string;
  autoFocus?: boolean;
  'aria-label'?: string;
}

/**
 * Campo de dinheiro, percentual ou quantidade. Aceita "1.500", "1500,5" e
 * "R$ 1.500,00"; formata ao sair e avisa a tela a cada tecla.
 */
export function CampoNumero({
  rotulo, valor, aoMudar, prefixo, sufixo, casas = 2, dica, erro, placeholder, disabled, compacto = false, className, autoFocus, ...resto
}: PropsNumero) {
  const id = useId();
  const [texto, setTexto] = useState(paraCampo(valor, casas));
  const digitando = useRef(false);

  // Valor mudado por fora (tabela reaplicada, dados do cliente…) atualiza o campo.
  useEffect(() => {
    if (!digitando.current) setTexto(paraCampo(valor, casas));
  }, [valor, casas]);

  return (
    <div className={cn('w-full', className)}>
      {rotulo && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-texto-suave">
          {rotulo}
        </label>
      )}
      <div
        className={cn(
          'flex items-center gap-1 rounded-lg border bg-white outline-offset-2 outline-marca-500 transition-colors focus-within:border-marca-500 hover:border-marca-300 has-[input:focus-visible]:outline-2',
          erro ? 'border-erro' : 'border-borda-forte',
          compacto ? 'h-8 px-2' : 'h-10 px-3',
          disabled && 'bg-superficie hover:border-borda-forte',
        )}
      >
        {prefixo && <span className="shrink-0 text-xs text-texto-fraco">{prefixo}</span>}
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          placeholder={placeholder}
          value={texto}
          aria-label={resto['aria-label']}
          aria-invalid={Boolean(erro)}
          onFocus={(e) => {
            digitando.current = true;
            e.target.select();
          }}
          onChange={(e) => {
            setTexto(e.target.value);
            aoMudar(lerNumero(e.target.value));
          }}
          onBlur={() => {
            digitando.current = false;
            setTexto(paraCampo(lerNumero(texto), casas));
          }}
          className={cn('w-full min-w-0 bg-transparent tabular-nums text-texto outline-none! placeholder:text-texto-fraco disabled:cursor-not-allowed disabled:text-texto-fraco', compacto ? 'text-right text-sm' : 'text-sm')}
        />
        {sufixo && <span className="shrink-0 text-xs text-texto-fraco">{sufixo}</span>}
      </div>
      {erro ? <p className="mt-1.5 text-xs font-medium text-erro">{erro}</p> : dica ? <p className="mt-1.5 text-xs text-texto-fraco">{dica}</p> : null}
    </div>
  );
}

export const CampoMoeda = (p: Omit<PropsNumero, 'prefixo'>) => <CampoNumero prefixo="R$" {...p} />;
export const CampoPercentual = (p: Omit<PropsNumero, 'sufixo'>) => <CampoNumero sufixo="%" casas={2} {...p} />;
export const CampoInteiro = (p: Omit<PropsNumero, 'casas' | 'aoMudar'> & { aoMudar: (v: number | null) => void }) => (
  <CampoNumero {...p} casas={0} aoMudar={(v) => p.aoMudar(v === null ? null : Math.max(0, Math.floor(v)))} />
);

/* -------------------------------------------------------------------------- */
/* Escolhas                                                                    */
/* -------------------------------------------------------------------------- */

/** Escolha única em botões lado a lado. */
export function Segmentos<T extends string>({
  rotulo, opcoes, valor, aoMudar, disabled, className, tamanho = 'md',
}: {
  rotulo?: string;
  opcoes: { valor: T; rotulo: string; dica?: string }[];
  valor: T | null;
  aoMudar: (v: T) => void;
  disabled?: boolean;
  className?: string;
  tamanho?: 'sm' | 'md';
}) {
  const id = useId();
  return (
    <div className={cn('w-full', className)}>
      {rotulo && <span id={id} className="mb-1.5 block text-sm font-medium text-texto-suave">{rotulo}</span>}
      <div role="radiogroup" aria-labelledby={rotulo ? id : undefined} className={cn('inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-superficie p-0.5 ring-1 ring-inset ring-borda', disabled && 'opacity-60')}>
        {opcoes.map((o) => {
          const ativo = o.valor === valor;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={ativo}
              disabled={disabled}
              title={o.dica}
              onClick={() => aoMudar(o.valor)}
              className={cn(
                'rounded-md font-medium transition-colors disabled:cursor-not-allowed',
                tamanho === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
                ativo ? 'bg-white text-marca-800 shadow-sm ring-1 ring-marca-200' : 'text-texto-suave hover:text-texto',
              )}
            >
              {o.rotulo}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Interruptor({ rotulo, dica, ligado, aoMudar, disabled }: { rotulo: ReactNode; dica?: ReactNode; ligado: boolean; aoMudar: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5', disabled && 'cursor-not-allowed opacity-60')}>
      <button
        type="button"
        role="switch"
        aria-checked={ligado}
        aria-label={typeof rotulo === 'string' ? rotulo : undefined}
        disabled={disabled}
        onClick={() => aoMudar(!ligado)}
        className={cn('mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed', ligado ? 'bg-marca-600' : 'bg-slate-300')}
      >
        <span className={cn('h-4 w-4 rounded-full bg-white shadow transition-transform', ligado ? 'translate-x-4.5' : 'translate-x-0.5')} />
      </button>
      <span className="min-w-0 text-sm text-texto">
        {rotulo}
        {dica && <span className="mt-0.5 block text-xs text-texto-fraco">{dica}</span>}
      </span>
    </label>
  );
}

/* -------------------------------------------------------------------------- */
/* Avisos, blocos e selos                                                      */
/* -------------------------------------------------------------------------- */

const TONS_AVISO = {
  alerta: { caixa: 'border-amber-200 bg-alerta-suave/60', icone: 'text-alerta', Icone: TriangleAlert },
  info: { caixa: 'border-blue-200 bg-info-suave/50', icone: 'text-info', Icone: Info },
  dica: { caixa: 'border-green-200 bg-sucesso-suave/50', icone: 'text-sucesso', Icone: Lightbulb },
  neutro: { caixa: 'border-borda bg-superficie', icone: 'text-texto-fraco', Icone: Info },
};

export function AvisoCaixa({ tom = 'info', children, acoes, className }: { tom?: keyof typeof TONS_AVISO; children: ReactNode; acoes?: ReactNode; className?: string }) {
  const t = TONS_AVISO[tom];
  return (
    <div className={cn('flex flex-wrap items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm leading-snug text-texto', t.caixa, className)}>
      <t.Icone className={cn('mt-0.5 h-4 w-4 shrink-0', t.icone)} aria-hidden />
      <div className="min-w-0 flex-1 basis-56">{children}</div>
      {acoes && <div className="flex shrink-0 flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

export function TituloBloco({ children, descricao, acoes, icone }: { children: ReactNode; descricao?: ReactNode; acoes?: ReactNode; icone?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-start gap-2.5">
        {icone && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-marca-50 text-marca-700">{icone}</span>}
        <div className="min-w-0">
          <h2 className="text-sm font-semibold leading-7 text-texto">{children}</h2>
          {descricao && <p className="text-xs text-texto-suave">{descricao}</p>}
        </div>
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  );
}

/** Situação da proposta, já dizendo quando a validade passou ou falta implantar. */
export function SeloProposta({ status, validade, implantada, className }: { status: StatusProposta; validade?: string | null; implantada?: boolean; className?: string }) {
  const s = STATUS_PROPOSTA[status];
  if ((status === 'enviada' || status === 'em_negociacao') && validade && validade < hojeIso()) return <Selo tom="erro" className={className}>Vencida</Selo>;
  if (status === 'aceita') return <Selo tom={implantada ? 'sucesso' : 'marca'} className={className}>{implantada ? 'Implantada' : 'Aceita · falta implantar'}</Selo>;
  return <Selo tom={s.tom} className={className}>{s.rotulo}</Selo>;
}

export interface PassoTrilha { rotulo: string; estado: 'feito' | 'atual' | 'futuro'; detalhe?: ReactNode; href?: string; aoClicar?: () => void }

/** Caminho comercial: diagnóstico → simulação → proposta → aceite → implantação. */
export function Trilha({ passos, className }: { passos: PassoTrilha[]; className?: string }) {
  return (
    <ol className={cn('flex min-w-0 gap-1 overflow-x-auto', className)} aria-label="Caminho comercial">
      {passos.map((p, i) => {
        const conteudo = (
          <>
            <span className="flex w-full items-center">
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ring-1 ring-inset',
                  p.estado === 'feito' ? 'bg-sucesso text-white ring-sucesso' : p.estado === 'atual' ? 'bg-marca-700 text-white ring-marca-700' : 'bg-white text-texto-fraco ring-borda-forte',
                )}
              >
                {p.estado === 'feito' ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              {i < passos.length - 1 && <span className={cn('ml-1 h-0.5 flex-1 rounded-full', p.estado === 'feito' ? 'bg-sucesso/50' : 'bg-borda')} aria-hidden />}
            </span>
            <span className={cn('mt-1.5 block truncate text-xs font-medium', p.estado === 'futuro' ? 'text-texto-suave' : 'text-texto')}>{p.rotulo}</span>
            {p.detalhe && <span className="block truncate text-[11px] text-texto-fraco">{p.detalhe}</span>}
          </>
        );
        const classe = 'block w-full min-w-0 rounded-lg px-1.5 py-1 text-left';
        return (
          <li key={p.rotulo} className="min-w-[90px] flex-1">
            {p.href ? <Link href={p.href} className={cn(classe, 'hover:bg-superficie')}>{conteudo}</Link>
              : p.aoClicar ? <button type="button" onClick={p.aoClicar} className={cn(classe, 'hover:bg-superficie')}>{conteudo}</button>
                : <span className={classe}>{conteudo}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** Par rótulo → valor em linha, para resumos. */
export function LinhaResumo({ rotulo, valor, forte = false, suave = false, detalhe }: { rotulo: ReactNode; valor: ReactNode; forte?: boolean; suave?: boolean; detalhe?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <span className={cn('min-w-0', forte ? 'font-semibold text-texto' : 'text-texto-suave')}>
        {rotulo}
        {detalhe && <span className="block text-xs text-texto-fraco">{detalhe}</span>}
      </span>
      <span className={cn('shrink-0 text-right tabular-nums', forte ? 'text-base font-semibold text-texto' : suave ? 'text-texto-suave' : 'font-medium text-texto')}>{valor}</span>
    </div>
  );
}

const LINKS = {
  primario: 'bg-marca-700 text-white hover:bg-marca-800 shadow-sm',
  secundario: 'bg-white text-texto border border-borda-forte hover:bg-superficie hover:border-marca-300 shadow-sm',
  sutil: 'bg-marca-50 text-marca-800 hover:bg-marca-100 border border-marca-100',
};

/** Link com a cara do botão do portal (leva a outra tela). */
export function LinkBotao({ href, variante = 'primario', tamanho = 'md', novaAba, className, children }: { href: string; variante?: keyof typeof LINKS; tamanho?: 'sm' | 'md'; novaAba?: boolean; className?: string; children: ReactNode }) {
  return (
    <Link href={href} target={novaAba ? '_blank' : undefined} className={cn('inline-flex items-center rounded-lg font-medium transition-colors', LINKS[variante], tamanho === 'sm' ? 'h-8 gap-1.5 px-3 text-xs' : 'h-9.5 gap-2 px-4 text-sm', className)}>
      {children}
    </Link>
  );
}

export interface ItemMenu { rotulo: string; icone: typeof Info; href?: string; aoClicar?: () => void; perigoso?: boolean; separar?: boolean }

/** Botão "…" com as ações menos usadas. */
export function MenuMais({ itens, rotulo = 'Mais ações', tamanho = 'md' }: { itens: ItemMenu[]; rotulo?: string; tamanho?: 'sm' | 'md' }) {
  const ancora = useRef<HTMLButtonElement>(null);
  const [aberto, setAberto] = useState(false);
  if (itens.length === 0) return null;
  const classe = (i: ItemMenu) => cn('flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-superficie', i.perigoso ? 'text-erro' : 'text-texto', i.separar && 'border-t border-borda');
  return (
    <>
      <Botao ref={ancora} type="button" variante="secundario" tamanho={tamanho} onClick={() => setAberto((v) => !v)} aria-label={rotulo} title={rotulo} className="px-2.5"><Ellipsis className="h-4 w-4" /></Botao>
      <Popover ancora={ancora} aberto={aberto} aoFechar={() => setAberto(false)} largura={248} alinhamento="fim">
        <ul className="py-1">
          {itens.map((i) => {
            const conteudo = <><i.icone className="h-4 w-4 shrink-0 opacity-70" /> {i.rotulo}</>;
            return (
              <li key={i.rotulo}>
                {i.href ? <Link href={i.href} className={classe(i)} onClick={() => setAberto(false)}>{conteudo}</Link>
                  : <button type="button" className={classe(i)} onClick={() => { setAberto(false); i.aoClicar?.(); }}>{conteudo}</button>}
              </li>
            );
          })}
        </ul>
      </Popover>
    </>
  );
}

/** Copia e avisa. Devolve falso quando o navegador não deixou copiar. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Sem permissão de área de transferência: cai no jeito antigo.
    const campo = document.createElement('textarea');
    campo.value = texto;
    campo.style.position = 'fixed';
    campo.style.opacity = '0';
    document.body.appendChild(campo);
    campo.select();
    const ok = document.execCommand('copy');
    campo.remove();
    return ok;
  }
}
