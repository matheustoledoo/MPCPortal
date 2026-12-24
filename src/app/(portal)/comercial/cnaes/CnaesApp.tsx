'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { useRouter } from 'next/navigation';
import { Calculator, Check, ChevronDown, Copy, CopyPlus, EyeOff, ExternalLink, FileSignature, Hash, Layers, ListPlus, Loader2, PencilLine, Plus, Search, Undo2, X } from 'lucide-react';

import { EditorPacote, type RascunhoPacote } from '@/app/(portal)/comercial/cnaes/EditorPacote';
import { SeloAnexo, useCnaes } from '@/components/comercial/BuscaCnae';
import { AvisoCaixa, LinkBotao, MenuMais, copiarTexto } from '@/components/comercial/Pecas';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, Cartao, Modal, Selo, cn, useAvisos } from '@/components/ui';
import { atividadeQueCasa, buscarSubclasses, cnaePrincipal, formatarCnae, linkIbge, rotuloAnexos, soDigitos, textoCnaes, type Subclasse } from '@/lib/comercial/cnae';
import { chaveTexto, mensagemErro } from '@/lib/comercial/comum';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { ItemCnae, PacoteCnae, PermissoesComercial } from '@/types/comercial';

const SEM_AREA = 'Sem área';
const PASSO = 40;

/** Anexos presentes no pacote, na ordem, para o resumo do cartão. */
const anexosDoPacote = (p: PacoteCnae) => { const s = new Set(p.itens.flatMap((i) => i.anexos ?? [])); return ['I', 'II', 'III', 'IV', 'V'].filter((x) => s.has(x)); };

/**
 * CNAEs: pacotes montados pelo escritório e a lista oficial do IBGE na mesma
 * busca. O que for marcado vira lista para copiar, proposta ou pacote novo.
 */
