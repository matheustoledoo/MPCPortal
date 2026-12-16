'use client';

import { useState } from 'react';

import { ArrowDown, ArrowUp, Heading, Link2, MessageSquareWarning, Pencil, Plus, Save, Trash2, Type, X } from 'lucide-react';

import { useContabil } from '@/components/contabil/MesContabil';
import { BlocosConteudo } from '@/components/conhecimento/Blocos';
import { AreaTexto, Botao, Campo, Selecao, cn, useAvisos } from '@/components/ui';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { BlocoConteudo, TipoBloco } from '@/types/banco';

const TIPOS: { tipo: TipoBloco; rotulo: string; icone: typeof Type }[] = [
  { tipo: 'titulo', rotulo: 'Título', icone: Heading },
  { tipo: 'texto', rotulo: 'Texto', icone: Type },
  { tipo: 'destaque', rotulo: 'Destaque', icone: MessageSquareWarning },
  { tipo: 'link', rotulo: 'Link', icone: Link2 },
];

const novoId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `b${Date.now()}${Math.random().toString(36).slice(2, 7)}`);

/**
 * Abas de apoio da planilha (Legendas, Prazos de entrega): o texto é
 * editável por quem pode editar o Contábil. Cada mudança (incluir, mover,
 * excluir bloco e salvar) pede confirmação.
 */
