'use client';

import { useEffect, useMemo, useState } from 'react';

import { AlertTriangle, CalendarRange, Check, CheckCircle2, Eraser, Info, ListChecks, Lock, PenLine } from 'lucide-react';

import { useContabil } from '@/components/contabil/MesContabil';
import { Botao, Modal, cn, useAvisos } from '@/components/ui';
import { lerEntrada, textoDoValor, tomDoStatus, type ColunaContabil, type PlanilhaContabil, type ValorCelula } from '@/lib/contabil';
import { agruparErros, celulasDoPlano, ehPorPeriodo, executarLote, mesesDoIntervalo, planejarLote, MAXIMO_MESES, type ResultadoLote } from '@/lib/contabil-lote';
import { anoDe, rotuloMes, rotuloMesCurto, somarMes, trimestreDe } from '@/lib/contabil-mes';
import { criarClienteNavegador } from '@/lib/supabase/client';

export interface AlvoLote {
  /** Id que o banco entende: empresa (matriz) ou linha/empresa (demais abas). */
  id: string;
  nome: string;
}

export interface GrupoAlvos {
  chave: string;
  rotulo: string;
  alvos: AlvoLote[];
}

type TipoValor = 'texto' | 'numero' | 'data' | 'mes';
const tipoValor = (c: Pick<ColunaContabil, 'tipo'>): TipoValor =>
  c.tipo === 'moeda' || c.tipo === 'numero' ? 'numero' : c.tipo === 'data' ? 'data' : c.tipo === 'mes' ? 'mes' : 'texto';

const ROTULO_ESCOPO: Record<string, string> = { mensal: 'por mês', trimestral: 'por trimestre', anual: 'por ano', cadastro: 'cadastro' };

/**
 * Com o mês da tela travado, as colunas por período chegam "só leitura" —
 * mas o lote pode gravar em outros meses (o banco recusa o travado). Libera
 * só essas, e só se a pessoa pode editar a coluna.
 */
export function liberarMesTravado(planilha: PlanilhaContabil): ColunaContabil[] {
  if (!planilha.travada) return planilha.colunas;
  const acesso = planilha.acesso;
  const leitura = acesso.colunas_leitura?.[planilha.aba.id] ?? [];
  return planilha.colunas.map((c) =>
    c.somente_leitura && ehPorPeriodo(c) && (acesso.admin || acesso.pode_editar) && !leitura.includes(c.chave) && !['soma', 'prazo', 'referencia', 'acumulado'].includes(c.tipo)
      ? { ...c, somente_leitura: false }
      : c,
  );
}

/** Colunas que podem receber valor em lote. */
export function colunasParaLote(colunas: ColunaContabil[]): ColunaContabil[] {
  return colunas.filter(
    (c) => !c.somente_leitura && !c.campo_empresa && c.escopo !== 'legado' && !['soma', 'prazo', 'referencia', 'acumulado', 'segredo'].includes(c.tipo),
  );
}

/**
 * "Preencher em lote": o mesmo valor em várias empresas, colunas e meses.
 * Formulário → revisão (quantas células) → gravação mês a mês → resultado.
 */
