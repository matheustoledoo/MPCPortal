'use client';

import { useMemo, useState } from 'react';

import Link from 'next/link';
import { ArrowDown, ArrowUp, Plus, Stethoscope, Undo2, X } from 'lucide-react';

import { AvisoCaixa, CampoInteiro, CampoMoeda, Interruptor, LinhaResumo, LinkBotao } from '@/components/comercial/Pecas';
import { AreaTexto, Botao, Campo, Cartao, EstadoVazio, Modal, Selecao, Selo, useAvisos } from '@/components/ui';
import { chaveTexto, mensagemErro, reais } from '@/lib/comercial/comum';
import { montarItens, somarItens, type TabelaComercial } from '@/lib/comercial/propostas';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { KitComercial, PermissoesComercial } from '@/types/comercial';

type PacoteCurto = { id: string; titulo: string };
const numerico = (k: Record<string, unknown>): KitComercial => ({ ...k, taxa_conselho: k.taxa_conselho === null ? null : Number(k.taxa_conselho), capital_ate: k.capital_ate === null ? null : Number(k.capital_ate) }) as KitComercial;

/** Kits por profissão: a taxa do conselho e o que entra na abertura. */
export function Kits({ tabela, pacotes, permissoes, ano, aoMudar }: { tabela: TabelaComercial; pacotes: PacoteCurto[]; permissoes: PermissoesComercial; ano: number; aoMudar: (t: TabelaComercial) => void }) {
  const { avisar } = useAvisos();
  const pode = permissoes.tabelas;
  const [edicao, setEdicao] = useState<KitComercial | 'novo' | null>(null);
  const ativos = tabela.kits.filter((k) => k.ativo);
  const inativos = tabela.kits.filter((k) => !k.ativo);
  const nomes = useMemo(() => new Map(tabela.servicos.map((s) => [s.chave, s.nome])), [tabela.servicos]);

  async function ligar(k: KitComercial, ativo: boolean) {
    const { data, error } = await criarClienteNavegador().from('comercial_kits').update({ ativo }).eq('id', k.id).select('*').single();
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    aoMudar({ ...tabela, kits: tabela.kits.map((x) => (x.id === k.id ? numerico(data) : x)) });
    setEdicao(null);
    avisar('sucesso', ativo ? 'Kit de volta à lista.' : 'Kit desativado.');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-texto-suave">Quem abre empresa em profissão regulamentada paga também o conselho e as licenças. O kit coloca tudo na proposta de uma vez.</p>
        {pode && <Botao onClick={() => setEdicao('novo')}><Plus className="h-4 w-4" /> Novo kit</Botao>}
      </div>
      {ativos.length === 0 && <Cartao className="p-8"><EstadoVazio icone={<Stethoscope className="h-6 w-6" />} titulo="Nenhum kit" descricao="Crie um kit para cada profissão que o escritório atende." /></Cartao>}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ativos.map((k) => {
          const conta = (regime: 'simples' | 'presumido') => somarItens(montarItens(tabela, { motivo: 'abertura', regime, kit: k, comLocal: true, funcionarios: 0 }));
          const simples = conta('simples'); const presumido = conta('presumido');
          const pacote = pacotes.find((p) => p.id === k.cnae_pacote_id);
          return (
            <li key={k.id}>
              <Cartao className="flex h-full flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <div><h3 className="text-base font-semibold text-texto">{k.nome}</h3>{(k.conselho_sigla || k.conselho_nome) && <p className="text-xs text-texto-suave">{[k.conselho_sigla, k.conselho_nome].filter(Boolean).join(' · ')}</p>}</div>
                  {k.ano_referencia && <Selo tom={k.ano_referencia < ano ? 'alerta' : 'neutro'}>taxas de {k.ano_referencia}</Selo>}
                </div>
                <div className="mt-3 border-t border-borda pt-2">
                  <LinhaResumo rotulo="Taxa do conselho" valor={k.taxa_conselho ? reais(k.taxa_conselho) : '—'} detalhe={k.capital_ate ? `capital até ${reais(k.capital_ate)}` : undefined} />
                  <LinhaResumo rotulo="Abertura completa" valor={reais(simples.pontual)} forte detalhe={`${reais(simples.pontual_repasse)} são taxas`} />
                  {presumido.pontual !== simples.pontual && <LinhaResumo rotulo="No Lucro Presumido" valor={reais(presumido.pontual)} suave />}
                </div>
                <ul className="mt-2 space-y-0.5 text-xs text-texto-suave">{k.servicos.map((s) => <li key={s}>• {nomes.get(s) ?? s}</li>)}</ul>
                {pacote && <p className="mt-2 text-xs text-texto-suave">CNAEs: <Link href={`/comercial/cnaes?pacote=${pacote.id}`} className="font-medium text-marca-700 hover:underline">{pacote.titulo}</Link></p>}
                {k.conferir && <AvisoCaixa tom="alerta" className="mt-3 text-xs">{k.conferir}</AvisoCaixa>}
                <div className="mt-auto flex gap-2 pt-4">
                  {permissoes.editar && <LinkBotao tamanho="sm" variante="sutil" href={`/comercial/propostas/nova?motivo=abertura&kit=${k.id}`}>Usar em proposta</LinkBotao>}
                  {pode && <Botao tamanho="sm" variante="secundario" onClick={() => setEdicao(k)}>Editar</Botao>}
                </div>
              </Cartao>
            </li>
          );
        })}
      </ul>
      {pode && inativos.length > 0 && <div className="flex flex-wrap items-center gap-2 text-xs text-texto-suave">Desativados: {inativos.map((k) => <button key={k.id} type="button" onClick={() => void ligar(k, true)} className="inline-flex items-center gap-1 rounded-full border border-borda bg-white px-2.5 py-1 hover:border-marca-300"><Undo2 className="h-3 w-3" /> {k.nome}</button>)}</div>}
      {edicao && (
        <EditorKit
          inicial={edicao === 'novo' ? null : edicao} tabela={tabela} pacotes={pacotes} ano={ano} aoFechar={() => setEdicao(null)} aoDesativar={edicao === 'novo' ? undefined : () => void ligar(edicao, false)}
          aoSalvar={(k) => { aoMudar({ ...tabela, kits: tabela.kits.some((x) => x.id === k.id) ? tabela.kits.map((x) => (x.id === k.id ? k : x)) : [...tabela.kits, k] }); setEdicao(null); }}
        />
      )}
    </div>
  );
}

