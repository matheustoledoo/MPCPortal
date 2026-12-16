'use client';

import { useEffect, useMemo, useState } from 'react';

import { ArrowRight, Repeat, Search, Shuffle, UserRound, Users } from 'lucide-react';

import { useContabil } from '@/components/contabil/MesContabil';
import { Botao, Campo, Carregando, Modal, Selecao, Selo, cn, useAvisos } from '@/components/ui';
import type { CategoriaContabil, PessoaContabil } from '@/lib/contabil';
import { CATEGORIAS_ATIVAS, categoriaDe, normalizar } from '@/lib/contabil';
import { criarClienteNavegador } from '@/lib/supabase/client';

type Empresa = { id: string; codigo: string | null; razao_social: string; categoria: CategoriaContabil; responsavel_id: string | null };
type Modo = 'total' | 'distribuir' | 'manual';

/**
 * Substituir funções: quando alguém sai (ou muda de área), passa a carteira
 * dessa pessoa — empresas em que é responsável e obrigações pendentes — para
 * uma pessoa só, distribui entre várias de forma equilibrada ou escolhe
 * empresa por empresa. Só o administrador do Contábil grava.
 */
export function SubstituirFuncoes({ aberto, aoFechar, deInicial = null }: { aberto: boolean; aoFechar: () => void; deInicial?: string | null }) {
  const { avisar } = useAvisos();
  const { confirmar } = useContabil();
  const supabase = useMemo(() => criarClienteNavegador(), []);
  const [pessoas, setPessoas] = useState<PessoaContabil[] | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [de, setDe] = useState<string | null>(deInicial);
  const [modo, setModo] = useState<Modo>('total');
  const [para, setPara] = useState<string>('');
  const [destinos, setDestinos] = useState<string[]>([]);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [busca, setBusca] = useState('');
  const [obrigacoes, setObrigacoes] = useState(true);
  const [gravando, setGravando] = useState(false);

  async function carregar() {
    const [p, e] = await Promise.all([
      supabase.rpc('contabil_pessoas'),
      supabase.from('contabil_empresas').select('id, codigo, razao_social, categoria, responsavel_id').not('responsavel_id', 'is', null).order('razao_social'),
    ]);
    if (p.error || e.error) return avisar('erro', (p.error ?? e.error)!.message);
    setPessoas((p.data ?? []) as PessoaContabil[]);
    setEmpresas((e.data ?? []) as Empresa[]);
  }

  useEffect(() => {
    if (!aberto) return;
    setDe(deInicial);
    setModo('total');
    setPara('');
    setDestinos([]);
    setManual({});
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, deInicial]);

  const origem = pessoas?.find((p) => p.id === de) ?? null;
  // Quem pode receber: ativo e com acesso ao Contábil (o banco confere de novo).
  const candidatos = (pessoas ?? []).filter((p) => p.ativo && p.id !== de);
  const daOrigem = useMemo(
    () =>
      empresas
        .filter((e) => e.responsavel_id === de)
        .sort((a, b) => Number(CATEGORIAS_ATIVAS.includes(b.categoria)) - Number(CATEGORIAS_ATIVAS.includes(a.categoria)) || a.razao_social.localeCompare(b.razao_social)),
    [empresas, de],
  );

  // Distribuição equilibrada: cada empresa vai para quem está com a menor
  // carteira em andamento no momento (contando o que já recebeu aqui).
  const equilibrado = useMemo(() => {
    const mapa: Record<string, string> = {};
    if (!destinos.length) return mapa;
    const carga = new Map(destinos.map((id) => [id, pessoas?.find((p) => p.id === id)?.carteira ?? 0]));
    for (const e of daOrigem) {
      const ativa = CATEGORIAS_ATIVAS.includes(e.categoria);
      const alvo = [...carga.entries()].sort((a, b) => a[1] - b[1] || destinos.indexOf(a[0]) - destinos.indexOf(b[0]))[0][0];
      mapa[e.id] = alvo;
      if (ativa) carga.set(alvo, (carga.get(alvo) ?? 0) + 1);
    }
    return mapa;
  }, [daOrigem, destinos, pessoas]);

  const mapa: Record<string, string> = useMemo(() => {
    if (modo === 'total') return para ? Object.fromEntries(daOrigem.map((e) => [e.id, para])) : {};
    if (modo === 'distribuir') return equilibrado;
    return Object.fromEntries(Object.entries(manual).filter(([, v]) => v));
  }, [modo, para, daOrigem, equilibrado, manual]);

  const porDestino = useMemo(() => {
    const r = new Map<string, { total: number; ativas: number }>();
    for (const e of daOrigem) {
      const d = mapa[e.id];
      if (!d) continue;
      const x = r.get(d) ?? { total: 0, ativas: 0 };
      x.total += 1;
      if (CATEGORIAS_ATIVAS.includes(e.categoria)) x.ativas += 1;
      r.set(d, x);
    }
    return r;
  }, [daOrigem, mapa]);

  const nomeDe = (id: string) => pessoas?.find((p) => p.id === id)?.nome ?? '—';
  const qtd = Object.keys(mapa).length;
  const termo = normalizar(busca.trim());
  const visiveis = termo ? daOrigem.filter((e) => normalizar(`${e.codigo ?? ''} ${e.razao_social}`).includes(termo)) : daOrigem;

  async function gravar() {
    if (!origem || !qtd) return;
    const linhas = [...porDestino.entries()].map(([id, x]) => `${nomeDe(id)}: ${x.total} empresa(s) (${x.ativas} em andamento)`);
    const ok = await confirmar({
      titulo: `Substituir funções de ${origem.nome}?`,
      mensagem: (
        <>
          <span className="block">
            {qtd} de {daOrigem.length} empresa(s) mudam de responsável{qtd < daOrigem.length ? `; ${daOrigem.length - qtd} continuam com ${origem.nome}` : ''}:
          </span>
          <span className="mt-2 block space-y-0.5">
            {linhas.map((l) => (
              <span key={l} className="block">• {l}</span>
            ))}
          </span>
          <span className="mt-2 block text-xs text-texto-suave">
            {obrigacoes ? 'As obrigações pendentes dela vão junto com cada empresa. ' : 'As obrigações pendentes continuam com ela. '}
            Os filtros de acesso por responsável passam a incluir quem recebeu. O histórico dos meses anteriores não muda.
          </span>
        </>
      ),
      rotuloConfirmar: 'Substituir',
    });
    if (!ok) return;
    setGravando(true);
    const { data, error } = await supabase.rpc('contabil_transferir_carteira', { p_de: origem.id, p_mapa: mapa, p_obrigacoes: obrigacoes });
    setGravando(false);
    if (error) return avisar('erro', error.message);
    const r = data as { empresas: number; obrigacoes: number };
    avisar('sucesso', `${r.empresas} empresa(s) e ${r.obrigacoes} obrigação(ões) passaram para a nova responsável.`);
    window.dispatchEvent(new Event('contabil:recarregar'));
    aoFechar();
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      largura="xl"
      titulo="Substituir funções"
      descricao="Quando alguém sai ou muda de área: passe a carteira para uma pessoa, distribua entre várias ou escolha empresa por empresa."
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao onClick={() => void gravar()} carregando={gravando} disabled={!qtd}>
            <Repeat className="h-4 w-4" /> Substituir {qtd ? `(${qtd})` : ''}
          </Botao>
        </>
      }
    >
      {!pessoas ? (
        <Carregando />
      ) : (
        <div className="space-y-5">
          {/* 1. Quem sai */}
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-texto-suave">1. De quem são as funções</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {pessoas.filter((p) => p.empresas > 0 || p.ativo).map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setDe(p.id);
                    setPara('');
                    setDestinos([]);
                    setManual({});
                  }}
                  className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-left', de === p.id ? 'border-marca-300 bg-marca-50' : 'border-borda hover:bg-slate-50')}
                >
                  <UserRound className="h-4 w-4 shrink-0 text-texto-fraco" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-texto">{p.nome}</span>
                    <span className="block text-xs text-texto-suave">{p.empresas} empresa(s) · {p.carteira} em andamento</span>
                  </span>
                  {!p.ativo && <Selo tom="erro">inativa</Selo>}
                </button>
              ))}
            </div>
          </section>

          {origem && !daOrigem.length && <p className="rounded-lg bg-superficie px-3 py-2 text-sm text-texto-suave">{origem.nome} não é responsável por nenhuma empresa.</p>}

          {origem && daOrigem.length > 0 && (
            <>
              {/* 2. Como */}
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-texto-suave">2. Como passar</h3>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['total', 'Tudo para uma pessoa', <ArrowRight key="t" className="h-4 w-4" />],
                      ['distribuir', 'Distribuir equilibrado', <Shuffle key="d" className="h-4 w-4" />],
                      ['manual', 'Escolher empresa por empresa', <Users key="m" className="h-4 w-4" />],
                    ] as const
                  ).map(([v, r, i]) => (
                    <button
                      key={v}
                      onClick={() => setModo(v)}
                      className={cn('inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm', modo === v ? 'border-marca-300 bg-marca-50 font-semibold text-marca-800' : 'border-borda text-texto-suave hover:bg-slate-50')}
                    >
                      {i} {r}
                    </button>
                  ))}
                </div>

                <div className="mt-3">
                  {modo === 'total' && (
                    <Selecao rotulo="Passar tudo para" value={para} onChange={(e) => setPara(e.target.value)} className="max-w-sm">
                      <option value="">Escolha…</option>
                      {candidatos.map((p) => (
                        <option key={p.id} value={p.id}>{p.nome} — {p.carteira} em andamento hoje</option>
                      ))}
                    </Selecao>
                  )}
                  {modo === 'distribuir' && (
                    <div>
                      <p className="mb-2 text-xs text-texto-suave">Marque quem recebe. Cada empresa em andamento vai para quem está com menos empresas no momento, até equilibrar.</p>
                      <div className="flex flex-wrap gap-1.5">
                        {candidatos.map((p) => {
                          const ativo = destinos.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              onClick={() => setDestinos((d) => (ativo ? d.filter((x) => x !== p.id) : [...d, p.id]))}
                              className={cn('rounded-full border px-2.5 py-1 text-xs', ativo ? 'border-marca-300 bg-marca-600 text-white' : 'border-borda text-texto hover:bg-slate-50')}
                            >
                              {p.nome} <span className={ativo ? 'text-white/70' : 'text-texto-fraco'}>{p.carteira}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {modo === 'manual' && (
                    <div className="flex flex-wrap items-end gap-2">
                      <Selecao
                        rotulo="Preencher as sem destino com"
                        value=""
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v) setManual((m) => ({ ...Object.fromEntries(daOrigem.map((x) => [x.id, v])), ...Object.fromEntries(Object.entries(m).filter(([, d]) => d)) }));
                        }}
                        className="max-w-xs"
                      >
                        <option value="">Escolha…</option>
                        {candidatos.map((p) => (
                          <option key={p.id} value={p.id}>{p.nome}</option>
                        ))}
                      </Selecao>
                      <Botao variante="secundario" tamanho="sm" onClick={() => setManual({})}>Limpar</Botao>
                    </div>
                  )}
                </div>
              </section>

              {/* 3. Prévia */}
              <section>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-texto-suave">3. Prévia — {daOrigem.length} empresa(s) de {origem.nome}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {[...porDestino.entries()].map(([id, x]) => (
                      <Selo key={id} tom="marca">{nomeDe(id)}: {x.total} ({x.ativas} em andamento)</Selo>
                    ))}
                  </div>
                </div>
                <Campo value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar empresa" iconeInicial={<Search className="h-4 w-4" />} />
                <div className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-borda">
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-borda">
                      {visiveis.map((e) => (
                        <tr key={e.id}>
                          <td className="px-3 py-1.5">
                            {e.codigo && <span className="mr-2 text-xs text-texto-fraco">{e.codigo}</span>}
                            {e.razao_social}
                          </td>
                          <td className="px-2 py-1.5 text-xs text-texto-suave">{categoriaDe(e.categoria).rotulo}</td>
                          <td className="w-56 px-2 py-1">
                            {modo === 'manual' ? (
                              <select
                                className="h-8 w-full rounded-md border border-borda bg-white px-2 text-sm"
                                value={manual[e.id] ?? ''}
                                onChange={(ev) => setManual((m) => ({ ...m, [e.id]: ev.target.value }))}
                                aria-label={`Destino de ${e.razao_social}`}
                              >
                                <option value="">Fica com {origem.nome.split(' ')[0]}</option>
                                {candidatos.map((p) => (
                                  <option key={p.id} value={p.id}>{p.nome}</option>
                                ))}
                              </select>
                            ) : (
                              <span className={cn('text-sm', mapa[e.id] ? 'font-medium text-texto' : 'text-texto-fraco')}>{mapa[e.id] ? nomeDe(mapa[e.id]) : `Fica com ${origem.nome.split(' ')[0]}`}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <label className="mt-3 flex items-center gap-2 text-sm text-texto">
                  <input type="checkbox" checked={obrigacoes} onChange={(e) => setObrigacoes(e.target.checked)} />
                  Levar junto as obrigações e prazos pendentes (e as tarefas ligadas a eles)
                </label>
              </section>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
