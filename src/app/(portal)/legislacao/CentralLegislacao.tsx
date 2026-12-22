'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowDownUp, Bookmark, FileText, Filter, Paperclip, Pin, Plus, Scale, Search, Trash2, X } from 'lucide-react';

import { EditorNorma } from '@/app/(portal)/legislacao/EditorNorma';
import { FichaNorma } from '@/app/(portal)/legislacao/FichaNorma';
import { Botao, EstadoVazio, Selo, cn } from '@/components/ui';
import {
  ESFERAS,
  SITUACOES,
  TIPOS_NORMA,
  UFS,
  abrangencia,
  citacao,
  dataCurta,
  normalizar,
  rotuloTipoNorma,
  situacaoDe,
  textoLocal,
  type ResumoNorma,
} from '@/lib/legislacao';
import { criarClienteNavegador } from '@/lib/supabase/client';

type Mostrar = 'todos' | 'salvos' | 'fixados' | 'lixeira';
type Ordem = 'recentes' | 'publicacao' | 'titulo' | 'vistos';

const ORDENS: { valor: Ordem; rotulo: string }[] = [
  { valor: 'recentes', rotulo: 'Atualizados por último' },
  { valor: 'publicacao', rotulo: 'Data de publicação' },
  { valor: 'titulo', rotulo: 'Título (A–Z)' },
  { valor: 'vistos', rotulo: 'Mais consultados' },
];