export function CnaesApp({ iniciais, kits, permissoes, abrir, buscaInicial }: { iniciais: PacoteCnae[]; kits: { nome: string; cnae_pacote_id: string }[]; permissoes: PermissoesComercial; abrir: string | null; buscaInicial: string }) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const { ibge, pacotes, setPacotes, uso, erro, carregando } = useCnaes(iniciais);
  const [termo, setTermo] = useState(buscaInicial);
  const [area, setArea] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<'conferir' | 'inativos' | null>(null);
  const [aberto, setAberto] = useState<string | null>(iniciais.some((p) => p.id === abrir) ? abrir : null);
  const [edicao, setEdicao] = useState<RascunhoPacote | null>(null);
  const [selecao, setSelecao] = useState<ItemCnae[]>([]);
  const [expandido, setExpandido] = useState<string | null>(null);
  const [limite, setLimite] = useState(PASSO);

  const ativos = useMemo(() => pacotes.filter((p) => p.ativo), [pacotes]);
  const areas = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of ativos) n.set(p.area ?? SEM_AREA, (n.get(p.area ?? SEM_AREA) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  }, [ativos]);
  const aConferir = useMemo(() => ativos.filter((p) => p.itens.some((i) => i.conferir)), [ativos]);
  const inativos = useMemo(() => pacotes.filter((p) => !p.ativo), [pacotes]);

  const t = chaveTexto(termo);
  const buscando = t.length >= 2;
  const achados = useMemo(() => {
    const base = filtro === 'conferir' ? aConferir : filtro === 'inativos' ? inativos : ativos;
    const digitos = soDigitos(t);
    return base
      .filter((p) => (!area || (p.area ?? SEM_AREA) === area) && (!buscando || chaveTexto(p.titulo).includes(t) || p.texto_busca.includes(t) || (digitos.length >= 4 && p.itens.some((i) => soDigitos(i.codigo).startsWith(digitos)))))
      .sort((a, b) => (buscando ? Number(!chaveTexto(a.titulo).includes(t)) - Number(!chaveTexto(b.titulo).includes(t)) : 0) || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  }, [filtro, aConferir, inativos, ativos, area, buscando, t]);
  const resultados = useMemo(() => (buscando ? buscarSubclasses(ibge, termo, 400) : []), [buscando, ibge, termo]);
  const pacotesDoCodigo = useMemo(() => {
    const m = new Map<string, PacoteCnae[]>();
    for (const p of ativos) for (const c of new Set(p.itens.map((i) => soDigitos(i.codigo)))) m.set(c, [...(m.get(c) ?? []), p]);
    return m;
  }, [ativos]);

  const detalhe = pacotes.find((p) => p.id === aberto) ?? null;
  const naSelecao = useMemo(() => new Set(selecao.map((i) => soDigitos(i.codigo))), [selecao]);

  // O endereço acompanha o pacote aberto: dá para mandar o link para um colega.
  const abrirPacote = useCallback((id: string | null) => {
    setAberto(id);
    window.history.replaceState(null, '', id ? `/comercial/cnaes?pacote=${id}` : '/comercial/cnaes');
  }, []);
  useEffect(() => setLimite(PASSO), [termo]);

  function juntar(itens: ItemCnae[]) {
    const entram = itens.filter((i) => !naSelecao.has(soDigitos(i.codigo)));
    if (entram.length === 0) { avisar('info', 'Estes CNAEs já estão na seleção.'); return; }
    if (selecao.length + entram.length > 60) { avisar('alerta', 'A seleção aceita até 60 CNAEs.'); return; }
    setSelecao((a) => [...a, ...entram.map((i) => ({ ...i, principal: false }))]);
  }
  const daLista = (s: Subclasse): ItemCnae => ({ codigo: formatarCnae(s.codigo), descricao: s.descricao, anexos: uso.get(s.codigo)?.anexos });
  async function copiar(itens: ItemCnae[]) {
    if (await copiarTexto(textoCnaes(itens))) avisar('sucesso', `${itens.length} ${itens.length === 1 ? 'CNAE copiado' : 'CNAEs copiados'}.`);
    else avisar('erro', 'Não foi possível copiar.');
  }

  async function ativar(p: PacoteCnae, ativo: boolean) {
    const { data, error } = await criarClienteNavegador().from('comercial_cnae_pacotes').update({ ativo }).eq('id', p.id).select('*').single();
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    setPacotes((l) => l.map((x) => (x.id === p.id ? (data as PacoteCnae) : x)));
    avisar('sucesso', ativo ? 'Pacote de volta à lista.' : 'Pacote desativado. Ele continua guardado em “Desativados”.');
    if (!ativo) abrirPacote(null);
  }

  const novoPacote = (itens: ItemCnae[] = []) => setEdicao({ id: null, updated_at: null, titulo: '', area: area === SEM_AREA ? null : area, observacao: '', itens });

  return (
    <>
      <CabecalhoPagina
        titulo="CNAEs"
        descricao="Os pacotes que o escritório já montou e a lista oficial do IBGE, na mesma busca."
        acoes={permissoes.tabelas ? <Botao onClick={() => novoPacote()}><Plus className="h-4 w-4" /> Novo pacote</Botao> : undefined}
      />
      <div className="space-y-5 p-5 sm:p-7">
        <div className="relative max-w-3xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-texto-fraco" />
          <input autoFocus value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="O que a empresa faz? Ex.: dentista, obra, loja de roupas, 8630" aria-label="Procurar CNAE" className="h-12 w-full rounded-xl border border-borda-forte bg-white pl-12 pr-11 text-base shadow-sm placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500" />
          {carregando ? <Loader2 className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-marca-600" /> : termo && <button type="button" onClick={() => setTermo('')} aria-label="Limpar busca" className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-texto-fraco hover:text-texto"><X className="h-4 w-4" /></button>}
        </div>
        {erro && <AvisoCaixa tom="alerta">{erro}</AvisoCaixa>}

        <div className="flex flex-wrap gap-1.5" aria-label="Filtrar pacotes">
          {[['Todas as áreas', ativos.length] as [string, number], ...areas].map(([nome, n], i) => {
            const marcada = !filtro && (i === 0 ? area === null : area === nome);
            return <button key={nome} type="button" aria-pressed={marcada} onClick={() => { setFiltro(null); setArea(i === 0 ? null : area === nome ? null : nome); }} className={cn('rounded-full border px-3 py-1 text-xs font-medium', marcada ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda bg-white text-texto-suave hover:border-marca-300')}>{nome} <span className="tabular-nums opacity-70">{n}</span></button>;
          })}
          {aConferir.length > 0 && <button type="button" aria-pressed={filtro === 'conferir'} onClick={() => { setArea(null); setFiltro(filtro === 'conferir' ? null : 'conferir'); }} className={cn('rounded-full border px-3 py-1 text-xs font-medium', filtro === 'conferir' ? 'border-amber-400 bg-alerta-suave text-alerta' : 'border-amber-200 bg-white text-alerta hover:border-amber-400')}>A conferir <span className="tabular-nums opacity-70">{aConferir.length}</span></button>}
          {permissoes.tabelas && inativos.length > 0 && <button type="button" aria-pressed={filtro === 'inativos'} onClick={() => { setArea(null); setFiltro(filtro === 'inativos' ? null : 'inativos'); }} className={cn('rounded-full border px-3 py-1 text-xs font-medium', filtro === 'inativos' ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda bg-white text-texto-suave hover:border-marca-300')}>Desativados <span className="tabular-nums opacity-70">{inativos.length}</span></button>}
        </div>

        <section aria-label="Pacotes do escritório">
          <h2 className="mb-2.5 text-sm font-semibold text-texto">Pacotes do escritório {buscando && <span className="font-normal text-texto-suave">({achados.length})</span>}</h2>
          {achados.length === 0 ? <p className="rounded-xl border border-dashed border-borda px-4 py-6 text-center text-sm text-texto-suave">{pacotes.length === 0 ? 'Nenhum pacote cadastrado.' : buscando ? 'Nenhum pacote com essa busca. Veja a lista oficial abaixo.' : 'Nenhum pacote neste filtro.'}</p> : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {achados.map((p) => {
                const principal = cnaePrincipal(p.itens);
                const anexos = anexosDoPacote(p);
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => abrirPacote(p.id)} className="flex h-full w-full flex-col rounded-xl border border-borda bg-white p-4 text-left shadow-sm transition-colors hover:border-marca-300">
                      <span className="flex w-full items-start justify-between gap-2"><span className="text-sm font-semibold leading-snug text-texto">{p.titulo}</span><span className="shrink-0 text-xs tabular-nums text-texto-fraco">{p.itens.length} CNAEs</span></span>
                      {principal && <span className="mt-1.5 line-clamp-2 text-xs text-texto-suave"><span className="tabular-nums">{formatarCnae(principal.codigo)}</span> {principal.descricao}</span>}
                      <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                        {anexos.length > 0 && <Selo tom="marca" className="text-[10px]">Anexo {anexos.join(', ')}</Selo>}
                        {kits.filter((k) => k.cnae_pacote_id === p.id).map((k) => <Selo key={k.nome} tom="info" className="text-[10px]">Kit {k.nome}</Selo>)}
                        {p.itens.some((i) => i.conferir) && <Selo tom="alerta" className="text-[10px]">Conferir</Selo>}
                        {p.origem === 'portal' && <Selo className="text-[10px]">criado no portal</Selo>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {buscando && (
          <section aria-label="Lista oficial do IBGE">
            <h2 className="mb-2.5 text-sm font-semibold text-texto">Lista oficial do IBGE <span className="font-normal text-texto-suave">({resultados.length}{resultados.length === 400 ? ' ou mais' : ''})</span></h2>
            {resultados.length === 0 ? <p className="rounded-xl border border-dashed border-borda px-4 py-6 text-center text-sm text-texto-suave">{carregando ? 'Carregando a lista…' : 'Nada na lista oficial. Tente outra palavra ou o código.'}</p> : (
              <Cartao>
                <ul className="divide-y divide-borda">
                  {resultados.slice(0, limite).map((s) => {
                    const tem = naSelecao.has(s.codigo);
                    const usados = pacotesDoCodigo.get(s.codigo) ?? [];
                    const atividade = atividadeQueCasa(s, termo);
                    const mais = expandido === s.codigo;
                    return (
                      <li key={s.codigo}>
                        <div className="flex items-start gap-3 px-4 py-3">
                          <button type="button" aria-expanded={mais} onClick={() => setExpandido(mais ? null : s.codigo)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                            <ChevronDown className={cn('mt-0.5 h-4 w-4 shrink-0 text-texto-fraco transition-transform', !mais && '-rotate-90')} />
                            <span className="min-w-0"><span className="block text-sm text-texto"><span className="font-semibold tabular-nums">{formatarCnae(s.codigo)}</span> {s.descricao}</span>{atividade && !mais && <span className="block truncate text-xs text-texto-suave">Inclui: {atividade}</span>}</span>
                          </button>
                          <SeloAnexo uso={uso.get(s.codigo)} className="hidden shrink-0 sm:block" />
                          <Botao tamanho="sm" variante={tem ? 'sutil' : 'secundario'} className="shrink-0" onClick={() => (tem ? setSelecao((a) => a.filter((i) => soDigitos(i.codigo) !== s.codigo)) : juntar([daLista(s)]))}>{tem ? <><Check className="h-3.5 w-3.5" /> Marcado</> : <><Plus className="h-3.5 w-3.5" /> Marcar</>}</Botao>
                        </div>
                        {mais && (
                          <div className="space-y-3 border-t border-borda bg-superficie/60 px-5 py-4 text-sm sm:pl-11">
                            {s.atividades.length > 0 && <div><p className="text-xs font-medium text-texto-suave">Atividades que entram neste código</p><ul className="mt-1.5 grid gap-x-6 gap-y-0.5 text-xs text-texto sm:grid-cols-2">{s.atividades.map((a) => <li key={a} className="truncate" title={a}>{a}</li>)}</ul></div>}
                            {usados.length > 0 && <div><p className="text-xs font-medium text-texto-suave">Nos pacotes do escritório</p><div className="mt-1.5 flex flex-wrap gap-1.5">{usados.map((p) => <button key={p.id} type="button" onClick={() => abrirPacote(p.id)} className="rounded-full border border-borda bg-white px-2.5 py-0.5 text-xs text-texto hover:border-marca-300">{p.titulo}</button>)}</div></div>}
                            <a href={linkIbge(s.codigo)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-marca-700 hover:underline">Notas explicativas no IBGE <ExternalLink className="h-3 w-3" /></a>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {resultados.length > limite && <div className="border-t border-borda p-3 text-center"><Botao variante="fantasma" tamanho="sm" onClick={() => setLimite((n) => n + PASSO)}>Mostrar mais {Math.min(PASSO, resultados.length - limite)}</Botao></div>}
              </Cartao>
            )}
          </section>
        )}
        <p className="text-xs text-texto-fraco">O anexo é o que o escritório anotou nos pacotes. Atividades do Anexo V passam ao III com Fator R de 28% ou mais: confirme no caso do cliente.</p>
      </div>

      {selecao.length > 0 && (
        <div className="sticky bottom-0 z-30 border-t border-borda bg-white/95 shadow-[0_-6px_20px_rgb(15_23_42/0.08)] backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-5 py-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-texto"><Hash className="h-4 w-4 text-marca-600" /> {selecao.length} {selecao.length === 1 ? 'CNAE marcado' : 'CNAEs marcados'}</span>
            <div className="flex max-h-16 min-w-0 flex-1 flex-wrap gap-1 overflow-y-auto">{selecao.map((i) => <span key={i.codigo} title={i.descricao} className="inline-flex items-center gap-1 rounded-full bg-superficie py-0.5 pl-2.5 pr-1 text-xs tabular-nums text-texto">{formatarCnae(i.codigo)}<button type="button" onClick={() => setSelecao((a) => a.filter((x) => x.codigo !== i.codigo))} aria-label={`Tirar ${formatarCnae(i.codigo)}`} className="rounded-full p-0.5 text-texto-fraco hover:text-erro"><X className="h-3 w-3" /></button></span>)}</div>
            <div className="flex flex-wrap gap-2">
              <Botao variante="fantasma" tamanho="sm" onClick={() => setSelecao([])}>Limpar</Botao>
              <Botao variante="secundario" tamanho="sm" onClick={() => void copiar(selecao)}><Copy className="h-3.5 w-3.5" /> Copiar lista</Botao>
              {permissoes.tabelas && <Botao variante="secundario" tamanho="sm" onClick={() => novoPacote(selecao)}><Layers className="h-3.5 w-3.5" /> Criar pacote</Botao>}
              {permissoes.editar && <Botao tamanho="sm" onClick={() => router.push(`/comercial/propostas/nova?cnaes=${selecao.map((i) => soDigitos(i.codigo)).join('-')}`)}><FileSignature className="h-3.5 w-3.5" /> Usar em proposta</Botao>}
            </div>
          </div>
        </div>
      )}

      {detalhe && !edicao && (
        <Modal
          aberto largura="lg" aoFechar={() => abrirPacote(null)} titulo={detalhe.titulo}
          descricao={`${detalhe.area ?? 'Sem área'} · ${detalhe.itens.length} CNAEs${detalhe.origem === 'planilha' ? ' · da planilha do escritório' : ''}${detalhe.ativo ? '' : ' · desativado'}`}
          rodape={
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              {permissoes.tabelas && (
                <MenuMais itens={[
                  { rotulo: 'Editar pacote', icone: PencilLine, aoClicar: () => setEdicao({ id: detalhe.id, updated_at: detalhe.updated_at, titulo: detalhe.titulo, area: detalhe.area, observacao: detalhe.observacao, itens: detalhe.itens }) },
                  { rotulo: 'Duplicar para outro ramo', icone: CopyPlus, aoClicar: () => setEdicao({ id: null, updated_at: null, titulo: `${detalhe.titulo} (cópia)`, area: detalhe.area, observacao: detalhe.observacao, itens: detalhe.itens }) },
                  detalhe.ativo ? { rotulo: 'Desativar pacote', icone: EyeOff, aoClicar: () => void ativar(detalhe, false), separar: true } : { rotulo: 'Reativar pacote', icone: Undo2, aoClicar: () => void ativar(detalhe, true), separar: true },
                ]} />
              )}
              <Botao variante="secundario" onClick={() => void copiar(detalhe.itens)}><Copy className="h-4 w-4" /> Copiar lista</Botao>
              <Botao variante="secundario" onClick={() => { juntar(detalhe.itens); abrirPacote(null); }}><ListPlus className="h-4 w-4" /> Juntar à seleção</Botao>
              <LinkBotao variante="secundario" href={`/comercial/simulador?pacote=${detalhe.id}`}><Calculator className="h-4 w-4" /> Simular tributos</LinkBotao>
              {permissoes.editar && <LinkBotao href={`/comercial/propostas/nova?pacote=${detalhe.id}`}><FileSignature className="h-4 w-4" /> Usar em proposta</LinkBotao>}
            </div>
          }
        >
          {detalhe.observacao && <AvisoCaixa tom="neutro" className="mb-3">{detalhe.observacao}</AvisoCaixa>}
          <ul className="divide-y divide-borda">
            {detalhe.itens.map((i, k) => {
              const principal = cnaePrincipal(detalhe.itens) === i;
              return (
                <li key={`${i.codigo}-${k}`} className="py-3 first:pt-0">
                  <div className="flex items-start gap-3">
                    <a href={linkIbge(i.codigo)} target="_blank" rel="noreferrer" title="Abrir no IBGE" className="w-24 shrink-0 text-sm font-semibold tabular-nums text-marca-700 hover:underline">{formatarCnae(i.codigo)}</a>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-texto">{i.descricao}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-texto-suave">
                        {principal && <Selo tom="marca" className="text-[10px]">Principal</Selo>}
                        {i.anexos?.length ? <Selo className="text-[10px]">{rotuloAnexos(i.anexos)}</Selo> : null}
                        {i.dispensa && <span title="A planilha do escritório marca este CNAE como “Dispensada *”."><Selo tom="sucesso" className="text-[10px]">Dispensada *</Selo></span>}
                        {i.rt && <span>Resp. técnico: {i.rt}</span>}
                        {i.crea && <span>CREA: {i.crea}</span>}
                        {i.obs && <span>{i.obs}</span>}
                      </p>
                      {i.conferir && <AvisoCaixa tom="alerta" className="mt-2 text-xs">{i.conferir}</AvisoCaixa>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Modal>
      )}

      {edicao && (
        <EditorPacote
          inicial={edicao} ibge={ibge} areas={areas.map(([n]) => n).filter((n) => n !== SEM_AREA)} outros={pacotes} aoFechar={() => setEdicao(null)}
          aoSalvar={(p) => { setPacotes((l) => (l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p])); setEdicao(null); if (!edicao.id && edicao.itens === selecao) setSelecao([]); abrirPacote(p.id); }}
        />
      )}
    </>
  );
}
