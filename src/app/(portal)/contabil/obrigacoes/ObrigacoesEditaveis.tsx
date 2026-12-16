'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Bell,
  CheckCircle2,
  Circle,
  ClipboardList,
  Link2,
  ListChecks,
  Pencil,
  Plus,
  Repeat,
  Search,
  Trash2,
  X,
} from 'lucide-react';

import { useContabil } from '@/components/contabil/MesContabil';
import { AreaTexto, Botao, CabecalhoCartao, Campo, Carregando, Cartao, Modal, Selecao, cn, useAvisos } from '@/components/ui';
import type { PessoaContabil, PlanilhaContabil } from '@/lib/contabil';
import { rotuloMes, somarMes } from '@/lib/contabil-mes';
import { hojeIso } from '@/lib/contabil-painel';
import { criarClienteNavegador } from '@/lib/supabase/client';

export interface Obrigacao {
  id: string;
  titulo: string;
  descricao: string;
  categoria: string;
  contabil_empresa_id: string | null;
  empresa: string | null;
  empresa_codigo: string | null;
  competencia: string | null;
  vencimento: string;
  responsavel_id: string | null;
  responsavel: string | null;
  status: 'pendente' | 'concluido' | 'cancelado';
  concluido_em: string | null;
  origem_aba: string | null;
  origem_aba_nome: string | null;
  origem_coluna: string | null;
  origem_coluna_rotulo: string | null;
  origem_linha_id: string | null;
  valor_ao_concluir: string | null;
  recorrencia: 'nenhuma' | 'mensal' | 'trimestral' | 'anual';
  tarefa_id: string | null;
  tarefa_status: string | null;
  pode_editar: boolean;
}

/** Rascunho de obrigação (nova ou em edição); também chega pronto de um prazo calculado. */
export interface RascunhoObrigacao {
  id?: string;
  titulo: string;
  descricao: string;
  categoria: string;
  empresa_id: string | null;
  empresa_nome: string | null;
  competencia: string | null;
  vencimento: string;
  responsavel_id: string | null;
  origem_aba: string | null;
  origem_coluna: string | null;
  origem_linha_id: string | null;
  valor_ao_concluir: string;
  recorrencia: Obrigacao['recorrencia'];
  criar_tarefa: boolean;
  tipo_tarefa: 'tarefa' | 'lembrete';
  tarefa_id?: string | null;
}

const CATEGORIAS = ['Federal', 'Estadual', 'Municipal', 'Trabalhista', 'Interna', 'Outro'];
const RECORRENCIAS: { valor: Obrigacao['recorrencia']; rotulo: string }[] = [
  { valor: 'nenhuma', rotulo: 'Não se repete' },
  { valor: 'mensal', rotulo: 'Todo mês' },
  { valor: 'trimestral', rotulo: 'Todo trimestre' },
  { valor: 'anual', rotulo: 'Todo ano' },
];
const dataBr = (iso: string) => iso.split('-').reverse().join('/');

export function rascunhoVazio(mes: string): RascunhoObrigacao {
  return {
    titulo: '',
    descricao: '',
    categoria: 'Federal',
    empresa_id: null,
    empresa_nome: null,
    competencia: mes,
    vencimento: `${somarMes(mes, 1)}-20`,
    responsavel_id: null,
    origem_aba: null,
    origem_coluna: null,
    origem_linha_id: null,
    valor_ao_concluir: '',
    recorrencia: 'nenhuma',
    criar_tarefa: true,
    tipo_tarefa: 'tarefa',
  };
}

type Filtro = 'mes' | 'abertas' | 'atrasadas' | 'concluidas' | 'todas';

/**
 * Obrigações do Contábil cadastradas pela equipe: cada uma pode apontar para a
 * célula da planilha de onde vem (aba/coluna/linha), vira evento no Calendário
 * e, se pedido, uma tarefa ou lembrete em Tarefas. Concluir aqui (ou concluir
 * a tarefa) grava o valor na célula de origem e cria a próxima, se recorrente.
 */
