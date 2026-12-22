'use client';

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Eye, Filter, Lock, X } from 'lucide-react';

import { Popover, cn } from '@/components/ui';
import {
  categoriaDe,
  comparar,
  lerEntrada,
  normalizar,
  textoDoValor,
  tomDoStatus,
  valorDaCelula,
  type ColunaContabil,
  type LinhaContabil,
  type ValorCelula,
} from '@/lib/contabil';
import { ehFormula } from '@/lib/contabil-formulas';

const ALTURA_LINHA = 34;
const LARGURA_MARCA_SIMPLES = 34;
const LARGURA_MARCA_SELECAO = 58;

export interface FiltrosColuna {
  [chave: string]: string[];
}

/**
 * Grade da planilha do Contábil: cabeçalho em dois níveis (grupo e coluna),
 * colunas fixas à esquerda, edição na célula e só as linhas visíveis
 * desenhadas (são ~400 empresas × ~60 colunas).
 *
 * Em cima da grade fica uma barra de navegação horizontal (rolagem
 * sincronizada com a de baixo, botões e "ir para o grupo"). Células com
 * fórmula mostram o resultado e um "ƒ"; ao editar, aparece a fórmula.
 */
export function GradeContabil({
  colunas,
  linhas,
  ordenacao,
  aoOrdenar,
  filtros,
  aoFiltrar,
  aoSalvar,
  aoAbrirLinha,
  aoRevelar,
  linhaEmDestaque,
  selecao,
  aoSelecionar,
  aoSelecionarTodas,
}: {
  colunas: ColunaContabil[];
  linhas: LinhaContabil[];
  ordenacao: { chave: string; asc: boolean } | null;
  aoOrdenar: (o: { chave: string; asc: boolean } | null) => void;
  filtros: FiltrosColuna;
  aoFiltrar: (chave: string, valores: string[]) => void;
  aoSalvar: (linha: LinhaContabil, coluna: ColunaContabil, valor: ValorCelula) => Promise<unknown>;
  aoAbrirLinha: (linha: LinhaContabil) => void;
  aoRevelar: (linha: LinhaContabil, coluna: ColunaContabil) => Promise<string | null>;
  linhaEmDestaque?: string | null;
  /** Linhas marcadas para o "Preencher em lote" (sem isso, não há caixas de seleção). */
  selecao?: Set<string>;
  aoSelecionar?: (linha: LinhaContabil, intervalo: boolean) => void;
  aoSelecionarTodas?: (marcar: boolean) => void;
}) {
  const LARGURA_MARCA = aoSelecionar ? LARGURA_MARCA_SELECAO : LARGURA_MARCA_SIMPLES;
  const rolagem = useRef<HTMLDivElement>(null);
  const barraTopo = useRef<HTMLDivElement>(null);
  const sincronizando = useRef(false);
  const [topo, setTopo] = useState(0);
  const [esquerda, setEsquerda] = useState(0);
  const [larguraVisivel, setLarguraVisivel] = useState(1000);
  const [altura, setAltura] = useState(600);
  const [filtroAberto, setFiltroAberto] = useState<string | null>(null);
  const ancoras = useRef<Record<string, HTMLButtonElement | null>>({});

  useLayoutEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const medir = () => {
      setAltura(el.clientHeight);
      setLarguraVisivel(el.clientWidth);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Vindo de um link (?empresa=), rola até a linha.
  useEffect(() => {
    if (!linhaEmDestaque || !rolagem.current) return;
    const i = linhas.findIndex((l) => l.empresa_id === linhaEmDestaque || l.id === linhaEmDestaque);
    if (i >= 0) rolagem.current.scrollTop = Math.max(0, i * ALTURA_LINHA - 120);
  }, [linhaEmDestaque, linhas]);

  const temGrupos = colunas.some((c) => c.grupo);
  const alturaCabecalho = temGrupos ? 64 : 38;

  // Posição horizontal fixa das colunas congeladas.
  const esquerdas = useMemo(() => {
    const mapa: Record<string, number> = {};
    let x = LARGURA_MARCA;
    for (const c of colunas) {
      if (!c.fixa) continue;
      mapa[c.chave] = x;
      x += c.largura;
    }
    return mapa;
  }, [colunas, LARGURA_MARCA]);

  const grupos = useMemo(() => {
    const lista: { nome: string | null; largura: number }[] = [];
    for (const c of colunas) {
      const ultimo = lista[lista.length - 1];
      if (ultimo && ultimo.nome === c.grupo && !c.fixa) ultimo.largura += c.largura;
      else lista.push({ nome: c.fixa ? null : c.grupo, largura: c.largura });
    }
    return lista;
  }, [colunas]);

  const larguraTotal = LARGURA_MARCA + colunas.reduce((s, c) => s + c.largura, 0);
  const larguraFixas = LARGURA_MARCA + colunas.filter((c) => c.fixa).reduce((s, c) => s + c.largura, 0);

  // Início (x) de cada grupo de colunas, para o "ir para".
  const inicioGrupos = useMemo(() => {
    const lista: { nome: string; x: number }[] = [];
    let x = LARGURA_MARCA;
    for (const c of colunas) {
      if (!c.fixa && c.grupo && !lista.some((g) => g.nome === c.grupo)) lista.push({ nome: c.grupo, x });
      x += c.largura;
    }
    return lista;
  }, [colunas, LARGURA_MARCA]);

  function rolarPara(x: number) {
    const el = rolagem.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, x), behavior: 'smooth' });
  }
  const passo = Math.max(200, (larguraVisivel - larguraFixas) * 0.8);
  const podeRolar = larguraTotal > larguraVisivel + 2;
  const grupoAtual = [...inicioGrupos].reverse().find((g) => g.x - larguraFixas <= esquerda + 4)?.nome ?? '';
  const primeira = Math.max(0, Math.floor(topo / ALTURA_LINHA) - 8);
  const ultima = Math.min(linhas.length, Math.ceil((topo + altura) / ALTURA_LINHA) + 8);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
    {podeRolar && (
      <div className="sem-impressao flex items-center gap-1 border-b border-borda bg-slate-50 px-2 py-1">
        <button type="button" onClick={() => rolarPara(0)} className="rounded p-1 text-texto-suave hover:bg-white hover:text-texto disabled:opacity-40" disabled={esquerda <= 0} aria-label="Ir para o começo" title="Ir para o começo">
          <ChevronsLeft className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => rolarPara(esquerda - passo)} className="rounded p-1 text-texto-suave hover:bg-white hover:text-texto disabled:opacity-40" disabled={esquerda <= 0} aria-label="Rolar para a esquerda" title="Rolar para a esquerda">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div
          ref={barraTopo}
          onScroll={(e) => {
            if (sincronizando.current) {
              sincronizando.current = false;
              return;
            }
            if (rolagem.current && rolagem.current.scrollLeft !== e.currentTarget.scrollLeft) {
              sincronizando.current = true;
              rolagem.current.scrollLeft = e.currentTarget.scrollLeft;
            }
          }}
          className="barra-rolagem-topo min-w-0 flex-1 overflow-x-auto overflow-y-hidden"
          style={{ height: 14 }}
          aria-label="Barra de rolagem horizontal"
        >
          <div style={{ width: larguraTotal, height: 1 }} />
        </div>
        <button type="button" onClick={() => rolarPara(esquerda + passo)} className="rounded p-1 text-texto-suave hover:bg-white hover:text-texto disabled:opacity-40" disabled={esquerda + larguraVisivel >= larguraTotal - 2} aria-label="Rolar para a direita" title="Rolar para a direita">
          <ChevronRight className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => rolarPara(larguraTotal)} className="rounded p-1 text-texto-suave hover:bg-white hover:text-texto disabled:opacity-40" disabled={esquerda + larguraVisivel >= larguraTotal - 2} aria-label="Ir para o fim" title="Ir para o fim">
          <ChevronsRight className="h-4 w-4" />
        </button>
        {inicioGrupos.length > 1 && (
          <select
            value={grupoAtual}
            onChange={(e) => {
              const g = inicioGrupos.find((x) => x.nome === e.target.value);
              if (g) rolarPara(g.x - larguraFixas);
            }}
            className="ml-1 h-7 max-w-52 rounded-md border border-borda bg-white px-1.5 text-[11px] text-texto"
            aria-label="Ir para o grupo de colunas"
            title="Ir para o grupo de colunas"
          >
            <option value="">Ir para…</option>
            {inicioGrupos.map((g) => (
              <option key={g.nome} value={g.nome}>{g.nome}</option>
            ))}
          </select>
        )}
      </div>
    )}
    <div
      ref={rolagem}
      onScroll={(e) => {
        setTopo(e.currentTarget.scrollTop);
        setEsquerda(e.currentTarget.scrollLeft);
        if (sincronizando.current) {
          sincronizando.current = false;
          return;
        }
        if (barraTopo.current && barraTopo.current.scrollLeft !== e.currentTarget.scrollLeft) {
          sincronizando.current = true;
          barraTopo.current.scrollLeft = e.currentTarget.scrollLeft;
        }
      }}
      className="relative min-h-0 flex-1 overflow-auto bg-white"
      role="grid"
      aria-rowcount={linhas.length}
      aria-colcount={colunas.length}
    >
      <div style={{ width: larguraTotal, height: alturaCabecalho + linhas.length * ALTURA_LINHA }} className="relative">
        {/* Cabeçalho */}
        <div className="sticky top-0 z-20 bg-slate-50" style={{ width: larguraTotal }}>
          {temGrupos && (
            <div className="flex h-[26px] border-b border-borda text-[10px] font-semibold uppercase tracking-wide text-texto-fraco">
              <div style={{ width: LARGURA_MARCA }} className="sticky left-0 z-10 shrink-0 bg-slate-50" />
              {grupos.map((g, i) => (
                <div
                  key={i}
                  style={{ width: g.largura }}
                  className={cn('shrink-0 truncate border-r border-borda px-2 leading-[26px]', g.nome ? 'bg-slate-100 text-texto-suave' : 'bg-slate-50')}
                  title={g.nome ?? undefined}
                >
                  {g.nome}
                </div>
              ))}
            </div>
          )}
          <div className="flex h-[38px] border-b-2 border-borda-forte" role="row">
            <div style={{ width: LARGURA_MARCA }} className="sticky left-0 z-10 flex shrink-0 items-center border-r border-borda bg-slate-50 pl-2">
              {aoSelecionarTodas && (
                <CaixaSelecao
                  marcada={linhas.length > 0 && !!selecao && linhas.every((l) => selecao.has(l.id))}
                  parcial={!!selecao && selecao.size > 0 && !linhas.every((l) => selecao.has(l.id)) && linhas.some((l) => selecao.has(l.id))}
                  aoMudar={(v) => aoSelecionarTodas(v)}
                  rotulo={linhas.length > 0 && !!selecao && linhas.every((l) => selecao.has(l.id)) ? 'Desmarcar todas as linhas da tela' : 'Marcar todas as linhas da tela'}
                />
              )}
            </div>
            {colunas.map((c) => {
              const ativo = ordenacao?.chave === c.chave;
              const filtrada = (filtros[c.chave]?.length ?? 0) > 0;
              return (
                <div
                  key={c.chave}
                  role="columnheader"
                  style={{ width: c.largura, left: c.fixa ? esquerdas[c.chave] : undefined }}
                  className={cn('group flex shrink-0 items-center gap-1 border-r border-borda bg-slate-50 px-2 text-[11px] font-semibold text-texto', c.fixa && 'sticky z-10')}
                  title={[c.rotulo, c.descricao].filter(Boolean).join(' — ')}
                >
                  <button
                    onClick={() => aoOrdenar(ativo ? (ordenacao!.asc ? { chave: c.chave, asc: false } : null) : { chave: c.chave, asc: true })}
                    className="flex min-w-0 flex-1 items-center gap-1 text-left"
                  >
                    <span className="truncate">{c.rotulo}</span>
                    {c.somente_leitura && c.tipo !== 'soma' && c.tipo !== 'prazo' && c.tipo !== 'referencia' && <Lock className="h-3 w-3 shrink-0 text-texto-fraco" />}
                    {ativo && (ordenacao!.asc ? <ArrowUp className="h-3 w-3 shrink-0 text-marca-600" /> : <ArrowDown className="h-3 w-3 shrink-0 text-marca-600" />)}
                  </button>
                  {c.tipo !== 'longo' && c.tipo !== 'segredo' && (
                    <button
                      ref={(el) => {
                        ancoras.current[c.chave] = el;
                      }}
                      onClick={() => setFiltroAberto(filtroAberto === c.chave ? null : c.chave)}
                      className={cn('shrink-0 rounded p-0.5', filtrada ? 'bg-marca-100 text-marca-700' : 'text-texto-fraco opacity-0 hover:bg-slate-200 group-hover:opacity-100')}
                      aria-label={`Filtrar ${c.rotulo}`}
                    >
                      <Filter className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Linhas visíveis */}
        {linhas.slice(primeira, ultima).map((l, i) => (
          <LinhaGrade
            key={l.id}
            linha={l}
            indice={primeira + i}
            topo={alturaCabecalho + (primeira + i) * ALTURA_LINHA}
            colunas={colunas}
            esquerdas={esquerdas}
            largura={larguraTotal}
            destaque={linhaEmDestaque === l.empresa_id || linhaEmDestaque === l.id}
            larguraMarca={LARGURA_MARCA}
            selecionada={!!selecao?.has(l.id)}
            aoSelecionar={aoSelecionar}
            aoSalvar={aoSalvar}
            aoAbrir={aoAbrirLinha}
            aoRevelar={aoRevelar}
          />
        ))}
      </div>

      {filtroAberto && (
        <FiltroColuna
          ancora={{ current: ancoras.current[filtroAberto] ?? null }}
          coluna={colunas.find((c) => c.chave === filtroAberto)!}
          linhas={linhas}
          selecionados={filtros[filtroAberto] ?? []}
          aoMudar={(v) => aoFiltrar(filtroAberto, v)}
          aoFechar={() => setFiltroAberto(null)}
        />
      )}
    </div>
    </div>
  );
}

const LinhaGrade = memo(function LinhaGrade({
  linha,
  indice,
  topo,
  colunas,
  esquerdas,
  largura,
  destaque,
  larguraMarca,
  selecionada,
  aoSelecionar,
  aoSalvar,
  aoAbrir,
  aoRevelar,
}: {
  linha: LinhaContabil;
  indice: number;
  topo: number;
  colunas: ColunaContabil[];
  esquerdas: Record<string, number>;
  largura: number;
  destaque: boolean;
  larguraMarca: number;
  selecionada: boolean;
  aoSelecionar?: (linha: LinhaContabil, intervalo: boolean) => void;
  aoSalvar: (linha: LinhaContabil, coluna: ColunaContabil, valor: ValorCelula) => Promise<unknown>;
  aoAbrir: (linha: LinhaContabil) => void;
  aoRevelar: (linha: LinhaContabil, coluna: ColunaContabil) => Promise<string | null>;
}) {
  const cat = categoriaDe(linha.categoria);
  const fundo = selecionada ? '#fdf2f4' : linha.categoria && linha.categoria !== 'ativa' ? cat.fundo : indice % 2 ? '#fbfbfc' : '#ffffff';
  const abrir = (
    <button
      onClick={() => aoAbrir(linha)}
      style={aoSelecionar ? undefined : { width: larguraMarca, background: fundo }}
      className={cn('flex shrink-0 items-center justify-center hover:bg-marca-50', aoSelecionar ? 'h-full flex-1' : 'sticky left-0 z-[5] border-r border-borda')}
      title={`${cat.rotulo}${linha.legalizacao?.situacao === 'inativa' ? ' · inativa na Legalização' : ''} — abrir ficha`}
      aria-label="Abrir ficha da linha"
    >
      <span className="h-4 w-1.5 rounded-full" style={{ background: linha.cor ?? cat.cor }} />
    </button>
  );
  return (
    <div
      role="row"
      aria-rowindex={indice + 1}
      aria-selected={aoSelecionar ? selecionada : undefined}
      className={cn('absolute left-0 flex border-b border-slate-100 text-xs', destaque && 'outline outline-2 -outline-offset-2 outline-marca-400')}
      style={{ top: topo, height: ALTURA_LINHA, width: largura, background: fundo }}
    >
      {aoSelecionar ? (
        <div style={{ width: larguraMarca, background: fundo }} className="sticky left-0 z-[5] flex shrink-0 items-center border-r border-borda pl-2">
          <CaixaSelecao marcada={selecionada} aoMudar={(_, shift) => aoSelecionar(linha, shift)} rotulo={selecionada ? 'Desmarcar a linha' : 'Marcar a linha (Shift marca o intervalo)'} />
          {abrir}
        </div>
      ) : (
        abrir
      )}
      {colunas.map((c) => (
        <Celula
          key={c.chave}
          linha={linha}
          coluna={c}
          esquerda={c.fixa ? esquerdas[c.chave] : undefined}
          fundo={fundo}
          aoSalvar={aoSalvar}
          aoRevelar={aoRevelar}
        />
      ))}
    </div>
  );
});

function Celula({
  linha,
  coluna: c,
  esquerda,
  fundo,
  aoSalvar,
  aoRevelar,
}: {
  linha: LinhaContabil;
  coluna: ColunaContabil;
  esquerda?: number;
  fundo: string;
  aoSalvar: (linha: LinhaContabil, coluna: ColunaContabil, valor: ValorCelula) => Promise<unknown>;
  aoRevelar: (linha: LinhaContabil, coluna: ColunaContabil) => Promise<string | null>;
}) {
  const [editando, setEditando] = useState(false);
  const [revelado, setRevelado] = useState<string | null>(null);
  const valor = valorDaCelula(linha, c);
  const texto = textoDoValor(c, valor);
  const nota = linha.notas?.[c.chave];
  const formula = linha.formulas?.[c.chave];
  const editavel = !c.somente_leitura && !['soma', 'prazo', 'referencia', 'acumulado'].includes(c.tipo);
  const estilo = { width: c.largura, left: esquerda, background: esquerda !== undefined ? fundo : undefined } as React.CSSProperties;

  useEffect(() => {
    if (!revelado) return;
    const t = setTimeout(() => setRevelado(null), 20_000);
    return () => clearTimeout(t);
  }, [revelado]);

  if (editando) {
    return (
      <div role="gridcell" style={estilo} className={cn('relative shrink-0 border-r border-marca-400', esquerda !== undefined && 'sticky z-[4]')}>
        <EditorCelula
          coluna={c}
          valor={valor}
          formula={formula}
          aoConfirmar={async (v) => {
            setEditando(false);
            if (formula && v === formula) return;
            if (formula && v === null) {
              await aoSalvar(linha, c, null);
              return;
            }
            if (v !== valor && !(v === null && (valor === null || valor === ''))) await aoSalvar(linha, c, v);
          }}
          aoCancelar={() => setEditando(false)}
        />
      </div>
    );
  }

  const conteudo =
    c.tipo === 'segredo' ? (
      <span className="flex min-w-0 items-center gap-1">
        <span className="truncate font-mono">{revelado ?? texto}</span>
        {texto && !revelado && (
          <button
            onClick={async (e) => {
              e.stopPropagation();
              setRevelado(await aoRevelar(linha, c));
            }}
            className="shrink-0 rounded p-0.5 text-texto-fraco hover:bg-slate-100 hover:text-texto"
            title="Revelar (fica registrado na auditoria)"
            aria-label={`Revelar ${c.rotulo}`}
          >
            <Eye className="h-3 w-3" />
          </button>
        )}
      </span>
    ) : c.tipo === 'status' && texto ? (
      <span className={cn('truncate rounded px-1.5 py-0.5 text-[11px] font-medium', tomDoStatus(valor))}>{texto}</span>
    ) : (
      <span className={cn('truncate', (c.tipo === 'moeda' || c.tipo === 'soma' || c.tipo === 'numero') && typeof valor === 'number' && 'ml-auto tabular-nums', c.campo_empresa === 'razao_social' && 'font-medium text-texto', (c.tipo === 'soma' || c.tipo === 'prazo') && 'font-semibold')}>
        {texto}
      </span>
    );

  return (
    <div
      role="gridcell"
      tabIndex={-1}
      style={estilo}
      onDoubleClick={() => editavel && setEditando(true)}
      onKeyDown={(e) => {
        if (editavel && (e.key === 'Enter' || e.key === 'F2')) setEditando(true);
      }}
      className={cn(
        'relative flex shrink-0 items-center border-r border-slate-100 px-2 text-texto-suave',
        esquerda !== undefined && 'sticky z-[4] border-r-borda',
        editavel ? 'cursor-cell hover:bg-marca-50/40' : 'cursor-default',
      )}
      title={[texto, formula ? `Fórmula: ${formula}` : '', nota ? `Nota: ${nota}` : '', c.tipo === 'prazo' && texto ? 'Calculado pela data da baixa e pela tributação' : ''].filter(Boolean).join('\n') || undefined}
    >
      {formula && <span className="mr-1 shrink-0 font-serif text-[11px] italic text-marca-600" aria-label="Célula com fórmula">ƒ</span>}
      {conteudo}
      {nota && <span className="absolute right-0 top-0 h-0 w-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-alerta" aria-label="Tem nota" />}
    </div>
  );
}

/** Caixa de seleção da linha (Shift + clique marca o intervalo desde a última). */
function CaixaSelecao({
  marcada,
  parcial = false,
  aoMudar,
  rotulo,
}: {
  marcada: boolean;
  parcial?: boolean;
  aoMudar: (marcar: boolean, shift: boolean) => void;
  rotulo: string;
}) {
  return (
    <input
      type="checkbox"
      checked={marcada}
      ref={(el) => {
        if (el) el.indeterminate = parcial;
      }}
      onClick={(e) => {
        e.stopPropagation();
        aoMudar(!marcada, e.shiftKey);
      }}
      onChange={() => undefined}
      className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-marca-700"
      aria-label={rotulo}
      title={rotulo}
      data-sem-rastreio
    />
  );
}

function EditorCelula({
  coluna: c,
  valor,
  formula,
  aoConfirmar,
  aoCancelar,
}: {
  coluna: ColunaContabil;
  valor: ValorCelula;
  formula?: string;
  aoConfirmar: (v: ValorCelula) => void;
  aoCancelar: () => void;
}) {
  const inicial = formula ?? (valor === null || valor === undefined ? '' : c.tipo === 'moeda' && typeof valor === 'number' ? String(valor).replace('.', ',') : String(valor));
  const [texto, setTexto] = useState(inicial);
  const entrada = useRef<HTMLInputElement | HTMLSelectElement | null>(null);
  useEffect(() => {
    entrada.current?.focus();
    if (entrada.current instanceof HTMLInputElement) entrada.current.select();
  }, []);

  // "=…" é fórmula: vai como texto e quem grava calcula.
  const confirmar = (t = texto) => aoConfirmar(ehFormula(t) ? t.trim() : c.tipo === 'data' || c.tipo === 'mes' ? (t || null) : lerEntrada(c, t));
  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmar();
    } else if (e.key === 'Escape') aoCancelar();
  };
  const classe = 'h-full w-full bg-white px-2 text-xs text-texto outline-none ring-2 ring-inset ring-marca-400';

  if ((c.tipo === 'lista' || c.tipo === 'status') && c.opcoes.length && !ehFormula(texto)) {
    const opcoes = inicial && !c.opcoes.includes(inicial) ? [inicial, ...c.opcoes] : c.opcoes;
    return (
      <>
        <input
          ref={(el) => {
            entrada.current = el;
          }}
          list={`opcoes-${c.chave}`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => confirmar()}
          onKeyDown={teclas}
          className={classe}
          aria-label={c.rotulo}
          placeholder="Escolha ou digite…"
        />
        <datalist id={`opcoes-${c.chave}`}>
          {opcoes.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      </>
    );
  }
  return (
    <input
      ref={(el) => {
        entrada.current = el;
      }}
      type={formula || ehFormula(texto) ? 'text' : c.tipo === 'data' ? 'date' : c.tipo === 'mes' ? 'month' : 'text'}
      inputMode={(c.tipo === 'moeda' || c.tipo === 'numero') && !ehFormula(texto) ? 'decimal' : undefined}
      placeholder={c.tipo === 'moeda' || c.tipo === 'numero' ? 'valor ou =fórmula' : undefined}
      value={texto}
      maxLength={c.tipo === 'longo' ? 5000 : 500}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => confirmar()}
      onKeyDown={teclas}
      className={classe}
      aria-label={c.rotulo}
    />
  );
}

function FiltroColuna({
  ancora,
  coluna,
  linhas,
  selecionados,
  aoMudar,
  aoFechar,
}: {
  ancora: React.RefObject<HTMLElement | null>;
  coluna: ColunaContabil;
  linhas: LinhaContabil[];
  selecionados: string[];
  aoMudar: (v: string[]) => void;
  aoFechar: () => void;
}) {
  const [busca, setBusca] = useState('');
  const valores = useMemo(() => {
    const cont = new Map<string, number>();
    for (const l of linhas) {
      const t = textoDoValor(coluna, valorDaCelula(l, coluna)) || '(vazio)';
      cont.set(t, (cont.get(t) ?? 0) + 1);
    }
    return [...cont.entries()].sort((a, b) => comparar(a[0], b[0]));
  }, [linhas, coluna]);
  const visiveis = valores.filter(([v]) => !busca || normalizar(v).includes(normalizar(busca)));
  const alternar = (v: string) => aoMudar(selecionados.includes(v) ? selecionados.filter((x) => x !== v) : [...selecionados, v]);

  return (
    <Popover ancora={ancora} aberto aoFechar={aoFechar} largura={260}>
      <div className="border-b border-borda p-2">
        <p className="mb-1.5 px-1 text-xs font-semibold text-texto">{coluna.rotulo}</p>
        <input
          autoFocus
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar valor…"
          className="h-8 w-full rounded-md border border-borda-forte px-2 text-xs outline-none focus:border-marca-500"
        />
      </div>
      <ul className="max-h-64 min-h-0 flex-1 overflow-y-auto py-1">
        {visiveis.map(([v, n]) => (
          <li key={v}>
            <button onClick={() => alternar(v)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-superficie">
              <span className={cn('flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border', selecionados.includes(v) ? 'border-marca-600 bg-marca-600 text-white' : 'border-borda-forte')}>
                {selecionados.includes(v) && <Check className="h-2.5 w-2.5" />}
              </span>
              <span className="min-w-0 flex-1 truncate">{v}</span>
              <span className="tabular-nums text-texto-fraco">{n}</span>
            </button>
          </li>
        ))}
      </ul>
      {selecionados.length > 0 && (
        <div className="border-t border-borda p-2">
          <button onClick={() => aoMudar([])} className="flex items-center gap-1 text-xs font-medium text-marca-700 hover:underline">
            <X className="h-3 w-3" /> Limpar filtro
          </button>
        </div>
      )}
    </Popover>
  );
}