export function DialogoPreencherLote({
  aberto,
  aoFechar,
  abaId,
  colunas,
  grupos,
  admin,
  titulo = 'Preencher em lote',
  colunasIniciais = [],
  somenteColunas,
  valorInicial,
  intervaloInicial,
  aoConcluir,
}: {
  aberto: boolean;
  aoFechar: () => void;
  abaId: string;
  colunas: ColunaContabil[];
  grupos: GrupoAlvos[];
  admin: boolean;
  titulo?: string;
  colunasIniciais?: string[];
  /** Limita às colunas dadas (o Fechamento mensal usa só "fechamento"). */
  somenteColunas?: string[];
  valorInicial?: string;
  /** Meses já escolhidos ao abrir (padrão: o mês da tela). */
  intervaloInicial?: [string, string];
  aoConcluir: (r: ResultadoLote, ids: string[], colunas: string[]) => void;
}) {
  const { mes, meses } = useContabil();
  const { avisar } = useAvisos();

  const editaveis = useMemo(() => {
    const lista = colunasParaLote(colunas);
    return somenteColunas ? lista.filter((c) => somenteColunas.includes(c.chave)) : lista;
  }, [colunas, somenteColunas]);

  const [grupo, setGrupo] = useState(grupos[0]?.chave ?? '');
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const [texto, setTexto] = useState('');
  const [limpar, setLimpar] = useState(false);
  const [de, setDe] = useState(mes);
  const [ate, setAte] = useState(mes);
  const [somenteVazias, setSomenteVazias] = useState(false);
  const [salvarOpcao, setSalvarOpcao] = useState(false);
  const [fase, setFase] = useState<'formulario' | 'revisao' | 'gravando' | 'pronto'>('formulario');
  const [progresso, setProgresso] = useState({ feitas: 0, total: 0, competencia: '' });
  const [resultado, setResultado] = useState<ResultadoLote | null>(null);

  // Cada abertura começa do zero, com o que a tela sugeriu.
  useEffect(() => {
    if (!aberto) return;
    setGrupo(grupos.find((g) => g.alvos.length)?.chave ?? grupos[0]?.chave ?? '');
    setEscolhidas(colunasIniciais.filter((k) => editaveis.some((c) => c.chave === k)));
    setTexto(valorInicial ?? '');
    setLimpar(false);
    setDe(intervaloInicial?.[0] ?? mes);
    setAte(intervaloInicial?.[1] ?? mes);
    setSomenteVazias(false);
    setSalvarOpcao(false);
    setFase('formulario');
    setResultado(null);
    // só quando abre
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const alvos = grupos.find((g) => g.chave === grupo)?.alvos ?? [];
  const cols = editaveis.filter((c) => escolhidas.includes(c.chave));
  const tipo: TipoValor | null = cols[0] ? tipoValor(cols[0]) : null;
  const temPeriodo = cols.some(ehPorPeriodo);
  const plano = useMemo(() => planejarLote(cols, temPeriodo ? de : mes, temPeriodo ? ate : mes), [cols, de, ate, mes, temPeriodo]);
  const mesesIntervalo = temPeriodo ? mesesDoIntervalo(de, ate) : [];
  const celulas = celulasDoPlano(plano, alvos.length);
  const travadosNoIntervalo = meses.filter((m) => m.travada && mesesIntervalo.includes(m.competencia)).map((m) => m.competencia);

  // Opções das colunas escolhidas (as da primeira primeiro), para clicar.
  const opcoes = useMemo(() => {
    const lista: string[] = [];
    for (const c of cols) for (const o of c.opcoes ?? []) if (!lista.includes(o)) lista.push(o);
    return lista;
  }, [cols]);
  const valorDigitado = texto.trim();
  const novoValor = tipo === 'texto' && !!valorDigitado && !opcoes.some((o) => o.toUpperCase() === valorDigitado.toUpperCase());
  const colunasComLista = cols.filter((c) => (c.tipo === 'status' || c.tipo === 'lista') && c.opcoes.length > 0);

  const valores: Record<string, ValorCelula> = Object.fromEntries(cols.map((c) => [c.chave, limpar ? null : lerEntrada(c, texto)]));
  const valorOk = limpar || (!!valorDigitado && cols.every((c) => valores[c.chave] !== null));
  const intervaloOk = !temPeriodo || mesesIntervalo.length > 0;
  const pronto = alvos.length > 0 && cols.length > 0 && valorOk && intervaloOk && !(limpar && somenteVazias);

  function alternarColuna(c: ColunaContabil) {
    setEscolhidas((lista) => {
      if (lista.includes(c.chave)) return lista.filter((k) => k !== c.chave);
      // Tipos diferentes não se misturam (não dá para pôr "OK" numa coluna de valor).
      const primeira = editaveis.find((x) => x.chave === lista[0]);
      if (primeira && tipoValor(primeira) !== tipoValor(c)) return [c.chave];
      return [...lista, c.chave];
    });
  }

  function marcarGrupo(nome: string, marcar: boolean) {
    const doGrupo = editaveis.filter((c) => (c.grupo ?? '') === nome);
    setEscolhidas((lista) => {
      if (!marcar) return lista.filter((k) => !doGrupo.some((c) => c.chave === k));
      const base = editaveis.find((x) => x.chave === lista[0]) ?? doGrupo[0];
      const compativeis = doGrupo.filter((c) => tipoValor(c) === tipoValor(base)).map((c) => c.chave);
      return [...new Set([...lista, ...compativeis])];
    });
  }

  function intervaloPronto(tipoIntervalo: 'mes' | 'ano_ate' | 'ano' | 'tri' | 'ultimos3') {
    const ano = anoDe(mes);
    if (tipoIntervalo === 'mes') [setDe, setAte].forEach((f) => f(mes));
    if (tipoIntervalo === 'ano_ate') {
      setDe(`${ano}-01`);
      setAte(mes);
    }
    if (tipoIntervalo === 'ano') {
      setDe(`${ano}-01`);
      setAte(`${ano}-12`);
    }
    if (tipoIntervalo === 'tri') {
      const t = trimestreDe(mes);
      setDe(`${ano}-${String((t - 1) * 3 + 1).padStart(2, '0')}`);
      setAte(`${ano}-${String(t * 3).padStart(2, '0')}`);
    }
    if (tipoIntervalo === 'ultimos3') {
      setDe(somarMes(mes, -2));
      setAte(mes);
    }
  }

  async function gravar() {
    setFase('gravando');
    const supabase = criarClienteNavegador();
    const ids = alvos.map((a) => a.id);
    const r = await executarLote(supabase, { aba: abaId, ids, valores, plano, somenteVazias }, (feitas, total, competencia) =>
      setProgresso({ feitas, total, competencia }),
    );
    // Valor novo vira opção da coluna (só o administrador do Contábil muda a estrutura).
    if (admin && salvarOpcao && novoValor && r.alteradas > 0) {
      const falhas = await Promise.all(
        colunasComLista.map((c) => supabase.from('contabil_colunas').update({ opcoes: [...c.opcoes, valorDigitado] }).eq('id', c.id)),
      );
      if (falhas.some((f) => f.error)) avisar('alerta', 'Os valores foram gravados, mas a nova opção não entrou na lista da coluna.');
    }
    setResultado(r);
    setFase('pronto');
    aoConcluir(r, ids, cols.map((c) => c.chave));
  }

  const nomesAlvos = alvos.slice(0, 4).map((a) => a.nome);
  const resumoMeses = temPeriodo
    ? mesesIntervalo.length === 1
      ? rotuloMes(mesesIntervalo[0])
      : `${rotuloMesCurto(mesesIntervalo[0])} a ${rotuloMesCurto(mesesIntervalo[mesesIntervalo.length - 1])} (${mesesIntervalo.length} meses)`
    : null;
  const valorMostrado = limpar ? 'em branco (apagar)' : cols[0] ? `“${textoDoValor(cols[0], valores[cols[0].chave] ?? null) || valorDigitado}”` : '';

  const grupoDeColunas = useMemo(() => {
    const m = new Map<string, ColunaContabil[]>();
    for (const c of editaveis) {
      const g = c.grupo ?? '';
      m.set(g, [...(m.get(g) ?? []), c]);
    }
    return [...m.entries()];
  }, [editaveis]);

  const rodape =
    fase === 'formulario' ? (
      <>
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao onClick={() => setFase('revisao')} disabled={!pronto}>
          Revisar ({celulas.toLocaleString('pt-BR')} {celulas === 1 ? 'célula' : 'células'})
        </Botao>
      </>
    ) : fase === 'revisao' ? (
      <>
        <Botao variante="secundario" onClick={() => setFase('formulario')}>Voltar</Botao>
        <Botao variante={limpar ? 'perigo' : 'primario'} onClick={() => void gravar()}>
          {limpar ? <Eraser className="h-4 w-4" /> : <Check className="h-4 w-4" />} {limpar ? 'Apagar' : 'Gravar'} em {celulas.toLocaleString('pt-BR')} {celulas === 1 ? 'célula' : 'células'}
        </Botao>
      </>
    ) : fase === 'pronto' ? (
      <Botao onClick={aoFechar}>Fechar</Botao>
    ) : null;

  return (
    <Modal
      aberto={aberto}
      aoFechar={fase === 'gravando' ? () => undefined : aoFechar}
      titulo={titulo}
      descricao="O mesmo valor em várias empresas, colunas e meses de uma vez — cada célula passa pelas mesmas regras e fica na auditoria."
      largura="lg"
      rodape={rodape}
    >
      {fase === 'formulario' && (
        <div className="space-y-5">
          {/* 1. Empresas */}
          <section>
            <Titulo numero={1} texto="Em quais empresas" />
            {grupos.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {grupos.map((g) => (
                  <label
                    key={g.chave}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                      grupo === g.chave ? 'border-marca-300 bg-marca-50 text-marca-800' : 'border-borda text-texto-suave hover:bg-slate-50',
                      !g.alvos.length && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    <input type="radio" name="grupo-lote" checked={grupo === g.chave} disabled={!g.alvos.length} onChange={() => setGrupo(g.chave)} />
                    {g.rotulo} <strong className="tabular-nums">{g.alvos.length}</strong>
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-sm text-texto">
                {grupos[0]?.rotulo} <strong className="tabular-nums">({alvos.length})</strong>
              </p>
            )}
            {alvos.length > 0 && (
              <p className="mt-1.5 text-xs text-texto-fraco">
                {nomesAlvos.join(' · ')}
                {alvos.length > nomesAlvos.length && ` e mais ${alvos.length - nomesAlvos.length}`}
              </p>
            )}
          </section>

          {/* 2. Colunas */}
          {(!somenteColunas || editaveis.length > 1) && (
            <section>
              <Titulo numero={2} texto="Quais colunas" dica="Pode marcar várias do mesmo tipo (ex.: todas as conciliações)." />
              {editaveis.length === 0 ? (
                <p className="text-sm text-texto-suave">Nenhuma coluna desta aba pode ser preenchida em lote por você.</p>
              ) : (
                <div className="max-h-56 space-y-2.5 overflow-y-auto rounded-lg border border-borda bg-white p-3">
                  {grupoDeColunas.map(([nome, lista]) => {
                    const todas = lista.every((c) => escolhidas.includes(c.chave));
                    return (
                      <div key={nome || 'sem-grupo'}>
                        {nome && (
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">{nome}</span>
                            {lista.length > 1 && (
                              <button type="button" onClick={() => marcarGrupo(nome, !todas)} className="text-[11px] font-medium text-marca-700 hover:underline">
                                {todas ? 'Desmarcar o grupo' : 'Marcar o grupo'}
                              </button>
                            )}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {lista.map((c) => {
                            const marcada = escolhidas.includes(c.chave);
                            const incompativel = !!tipo && !marcada && tipoValor(c) !== tipo;
                            return (
                              <button
                                key={c.chave}
                                type="button"
                                onClick={() => alternarColuna(c)}
                                title={incompativel ? 'Tipo diferente das colunas marcadas: escolher esta desmarca as outras.' : c.descricao ?? undefined}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition',
                                  marcada ? 'border-marca-400 bg-marca-50 font-semibold text-marca-800' : 'border-borda text-texto-suave hover:bg-slate-50',
                                  incompativel && 'opacity-50',
                                )}
                                aria-pressed={marcada}
                              >
                                {marcada && <Check className="h-3 w-3" />}
                                {c.rotulo}
                                <span className="text-[10px] font-normal text-texto-fraco">{ROTULO_ESCOPO[c.escopo ?? 'cadastro']}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 3. Valor */}
          {cols.length > 0 && (
            <section>
              <Titulo numero={somenteColunas && editaveis.length <= 1 ? 2 : 3} texto="Qual valor" />
              {!limpar && tipo === 'texto' && opcoes.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {opcoes.map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => setTexto(o)}
                      className={cn(
                        'rounded-md border px-2.5 py-1 text-xs font-semibold transition',
                        texto === o ? 'border-marca-500 ring-2 ring-marca-200' : 'border-transparent',
                        tomDoStatus(o) || 'bg-slate-100 text-texto',
                      )}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              )}
              {!limpar && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    type={tipo === 'data' ? 'date' : tipo === 'mes' ? 'month' : 'text'}
                    inputMode={tipo === 'numero' ? 'decimal' : undefined}
                    maxLength={500}
                    placeholder={tipo === 'numero' ? 'Ex.: 1.250,00' : opcoes.length ? 'Ou digite outro valor (personalizado)…' : 'Digite o valor…'}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-borda bg-white px-3 text-sm outline-none focus:border-marca-400 focus:ring-2 focus:ring-marca-100"
                    aria-label="Valor"
                  />
                  {texto && (
                    <span className={cn('rounded px-2 py-1 text-xs font-semibold', tipo === 'texto' ? tomDoStatus(texto) || 'bg-slate-100' : 'bg-slate-100')}>
                      {cols[0] ? textoDoValor(cols[0], valores[cols[0].chave] ?? null) : texto}
                    </span>
                  )}
                </div>
              )}
              {novoValor && !limpar && (
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-texto-suave">
                  <PenLine className="h-3.5 w-3.5" /> Valor personalizado.
                  {admin && colunasComLista.length > 0 && (
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={salvarOpcao} onChange={(e) => setSalvarOpcao(e.target.checked)} />
                      Incluir “{valorDigitado}” nas opções {colunasComLista.length === 1 ? 'da coluna' : `das ${colunasComLista.length} colunas`}
                    </label>
                  )}
                </p>
              )}
              <label className="mt-2 flex items-center gap-2 text-xs text-texto-suave">
                <input type="checkbox" checked={limpar} onChange={(e) => setLimpar(e.target.checked)} />
                <Eraser className="h-3.5 w-3.5" /> Deixar em branco (apagar o que estiver nessas células)
              </label>
            </section>
          )}

          {/* 4. Período */}
          {cols.length > 0 && temPeriodo && (
            <section>
              <Titulo numero={somenteColunas && editaveis.length <= 1 ? 3 : 4} texto="Em quais meses" dica="Do mês inicial ao final, inclusive. Colunas por trimestre ou por ano gravam uma vez em cada trimestre/ano do intervalo." />
              <div className="flex flex-wrap items-center gap-2">
                <CalendarRange className="h-4 w-4 text-texto-fraco" />
                <input type="month" value={de} onChange={(e) => setDe(e.target.value)} className="h-9 rounded-lg border border-borda bg-white px-2 text-sm" aria-label="Do mês" />
                <span className="text-sm text-texto-fraco">até</span>
                <input type="month" value={ate} onChange={(e) => setAte(e.target.value)} className="h-9 rounded-lg border border-borda bg-white px-2 text-sm" aria-label="Até o mês" />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(
                  [
                    ['mes', `Só ${rotuloMesCurto(mes)}`],
                    ['ultimos3', 'Últimos 3 meses'],
                    ['tri', `${trimestreDe(mes)}º trimestre`],
                    ['ano_ate', `Janeiro até ${rotuloMesCurto(mes)}`],
                    ['ano', `Ano de ${anoDe(mes)} inteiro`],
                  ] as const
                ).map(([k, r]) => (
                  <button key={k} type="button" onClick={() => intervaloPronto(k)} className="rounded-full border border-borda px-2.5 py-1 text-xs text-texto-suave hover:bg-slate-50 hover:text-texto">
                    {r}
                  </button>
                ))}
              </div>
              {!intervaloOk && <p className="mt-1.5 text-xs text-erro">Intervalo inválido (até {MAXIMO_MESES} meses).</p>}
              {travadosNoIntervalo.length > 0 && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-alerta">
                  <Lock className="h-3.5 w-3.5" /> {travadosNoIntervalo.map(rotuloMesCurto).join(', ')} {travadosNoIntervalo.length === 1 ? 'está travado' : 'estão travados'}: as colunas por período não serão gravadas nesse(s) mês(es).
                </p>
              )}
            </section>
          )}

          {/* 5. Se já tiver valor */}
          {cols.length > 0 && !limpar && (
            <section>
              <Titulo numero={(somenteColunas && editaveis.length <= 1 ? 3 : 4) + (temPeriodo ? 1 : 0)} texto="Se a célula já tiver valor" />
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    [false, 'Substituir pelo novo valor'],
                    [true, 'Manter o que já está (preencher só as vazias)'],
                  ] as const
                ).map(([v, r]) => (
                  <label key={String(v)} className={cn('flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm', somenteVazias === v ? 'border-marca-300 bg-marca-50 text-marca-800' : 'border-borda text-texto-suave hover:bg-slate-50')}>
                    <input type="radio" name="vazias-lote" checked={somenteVazias === v} onChange={() => setSomenteVazias(v)} />
                    {r}
                  </label>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {fase === 'revisao' && (
        <div className="space-y-3 text-sm">
          <div className={cn('flex gap-3 rounded-lg p-3', limpar ? 'bg-erro-suave' : 'bg-info-suave')}>
            {limpar ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-erro" /> : <Info className="mt-0.5 h-5 w-5 shrink-0 text-info" />}
            <div className="space-y-1 text-texto">
              <p>
                {limpar ? 'Apagar' : 'Gravar'} <strong>{valorMostrado}</strong> em até <strong>{celulas.toLocaleString('pt-BR')}</strong> {celulas === 1 ? 'célula' : 'células'}.
              </p>
              <p className="text-texto-suave">
                <strong>{alvos.length}</strong> {alvos.length === 1 ? 'empresa' : 'empresas'} · <strong>{cols.length}</strong> {cols.length === 1 ? 'coluna' : 'colunas'} ({cols.map((c) => c.rotulo).join(', ')})
                {resumoMeses && <> · {resumoMeses}</>}
              </p>
              <p className="text-texto-suave">{somenteVazias ? 'Células que já têm valor ficam como estão.' : limpar ? 'O que estiver nessas células será apagado (fica na auditoria).' : 'Células com outro valor serão substituídas (o valor anterior fica na auditoria).'}</p>
            </div>
          </div>
          {plano.length > 1 && <p className="text-xs text-texto-fraco">A gravação é feita mês a mês ({plano.length} etapas). Se algum mês for recusado (travado, por exemplo), os outros continuam.</p>}
        </div>
      )}

      {fase === 'gravando' && (
        <div className="space-y-3 py-4 text-center">
          <ListChecks className="mx-auto h-8 w-8 animate-pulse text-marca-600" />
          <p className="text-sm text-texto">Gravando {progresso.competencia && plano.length > 1 ? rotuloMes(progresso.competencia) : ''}…</p>
          <div className="mx-auto h-2 w-full max-w-sm overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-marca-600 transition-all" style={{ width: `${progresso.total ? (progresso.feitas / progresso.total) * 100 : 5}%` }} />
          </div>
          <p className="text-xs text-texto-fraco">{progresso.feitas} de {progresso.total} etapas · não feche esta janela</p>
        </div>
      )}

      {fase === 'pronto' && resultado && (
        <div className="space-y-3 text-sm">
          <div className="flex items-start gap-3 rounded-lg bg-sucesso-suave p-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-sucesso" />
            <div className="space-y-0.5 text-texto">
              <p>
                <strong>{resultado.alteradas.toLocaleString('pt-BR')}</strong> {resultado.alteradas === 1 ? 'célula alterada' : 'células alteradas'}.
              </p>
              {resultado.iguais > 0 && <p className="text-texto-suave">{resultado.iguais.toLocaleString('pt-BR')} já estavam com esse valor.</p>}
              {resultado.mantidas > 0 && <p className="text-texto-suave">{resultado.mantidas.toLocaleString('pt-BR')} já tinham outro valor e foram mantidas.</p>}
              {resultado.semAcesso > 0 && <p className="text-texto-suave">{resultado.semAcesso} {resultado.semAcesso === 1 ? 'empresa está' : 'empresas estão'} fora do seu acesso e não foram tocadas.</p>}
            </div>
          </div>
          {resultado.erros.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-alerta-suave p-3">
              <p className="mb-1.5 flex items-center gap-1.5 font-medium text-texto">
                <AlertTriangle className="h-4 w-4 text-alerta" /> Não gravado
              </p>
              <ul className="space-y-1 text-xs text-texto-suave">
                {agruparErros(resultado.erros).map((e, i) => (
                  <li key={i}>
                    {e.coluna && <strong className="text-texto">{e.coluna}: </strong>}
                    {e.erro.replace(/O mês \d{2}\/\d{4} está/, 'O mês está')}
                    {e.meses.length > 0 && plano.length > 1 && <> ({e.meses.map(rotuloMesCurto).join(', ')})</>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function Titulo({ numero, texto, dica }: { numero: number; texto: string; dica?: string }) {
  return (
    <div className="mb-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-texto">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-marca-100 text-[11px] font-bold text-marca-800">{numero}</span>
        {texto}
      </h3>
      {dica && <p className="ml-7 mt-0.5 text-xs text-texto-fraco">{dica}</p>}
    </div>
  );
}
