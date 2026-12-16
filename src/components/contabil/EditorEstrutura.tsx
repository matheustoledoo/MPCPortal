'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { ArrowDown, ArrowUp, EyeOff, Lock, Pencil, Plus, Trash2 } from 'lucide-react';

import { useContabil } from '@/components/contabil/MesContabil';
import { AreaTexto, Botao, Campo, Carregando, Modal, ModalConfirmacao, Selecao, Selo, cn, useAvisos } from '@/components/ui';
import type { AbaContabil, ColunaContabil, EscopoColuna, TipoAba, TipoColunaContabil } from '@/lib/contabil';
import { ESCOPOS, rotuloMes } from '@/lib/contabil-mes';
import { criarClienteNavegador } from '@/lib/supabase/client';

const TIPOS: { valor: TipoColunaContabil; rotulo: string }[] = [
  { valor: 'texto', rotulo: 'Texto' },
  { valor: 'longo', rotulo: 'Texto longo (observações)' },
  { valor: 'status', rotulo: 'Status (lista com cores)' },
  { valor: 'lista', rotulo: 'Lista de opções' },
  { valor: 'moeda', rotulo: 'Valor em R$' },
  { valor: 'numero', rotulo: 'Número' },
  { valor: 'data', rotulo: 'Data' },
  { valor: 'mes', rotulo: 'Mês/ano' },
  { valor: 'soma', rotulo: 'Soma de colunas (calculada)' },
  { valor: 'acumulado', rotulo: 'Acumulado no ano (soma dos meses)' },
  { valor: 'referencia', rotulo: 'Valor da matriz (somente leitura)' },
  { valor: 'segredo', rotulo: 'Senha / dado sigiloso' },
];
const rotuloTipo = (t: string) => TIPOS.find((x) => x.valor === t)?.rotulo ?? (t === 'prazo' ? 'Prazo calculado' : t);

const TIPOS_ABA: { valor: TipoAba; rotulo: string }[] = [
  { valor: 'empresas', rotulo: 'Uma linha por empresa da matriz' },
  { valor: 'lista', rotulo: 'Lista livre de linhas' },
];

function chaveDe(texto: string, existentes: string[]): string {
  const base =
    texto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 50) || 'coluna';
  let chave = base;
  let i = 2;
  while (existentes.includes(chave)) chave = `${base}_${i++}`;
  return chave;
}

type Rascunho = Partial<ColunaContabil> & { opcoesTexto?: string };

/**
 * Estrutura da planilha do Contábil (só para o administrador do Contábil):
 * abas, colunas, tipos, grupos, ordem e o que aparece por padrão. As colunas
 * podem ser ocultadas de todos (reversível) ou excluídas — os valores já
 * digitados ficam guardados no banco.
 */
