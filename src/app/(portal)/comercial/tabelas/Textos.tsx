'use client';

import { useMemo, useRef, useState } from 'react';

import { EyeOff, Plus, Undo2 } from 'lucide-react';

import { AvisoCaixa, MenuMais, Segmentos } from '@/components/comercial/Pecas';
import { Botao, Campo, Cartao, Modal, Selecao, Selo, cn, useAvisos } from '@/components/ui';
import { chaveTexto, dataCurta, hojeIso, mensagemErro } from '@/lib/comercial/comum';
import { VARIAVEIS, preencherTexto, valoresDaProposta } from '@/lib/comercial/textos';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { CanalTexto, MomentoTexto, PermissoesComercial, Proposta, TextoComercial } from '@/types/comercial';

const CANAIS: { valor: CanalTexto; rotulo: string }[] = [{ valor: 'whatsapp', rotulo: 'WhatsApp' }, { valor: 'email', rotulo: 'E-mail' }, { valor: 'proposta', rotulo: 'Documento' }];
const MOMENTOS: { valor: MomentoTexto; rotulo: string; canais: CanalTexto[] }[] = [
  { valor: 'envio', rotulo: 'Envio da proposta', canais: ['whatsapp', 'email'] },
  { valor: 'retorno', rotulo: 'Retorno', canais: ['whatsapp', 'email'] },
  { valor: 'validade', rotulo: 'Validade perto do fim', canais: ['whatsapp', 'email'] },
  { valor: 'aceite', rotulo: 'Boas-vindas', canais: ['whatsapp', 'email'] },
  { valor: 'recusa', rotulo: 'Quando não fecha', canais: ['whatsapp', 'email'] },
  { valor: 'diagnostico', rotulo: 'Convite para o diagnóstico', canais: ['whatsapp', 'email'] },
  { valor: 'apresentacao', rotulo: 'Apresentação', canais: ['proposta'] },
  { valor: 'condicoes', rotulo: 'Condições', canais: ['proposta'] },
  { valor: 'contrato', rotulo: 'Contrato', canais: ['proposta'] },
  { valor: 'outro', rotulo: 'Outro', canais: ['whatsapp', 'email', 'proposta'] },
];
const rotuloMomento = (m: string) => MOMENTOS.find((x) => x.valor === m)?.rotulo ?? m;