export function ObrigacoesEditaveis({
  planilhas,
  podeEditar,
  rascunhoExterno,
  aoUsarRascunho,
}: {
  planilhas: Record<string, PlanilhaContabil | null>;
  podeEditar: boolean;
  rascunhoExterno: RascunhoObrigacao | null;
  aoUsarRascunho: () => void;
}) {
  const { mes, confirmar } = useContabil();
  const { avisar } = useAvisos();
  const params = useSearchParams();
  const [lista, setLista] = useState<Obrigacao[] | null>(null);
  const [pessoas, setPessoas] = useState<PessoaContabil[]>([]);
  const [filtro, setFiltro] = useState<Filtro>('mes');
  const [busca, setBusca] = useState('');
  const [editando, setEditando] = useState<RascunhoObrigacao | null>(null);
  const hoje = hojeIso();

  const carregar = useCallback(async () => {
    const supabase = criarClienteNavegador();
    const [{ data, error }, { data: ps }] = await Promise.all([supabase.rpc('contabil_obrigacoes_lista'), supabase.rpc('contabil_pessoas')]);
    if (error) avisar('erro', error.message);
    setLista((data as Obrigacao[] | null) ?? []);
    setPessoas(((ps as PessoaContabil[] | null) ?? []).filter((p) => p.ativo));
  }, [avisar]);
  useEffect(() => void carregar(), [carregar]);

  useEffect(() => {
    if (rascunhoExterno) {
      setEditando(rascunhoExterno);
      aoUsarRascunho();
    }
  }, [rascunhoExterno, aoUsarRascunho]);

  // ?obrigacao=<id> (link que vai na descrição da tarefa) abre a obrigação.
  const pedida = params.get('obrigacao');
  useEffect(() => {
    if (!pedida || !lista) return;
    const o = lista.find((x) => x.id === pedida);
    if (o) setEditando(paraRascunho(o));
  }, [pedida, lista]);

  const termo = busca.trim().toLowerCase();
  const visiveis = useMemo(() => {
    const ini = `${mes}-01`;
    const fim = `${mes}-31`;
    return (lista ?? []).filter((o) => {
      if (termo && !`${o.titulo} ${o.empresa ?? ''} ${o.responsavel ?? ''}`.toLowerCase().includes(termo)) return false;
      switch (filtro) {
        case 'mes':
          // Do mês escolhido (vencimento ou competência) + atrasadas que seguem abertas.
          return (o.vencimento >= ini && o.vencimento <= fim) || o.competencia === mes || (o.status === 'pendente' && o.vencimento < ini && o.vencimento < hoje);
        case 'abertas':
          return o.status === 'pendente';
        case 'atrasadas':
          return o.status === 'pendente' && o.vencimento < hoje;
        case 'concluidas':
          return o.status === 'concluido';
        default:
          return true;
      }
    });
  }, [lista, filtro, termo, mes, hoje]);

  const contar = (f: Filtro) =>
    (lista ?? []).filter((o) =>
      f === 'abertas' ? o.status === 'pendente' : f === 'atrasadas' ? o.status === 'pendente' && o.vencimento < hoje : f === 'concluidas' ? o.status === 'concluido' : true,
    ).length;

  async function concluir(o: Obrigacao) {
    const fechar = o.status !== 'concluido';
    const ok = await confirmar({
      titulo: fechar ? 'Concluir obrigação?' : 'Reabrir obrigação?',
      mensagem: fechar
        ? [
            `“${o.titulo}”${o.empresa ? ` — ${o.empresa}` : ''} será marcada como concluída.`,
            o.origem_coluna ? ` A célula “${o.origem_coluna_rotulo ?? o.origem_coluna}” da aba ${o.origem_aba_nome ?? o.origem_aba} recebe “${o.valor_ao_concluir || `ENTREGUE EM ${dataBr(hoje)}`}”.` : '',
            o.recorrencia !== 'nenhuma' ? ' A próxima ocorrência é criada automaticamente.' : '',
            o.tarefa_id ? ' A tarefa ligada também é concluída.' : '',
          ].join('')
        : `“${o.titulo}” volta a ficar pendente${o.origem_coluna ? ' e a célula de origem é limpa' : ''}.`,
      rotuloConfirmar: fechar ? 'Concluir' : 'Reabrir',
    });
    if (!ok) return;
    const { error } = await criarClienteNavegador().rpc('contabil_concluir_obrigacao', { p_id: o.id, p_concluir: fechar });
    if (error) return avisar('erro', error.message);
    avisar('sucesso', fechar ? 'Obrigação concluída.' : 'Obrigação reaberta.');
    void carregar();
    window.dispatchEvent(new Event('contabil:recarregar'));
  }

  async function excluir(o: Obrigacao) {
    const ok = await confirmar({
      titulo: 'Excluir obrigação?',
      mensagem: `“${o.titulo}”${o.empresa ? ` — ${o.empresa}` : ''} sai da lista e do Calendário. ${o.tarefa_id ? 'A tarefa ligada continua em Tarefas (exclua lá, se quiser).' : ''}`,
      rotuloConfirmar: 'Excluir',
      perigoso: true,
    });
    if (!ok) return;
    const { error } = await criarClienteNavegador().rpc('contabil_excluir_obrigacao', { p_id: o.id });
    if (error) return avisar('erro', error.message);
    avisar('sucesso', 'Obrigação excluída.');
    void carregar();
  }

  return (
    <Cartao>
      <CabecalhoCartao
        titulo={<span className="inline-flex items-center gap-1.5"><ListChecks className="h-4 w-4 text-marca-600" /> Obrigações da equipe — {rotuloMes(mes)}</span>}
        descricao="Crie prazos e obrigações ligados à célula da planilha de onde vêm. Cada uma vai para o Calendário e, se quiser, vira tarefa ou lembrete em Tarefas: concluir em qualquer lugar conclui nos outros e anota na planilha."
        acoes={
          podeEditar ? (
            <Botao tamanho="sm" onClick={() => setEditando(rascunhoVazio(mes))}>
              <Plus className="h-4 w-4" /> Nova obrigação
            </Botao>
          ) : undefined
        }
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-borda px-5 py-3">
        {(
          [
            ['mes', `Do mês (${rotuloMes(mes)})`],
            ['abertas', `Abertas · ${contar('abertas')}`],
            ['atrasadas', `Atrasadas · ${contar('atrasadas')}`],
            ['concluidas', `Concluídas · ${contar('concluidas')}`],
            ['todas', `Todas · ${contar('todas')}`],
          ] as const
        ).map(([v, r]) => (
          <button
            key={v}
            type="button"
            onClick={() => setFiltro(v)}
            className={cn('rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset', filtro === v ? 'bg-marca-50 text-marca-800 ring-marca-300' : 'bg-white text-texto-suave ring-borda hover:text-texto')}
          >
            {r}
          </button>
        ))}
        <div className="relative ml-auto w-full sm:w-60">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar obrigação, empresa…" className="h-8 w-full rounded-lg border border-borda bg-white pl-8 pr-3 text-xs outline-none focus:border-marca-400" />
        </div>
      </div>

      {lista === null ? (
        <div className="p-5"><Carregando /></div>
      ) : visiveis.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-texto-suave">
          Nenhuma obrigação aqui. {podeEditar && 'Use “Nova obrigação” ou “Acompanhar” num dos prazos calculados abaixo.'}
        </p>
      ) : (
        <ul className="divide-y divide-borda">
          {visiveis.map((o) => {
            const atrasada = o.status === 'pendente' && o.vencimento < hoje;
            return (
              <li key={o.id} className={cn('flex flex-wrap items-center gap-3 px-5 py-3', o.status === 'concluido' && 'bg-slate-50/60')}>
                <button
                  type="button"
                  disabled={!o.pode_editar}
                  onClick={() => void concluir(o)}
                  className="shrink-0 text-texto-fraco hover:text-sucesso disabled:cursor-not-allowed"
                  aria-label={o.status === 'concluido' ? 'Reabrir' : 'Concluir'}
                  title={o.status === 'concluido' ? 'Reabrir' : 'Concluir'}
                >
                  {o.status === 'concluido' ? <CheckCircle2 className="h-5 w-5 text-sucesso" /> : <Circle className="h-5 w-5" />}
                </button>
                <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-superficie py-1">
                  <span className={cn('text-lg font-semibold leading-none tabular-nums', atrasada ? 'text-erro' : 'text-texto')}>{o.vencimento.slice(8, 10)}</span>
                  <span className="text-[10px] uppercase text-texto-fraco">{dataBr(o.vencimento).slice(3)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className={cn('flex flex-wrap items-center gap-2 text-sm font-medium', o.status === 'concluido' ? 'text-texto-suave line-through' : 'text-texto')}>
                    <span className="rounded bg-marca-50 px-1.5 py-0.5 text-[11px] font-semibold text-marca-800 no-underline">{o.categoria}</span>
                    {o.titulo}
                    {o.empresa && (
                      <Link href={`/contabil/empresas/${o.contabil_empresa_id}?mes=${mes}`} className="font-normal text-texto-suave hover:text-marca-700">
                        · {o.empresa}
                      </Link>
                    )}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-texto-suave">
                    <span>{o.responsavel ?? 'Sem responsável'}</span>
                    {o.competencia && <span>Competência {o.competencia.split('-').reverse().join('/')}</span>}
                    {o.origem_aba && (
                      <Link href={`/contabil?aba=${o.origem_aba}&mes=${o.competencia ?? mes}`} className="inline-flex items-center gap-1 hover:text-marca-700" title="Abrir a aba de origem">
                        <Link2 className="h-3 w-3" /> {o.origem_aba_nome}
                        {o.origem_coluna_rotulo ? ` › ${o.origem_coluna_rotulo}` : ''}
                      </Link>
                    )}
                    {o.recorrencia !== 'nenhuma' && (
                      <span className="inline-flex items-center gap-1"><Repeat className="h-3 w-3" /> {RECORRENCIAS.find((r) => r.valor === o.recorrencia)?.rotulo}</span>
                    )}
                    {o.tarefa_id && (
                      <Link href={`/tarefas?tarefa=${o.tarefa_id}`} className="inline-flex items-center gap-1 hover:text-marca-700">
                        <ClipboardList className="h-3 w-3" /> Tarefa{o.tarefa_status ? ` (${o.tarefa_status.replace('_', ' ')})` : ''}
                      </Link>
                    )}
                    {atrasada && <span className="font-semibold text-erro">Atrasada</span>}
                  </p>
                </div>
                {o.pode_editar && (
                  <div className="flex shrink-0 items-center gap-1">
                    <Botao variante="fantasma" tamanho="icone" onClick={() => setEditando(paraRascunho(o))} aria-label="Editar" title="Editar">
                      <Pencil className="h-4 w-4" />
                    </Botao>
                    <Botao variante="fantasma" tamanho="icone" onClick={() => void excluir(o)} aria-label="Excluir" title="Excluir">
                      <Trash2 className="h-4 w-4 text-erro" />
                    </Botao>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editando && (
        <EditorObrigacao
          rascunho={editando}
          planilhas={planilhas}
          pessoas={pessoas}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => {
            setEditando(null);
            void carregar();
          }}
        />
      )}
    </Cartao>
  );
}

function paraRascunho(o: Obrigacao): RascunhoObrigacao {
  return {
    id: o.id,
    titulo: o.titulo,
    descricao: o.descricao,
    categoria: o.categoria,
    empresa_id: o.contabil_empresa_id,
    empresa_nome: o.empresa,
    competencia: o.competencia,
    vencimento: o.vencimento,
    responsavel_id: o.responsavel_id,
    origem_aba: o.origem_aba,
    origem_coluna: o.origem_coluna,
    origem_linha_id: o.origem_linha_id,
    valor_ao_concluir: o.valor_ao_concluir ?? '',
    recorrencia: o.recorrencia,
    criar_tarefa: false,
    tipo_tarefa: 'tarefa',
    tarefa_id: o.tarefa_id,
  };
}

function EditorObrigacao({
  rascunho,
  planilhas,
  pessoas,
  aoFechar,
  aoSalvar,
}: {
  rascunho: RascunhoObrigacao;
  planilhas: Record<string, PlanilhaContabil | null>;
  pessoas: PessoaContabil[];
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const { avisar } = useAvisos();
  const { confirmar } = useContabil();
  const [r, setR] = useState(rascunho);
  const [termo, setTermo] = useState('');
  const [sugestoes, setSugestoes] = useState<{ id: string; razao_social: string; codigo: string | null }[]>([]);
  const [salvando, setSalvando] = useState(false);
  const mudar = <K extends keyof RascunhoObrigacao>(k: K, v: RascunhoObrigacao[K]) => setR((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (termo.trim().length < 2) return setSugestoes([]);
    const t = window.setTimeout(async () => {
      const { data } = await criarClienteNavegador().rpc('contabil_buscar_empresas', { p_termo: termo });
      setSugestoes(((data as typeof sugestoes | null) ?? []).slice(0, 8));
    }, 250);
    return () => window.clearTimeout(t);
  }, [termo]);

  const abas = Object.values(planilhas).filter((p): p is PlanilhaContabil => !!p && p.aba.tipo !== 'referencia');
  const abaOrigem = abas.find((a) => a.aba.id === r.origem_aba) ?? null;
  const colunasOrigem = (abaOrigem?.colunas ?? []).filter(
    (c) => !c.campo_empresa && !['soma', 'prazo', 'referencia', 'acumulado', 'segredo'].includes(c.tipo) && c.escopo !== 'legado' && !c.chave.includes(':'),
  );
  const linhasOrigem = abaOrigem?.aba.tipo === 'lista' ? abaOrigem.linhas.filter((l) => !r.empresa_id || l.empresa_id === r.empresa_id) : [];

  async function salvar() {
    if (!r.titulo.trim()) return avisar('alerta', 'Dê um título para a obrigação.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.vencimento)) return avisar('alerta', 'Informe o vencimento.');
    if (abaOrigem?.aba.tipo === 'lista' && r.origem_coluna && !r.origem_linha_id) return avisar('alerta', 'Escolha a linha da aba de origem.');
    const ok = await confirmar({
      titulo: r.id ? 'Salvar alterações da obrigação?' : 'Criar obrigação?',
      mensagem: [
        `“${r.titulo.trim()}” com vencimento em ${dataBr(r.vencimento)}`,
        r.empresa_nome ? ` para ${r.empresa_nome}` : '',
        '. Ela aparece no Calendário',
        r.criar_tarefa && !r.tarefa_id ? ` e vira ${r.tipo_tarefa === 'lembrete' ? 'um lembrete' : 'uma tarefa'} em Tarefas` : '',
        '.',
      ].join(''),
      rotuloConfirmar: r.id ? 'Salvar' : 'Criar',
    });
    if (!ok) return;
    setSalvando(true);
    const { error } = await criarClienteNavegador().rpc('contabil_salvar_obrigacao', {
      p: {
        id: r.id ?? null,
        titulo: r.titulo.trim(),
        descricao: r.descricao,
        categoria: r.categoria,
        empresa_id: r.empresa_id,
        competencia: r.competencia || null,
        vencimento: r.vencimento,
        responsavel_id: r.responsavel_id,
        origem_aba: r.origem_coluna ? r.origem_aba : null,
        origem_coluna: r.origem_coluna,
        origem_linha_id: r.origem_coluna ? r.origem_linha_id : null,
        valor_ao_concluir: r.valor_ao_concluir,
        recorrencia: r.recorrencia,
        criar_tarefa: r.criar_tarefa,
        tipo_tarefa: r.tipo_tarefa,
      },
    });
    setSalvando(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', r.id ? 'Obrigação atualizada.' : 'Obrigação criada.');
    aoSalvar();
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={r.id ? 'Editar obrigação' : 'Nova obrigação'}
      largura="lg"
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar} disabled={salvando}>Cancelar</Botao>
          <Botao onClick={() => void salvar()} carregando={salvando}>{r.id ? 'Salvar' : 'Criar'}</Botao>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Campo rotulo="Título" value={r.titulo} maxLength={160} onChange={(e) => mudar('titulo', e.target.value)} placeholder="Ex.: DCTFWeb, EFD-Reinf 3º tri, ECD 2026…" />
          </div>
          <Selecao rotulo="Categoria" value={r.categoria} onChange={(e) => mudar('categoria', e.target.value)}>
            {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
          </Selecao>
        </div>

        <div className="relative">
          {r.empresa_id ? (
            <div className="flex items-center gap-2 rounded-lg border border-borda bg-superficie px-3 py-2 text-sm">
              <span className="flex-1 truncate">Empresa: <strong>{r.empresa_nome}</strong></span>
              <button onClick={() => setR((x) => ({ ...x, empresa_id: null, empresa_nome: null, origem_linha_id: null }))} className="text-texto-suave hover:text-texto" aria-label="Tirar empresa"><X className="h-4 w-4" /></button>
            </div>
          ) : (
            <Campo rotulo="Empresa (opcional — sem empresa vale para o escritório)" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Código, CNPJ ou nome" iconeInicial={<Search className="h-4 w-4" />} />
          )}
          {sugestoes.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-borda bg-white shadow-lg">
              {sugestoes.map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() => {
                      setR((x) => ({ ...x, empresa_id: s.id, empresa_nome: s.razao_social, origem_linha_id: null }));
                      setTermo('');
                      setSugestoes([]);
                    }}
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                  >
                    {s.codigo ? <span className="mr-2 text-texto-fraco">{s.codigo}</span> : null}
                    {s.razao_social}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Campo rotulo="Vencimento" type="date" value={r.vencimento} onChange={(e) => mudar('vencimento', e.target.value)} />
          <Campo rotulo="Competência" type="month" value={r.competencia ?? ''} onChange={(e) => mudar('competencia', e.target.value || null)} />
          <Selecao rotulo="Responsável" value={r.responsavel_id ?? ''} onChange={(e) => mudar('responsavel_id', e.target.value || null)}>
            <option value="">{r.empresa_id ? 'Responsável pela empresa' : '—'}</option>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </Selecao>
        </div>

        <AreaTexto rotulo="Descrição" rows={2} value={r.descricao} maxLength={4000} onChange={(e) => mudar('descricao', e.target.value)} />

        <fieldset className="rounded-lg border border-borda p-3">
          <legend className="px-1 text-xs font-semibold text-texto-suave">De onde vem (opcional)</legend>
          <p className="mb-2 text-[11px] text-texto-suave">
            Ligue a obrigação a uma coluna da planilha: ao concluir, o portal escreve o valor abaixo na célula da empresa, no período da competência.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Selecao rotulo="Aba" value={r.origem_aba ?? ''} onChange={(e) => setR((x) => ({ ...x, origem_aba: e.target.value || null, origem_coluna: null, origem_linha_id: null }))}>
              <option value="">—</option>
              {abas.map((a) => <option key={a.aba.id} value={a.aba.id}>{a.aba.nome}</option>)}
            </Selecao>
            <Selecao rotulo="Coluna" value={r.origem_coluna ?? ''} disabled={!abaOrigem} onChange={(e) => mudar('origem_coluna', e.target.value || null)}>
              <option value="">—</option>
              {colunasOrigem.map((c) => (
                <option key={c.chave} value={c.chave}>
                  {c.grupo ? `${c.grupo} › ` : ''}{c.rotulo}
                </option>
              ))}
            </Selecao>
            {abaOrigem?.aba.tipo === 'lista' && (
              <Selecao rotulo="Linha" value={r.origem_linha_id ?? ''} onChange={(e) => mudar('origem_linha_id', e.target.value || null)} className="sm:col-span-2">
                <option value="">—</option>
                {linhasOrigem.map((l) => (
                  <option key={l.id} value={l.linha_id ?? l.id}>
                    {String(l.dados.razao_social ?? l.dados.empresa ?? l.razao_social ?? l.id)}
                  </option>
                ))}
              </Selecao>
            )}
            <div className="sm:col-span-2">
              <Campo
                rotulo="Valor anotado ao concluir"
                value={r.valor_ao_concluir}
                maxLength={120}
                onChange={(e) => mudar('valor_ao_concluir', e.target.value)}
                placeholder="Em branco: ENTREGUE EM dd/mm/aaaa"
                disabled={!r.origem_coluna}
              />
            </div>
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <Selecao rotulo="Repetição" value={r.recorrencia} onChange={(e) => mudar('recorrencia', e.target.value as Obrigacao['recorrencia'])}>
            {RECORRENCIAS.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}
          </Selecao>
          {r.tarefa_id ? (
            <div className="flex items-end">
              <Link href={`/tarefas?tarefa=${r.tarefa_id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-borda px-3 text-sm text-marca-700 hover:bg-marca-50">
                <ClipboardList className="h-4 w-4" /> Abrir a tarefa ligada
              </Link>
            </div>
          ) : (
            <div className="flex flex-col justify-end gap-1.5">
              <label className="flex items-center gap-2 text-sm text-texto">
                <input type="checkbox" checked={r.criar_tarefa} onChange={(e) => mudar('criar_tarefa', e.target.checked)} className="h-4 w-4 rounded border-borda" />
                Criar em Tarefas e lembretes
              </label>
              {r.criar_tarefa && (
                <div className="inline-flex w-fit rounded-lg border border-borda bg-white p-0.5 text-xs">
                  {(['tarefa', 'lembrete'] as const).map((t) => (
                    <button key={t} type="button" onClick={() => mudar('tipo_tarefa', t)} className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1', r.tipo_tarefa === t ? 'bg-marca-700 text-white' : 'text-texto-suave')}>
                      {t === 'tarefa' ? <ClipboardList className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />} {t === 'tarefa' ? 'Tarefa' : 'Lembrete'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