export function EditorEstrutura({
  abas: abasVisiveis,
  abaAtual,
  aoFechar,
  aoMudar,
}: {
  abas: AbaContabil[];
  abaAtual: string | null;
  aoFechar: () => void;
  aoMudar: () => Promise<void> | void;
}) {
  const { avisar } = useAvisos();
  const { confirmar, mes } = useContabil();
  const supabase = useMemo(() => criarClienteNavegador(), []);
  const [abas, setAbas] = useState<AbaContabil[]>(abasVisiveis);
  const [abaId, setAbaId] = useState<string | null>(abaAtual ?? abasVisiveis[0]?.id ?? null);
  const [colunas, setColunas] = useState<ColunaContabil[] | null>(null);
  const [colunasMatriz, setColunasMatriz] = useState<ColunaContabil[]>([]);
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [excluir, setExcluir] = useState<ColunaContabil | null>(null);
  const [novaAba, setNovaAba] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [mudou, setMudou] = useState(false);

  const aba = abas.find((a) => a.id === abaId) ?? null;

  const carregarAbas = useCallback(async () => {
    const { data } = await supabase.from('contabil_abas').select('id, nome, tipo, restrita, descricao, ordem, ativa, lista_modo').order('ordem');
    if (data) setAbas(data as AbaContabil[]);
  }, [supabase]);

  const carregarColunas = useCallback(async () => {
    if (!abaId) return;
    setColunas(null);
    const { data, error } = await supabase.from('contabil_colunas').select('*').eq('aba_id', abaId).order('ordem');
    if (error) return avisar('erro', error.message);
    setColunas((data ?? []) as ColunaContabil[]);
  }, [supabase, abaId, avisar]);

  useEffect(() => {
    void carregarAbas();
    const matriz = abasVisiveis.find((a) => a.tipo === 'matriz');
    if (matriz) {
      void supabase
        .from('contabil_colunas')
        .select('*')
        .eq('aba_id', matriz.id)
        .order('ordem')
        .then(({ data }) => setColunasMatriz((data ?? []) as ColunaContabil[]));
    }
  }, [carregarAbas, supabase, abasVisiveis]);

  useEffect(() => {
    void carregarColunas();
  }, [carregarColunas]);

  function fechar() {
    if (mudou) void aoMudar();
    aoFechar();
  }

  async function salvarAba(mudancas: Partial<AbaContabil>, descricaoAcao?: string) {
    if (!aba) return;
    const ok = await confirmar({
      titulo: `Alterar a aba “${aba.nome}”?`,
      mensagem: descricaoAcao ?? 'A mudança vale para toda a equipe do Contábil.',
      rotuloConfirmar: 'Alterar',
    });
    if (!ok) {
      await carregarAbas();
      return;
    }
    const { error } = await supabase.from('contabil_abas').update(mudancas).eq('id', aba.id);
    if (error) return avisar('erro', error.message);
    setMudou(true);
    await carregarAbas();
  }

  async function moverAba(direcao: -1 | 1) {
    if (!aba) return;
    const lista = [...abas];
    const i = lista.findIndex((a) => a.id === aba.id);
    const j = i + direcao;
    if (j < 0 || j >= lista.length) return;
    if (!(await confirmar({ titulo: 'Mover aba?', mensagem: `A aba “${aba.nome}” vai ${direcao < 0 ? 'para a esquerda' : 'para a direita'} para todos.` }))) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    const resultados = await Promise.all(lista.map((a, k) => supabase.from('contabil_abas').update({ ordem: (k + 1) * 10 }).eq('id', a.id)));
    const falha = resultados.find((r) => r.error);
    if (falha?.error) return avisar('erro', falha.error.message);
    setMudou(true);
    await carregarAbas();
  }

  async function moverColuna(c: ColunaContabil, direcao: -1 | 1) {
    if (!colunas) return;
    const lista = [...colunas];
    const i = lista.findIndex((x) => x.id === c.id);
    const j = i + direcao;
    if (j < 0 || j >= lista.length) return;
    if (!(await confirmar({ titulo: 'Mover coluna?', mensagem: `A coluna “${c.rotulo}” vai ${direcao < 0 ? 'para a esquerda (antes de' : 'para a direita (depois de'} “${lista[j].rotulo}”) para todos.` }))) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    setColunas(lista);
    const resultados = await Promise.all(
      [lista[i], lista[j]].map((x) => supabase.from('contabil_colunas').update({ ordem: (lista.indexOf(x) + 1) * 10 }).eq('id', x.id)),
    );
    const falha = resultados.find((r) => r.error);
    if (falha?.error) {
      avisar('erro', falha.error.message);
      return carregarColunas();
    }
    // Normaliza a ordem quando havia empates.
    if (new Set(colunas.map((x) => x.ordem)).size !== colunas.length) {
      await Promise.all(lista.map((x, k) => supabase.from('contabil_colunas').update({ ordem: (k + 1) * 10 }).eq('id', x.id)));
    }
    setMudou(true);
  }

  async function salvarColuna() {
    if (!editando || !aba || !colunas) return;
    const rotulo = editando.rotulo?.trim();
    if (!rotulo) return avisar('alerta', 'Informe o nome da coluna.');
    const opcoes = (editando.opcoesTexto ?? '')
      .split(/\n|;/)
      .map((o) => o.trim())
      .filter(Boolean);
    const registro = {
      rotulo,
      grupo: editando.grupo?.trim() || null,
      descricao: editando.descricao?.trim() || null,
      tipo: editando.tipo ?? 'texto',
      opcoes,
      largura: Math.min(600, Math.max(60, Number(editando.largura) || 140)),
      fixa: !!editando.fixa,
      visivel_padrao: editando.visivel_padrao ?? true,
      oculta: !!editando.oculta,
      referencia: editando.tipo === 'referencia' ? editando.referencia || null : (editando.referencia ?? null),
      formula:
        editando.tipo === 'soma'
          ? { colunas: editando.formula?.colunas ?? [] }
          : editando.tipo === 'acumulado'
            ? { coluna: editando.formula?.coluna }
            : (editando.formula ?? null),
    };
    const escopoNovo = (editando.escopo ?? 'cadastro') as EscopoColuna;
    const original = editando.id ? colunas.find((c) => c.id === editando.id) : null;
    const mudaEscopo = !!original && (original.escopo ?? 'cadastro') !== escopoNovo;
    if (registro.tipo === 'acumulado' && !registro.formula?.coluna) return avisar('alerta', 'Escolha a coluna mensal que será acumulada.');
    const ok = await confirmar({
      titulo: editando.id ? `Salvar a coluna “${rotulo}”?` : `Criar a coluna “${rotulo}”?`,
      mensagem: (
        <>
          {editando.id ? 'As mudanças valem para todos que veem esta aba.' : `A coluna entra na aba ${aba.nome} para todos (como “${ESCOPOS.find((e) => e.valor === escopoNovo)?.rotulo}”).`}
          {mudaEscopo && (
            <span className="mt-2 block font-medium text-texto">
              {escopoNovo === 'cadastro'
                ? `A coluna deixa de ser por período: o valor de ${rotuloMes(mes)} volta a valer para todos os meses (os outros períodos ficam guardados).`
                : `A coluna passa a ser “${ESCOPOS.find((e) => e.valor === escopoNovo)?.rotulo}”: o valor de hoje de cada empresa fica guardado no período de ${rotuloMes(mes)} e os outros meses começam vazios.`}
            </span>
          )}
        </>
      ),
      rotuloConfirmar: editando.id ? 'Salvar' : 'Criar coluna',
    });
    if (!ok) return;
    if (registro.tipo === 'referencia' && !registro.referencia) return avisar('alerta', 'Escolha a coluna da matriz.');
    if (registro.tipo === 'soma' && !(registro.formula?.colunas?.length)) return avisar('alerta', 'Escolha as colunas que entram na soma.');
    setSalvando(true);
    const { error } = editando.id
      ? await supabase.from('contabil_colunas').update(registro).eq('id', editando.id)
      : await supabase.from('contabil_colunas').insert({
          ...registro,
          escopo: escopoNovo,
          aba_id: aba.id,
          chave: chaveDe(rotulo, colunas.map((c) => c.chave)),
          ordem: (Math.max(0, ...colunas.map((c) => c.ordem)) || 0) + 10,
        });
    if (!error && mudaEscopo && original) {
      const r = await supabase.rpc('contabil_mudar_escopo', { p_coluna: original.id, p_escopo: escopoNovo, p_competencia: mes });
      if (r.error) {
        setSalvando(false);
        return avisar('erro', r.error.message);
      }
    }
    setSalvando(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', editando.id ? 'Coluna atualizada.' : 'Coluna criada.');
    setEditando(null);
    setMudou(true);
    await carregarColunas();
  }

  async function confirmarExclusao() {
    if (!excluir) return;
    setSalvando(true);
    const { error } = await supabase.from('contabil_colunas').delete().eq('id', excluir.id);
    setSalvando(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', 'Coluna excluída. Os valores já digitados continuam guardados no banco.');
    setExcluir(null);
    setMudou(true);
    await carregarColunas();
  }

  const protegida = (c: Partial<ColunaContabil>) => !!c.campo_empresa || c.tipo === 'prazo';
  const colunasNumericas = (colunas ?? []).filter((c) => c.tipo === 'moeda' || c.tipo === 'numero');

  return (
    <Modal aberto aoFechar={fechar} titulo="Estrutura da planilha do Contábil" descricao="Abas e colunas valem para todos. O que cada pessoa vê é definido em Acessos." largura="xl">
      <div className="grid min-h-[60vh] gap-4 md:grid-cols-[220px_1fr]">
        {/* Abas */}
        <div className="space-y-1">
          {abas.map((a) => (
            <button
              key={a.id}
              onClick={() => {
                setAbaId(a.id);
                setEditando(null);
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm',
                a.id === abaId ? 'bg-marca-50 font-semibold text-marca-800' : 'text-texto hover:bg-slate-50',
                a.ativa === false && 'opacity-60',
              )}
            >
              {a.restrita && <Lock className="h-3 w-3 shrink-0 text-alerta" />}
              <span className="truncate">{a.nome}</span>
              {a.ativa === false && <span className="ml-auto text-[10px] text-texto-fraco">oculta</span>}
            </button>
          ))}
          <Botao variante="sutil" tamanho="sm" className="w-full justify-start" onClick={() => setNovaAba(true)}>
            <Plus className="h-4 w-4" /> Nova aba
          </Botao>
        </div>

        {/* Aba selecionada */}
        {aba && (
          <div className="min-w-0 space-y-4">
            <div className="rounded-lg border border-borda p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo key={`n-${aba.id}`} rotulo="Nome da aba" defaultValue={aba.nome} maxLength={60} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== aba.nome && void salvarAba({ nome: e.target.value.trim() })} />
                <div className="flex items-end gap-2">
                  <Botao variante="secundario" tamanho="sm" onClick={() => void moverAba(-1)} aria-label="Mover aba para a esquerda"><ArrowUp className="h-4 w-4 -rotate-90" /></Botao>
                  <Botao variante="secundario" tamanho="sm" onClick={() => void moverAba(1)} aria-label="Mover aba para a direita"><ArrowDown className="h-4 w-4 -rotate-90" /></Botao>
                  <Selo tom="neutro">{aba.tipo === 'matriz' ? 'Matriz (cadastro principal)' : aba.tipo === 'empresas' ? 'Por empresa' : aba.tipo === 'lista' ? 'Lista' : 'Texto de referência'}</Selo>
                </div>
                <div className="sm:col-span-2">
                  <Campo key={`d-${aba.id}`} rotulo="Descrição" defaultValue={aba.descricao ?? ''} maxLength={300} onBlur={(e) => e.target.value.trim() !== (aba.descricao ?? '') && void salvarAba({ descricao: e.target.value.trim() || null })} />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={aba.restrita} onChange={(e) => void salvarAba({ restrita: e.target.checked }, e.target.checked ? 'A aba passa a aparecer só para quem a receber em Acessos.' : 'A aba passa a aparecer para todos com acesso ao Contábil.')} />
                  Restrita (só aparece para quem receber a aba em Acessos)
                </label>
                {aba.tipo !== 'matriz' && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={aba.ativa !== false} onChange={(e) => void salvarAba({ ativa: e.target.checked }, e.target.checked ? 'A aba volta a aparecer na planilha.' : 'A aba some da planilha para todos (os dados ficam guardados).')} />
                    Aba visível
                  </label>
                )}
                {aba.tipo === 'lista' && (
                  <label className="flex items-center gap-2">
                    Linhas por mês:
                    <select
                      value={aba.lista_modo ?? 'acumulado'}
                      onChange={(e) =>
                        void salvarAba(
                          { lista_modo: e.target.value as 'mes' | 'acumulado' },
                          e.target.value === 'mes' ? 'Cada mês passa a mostrar só as linhas registradas naquele mês.' : 'Cada mês passa a mostrar as linhas registradas até ele (histórico acumulado).',
                        )
                      }
                      className="h-8 rounded-lg border border-borda bg-white px-2 text-sm"
                    >
                      <option value="acumulado">Mostrar o histórico até o mês escolhido</option>
                      <option value="mes">Só as linhas do mês escolhido</option>
                    </select>
                  </label>
                )}
              </div>
            </div>

            {aba.tipo === 'referencia' ? (
              <p className="rounded-lg bg-superficie px-3 py-2 text-sm text-texto-suave">Abas de referência não têm colunas; mostram o texto transcrito da planilha.</p>
            ) : colunas === null ? (
              <Carregando />
            ) : (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold text-texto">{colunas.length} colunas</p>
                  <Botao tamanho="sm" onClick={() => setEditando({ tipo: 'texto', largura: 140, visivel_padrao: true, opcoesTexto: '' })}>
                    <Plus className="h-4 w-4" /> Nova coluna
                  </Botao>
                </div>

                {editando && (
                  <div className="mb-3 space-y-3 rounded-lg border-2 border-marca-200 bg-marca-50/40 p-3">
                    <p className="text-sm font-semibold text-texto">{editando.id ? `Editar “${editando.rotulo}”` : 'Nova coluna'}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Campo rotulo="Nome *" value={editando.rotulo ?? ''} maxLength={80} autoFocus onChange={(e) => setEditando({ ...editando, rotulo: e.target.value })} />
                      <Campo rotulo="Grupo (cabeçalho de cima)" value={editando.grupo ?? ''} maxLength={60} placeholder="Ex.: Conciliações, Fechamento 2026" onChange={(e) => setEditando({ ...editando, grupo: e.target.value })} />
                      <Selecao rotulo="Tipo" value={editando.tipo ?? 'texto'} disabled={protegida(editando)} onChange={(e) => setEditando({ ...editando, tipo: e.target.value as TipoColunaContabil })}>
                        {editando.tipo === 'prazo' && <option value="prazo">Prazo calculado</option>}
                        {TIPOS.filter((t) => aba.tipo === 'empresas' || t.valor !== 'referencia').map((t) => (
                          <option key={t.valor} value={t.valor}>{t.rotulo}</option>
                        ))}
                      </Selecao>
                      <Selecao
                        rotulo="Valor da coluna"
                        value={editando.escopo ?? 'cadastro'}
                        disabled={!!editando.campo_empresa || editando.escopo === 'legado' || ['soma', 'prazo', 'referencia', 'acumulado'].includes(editando.tipo ?? '')}
                        onChange={(e) => setEditando({ ...editando, escopo: e.target.value as EscopoColuna })}
                        title={ESCOPOS.find((x) => x.valor === (editando.escopo ?? 'cadastro'))?.descricao}
                      >
                        {editando.escopo === 'legado' && <option value="legado">Coluna antiga (um mês por coluna)</option>}
                        {ESCOPOS.map((x) => (
                          <option key={x.valor} value={x.valor}>{x.rotulo}</option>
                        ))}
                      </Selecao>
                      <Campo rotulo="Largura (px)" type="number" min={60} max={600} value={editando.largura ?? 140} onChange={(e) => setEditando({ ...editando, largura: Number(e.target.value) })} />
                      {(editando.tipo === 'lista' || editando.tipo === 'status') && (
                        <div className="sm:col-span-2">
                          <AreaTexto rotulo="Opções (uma por linha)" rows={3} value={editando.opcoesTexto ?? ''} onChange={(e) => setEditando({ ...editando, opcoesTexto: e.target.value })} />
                        </div>
                      )}
                      {editando.tipo === 'referencia' && (
                        <Selecao rotulo="Coluna da matriz" value={editando.referencia ?? ''} onChange={(e) => setEditando({ ...editando, referencia: e.target.value })}>
                          <option value="">—</option>
                          {colunasMatriz.filter((c) => !c.campo_empresa).map((c) => (
                            <option key={c.chave} value={c.chave}>{c.grupo ? `${c.grupo} — ` : ''}{c.rotulo}</option>
                          ))}
                        </Selecao>
                      )}
                      {editando.tipo === 'acumulado' && (
                        <Selecao rotulo="Coluna mensal acumulada" value={editando.formula?.coluna ?? ''} onChange={(e) => setEditando({ ...editando, formula: { coluna: e.target.value } })}>
                          <option value="">—</option>
                          {colunasNumericas.filter((c) => c.escopo === 'mensal').map((c) => (
                            <option key={c.chave} value={c.chave}>{c.rotulo}</option>
                          ))}
                        </Selecao>
                      )}
                      {editando.tipo === 'soma' && (
                        <div className="sm:col-span-2">
                          <p className="mb-1 text-xs font-medium text-texto-suave">Colunas somadas</p>
                          <div className="flex max-h-32 flex-wrap gap-x-4 gap-y-1 overflow-y-auto rounded-lg border border-borda bg-white p-2 text-sm">
                            {colunasNumericas.length ? (
                              colunasNumericas.map((c) => {
                                const sel = editando.formula?.colunas?.includes(c.chave) ?? false;
                                return (
                                  <label key={c.chave} className="flex items-center gap-1.5">
                                    <input
                                      type="checkbox"
                                      checked={sel}
                                      onChange={() => {
                                        const atual = editando.formula?.colunas ?? [];
                                        setEditando({ ...editando, formula: { colunas: sel ? atual.filter((x) => x !== c.chave) : [...atual, c.chave] } });
                                      }}
                                    />
                                    {c.rotulo}
                                  </label>
                                );
                              })
                            ) : (
                              <span className="text-texto-fraco">Crie antes colunas de valor ou número nesta aba.</span>
                            )}
                          </div>
                        </div>
                      )}
                      <div className="sm:col-span-2">
                        <Campo rotulo="Explicação (aparece ao passar o mouse)" value={editando.descricao ?? ''} maxLength={300} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={!!editando.fixa} onChange={(e) => setEditando({ ...editando, fixa: e.target.checked })} /> Congelada à esquerda
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={editando.visivel_padrao ?? true} onChange={(e) => setEditando({ ...editando, visivel_padrao: e.target.checked })} /> Aparece por padrão
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={!!editando.oculta} onChange={(e) => setEditando({ ...editando, oculta: e.target.checked })} /> Oculta de todos
                      </label>
                    </div>
                    {protegida(editando) && (
                      <p className="text-xs text-texto-suave">
                        {editando.campo_empresa ? 'Coluna ligada ao cadastro da empresa: o tipo não muda.' : 'Prazo calculado pelas regras da aba Prazos de entrega: o tipo não muda.'}
                      </p>
                    )}
                    <div className="flex justify-end gap-2">
                      <Botao variante="secundario" tamanho="sm" onClick={() => setEditando(null)} disabled={salvando}>Cancelar</Botao>
                      <Botao tamanho="sm" onClick={() => void salvarColuna()} carregando={salvando}>Salvar coluna</Botao>
                    </div>
                  </div>
                )}

                <ul className="max-h-[48vh] divide-y divide-borda overflow-y-auto rounded-lg border border-borda">
                  {colunas.map((c, i) => (
                    <li key={c.id} className={cn('flex items-center gap-2 px-3 py-2 text-sm', c.oculta && 'bg-slate-50 text-texto-fraco')}>
                      <div className="flex shrink-0 flex-col">
                        <button disabled={i === 0} onClick={() => void moverColuna(c, -1)} className="text-texto-fraco hover:text-texto disabled:opacity-30" aria-label="Subir"><ArrowUp className="h-3 w-3" /></button>
                        <button disabled={i === colunas.length - 1} onClick={() => void moverColuna(c, 1)} className="text-texto-fraco hover:text-texto disabled:opacity-30" aria-label="Descer"><ArrowDown className="h-3 w-3" /></button>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {c.grupo && <span className="font-normal text-texto-fraco">{c.grupo} · </span>}
                          {c.rotulo}
                        </p>
                        <p className="text-[11px] text-texto-suave">
                          {rotuloTipo(c.tipo)}
                          {c.fixa && ' · congelada'}
                          {!c.visivel_padrao && ' · escondida por padrão'}
                          {c.campo_empresa && ' · cadastro da empresa'}
                          {c.escopo && c.escopo !== 'cadastro' && (c.escopo === 'legado' ? ' · coluna antiga (consulta)' : ` · ${ESCOPOS.find((x) => x.valor === c.escopo)?.rotulo.toLowerCase()}`)}
                        </p>
                      </div>
                      {c.oculta && <EyeOff className="h-4 w-4 shrink-0" aria-label="Oculta de todos" />}
                      <button
                        onClick={() => setEditando({ ...c, opcoesTexto: (c.opcoes ?? []).join('\n') })}
                        className="shrink-0 rounded p-1.5 text-texto-suave hover:bg-slate-100 hover:text-texto"
                        aria-label={`Editar ${c.rotulo}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {!c.campo_empresa && (
                        <button onClick={() => setExcluir(c)} className="shrink-0 rounded p-1.5 text-texto-suave hover:bg-erro-suave hover:text-erro" aria-label={`Excluir ${c.rotulo}`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {novaAba && (
        <ModalNovaAba
          existentes={abas.map((a) => a.id)}
          ordem={(Math.max(0, ...abas.map((a) => a.ordem ?? 0)) || 0) + 10}
          aoFechar={() => setNovaAba(false)}
          aoCriar={async (id) => {
            setNovaAba(false);
            setMudou(true);
            await carregarAbas();
            setAbaId(id);
          }}
        />
      )}

      <ModalConfirmacao
        aberto={!!excluir}
        aoFechar={() => setExcluir(null)}
        aoConfirmar={() => void confirmarExclusao()}
        carregando={salvando}
        titulo={`Excluir a coluna “${excluir?.rotulo ?? ''}”?`}
        mensagem="A coluna some da planilha para todos. Os valores já digitados continuam guardados no banco e voltam a aparecer se uma coluna com a mesma chave for criada. Para só esconder, use “Oculta de todos”."
        rotuloConfirmar="Excluir coluna"
      />
    </Modal>
  );
}

function ModalNovaAba({ existentes, ordem, aoFechar, aoCriar }: { existentes: string[]; ordem: number; aoFechar: () => void; aoCriar: (id: string) => void }) {
  const { avisar } = useAvisos();
  const { confirmar } = useContabil();
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<TipoAba>('empresas');
  const [descricao, setDescricao] = useState('');
  const [restrita, setRestrita] = useState(false);
  const [salvando, setSalvando] = useState(false);

  async function criar() {
    if (!nome.trim()) return avisar('alerta', 'Informe o nome da aba.');
    if (!(await confirmar({ titulo: `Criar a aba “${nome.trim()}”?`, mensagem: 'A aba nova aparece na planilha do Contábil (depois você inclui as colunas).', rotuloConfirmar: 'Criar aba' }))) return;
    const id = chaveDe(nome, existentes).slice(0, 40);
    setSalvando(true);
    const { error } = await criarClienteNavegador()
      .from('contabil_abas')
      .insert({ id: id.length < 2 ? `aba_${id}` : id, nome: nome.trim(), tipo, descricao: descricao.trim() || null, restrita, ordem });
    setSalvando(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', 'Aba criada. Agora inclua as colunas.');
    aoCriar(id.length < 2 ? `aba_${id}` : id);
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Nova aba"
      largura="sm"
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar} disabled={salvando}>Cancelar</Botao>
          <Botao onClick={() => void criar()} carregando={salvando}>Criar aba</Botao>
        </>
      }
    >
      <div className="space-y-3">
        <Campo rotulo="Nome *" value={nome} maxLength={60} autoFocus onChange={(e) => setNome(e.target.value)} />
        <Selecao rotulo="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoAba)}>
          {TIPOS_ABA.map((t) => (
            <option key={t.valor} value={t.valor}>{t.rotulo}</option>
          ))}
        </Selecao>
        <Campo rotulo="Descrição" value={descricao} maxLength={300} onChange={(e) => setDescricao(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={restrita} onChange={(e) => setRestrita(e.target.checked)} /> Restrita (só para quem receber a aba em Acessos)
        </label>
      </div>
    </Modal>
  );
}