function EditorKit({ inicial, tabela, pacotes, ano, aoFechar, aoSalvar, aoDesativar }: { inicial: KitComercial | null; tabela: TabelaComercial; pacotes: PacoteCurto[]; ano: number; aoFechar: () => void; aoSalvar: (k: KitComercial) => void; aoDesativar?: () => void }) {
  const { avisar } = useAvisos();
  const [k, setK] = useState({
    nome: inicial?.nome ?? '', conselho_sigla: inicial?.conselho_sigla ?? '', conselho_nome: inicial?.conselho_nome ?? '', taxa_conselho: inicial?.taxa_conselho ?? null, capital_ate: inicial?.capital_ate ?? null, conselho_obs: inicial?.conselho_obs ?? '',
    servicos: inicial?.servicos ?? ['legalizacao_pontual', 'certificado_digital', 'conselho'].filter((c) => tabela.servicos.some((s) => s.chave === c)), conferir: inicial?.conferir ?? '', ano_referencia: (inicial?.ano_referencia ?? ano) as number | null, cnae_pacote_id: inicial?.cnae_pacote_id ?? null,
  });
  const [ocupado, setOcupado] = useState(false);
  const pontuais = tabela.servicos.filter((s) => s.grupo === 'pontual' && (s.ativo || k.servicos.includes(s.chave)));
  const fora = pontuais.filter((s) => !k.servicos.includes(s.chave));
  const mover = (i: number, d: -1 | 1) => { const l = [...k.servicos]; if (!l[i + d]) return; [l[i], l[i + d]] = [l[i + d], l[i]]; setK({ ...k, servicos: l }); };

  async function salvar() {
    if (!k.nome.trim()) { avisar('alerta', 'Dê um nome ao kit.'); return; }
    setOcupado(true);
    const linha = { ...k, nome: k.nome.trim(), conselho_sigla: k.conselho_sigla.trim().toUpperCase() || null, conselho_nome: k.conselho_nome.trim() || null, conselho_obs: k.conselho_obs.trim(), conferir: k.conferir.trim() };
    const b = criarClienteNavegador();
    const base = chaveTexto(k.nome).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50).padEnd(2, 'x');
    let chave = base; for (let n = 2; tabela.kits.some((x) => x.chave === chave); n++) chave = `${base}_${n}`;
    const { data, error } = inicial
      ? await b.from('comercial_kits').update(linha).eq('id', inicial.id).select('*').maybeSingle()
      : await b.from('comercial_kits').insert({ ...linha, chave, ordem: Math.max(0, ...tabela.kits.map((x) => x.ordem)) + 1 }).select('*').single();
    setOcupado(false);
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', inicial ? 'Kit salvo.' : 'Kit criado.');
    aoSalvar(numerico(data));
  }

  return (
    <Modal aberto largura="lg" aoFechar={aoFechar} titulo={inicial ? `Kit ${inicial.nome}` : 'Novo kit'}
      rodape={<>{aoDesativar && <Botao variante="fantasma" className="mr-auto text-erro" onClick={aoDesativar}>Desativar</Botao>}<Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao onClick={() => void salvar()} carregando={ocupado}>Salvar kit</Botao></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1.4fr)]">
          <Campo rotulo="Profissão" value={k.nome} maxLength={80} autoFocus={!inicial} placeholder="Ex.: Psicólogo" onChange={(e) => setK({ ...k, nome: e.target.value })} />
          <Campo rotulo="Conselho" value={k.conselho_sigla} maxLength={20} placeholder="CRP" onChange={(e) => setK({ ...k, conselho_sigla: e.target.value })} />
          <Campo rotulo="Nome do conselho" value={k.conselho_nome} maxLength={160} onChange={(e) => setK({ ...k, conselho_nome: e.target.value })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <CampoMoeda rotulo="Taxa do conselho" valor={k.taxa_conselho} aoMudar={(taxa_conselho) => setK({ ...k, taxa_conselho })} />
          <CampoMoeda rotulo="Vale para capital até" valor={k.capital_ate} aoMudar={(capital_ate) => setK({ ...k, capital_ate })} />
          <CampoInteiro rotulo="Ano das taxas" valor={k.ano_referencia} aoMudar={(ano_referencia) => setK({ ...k, ano_referencia })} />
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium text-texto-suave">O que entra na abertura</span>
          <ol className="divide-y divide-borda rounded-xl border border-borda">
            {k.servicos.map((c, i) => (
              <li key={c} className="flex items-center gap-2 px-3 py-2 text-sm text-texto"><span className="w-5 text-xs tabular-nums text-texto-fraco">{i + 1}</span><span className="min-w-0 flex-1 truncate">{tabela.servicos.find((s) => s.chave === c)?.nome ?? c}</span>
                <button type="button" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)} className="rounded p-1 text-texto-fraco hover:text-texto disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                <button type="button" aria-label="Descer" disabled={i === k.servicos.length - 1} onClick={() => mover(i, 1)} className="rounded p-1 text-texto-fraco hover:text-texto disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                <button type="button" aria-label="Tirar" onClick={() => setK({ ...k, servicos: k.servicos.filter((x) => x !== c) })} className="rounded p-1 text-texto-fraco hover:text-erro"><X className="h-3.5 w-3.5" /></button></li>
            ))}
            {k.servicos.length === 0 && <li className="px-3 py-3 text-sm text-texto-suave">Nenhum serviço. Escolha abaixo.</li>}
          </ol>
          {fora.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{fora.map((s) => <button key={s.id} type="button" onClick={() => setK({ ...k, servicos: [...k.servicos, s.chave] })} className="inline-flex items-center gap-1 rounded-full border border-dashed border-borda-forte bg-white px-2.5 py-1 text-xs text-texto-suave hover:border-marca-400 hover:text-texto"><Plus className="h-3 w-3" /> {s.nome}</button>)}</div>}
        </div>
        <Selecao rotulo="Pacote de CNAEs" value={k.cnae_pacote_id ?? ''} onChange={(e) => setK({ ...k, cnae_pacote_id: e.target.value || null })}><option value="">Nenhum</option>{pacotes.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}</Selecao>
        <AreaTexto rotulo="Observação do conselho" rows={2} value={k.conselho_obs} maxLength={600} onChange={(e) => setK({ ...k, conselho_obs: e.target.value })} />
        <AreaTexto rotulo="Aviso para quem usa o kit" rows={2} value={k.conferir} maxLength={600} placeholder="Ex.: confirmar a taxa deste ano no site do conselho." onChange={(e) => setK({ ...k, conferir: e.target.value })} />
        {inicial && k.conferir && <Interruptor rotulo="Já conferi: tirar o aviso" ligado={false} aoMudar={() => setK({ ...k, conferir: '' })} />}
      </div>
    </Modal>
  );
}
