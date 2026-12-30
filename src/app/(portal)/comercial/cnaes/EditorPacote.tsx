'use client';

import { useMemo, useState } from 'react';

import { ArrowDown, ArrowUp, Star, Trash2, TriangleAlert } from 'lucide-react';

import { BuscaCnae } from '@/components/comercial/BuscaCnae';
import { AvisoCaixa } from '@/components/comercial/Pecas';
import { AreaTexto, Botao, Campo, Combo, Modal, cn, useAvisos } from '@/components/ui';
import { formatarCnae, soDigitos, type Subclasse } from '@/lib/comercial/cnae';
import { chaveTexto, mensagemErro } from '@/lib/comercial/comum';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { ItemCnae, PacoteCnae } from '@/types/comercial';

const ANEXOS = ['I', 'II', 'III', 'IV', 'V'];
export type RascunhoPacote = Pick<PacoteCnae, 'titulo' | 'area' | 'itens' | 'observacao'> & { id: string | null; updated_at: string | null };

/** Tira campos vazios: o banco guarda só o que foi preenchido. */
function limparItem(i: ItemCnae): ItemCnae {
  const saida: ItemCnae = { codigo: formatarCnae(i.codigo), descricao: i.descricao.trim() };
  if (i.anexos?.length) saida.anexos = ANEXOS.filter((a) => i.anexos!.includes(a));
  if (i.principal) saida.principal = true;
  if (i.dispensa) saida.dispensa = true;
  for (const k of ['rt', 'crea', 'obs', 'conferir'] as const) { const v = i[k]?.trim(); if (v) saida[k] = v; }
  return saida;
}