export function EditorConteudoAba({
  abaId,
  nomeAba,
  blocos: iniciais,
  podeEditar,
  aoSalvar,
}: {
  abaId: string;
  nomeAba: string;
  blocos: BlocoConteudo[];
  podeEditar: boolean;
  aoSalvar: (b: BlocoConteudo[]) => void;
}) {
  const { confirmar } = useContabil();
  const { avisar } = useAvisos();
  const [editando, setEditando] = useState(false);
  const [blocos, setBlocos] = useState<BlocoConteudo[]>(iniciais);
  const [salvando, setSalvando] = useState(false);

  const mudar = (id: string, m: Partial<BlocoConteudo>) => setBlocos((bs) => bs.map((b) => (b.id === id ? { ...b, ...m } : b)));

  async function incluir(tipo: TipoBloco, depoisDe?: number) {
    const rotulo = TIPOS.find((t) => t.tipo === tipo)?.rotulo.toLowerCase();
    if (!(await confirmar({ titulo: `Incluir bloco de ${rotulo}?`, mensagem: `Um bloco novo de ${rotulo} entra ${depoisDe === undefined ? 'no fim' : 'logo abaixo'} da aba ${nomeAba}. Ele só fica salvo quando você clicar em “Salvar”.` }))) return;
    const b: BlocoConteudo = { id: novoId(), tipo, texto: '', ...(tipo === 'destaque' ? { tom: 'info' as const } : {}), ...(tipo === 'link' ? { url: '' } : {}) };
    setBlocos((bs) => (depoisDe === undefined ? [...bs, b] : [...bs.slice(0, depoisDe + 1), b, ...bs.slice(depoisDe + 1)]));
  }

  async function mover(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= blocos.length) return;
    if (!(await confirmar({ titulo: 'Mover bloco?', mensagem: `O bloco “${(blocos[i].texto ?? '').slice(0, 60) || blocos[i].tipo}” vai ${d < 0 ? 'para cima' : 'para baixo'}.` }))) return;
    setBlocos((bs) => {
      const n = [...bs];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  }

  async function excluir(i: number) {
    if (!(await confirmar({ titulo: 'Excluir bloco?', mensagem: `“${(blocos[i].texto ?? '').slice(0, 80) || blocos[i].tipo}” sai da aba ${nomeAba} quando você salvar.`, perigoso: true, rotuloConfirmar: 'Excluir' }))) return;
    setBlocos((bs) => bs.filter((_, k) => k !== i));
  }

  async function salvar() {
    if (!(await confirmar({ titulo: `Salvar a aba ${nomeAba}?`, mensagem: 'O novo texto passa a valer para toda a equipe do Contábil (a alteração fica registrada).', rotuloConfirmar: 'Salvar' }))) return;
    setSalvando(true);
    const limpos = blocos.filter((b) => (b.texto ?? '').trim() || b.url);
    const { error } = await criarClienteNavegador().rpc('contabil_salvar_conteudo', { p_aba: abaId, p_conteudo: limpos });
    setSalvando(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', `Aba ${nomeAba} salva.`);
    setBlocos(limpos);
    setEditando(false);
    aoSalvar(limpos);
  }

  async function cancelar() {
    if (JSON.stringify(blocos) !== JSON.stringify(iniciais) && !(await confirmar({ titulo: 'Descartar alterações?', mensagem: 'O que você mudou nesta aba e ainda não salvou será perdido.', perigoso: true, rotuloConfirmar: 'Descartar' }))) return;
    setBlocos(iniciais);
    setEditando(false);
  }

  if (!editando) {
    return (
      <div>
        {podeEditar && (
          <div className="mb-4 flex justify-end">
            <Botao variante="secundario" tamanho="sm" onClick={() => setEditando(true)}>
              <Pencil className="h-4 w-4" /> Editar esta aba
            </Botao>
          </div>
        )}
        {blocos.length ? <BlocosConteudo blocos={blocos} /> : <p className="text-sm text-texto-suave">Aba sem conteúdo.{podeEditar ? ' Clique em “Editar esta aba” para escrever.' : ''}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-marca-200 bg-white px-3 py-2 shadow-sm">
        <span className="text-sm font-medium text-texto">Editando {nomeAba}</span>
        <div className="ml-auto flex gap-2">
          <Botao variante="sutil" tamanho="sm" onClick={() => void cancelar()} disabled={salvando}>
            <X className="h-4 w-4" /> Cancelar
          </Botao>
          <Botao tamanho="sm" onClick={() => void salvar()} carregando={salvando}>
            <Save className="h-4 w-4" /> Salvar
          </Botao>
        </div>
      </div>

      {blocos.map((b, i) => (
        <div key={b.id} className="rounded-xl border border-borda bg-white p-3">
          <div className="mb-2 flex items-center gap-2">
            <Selecao value={b.tipo} onChange={(e) => mudar(b.id, { tipo: e.target.value as TipoBloco })} className="h-8 w-36 text-xs" aria-label="Tipo do bloco">
              {TIPOS.map((t) => <option key={t.tipo} value={t.tipo}>{t.rotulo}</option>)}
            </Selecao>
            {b.tipo === 'destaque' && (
              <Selecao value={b.tom ?? 'info'} onChange={(e) => mudar(b.id, { tom: e.target.value as BlocoConteudo['tom'] })} className="h-8 w-36 text-xs" aria-label="Tom do destaque">
                <option value="info">Informação</option>
                <option value="atencao">Atenção</option>
                <option value="importante">Importante</option>
              </Selecao>
            )}
            <div className="ml-auto flex items-center gap-0.5">
              <Botao variante="fantasma" tamanho="icone" onClick={() => void mover(i, -1)} disabled={i === 0} aria-label="Subir"><ArrowUp className="h-4 w-4" /></Botao>
              <Botao variante="fantasma" tamanho="icone" onClick={() => void mover(i, 1)} disabled={i === blocos.length - 1} aria-label="Descer"><ArrowDown className="h-4 w-4" /></Botao>
              <Botao variante="fantasma" tamanho="icone" onClick={() => void incluir('texto', i)} aria-label="Incluir bloco abaixo" title="Incluir bloco abaixo"><Plus className="h-4 w-4" /></Botao>
              <Botao variante="fantasma" tamanho="icone" onClick={() => void excluir(i)} aria-label="Excluir bloco"><Trash2 className="h-4 w-4 text-erro" /></Botao>
            </div>
          </div>
          {b.tipo === 'titulo' ? (
            <Campo value={b.texto ?? ''} onChange={(e) => mudar(b.id, { texto: e.target.value })} className="font-semibold" maxLength={300} />
          ) : b.tipo === 'link' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Campo value={b.texto ?? ''} onChange={(e) => mudar(b.id, { texto: e.target.value })} placeholder="Texto do link" maxLength={300} />
              <Campo value={b.url ?? ''} onChange={(e) => mudar(b.id, { url: e.target.value })} placeholder="https://…" maxLength={1000} />
            </div>
          ) : (
            <AreaTexto value={b.texto ?? ''} onChange={(e) => mudar(b.id, { texto: e.target.value })} rows={Math.min(14, Math.max(3, (b.texto ?? '').split('\n').length + 1))} maxLength={20000} />
          )}
        </div>
      ))}

      <div className={cn('flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-borda p-3')}>
        <span className="text-xs text-texto-suave">Incluir no fim:</span>
        {TIPOS.map((t) => (
          <Botao key={t.tipo} variante="sutil" tamanho="sm" onClick={() => void incluir(t.tipo)}>
            <t.icone className="h-4 w-4" /> {t.rotulo}
          </Botao>
        ))}
      </div>
    </div>
  );
}