/** Mostra variáveis sem valor em destaque e o negrito do WhatsApp. */
function Previa({ texto, canal }: { texto: string; canal: CanalTexto }) {
  const partes = texto.split(canal === 'whatsapp' ? /(\{\{\s*[\w-]+\s*\}\}|\*[^*\n]+\*)/g : /(\{\{\s*[\w-]+\s*\}\})/g);
  return (
    <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-texto">
      {partes.map((p, i) => (/^\{\{/.test(p) ? <span key={i} className="rounded bg-alerta-suave px-1 text-xs text-alerta">{p}</span> : canal === 'whatsapp' && /^\*[^*]+\*$/.test(p) ? <strong key={i}>{p.slice(1, -1)}</strong> : <span key={i}>{p}</span>))}
    </div>
  );
}

/** Textos prontos com variáveis e prévia feita com a última proposta. */
export function Textos({ textos, permissoes, exemplo, meuNome, abrir, aoMudar }: { textos: TextoComercial[]; permissoes: PermissoesComercial; exemplo: Proposta | null; meuNome: string; abrir: string | null; aoMudar: (t: TextoComercial[]) => void }) {
  const { avisar } = useAvisos();
  const pode = permissoes.tabelas;
  const ativos = useMemo(() => textos.filter((t) => t.ativo), [textos]);
  const inativos = textos.filter((t) => !t.ativo);
  const [id, setId] = useState<string | null>(textos.find((t) => t.chave === abrir)?.id ?? ativos[0]?.id ?? null);
  const atual = textos.find((t) => t.id === id) ?? null;
  const [rascunho, setRascunho] = useState<{ id: string; titulo: string; corpo: string } | null>(null);
  const [trocar, setTrocar] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const r = atual ? (rascunho?.id === atual.id ? rascunho : { id: atual.id, titulo: atual.titulo, corpo: atual.corpo }) : null;
  const mudou = Boolean(atual && r && (r.titulo !== atual.titulo || r.corpo !== atual.corpo));
  const valores = useMemo(() => (exemplo && atual ? valoresDaProposta(exemplo, meuNome, atual.canal, hojeIso()) : {}), [exemplo, atual, meuNome]);
  const desconhecidas = r ? [...new Set([...r.corpo.matchAll(/\{\{\s*([\w-]+)\s*\}\}/g)].map((m) => m[1].toLowerCase()))].filter((v) => !VARIAVEIS.some((x) => x.nome === v)) : [];

  const escolher = (outro: string) => { if (mudou && outro !== id) setTrocar(outro); else setId(outro); };
  function inserir(nome: string) {
    if (!r) return;
    const c = campo.current;
    const a = c?.selectionStart ?? r.corpo.length; const b = c?.selectionEnd ?? r.corpo.length;
    const v = `{{${nome}}}`;
    setRascunho({ ...r, corpo: r.corpo.slice(0, a) + v + r.corpo.slice(b) });
    requestAnimationFrame(() => { c?.focus(); c?.setSelectionRange(a + v.length, a + v.length); });
  }
  async function salvar() {
    if (!atual || !r) return;
    if (!r.titulo.trim()) { avisar('alerta', 'Dê um título ao texto.'); return; }
    setOcupado(true);
    // Texto salvo pela equipe deixa de ser sugestão do portal.
    const { data, error } = await criarClienteNavegador().from('comercial_textos').update({ titulo: r.titulo.trim(), corpo: r.corpo, sugestao: false }).eq('id', atual.id).eq('updated_at', atual.updated_at).select('*').maybeSingle();
    setOcupado(false);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    if (!data) { avisar('erro', 'Outra pessoa alterou este texto. Copie o que escreveu e recarregue a página.'); return; }
    aoMudar(textos.map((t) => (t.id === atual.id ? (data as TextoComercial) : t)));
    setRascunho(null);
    avisar('sucesso', 'Texto salvo.');
  }
  async function ligar(t: TextoComercial, ativo: boolean) {
    const { data, error } = await criarClienteNavegador().from('comercial_textos').update({ ativo }).eq('id', t.id).select('*').single();
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    aoMudar(textos.map((x) => (x.id === t.id ? (data as TextoComercial) : x)));
    if (!ativo && id === t.id) setId(ativos.find((x) => x.id !== t.id)?.id ?? null);
    avisar('sucesso', ativo ? 'Texto de volta à lista.' : 'Texto desativado.');
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
      <nav aria-label="Textos" className="space-y-4">
        {CANAIS.map((c) => {
          const lista = ativos.filter((t) => t.canal === c.valor);
          if (!lista.length) return null;
          return (
            <div key={c.valor}>
              <p className="mb-1.5 text-xs font-medium text-texto-suave">{c.rotulo}</p>
              <ul className="space-y-0.5">{lista.map((t) => <li key={t.id}><button type="button" aria-current={t.id === id} onClick={() => escolher(t.id)} className={cn('w-full rounded-lg px-3 py-2 text-left text-sm', t.id === id ? 'bg-marca-50 font-medium text-marca-900' : 'text-texto hover:bg-superficie')}>{t.titulo}<span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-normal text-texto-fraco">{rotuloMomento(t.momento)}{!t.corpo.trim() ? <Selo tom="alerta" className="text-[10px]">vazio</Selo> : t.sugestao && <Selo className="text-[10px]">revisar</Selo>}</span></button></li>)}</ul>
            </div>
          );
        })}
        {pode && <Botao variante="secundario" tamanho="sm" onClick={() => setNovo(true)}><Plus className="h-3.5 w-3.5" /> Novo texto</Botao>}
        {pode && inativos.length > 0 && <div className="text-xs text-texto-suave"><p className="mb-1">Desativados</p>{inativos.map((t) => <button key={t.id} type="button" onClick={() => void ligar(t, true)} className="mb-1 mr-1 inline-flex items-center gap-1 rounded-full border border-borda bg-white px-2.5 py-1 hover:border-marca-300"><Undo2 className="h-3 w-3" /> {t.titulo}</button>)}</div>}
      </nav>

      {atual && r ? (
        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
          <Cartao className="min-w-0 space-y-3 p-5">
            <div className="flex items-start gap-2"><Campo aria-label="Título" value={r.titulo} maxLength={120} disabled={!pode} onChange={(e) => setRascunho({ ...r, titulo: e.target.value })} />{pode && <MenuMais itens={[{ rotulo: 'Desativar texto', icone: EyeOff, aoClicar: () => void ligar(atual, false) }]} />}</div>
            {atual.chave === 'contrato_modelo' && !atual.corpo.trim() && <AvisoCaixa tom="info">Cole aqui o contrato que o escritório já usa e troque nome, CNPJ e valores pelas variáveis abaixo. O portal preenche o resto em cada proposta aceita.</AvisoCaixa>}
            {atual.chave === 'proposta_rodape' && !atual.corpo.trim() && <AvisoCaixa tom="info">Endereço, telefone, site e CRC do escritório. Sai no fim de todo documento do Comercial.</AvisoCaixa>}
            {atual.sugestao && atual.corpo.trim() && <AvisoCaixa tom="info">Texto sugerido pelo portal. Ajuste ao jeito do escritório e salve.</AvisoCaixa>}
            <textarea ref={campo} value={r.corpo} disabled={!pode} maxLength={atual.momento === 'apresentacao' || atual.momento === 'condicoes' ? 8000 : 60000} rows={atual.momento === 'contrato' ? 24 : 14} aria-label="Texto" onChange={(e) => setRascunho({ ...r, corpo: e.target.value })} className="w-full rounded-lg border border-borda-forte bg-white px-3 py-2.5 text-sm leading-relaxed text-texto placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500 disabled:bg-superficie" />
            {atual.canal === 'email' && <p className="text-xs text-texto-fraco">Comece com “Assunto: …” na primeira linha para o e-mail já abrir com o assunto.</p>}
            {desconhecidas.length > 0 && <AvisoCaixa tom="alerta">O portal não conhece {desconhecidas.map((d) => `{{${d}}}`).join(', ')}. Confira se o nome está certo.</AvisoCaixa>}
            {pode && <div><p className="mb-1.5 text-xs text-texto-suave">Clique para inserir onde está o cursor</p><div className="flex flex-wrap gap-1.5">{VARIAVEIS.map((v) => <button key={v.nome} type="button" title={v.descricao} onMouseDown={(e) => e.preventDefault()} onClick={() => inserir(v.nome)} className="rounded-md border border-borda bg-superficie px-2 py-1 text-xs text-texto hover:border-marca-400">{v.descricao}</button>)}</div></div>}
            {pode && <div className="flex justify-end gap-2 border-t border-borda pt-3">{mudou && <Botao variante="secundario" onClick={() => setRascunho(null)}>Descartar</Botao>}<Botao disabled={!mudou && !atual.sugestao} onClick={() => void salvar()} carregando={ocupado}>{!mudou && atual.sugestao ? 'Aprovar este texto' : 'Salvar texto'}</Botao></div>}
          </Cartao>
          <div className="min-w-0 xl:sticky xl:top-5">
            <p className="mb-2 text-xs text-texto-suave">{exemplo ? `Prévia com a proposta ${exemplo.codigo}, de ${exemplo.cliente_nome}` : 'Prévia. Os campos destacados são preenchidos em cada proposta.'}</p>
            <div className={cn('rounded-2xl border p-5', atual.canal === 'whatsapp' ? 'border-green-200 bg-[#e7f7e4]' : 'border-borda bg-white shadow-sm')}>
              {r.corpo.trim() ? <Previa canal={atual.canal} texto={preencherTexto(r.corpo, valores).texto} /> : <p className="text-sm text-texto-fraco">O texto está vazio.</p>}
            </div>
            <p className="mt-2 text-[11px] text-texto-fraco">Alterado em {dataCurta(atual.updated_at)}</p>
          </div>
        </div>
      ) : <Cartao className="p-8 text-center text-sm text-texto-suave">Escolha um texto ao lado.</Cartao>}

      <Modal aberto={trocar !== null} largura="sm" aoFechar={() => setTrocar(null)} titulo="Descartar as mudanças?" rodape={<><Botao variante="secundario" onClick={() => setTrocar(null)}>Continuar editando</Botao><Botao variante="perigo" onClick={() => { setRascunho(null); setId(trocar); setTrocar(null); }}>Descartar</Botao></>}><p className="text-sm text-texto-suave">O texto “{atual?.titulo}” tem mudanças que não foram salvas.</p></Modal>
      {novo && <NovoTexto existentes={textos} aoFechar={() => setNovo(false)} aoCriar={(t) => { aoMudar([...textos, t]); setId(t.id); setNovo(false); }} />}
    </div>
  );
}

function NovoTexto({ existentes, aoFechar, aoCriar }: { existentes: TextoComercial[]; aoFechar: () => void; aoCriar: (t: TextoComercial) => void }) {
  const { avisar } = useAvisos();
  const [titulo, setTitulo] = useState('');
  const [canal, setCanal] = useState<CanalTexto>('whatsapp');
  const [momento, setMomento] = useState<MomentoTexto>('retorno');
  const [ocupado, setOcupado] = useState(false);
  const opcoes = MOMENTOS.filter((m) => m.canais.includes(canal));

  async function criar() {
    if (!titulo.trim()) { avisar('alerta', 'Dê um título ao texto.'); return; }
    setOcupado(true);
    const base = chaveTexto(titulo).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50) || 'texto';
    let chave = base; for (let n = 2; existentes.some((x) => x.chave === chave); n++) chave = `${base}_${n}`;
    const { data, error } = await criarClienteNavegador().from('comercial_textos').insert({ chave, titulo: titulo.trim(), canal, momento, corpo: '', ordem: Math.max(0, ...existentes.map((x) => x.ordem)) + 1 }).select('*').single();
    setOcupado(false);
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    aoCriar(data as TextoComercial);
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Novo texto" rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao onClick={() => void criar()} carregando={ocupado}>Criar e escrever</Botao></>}>
      <div className="space-y-4">
        <Campo rotulo="Título" value={titulo} maxLength={120} autoFocus onChange={(e) => setTitulo(e.target.value)} />
        <Segmentos rotulo="Onde usa" opcoes={CANAIS} valor={canal} aoMudar={(c) => { setCanal(c); if (!MOMENTOS.find((m) => m.valor === momento)?.canais.includes(c)) setMomento(MOMENTOS.find((m) => m.canais.includes(c))!.valor); }} />
        <Selecao rotulo="Quando usa" value={momento} onChange={(e) => setMomento(e.target.value as MomentoTexto)}>{opcoes.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}</Selecao>
      </div>
    </Modal>
  );
}
