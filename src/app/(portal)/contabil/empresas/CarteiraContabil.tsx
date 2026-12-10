'use client';

import { useMemo, useState } from 'react';

import Link from 'next/link';
import { ArrowUpRight, Link2, RefreshCw, Search } from 'lucide-react';

import { FiltroResponsavel } from '@/components/contabil/FiltroResponsavel';
import { usePlanilhasContabil } from '@/components/contabil/useContabil';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, Carregando, EstadoErro, EstadoVazio, cn } from '@/components/ui';
import { CATEGORIAS, categoriaDe, formatarCnpjContabil, normalizar, tomDoStatus, type CategoriaContabil, type LinhaContabil } from '@/lib/contabil';
import { MESES_CURTOS, classificarFechamento, competencias, entraNoMes, type ClasseFechamento } from '@/lib/contabil-painel';

const COR_MES: Record<ClasseFechamento, string> = {
  encerrado: 'bg-sucesso',
  andamento: 'bg-info',
  pendente: 'bg-alerta',
  vazio: 'bg-slate-200',
  fora: 'bg-slate-100',
};

const POR_PAGINA = 60;

export function CarteiraContabil({ nome, situacaoInicial, buscaInicial }: { nome: string; situacaoInicial: CategoriaContabil | null; buscaInicial: string }) {
  const { dados, carregando, erro, recarregar } = usePlanilhasContabil(['fechamento']);
  const matriz = dados.fechamento;
  const todas = useMemo(() => matriz?.linhas ?? [], [matriz]);
  const comps = useMemo(() => competencias(matriz?.colunas ?? []), [matriz]);

  const [busca, setBusca] = useState(buscaInicial);
  const [situacao, setSituacao] = useState<CategoriaContabil | null>(situacaoInicial);
  const [responsavel, setResponsavel] = useState<string | null>(null);
  const [tributacao, setTributacao] = useState<string | null>(null);
  const [limite, setLimite] = useState(POR_PAGINA);

  const tributacoes = useMemo(() => [...new Set(todas.map((l) => String(l.dados.tributacao ?? '').trim()).filter(Boolean))].sort(), [todas]);
  const termo = normalizar(busca.trim());
  const filtradas = useMemo(
    () =>
      todas
        .filter(
          (l) =>
            (!situacao || (l.categoria ?? 'ativa') === situacao) &&
            (!responsavel || String(l.responsavel ?? '').trim().toUpperCase() === responsavel) &&
            (!tributacao || String(l.dados.tributacao ?? '').trim() === tributacao) &&
            (!termo || normalizar(`${l.razao_social ?? ''} ${l.codigo ?? ''} ${l.cnpj ?? ''} ${l.dados.municipio ?? ''} ${l.dados.atividade ?? ''}`).includes(termo)),
        )
        .sort((a, b) => String(a.razao_social).localeCompare(String(b.razao_social), 'pt-BR')),
    [todas, situacao, responsavel, tributacao, termo],
  );

  if (erro && !matriz) return <div className="p-7"><EstadoErro mensagem={erro} aoTentarNovamente={() => void recarregar()} /></div>;

  return (
    <>
      <CabecalhoPagina
        titulo="Empresas do Contábil"
        descricao="A carteira em cartões, com a posição do fechamento de cada mês à vista. Abra uma empresa para ver a ficha completa: todas as abas, conciliações, faturamento, Legalização e histórico."
        acoes={
          <Botao variante="fantasma" tamanho="icone" onClick={() => void recarregar()} aria-label="Atualizar" title="Atualizar">
            <RefreshCw className={cn('h-4 w-4', carregando && 'animate-spin')} />
          </Botao>
        }
      />
      {!matriz ? (
        carregando ? <div className="p-7"><Carregando texto="Carregando a carteira…" /></div> : <div className="p-7 text-sm text-texto-suave">A matriz não está liberada para você.</div>
      ) : (
        <div className="space-y-4 p-5 sm:p-7">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="relative w-full xl:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
              <input
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setLimite(POR_PAGINA);
                }}
                placeholder="Razão social, código, CNPJ, município, atividade…"
                className="h-10 w-full rounded-lg border border-borda bg-white pl-9 pr-3 text-sm outline-none focus:border-marca-400 focus:ring-2 focus:ring-marca-100"
                autoFocus
              />
            </div>
            <div className="min-w-0 flex-1">
              <FiltroResponsavel linhas={todas} valor={responsavel} aoMudar={setResponsavel} nomePerfil={nome} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIAS.map((c) => {
              const n = todas.filter((l) => (l.categoria ?? 'ativa') === c.valor).length;
              if (!n) return null;
              const ativo = situacao === c.valor;
              return (
                <button
                  key={c.valor}
                  type="button"
                  onClick={() => setSituacao(ativo ? null : c.valor)}
                  className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition', ativo ? 'border-marca-300 bg-marca-50 font-semibold text-marca-800' : 'border-borda bg-white text-texto-suave hover:bg-slate-50')}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.cor }} /> {c.rotulo} <span className="text-texto-fraco">{n}</span>
                </button>
              );
            })}
            <span className="mx-1 h-5 w-px bg-borda" />
            {tributacoes.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTributacao(tributacao === t ? null : t)}
                className={cn('rounded-full border px-2.5 py-1 text-xs font-medium transition', tributacao === t ? 'border-info bg-info-suave text-info' : 'border-borda bg-white text-texto-suave hover:bg-slate-50')}
              >
                {t}
              </button>
            ))}
            <span className="ml-auto text-xs text-texto-suave">{filtradas.length} empresa(s)</span>
          </div>

          {filtradas.length === 0 ? (
            <EstadoVazio titulo="Nenhuma empresa encontrada" descricao="Mude a busca ou os filtros." />
          ) : (
            <>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {filtradas.slice(0, limite).map((l) => (
                  <CartaoEmpresa key={l.id} linha={l} comps={comps} />
                ))}
              </ul>
              {filtradas.length > limite && (
                <div className="text-center">
                  <Botao variante="secundario" onClick={() => setLimite((n) => n + POR_PAGINA)}>
                    Mostrar mais {Math.min(POR_PAGINA, filtradas.length - limite)} de {filtradas.length - limite}
                  </Botao>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

function CartaoEmpresa({ linha, comps }: { linha: LinhaContabil; comps: ReturnType<typeof competencias> }) {
  const cat = categoriaDe(linha.categoria);
  const trib = String(linha.dados.tributacao ?? '');
  const prio = String(linha.dados.prioridade ?? '');
  const mov = String(linha.dados.movimento ?? '');
  return (
    <li>
      <Link
        href={`/contabil/empresas/${linha.empresa_id}`}
        className="group flex h-full flex-col gap-3 rounded-xl border border-borda bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:border-marca-200 hover:shadow-md"
        style={{ borderLeft: `4px solid ${linha.categoria === 'ativa' || !linha.categoria ? '#e2e8f0' : cat.cor}` }}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-sm font-semibold leading-snug text-texto group-hover:text-marca-800">{linha.razao_social}</p>
            <p className="mt-0.5 truncate text-xs text-texto-fraco">
              {linha.codigo ? `#${linha.codigo} · ` : ''}
              {formatarCnpjContabil(linha.cnpj) || 'sem CNPJ'}
              {linha.dados.municipio ? ` · ${String(linha.dados.municipio)}` : ''}
            </p>
          </div>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-texto-fraco transition group-hover:text-marca-600" />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {linha.categoria && linha.categoria !== 'ativa' && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: cat.fundo, color: cat.cor }}>{cat.rotulo}</span>
          )}
          {trib && <span className="rounded bg-info-suave px-1.5 py-0.5 text-[10px] font-semibold text-info">{trib}</span>}
          {/^P\d$/.test(prio) && <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', tomDoStatus(prio))}>{prio}</span>}
          {mov && <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', tomDoStatus(mov))}>{mov.replace(' MOVIMENTO', ' mov.')}</span>}
          {linha.legalizacao_id && (
            <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-texto-suave" title="Ligada à Legalização">
              <Link2 className="h-3 w-3" /> Legalização
            </span>
          )}
          {linha.responsavel && <span className="ml-auto text-[10px] font-medium text-texto-suave">{linha.responsavel}</span>}
        </div>
        {comps.length > 0 && (
          <div className="mt-auto">
            <div className="flex gap-[3px]">
              {comps.map((c) => {
                const k = classificarFechamento(linha.dados[c.chave]);
                const conta = k !== 'vazio' || entraNoMes(linha, c.chave);
                return (
                  <span
                    key={c.chave}
                    className={cn('h-2.5 flex-1 rounded-sm', conta ? COR_MES[k] : 'bg-slate-50')}
                    title={`${c.rotuloCurto}: ${String(linha.dados[c.chave] ?? '') || 'sem marcação'}`}
                  />
                );
              })}
            </div>
            <div className="mt-1 flex justify-between text-[9px] uppercase text-texto-fraco">
              <span>{MESES_CURTOS[comps[0].mes - 1]}</span>
              <span>fechamento</span>
              <span>{MESES_CURTOS[comps[comps.length - 1].mes - 1]}</span>
            </div>
          </div>
        )}
      </Link>
    </li>
  );
}