/** Monta ou altera um pacote: CNAEs, anexo do Simples de cada um e observações. */
export function EditorPacote({ inicial, ibge, areas, outros, aoFechar, aoSalvar }: {
  inicial: RascunhoPacote; ibge: Subclasse[]; areas: string[]; outros: { id: string; titulo: string }[]; aoFechar: () => void; aoSalvar: (p: PacoteCnae) => void;
}) {
  const { avisar } = useAvisos();
  const [p, setP] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [tentou, setTentou] = useState(false);
  const oficial = useMemo(() => new Map(ibge.map((s) => [s.codigo, s.descricao])), [ibge]);
  const mudarItem = (k: number, patch: Partial<ItemCnae>) => setP((a) => ({ ...a, itens: a.itens.map((x, i) => (i === k ? { ...x, ...patch } : x)) }));
  const mover = (k: number, d: -1 | 1) => setP((a) => { const l = [...a.itens]; const j = k + d; if (j < 0 || j >= l.length) return a; [l[k], l[j]] = [l[j], l[k]]; return { ...a, itens: l }; });
  const repetido = outros.find((o) => o.id !== p.id && chaveTexto(o.titulo) === chaveTexto(p.titulo));
  const temPrincipal = p.itens.some((i) => i.principal);

  async function salvar() {
    setTentou(true);
    if (!p.titulo.trim() || p.itens.length === 0) return;
    setOcupado(true);
    const linha = { titulo: p.titulo.trim().slice(0, 160), area: p.area?.trim() || null, observacao: p.observacao.trim(), itens: p.itens.map(limparItem) };
    const s = criarClienteNavegador();
    const { data, error } = p.id
      ? await s.from('comercial_cnae_pacotes').update(linha).eq('id', p.id).eq('updated_at', p.updated_at!).select('*').maybeSingle()
      : await s.from('comercial_cnae_pacotes').insert({ ...linha, origem: 'portal', ordem: 1000 }).select('*').single();
    setOcupado(false);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    if (!data) { avisar('erro', 'Este pacote foi alterado por outra pessoa. Feche, recarregue a página e refaça a mudança.'); return; }
    avisar('sucesso', p.id ? 'Pacote salvo.' : 'Pacote criado.');
    aoSalvar(data as PacoteCnae);
  }

  return (
    <Modal aberto largura="xl" aoFechar={aoFechar} titulo={p.id ? 'Editar pacote' : 'Novo pacote de CNAEs'} rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao onClick={() => void salvar()} carregando={ocupado}>Salvar pacote</Botao></>}>
      <div className="min-h-96 space-y-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_280px]">
          <Campo rotulo="Nome do pacote" value={p.titulo} maxLength={160} autoFocus={!p.titulo} placeholder="Ex.: Clínica de estética" erro={tentou && !p.titulo.trim() ? 'Dê um nome ao pacote.' : undefined} onChange={(e) => setP({ ...p, titulo: e.target.value })} />
          <Combo rotulo="Área" valor={p.area} opcoes={areas} permiteLivre placeholder="Escolha ou escreva" aoMudar={(v) => setP({ ...p, area: v })} />
        </div>
        {repetido && <AvisoCaixa tom="alerta">Já existe um pacote com o nome “{repetido.titulo}”.</AvisoCaixa>}
        <div>
          <span className="mb-1.5 block text-sm font-medium text-texto-suave">Incluir CNAE</span>
          <BuscaCnae
            jaTem={p.itens.map((i) => i.codigo)}
            aoAdicionar={(novos) => setP((a) => {
              const tem = new Set(a.itens.map((i) => soDigitos(i.codigo)));
              const entram: ItemCnae[] = novos.filter((n) => !tem.has(soDigitos(n.codigo))).map((n) => ({ codigo: formatarCnae(n.codigo), descricao: n.descricao, anexos: ANEXOS.filter((x) => new RegExp(`\\b${x}\\b`).test(n.anexo ?? '')) }));
              return { ...a, itens: [...a.itens, ...entram].slice(0, 60) };
            })}
          />
          {tentou && p.itens.length === 0 && <p className="mt-1.5 text-xs font-medium text-erro">Inclua ao menos um CNAE.</p>}
        </div>
        <ul className="space-y-2">
          {p.itens.map((i, k) => {
            const certa = oficial.get(soDigitos(i.codigo));
            const principal = i.principal || (!temPrincipal && k === 0);
            return (
              <li key={`${i.codigo}-${k}`} className={cn('rounded-xl border p-3', principal ? 'border-marca-300 bg-marca-50/40' : 'border-borda bg-white')}>
                <div className="flex items-start gap-2.5">
                  <button type="button" onClick={() => setP((a) => ({ ...a, itens: a.itens.map((x, j) => ({ ...x, principal: j === k })) }))} aria-pressed={principal} title={principal ? 'CNAE principal' : 'Marcar como principal'} aria-label={`Marcar ${formatarCnae(i.codigo)} como principal`} className={cn('mt-1 shrink-0', principal ? 'text-marca-700' : 'text-texto-fraco hover:text-marca-600')}><Star className={cn('h-4 w-4', principal && 'fill-current')} /></button>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm"><span className="font-semibold tabular-nums text-texto">{formatarCnae(i.codigo)}</span> <span className="text-texto">{i.descricao}</span></p>
                    {ibge.length > 0 && (certa === undefined
                      ? <p className="mt-1 flex items-center gap-1.5 text-xs text-erro"><TriangleAlert className="h-3.5 w-3.5 shrink-0" /> Este código não está na lista oficial do IBGE.</p>
                      : chaveTexto(certa) !== chaveTexto(i.descricao) && <p className="mt-1 text-xs text-texto-suave">Oficial: {certa} <button type="button" className="font-medium text-marca-700 hover:underline" onClick={() => mudarItem(k, { descricao: certa, conferir: undefined })}>usar esta descrição</button></p>)}
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <span className="flex items-center gap-1" role="group" aria-label="Anexos do Simples">
                        <span className="mr-1 text-xs text-texto-suave">Anexo</span>
                        {ANEXOS.map((x) => {
                          const tem = Boolean(i.anexos?.includes(x));
                          return <button key={x} type="button" aria-pressed={tem} onClick={() => mudarItem(k, { anexos: tem ? i.anexos!.filter((y) => y !== x) : [...(i.anexos ?? []), x] })} className={cn('h-7 w-8 rounded-md border text-xs font-semibold', tem ? 'border-marca-700 bg-marca-700 text-white' : 'border-borda-forte bg-white text-texto-suave hover:border-marca-400')}>{x}</button>;
                        })}
                      </span>
                      <label className="flex items-center gap-1.5 text-xs text-texto-suave"><input type="checkbox" checked={Boolean(i.dispensa)} onChange={(e) => mudarItem(k, { dispensa: e.target.checked })} className="h-4 w-4 accent-[var(--color-marca-700)]" /> Dispensada</label>
                      <input value={i.rt ?? ''} maxLength={60} onChange={(e) => mudarItem(k, { rt: e.target.value })} placeholder="Resp. técnico" aria-label="Responsável técnico" className="h-8 w-32 rounded-md border border-borda-forte bg-white px-2 text-xs placeholder:text-texto-fraco focus:border-marca-500" />
                      <input value={i.crea ?? ''} maxLength={60} onChange={(e) => mudarItem(k, { crea: e.target.value })} placeholder="CREA" aria-label="CREA" className="h-8 w-28 rounded-md border border-borda-forte bg-white px-2 text-xs placeholder:text-texto-fraco focus:border-marca-500" />
                      <input value={i.obs ?? ''} maxLength={300} onChange={(e) => mudarItem(k, { obs: e.target.value })} placeholder="Observação" aria-label="Observação" className="h-8 min-w-40 flex-1 rounded-md border border-borda-forte bg-white px-2 text-xs placeholder:text-texto-fraco focus:border-marca-500" />
                    </div>
                    {i.conferir && <AvisoCaixa tom="alerta" className="mt-2 text-xs" acoes={<button type="button" className="text-xs font-medium text-marca-700 hover:underline" onClick={() => mudarItem(k, { conferir: undefined })}>Já conferi</button>}>{i.conferir}</AvisoCaixa>}
                  </div>
                  <div className="flex shrink-0 items-center">
                    <button type="button" disabled={k === 0} onClick={() => mover(k, -1)} aria-label="Subir" className="rounded p-1 text-texto-fraco hover:text-texto disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" disabled={k === p.itens.length - 1} onClick={() => mover(k, 1)} aria-label="Descer" className="rounded p-1 text-texto-fraco hover:text-texto disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setP((a) => ({ ...a, itens: a.itens.filter((_, j) => j !== k) }))} aria-label={`Tirar ${formatarCnae(i.codigo)}`} className="rounded p-1 text-texto-fraco hover:text-erro"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <AreaTexto rotulo="Observação do pacote" rows={2} maxLength={2000} value={p.observacao} onChange={(e) => setP({ ...p, observacao: e.target.value })} />
      </div>
    </Modal>
  );
}
