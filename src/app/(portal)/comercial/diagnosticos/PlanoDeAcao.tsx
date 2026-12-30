'use client';

import { useState } from 'react';

import Link from 'next/link';
import { ArrowUpRight, ListTodo, Plus, Trash2, WandSparkles } from 'lucide-react';

import { AvisoCaixa } from '@/components/comercial/Pecas';
import { SeletorPessoas } from '@/components/equipe/Pessoas';
import { Botao, Campo, Selecao, useAvisos } from '@/components/ui';
import { hojeIso, mensagemErro, novoId, somarDiasUteis } from '@/lib/comercial/comum';
import type { PessoaComercial } from '@/lib/comercial/dados';
import { planoSugerido } from '@/lib/comercial/diagnostico';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { AcaoPlano, EstruturaDiagnostico, PermissoesComercial } from '@/types/comercial';

/** O que fazer com o resultado: cada ação pode virar tarefa de alguém da equipe. */
export function PlanoDeAcao({ plano, estrutura: e, respostas, pessoas, permissoes, cliente, empresaId, meuId, meuNome, disabled, aoMudar }: {
  plano: AcaoPlano[]; estrutura: EstruturaDiagnostico; respostas: Record<string, number>; pessoas: PessoaComercial[]; permissoes: PermissoesComercial; cliente: string; empresaId: string | null;
  meuId: string; meuNome: string; disabled: boolean; aoMudar: (p: AcaoPlano[]) => void;
}) {
  const { avisar } = useAvisos();
  const [ocupado, setOcupado] = useState(false);
  const mudar = (id: string, patch: Partial<AcaoPlano>) => aoMudar(plano.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const semTarefa = plano.filter((a) => !a.tarefa_id && a.acao.trim());

  function sugerir() {
    const novas = planoSugerido(e, respostas, plano);
    if (novas.length === 0) { avisar('info', plano.length ? 'As prioridades já estão no plano.' : 'Responda o questionário primeiro: as sugestões saem das notas 0 e 1.'); return; }
    aoMudar([...plano, ...novas].slice(0, 100));
  }

  async function criarTarefas() {
    setOcupado(true);
    const linhas = semTarefa.map((a) => {
      const area = e.dimensoes.find((d) => d.id === a.dimensao);
      return {
        titulo: a.acao.trim().slice(0, 160), descricao: `Plano de ação do diagnóstico de ${cliente}${area ? ` (${area.curto || area.nome})` : ''}.${a.acao.trim().length > 160 ? `\n\n${a.acao.trim()}` : ''}`,
        categoria: 'Cliente', vencimento: a.prazo, responsaveis: [a.responsavel_id ?? meuId], empresa_id: empresaId, empresa: cliente.slice(0, 160), criado_por: meuId, criado_por_nome: meuNome,
      };
    });
    const { data, error } = await criarClienteNavegador().from('tarefas').insert(linhas).select('id');
    setOcupado(false);
    if (error || !data) { avisar('erro', `Não foi possível criar as tarefas: ${mensagemErro(error)}`); return; }
    const ids = (data as { id: string }[]).map((x) => x.id);
    const mapa = new Map(semTarefa.map((a, i) => [a.id, ids[i]]));
    aoMudar(plano.map((a) => (mapa.get(a.id) ? { ...a, tarefa_id: mapa.get(a.id)! } : a)));
    avisar('sucesso', `${ids.length} ${ids.length === 1 ? 'tarefa criada' : 'tarefas criadas'}.`);
  }

  return (
    <div className="space-y-4">
      {!disabled && (
        <div className="flex flex-wrap items-center gap-2">
          <Botao variante="secundario" onClick={sugerir}><WandSparkles className="h-4 w-4" /> Sugerir pelas prioridades</Botao>
          <Botao variante="secundario" disabled={plano.length >= 100} onClick={() => aoMudar([...plano, { id: novoId(), dimensao: e.dimensoes[0]?.id ?? '', pergunta: null, acao: '', prazo: null, responsavel_id: null, tarefa_id: null }])}><Plus className="h-4 w-4" /> Nova ação</Botao>
          {permissoes.tarefas && semTarefa.length > 0 && <Botao onClick={() => void criarTarefas()} carregando={ocupado}><ListTodo className="h-4 w-4" /> Criar {semTarefa.length} {semTarefa.length === 1 ? 'tarefa' : 'tarefas'}</Botao>}
        </div>
      )}
      {plano.length === 0 ? (
        <AvisoCaixa tom="neutro">O plano está vazio. As sugestões saem das perguntas com nota 0 ou 1, começando pelas áreas mais fracas.</AvisoCaixa>
      ) : (
        <ul className="space-y-3">
          {plano.map((a) => (
            <li key={a.id} className="rounded-xl border border-borda bg-white p-3.5">
              <div className="flex items-start gap-2">
                <textarea value={a.acao} rows={2} maxLength={600} disabled={disabled} aria-label="Ação" placeholder="O que será feito" onChange={(ev) => mudar(a.id, { acao: ev.target.value })} className="w-full resize-y rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-sm font-medium text-texto placeholder:text-texto-fraco hover:border-borda focus:border-marca-500" />
                {!disabled && <button type="button" onClick={() => aoMudar(plano.filter((x) => x.id !== a.id))} aria-label="Remover ação" className="mt-1 rounded p-1.5 text-texto-fraco hover:bg-superficie hover:text-erro"><Trash2 className="h-4 w-4" /></button>}
              </div>
              <div className="mt-2 grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_170px_200px_auto]">
                <Selecao aria-label="Área" value={a.dimensao} disabled={disabled} onChange={(ev) => mudar(a.id, { dimensao: ev.target.value })}>{e.dimensoes.map((d) => <option key={d.id} value={d.id}>{d.curto || d.nome}</option>)}</Selecao>
                <Campo type="date" aria-label="Prazo" value={a.prazo ?? ''} disabled={disabled} onChange={(ev) => mudar(a.id, { prazo: ev.target.value || null })} />
                <SeletorPessoas pessoas={pessoas} selecionadas={a.responsavel_id ? [a.responsavel_id] : []} multiplo={false} vazio="Quem faz" desabilitado={disabled} aoMudar={(ids) => mudar(a.id, { responsavel_id: ids[0] ?? null })} />
                {a.tarefa_id ? (permissoes.tarefas ? <Link href={`/tarefas?tarefa=${a.tarefa_id}`} className="inline-flex h-10 items-center gap-1 text-sm font-medium text-marca-700 hover:underline">Ver tarefa <ArrowUpRight className="h-3.5 w-3.5" /></Link> : <span className="flex h-10 items-center text-xs text-texto-suave">Tarefa criada</span>)
                  : !disabled && !a.prazo ? <button type="button" onClick={() => mudar(a.id, { prazo: somarDiasUteis(hojeIso(), 30) })} className="h-10 text-left text-xs font-medium text-marca-700 hover:underline">Prazo de 30 dias</button> : <span />}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!permissoes.tarefas && plano.length > 0 && <p className="text-xs text-texto-fraco">Para transformar ações em tarefas é preciso ter acesso a Tarefas.</p>}
    </div>
  );
}