export function CentralLegislacao({
  meuId,
  podeEditar,
  podeExcluir,
  normasIniciais,
  favoritosIniciais,
}: {
  meuId: string;
  podeEditar: boolean;
  podeExcluir: boolean;
  normasIniciais: ResumoNorma[];
  favoritosIniciais: string[];
}) {
  const router = useRouter();
  const parametros = useSearchParams();
  const supabase = useMemo(() => criarClienteNavegador(), []);

  const [normas, setNormas] = useState(normasIniciais);
  const [favoritos, setFavoritos] = useState(() => new Set(favoritosIniciais));
  const [termo, setTermo] = useState('');
  const [noTexto, setNoTexto] = useState<Set<string> | null>(null);
  const [buscandoTexto, setBuscandoTexto] = useState(false);
  const [mostrar, setMostrar] = useState<Mostrar>('todos');
  const [tipo, setTipo] = useState('');
  const [esfera, setEsfera] = useState('');
  const [uf, setUf] = useState('');
  const [situacao, setSituacao] = useState('');
  const [area, setArea] = useState('');
  const [assunto, setAssunto] = useState('');
  const [ordem, setOrdem] = useState<Ordem>('recentes');
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  const [aberta, setAberta] = useState<string | null>(parametros.get('item'));
  const [editando, setEditando] = useState<{ id: string | null } | null>(null);

  useEffect(() => setNormas(normasIniciais), [normasIniciais]);

  // ?item= (busca global, link copiado) abre a ficha.
  useEffect(() => {
    const item = parametros.get('item');
    if (item) setAberta(item);
  }, [parametros]);

  function abrir(id: string | null) {
    setAberta(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('item', id);
    else url.searchParams.delete('item');
    window.history.replaceState(null, '', url.toString());
  }

  // Busca no texto completo (que não vem na lista): vai ao banco, com atraso.
  useEffect(() => {
    const palavras = normalizar(termo).split(/\s+/).filter((p) => p.length >= 2);
    if (normalizar(termo).trim().length < 3 || !palavras.length) {
      setNoTexto(null);
      return;
    }
    let ativo = true;
    setBuscandoTexto(true);
    const t = setTimeout(async () => {
      let consulta = supabase.from('legislacao_normas').select('id').limit(500);
      for (const p of palavras.slice(0, 6)) consulta = consulta.like('texto_busca', `%${p.replace(/[%_\\]/g, '')}%`);
      const { data } = await consulta;
      if (!ativo) return;
      setNoTexto(new Set(((data ?? []) as { id: string }[]).map((d) => d.id)));
      setBuscandoTexto(false);
    }, 350);
    return () => {
      ativo = false;
      clearTimeout(t);
    };
  }, [termo, supabase]);

  const ativas = useMemo(() => normas.filter((n) => !n.excluida_em), [normas]);
  const naLixeira = useMemo(() => normas.filter((n) => n.excluida_em), [normas]);
  const locais = useMemo(() => new Map(normas.map((n) => [n.id, textoLocal(n)])), [normas]);

  const base = mostrar === 'lixeira' ? naLixeira : ativas;

  const filtradas = useMemo(() => {
    const palavras = normalizar(termo).split(/\s+/).filter(Boolean);
    const lista = base.filter((n) => {
      if (mostrar === 'salvos' && !favoritos.has(n.id)) return false;
      if (mostrar === 'fixados' && !n.fixada) return false;
      if (tipo && n.tipo !== tipo) return false;
      if (esfera && n.esfera !== esfera) return false;
      if (uf && n.uf !== uf) return false;
      if (situacao && n.situacao !== situacao) return false;
      if (area && !n.areas.includes(area)) return false;
      if (assunto && !n.assuntos.includes(assunto)) return false;
      if (palavras.length) {
        const local = locais.get(n.id) ?? '';
        const achouLocal = palavras.every((p) => local.includes(p));
        if (!achouLocal && !noTexto?.has(n.id)) return false;
      }
      return true;
    });
    const porData = (d: string | null) => d ?? '0000';
    return lista.sort((a, b) => {
      if (mostrar !== 'lixeira' && a.fixada !== b.fixada) return a.fixada ? -1 : 1;
      switch (ordem) {
        case 'publicacao':
          return porData(b.data_publicacao).localeCompare(porData(a.data_publicacao)) || a.titulo.localeCompare(b.titulo, 'pt-BR');
        case 'titulo':
          return a.titulo.localeCompare(b.titulo, 'pt-BR');
        case 'vistos':
          return b.visualizacoes - a.visualizacoes;
        default:
          return b.updated_at.localeCompare(a.updated_at);
      }
    });
  }, [base, mostrar, favoritos, tipo, esfera, uf, situacao, area, assunto, termo, locais, noTexto, ordem]);

  // Contagens dos filtros (sobre o que está sendo mostrado, antes dos filtros).
  const contagem = useCallback(
    (campo: (n: ResumoNorma) => string | string[] | null) => {
      const m = new Map<string, number>();
      for (const n of base) {
        const v = campo(n);
        for (const x of Array.isArray(v) ? v : v ? [v] : []) m.set(x, (m.get(x) ?? 0) + 1);
      }
      return m;
    },
    [base],
  );
  const porTipo = useMemo(() => contagem((n) => n.tipo), [contagem]);
  const porArea = useMemo(() => contagem((n) => n.areas), [contagem]);
  const porAssunto = useMemo(() => [...contagem((n) => n.assuntos).entries()].sort((a, b) => b[1] - a[1]).slice(0, 24), [contagem]);
  const ufsUsadas = useMemo(() => UFS.filter((u) => base.some((n) => n.uf === u)), [base]);

  const temFiltro = !!(tipo || esfera || uf || situacao || area || assunto);
  const limpar = () => {
    setTipo('');
    setEsfera('');
    setUf('');
    setSituacao('');
    setArea('');
    setAssunto('');
  };

  /* -------------------------------------------------------- atualizações */

  const aoSalvar = useCallback(
    (n: ResumoNorma) => {
      setNormas((lista) => (lista.some((x) => x.id === n.id) ? lista.map((x) => (x.id === n.id ? n : x)) : [n, ...lista]));
      router.refresh();
    },
    [router],
  );

  async function alternarFavorito(id: string) {
    const salvo = favoritos.has(id);
    setFavoritos((s) => {
      const n = new Set(s);
      if (salvo) n.delete(id);
      else n.add(id);
      return n;
    });
    const { error } = salvo
      ? await supabase.from('legislacao_favoritos').delete().eq('usuario_id', meuId).eq('norma_id', id)
      : await supabase.from('legislacao_favoritos').insert({ usuario_id: meuId, norma_id: id });
    if (error) {
      setFavoritos((s) => {
        const n = new Set(s);
        if (salvo) n.add(id);
        else n.delete(id);
        return n;
      });
    }
  }

  const resumoAberto = normas.find((n) => n.id === aberta) ?? null;

  /* ------------------------------------------------------------ tela */

  const filtros = (
    <div className="space-y-5">
      <Grupo titulo="Mostrar">
        <div className="flex flex-col gap-0.5">
          {(
            [
              ['todos', 'Tudo', Scale, ativas.length],
              ['salvos', 'Meus salvos', Bookmark, ativas.filter((n) => favoritos.has(n.id)).length],
              ['fixados', 'Fixados pela equipe', Pin, ativas.filter((n) => n.fixada).length],
              ...(podeExcluir ? ([['lixeira', 'Lixeira', Trash2, naLixeira.length]] as const) : []),
            ] as const
          ).map(([valor, rotulo, Icone, n]) => (
            <button
              key={valor}
              type="button"
              onClick={() => setMostrar(valor as Mostrar)}
              className={cn(
                'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm',
                mostrar === valor ? 'bg-marca-50 font-medium text-marca-800' : 'text-texto-suave hover:bg-superficie hover:text-texto',
              )}
            >
              <Icone className="h-4 w-4" /> <span className="flex-1">{rotulo}</span>
              <span className="text-xs tabular-nums text-texto-fraco">{n}</span>
            </button>
          ))}
        </div>
      </Grupo>

      <Grupo titulo="Tipo">
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="h-9 w-full rounded-lg border border-borda bg-white px-2 text-sm" aria-label="Filtrar por tipo">
          <option value="">Todos os tipos</option>
          {(['Legislação', 'Atos da administração', 'Ajuda e uso interno'] as const).map((g) => (
            <optgroup key={g} label={g}>
              {TIPOS_NORMA.filter((t) => t.grupo === g).map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.rotulo}
                  {porTipo.get(t.valor) ? ` (${porTipo.get(t.valor)})` : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Grupo>

      <Grupo titulo="Onde vale">
        <div className="grid grid-cols-2 gap-2">
          <select value={esfera} onChange={(e) => setEsfera(e.target.value)} className="h-9 rounded-lg border border-borda bg-white px-2 text-sm" aria-label="Filtrar por esfera">
            <option value="">Todas</option>
            {ESFERAS.map((e) => (
              <option key={e.valor} value={e.valor}>{e.rotulo}</option>
            ))}
          </select>
          <select value={uf} onChange={(e) => setUf(e.target.value)} className="h-9 rounded-lg border border-borda bg-white px-2 text-sm" aria-label="Filtrar por UF" disabled={!ufsUsadas.length}>
            <option value="">UF</option>
            {ufsUsadas.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>
      </Grupo>

      <Grupo titulo="Situação">
        <div className="flex flex-wrap gap-1.5">
          {SITUACOES.map((s) => (
            <Chip key={s.valor} ativo={situacao === s.valor} onClick={() => setSituacao(situacao === s.valor ? '' : s.valor)}>
              {s.rotulo}
            </Chip>
          ))}
        </div>
      </Grupo>

      {porArea.size > 0 && (
        <Grupo titulo="Área">
          <div className="flex flex-wrap gap-1.5">
            {[...porArea.entries()].sort((a, b) => b[1] - a[1]).map(([a, n]) => (
              <Chip key={a} ativo={area === a} onClick={() => setArea(area === a ? '' : a)}>
                {a} <span className="text-texto-fraco">{n}</span>
              </Chip>
            ))}
          </div>
        </Grupo>
      )}

      {porAssunto.length > 0 && (
        <Grupo titulo="Assuntos">
          <div className="flex flex-wrap gap-1.5">
            {porAssunto.map(([a, n]) => (
              <Chip key={a} ativo={assunto === a} onClick={() => setAssunto(assunto === a ? '' : a)}>
                #{a} <span className="text-texto-fraco">{n}</span>
              </Chip>
            ))}
          </div>
        </Grupo>
      )}

      {temFiltro && (
        <button type="button" onClick={limpar} className="text-sm font-medium text-marca-700 hover:underline">
          Limpar filtros
        </button>
      )}
    </div>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="hidden lg:block">{filtros}</aside>

      <section className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full min-w-0 sm:w-auto sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
            <input
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              placeholder="Buscar por título, número, assunto ou trecho do texto…"
              className="h-10 w-full rounded-lg border border-borda bg-white pl-9 pr-9 text-sm outline-none focus:border-marca-400 focus:ring-2 focus:ring-marca-100"
              aria-label="Buscar na Legislação e ajuda"
            />
            {termo && (
              <button type="button" onClick={() => setTermo('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-texto-fraco hover:text-texto" aria-label="Limpar busca">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Botao variante="secundario" className="lg:hidden" onClick={() => setFiltrosAbertos(true)}>
            <Filter className="h-4 w-4" /> Filtros{temFiltro ? ' •' : ''}
          </Botao>
          <label className="flex items-center gap-1.5 text-xs text-texto-suave">
            <ArrowDownUp className="h-3.5 w-3.5" />
            <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} className="h-10 rounded-lg border border-borda bg-white px-2 text-sm text-texto" aria-label="Ordenar">
              {ORDENS.map((o) => (
                <option key={o.valor} value={o.valor}>{o.rotulo}</option>
              ))}
            </select>
          </label>
          {podeEditar && (
            <Botao onClick={() => setEditando({ id: null })}>
              <Plus className="h-4 w-4" /> Adicionar
            </Botao>
          )}
        </div>

        <p className="text-xs text-texto-fraco">
          {filtradas.length} {filtradas.length === 1 ? 'item' : 'itens'}
          {mostrar === 'lixeira' ? ' na lixeira' : ''}
          {buscandoTexto && ' · procurando também no texto completo…'}
          {' · '}O conteúdo é cadastrado pela equipe: confira sempre a redação e a vigência na fonte oficial.
        </p>

        {filtradas.length === 0 ? (
          <div className="rounded-xl border border-dashed border-borda bg-white">
            <EstadoVazio
              icone={<Scale className="h-5 w-5" />}
              titulo={normas.length === 0 ? 'Nenhum item cadastrado ainda' : 'Nada encontrado'}
              descricao={
                normas.length === 0
                  ? podeEditar
                    ? 'Comece adicionando uma lei, uma instrução normativa ou um manual — com o texto, o link oficial e os arquivos (PDF, prints).'
                    : 'Quando a equipe cadastrar leis, normas e manuais, eles aparecem aqui.'
                  : 'Tente outras palavras ou limpe os filtros.'
              }
              acao={
                normas.length === 0 && podeEditar ? (
                  <Botao onClick={() => setEditando({ id: null })}>
                    <Plus className="h-4 w-4" /> Adicionar o primeiro
                  </Botao>
                ) : temFiltro ? (
                  <Botao variante="secundario" onClick={limpar}>Limpar filtros</Botao>
                ) : undefined
              }
            />
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filtradas.map((n) => {
              const sit = situacaoDe(n.situacao);
              const soNoTexto = !!termo && !normalizar(termo).split(/\s+/).filter(Boolean).every((p) => (locais.get(n.id) ?? '').includes(p));
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => abrir(n.id)}
                    className={cn(
                      'block w-full rounded-xl border bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-marca-300 hover:shadow-sm',
                      n.fixada && mostrar !== 'lixeira' ? 'border-marca-200' : 'border-borda',
                      aberta === n.id && 'ring-2 ring-marca-200',
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-texto-suave">
                      {n.fixada && <Pin className="h-3.5 w-3.5 text-marca-600" aria-label="Fixado" />}
                      <span className="font-semibold text-marca-800">{citacao(n)}</span>
                      <span>· {abrangencia(n)}</span>
                      {n.orgao && <span>· {n.orgao}</span>}
                      {n.data_publicacao && <span>· {dataCurta(n.data_publicacao)}</span>}
                      <span className="ml-auto flex items-center gap-1.5">
                        {n.situacao !== 'vigente' && <Selo tom={sit.tom}>{sit.rotulo}</Selo>}
                        {favoritos.has(n.id) && <Bookmark className="h-3.5 w-3.5 fill-current text-marca-600" aria-label="Salvo" />}
                      </span>
                    </div>
                    <h3 className="mt-1 text-[15px] font-semibold leading-snug text-texto">{n.titulo}</h3>
                    {n.ementa && <p className="mt-1 line-clamp-2 text-sm text-texto-suave">{n.ementa}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {n.areas.map((a) => (
                        <span key={a} className="rounded-full bg-slate-100 px-2 py-0.5 text-texto-suave">{a}</span>
                      ))}
                      {n.assuntos.slice(0, 6).map((a) => (
                        <span key={a} className="text-marca-700">#{a}</span>
                      ))}
                      {n.anexos.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-texto-fraco">
                          <Paperclip className="h-3 w-3" /> {n.anexos.length}
                        </span>
                      )}
                      {soNoTexto && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
                          <FileText className="h-3 w-3" /> encontrado no texto
                        </span>
                      )}
                      {mostrar === 'lixeira' && n.excluida_em && <span className="text-erro">na lixeira desde {new Date(n.excluida_em).toLocaleDateString('pt-BR')}</span>}
                      <span className="ml-auto text-texto-fraco">{rotuloTipoNorma(n.tipo)}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Filtros no celular */}
      {filtrosAbertos && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30 lg:hidden" onMouseDown={(e) => e.target === e.currentTarget && setFiltrosAbertos(false)}>
          <div className="h-full w-full max-w-xs overflow-y-auto bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold text-texto">Filtros</h2>
              <Botao variante="fantasma" tamanho="icone" onClick={() => setFiltrosAbertos(false)} aria-label="Fechar filtros">
                <X className="h-4 w-4" />
              </Botao>
            </div>
            {filtros}
          </div>
        </div>
      )}

      {aberta && (
        <FichaNorma
          key={aberta}
          id={aberta}
          resumo={resumoAberto}
          termo={termo}
          salvo={favoritos.has(aberta)}
          podeEditar={podeEditar}
          podeExcluir={podeExcluir}
          aoFechar={() => abrir(null)}
          aoAlternarSalvo={() => void alternarFavorito(aberta)}
          aoEditar={() => setEditando({ id: aberta })}
          aoMudar={aoSalvar}
        />
      )}

      {editando && (
        <EditorNorma
          id={editando.id}
          aoFechar={() => setEditando(null)}
          aoSalvar={(n) => {
            aoSalvar(n);
            setEditando(null);
            abrir(n.id);
          }}
        />
      )}
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">{titulo}</h3>
      {children}
    </div>
  );
}

function Chip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition',
        ativo ? 'border-marca-400 bg-marca-50 font-medium text-marca-800' : 'border-borda text-texto-suave hover:bg-superficie hover:text-texto',
      )}
    >
      {children}
    </button>
  );
}
