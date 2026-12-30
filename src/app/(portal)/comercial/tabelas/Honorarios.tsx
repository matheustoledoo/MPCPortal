'use client';

import { Fragment, useMemo, useState } from 'react';

import { ArrowDown, ArrowUp, EyeOff, PencilLine, Percent, Plus, Undo2 } from 'lucide-react';

import { AvisoCaixa, CampoInteiro, CampoMoeda, CampoPercentual, Interruptor, MenuMais, Segmentos } from '@/components/comercial/Pecas';
import { AreaTexto, Botao, Campo, Cartao, Modal, Selo, cn, useAvisos } from '@/components/ui';
import { CampoOpcoes } from '@/components/ui/CampoOpcoes';
import { MOTIVOS, REGIMES, centavos, chaveTexto, mensagemErro, reais, rotuloRegimeCurto } from '@/lib/comercial/comum';
import { montarItens, precoDe, somarItens, type TabelaComercial } from '@/lib/comercial/propostas';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { MotivoProposta, PermissoesComercial, PrecoComercial, RegimeComercial, ServicoComercial } from '@/types/comercial';

const GRUPOS: { titulo: string; dica: string; cabe: (s: ServicoComercial) => boolean }[] = [
  { titulo: 'Todo mês', dica: 'Entra no honorário mensal.', cabe: (s) => s.grupo === 'mensal' },
  { titulo: 'Uma vez, honorário', dica: 'Trabalho da casa cobrado na entrada.', cabe: (s) => s.grupo === 'pontual' && s.natureza === 'honorario' },
  { titulo: 'Uma vez, taxas', dica: 'Taxas públicas ou de terceiros: não são receita da casa.', cabe: (s) => s.grupo === 'pontual' && s.natureza === 'repasse' },
];
const numerico = (p: Record<string, unknown>): PrecoComercial => ({ ...p, valor: Number(p.valor), praticado: Number(p.praticado), quantidade: Number(p.quantidade), franquia: Number(p.franquia) }) as PrecoComercial;

/** Tabela de honorários: valor cheio e praticado de cada serviço, por regime. */
export function Honorarios({ tabela, permissoes, aoMudar }: { tabela: TabelaComercial; permissoes: PermissoesComercial; aoMudar: (t: TabelaComercial) => void }) {
  const { avisar } = useAvisos();
  const pode = permissoes.tabelas;
  const [celula, setCelula] = useState<{ servico: ServicoComercial; regime: RegimeComercial } | null>(null);
  const [servico, setServico] = useState<ServicoComercial | 'novo' | null>(null);
  const [reajuste, setReajuste] = useState(false);

  const servicos = useMemo(() => [...tabela.servicos].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR')), [tabela.servicos]);
  const inativos = servicos.filter((s) => !s.ativo);
  // O que uma abertura sem kit soma em cada regime: a mesma conta do rodapé da planilha.
  const totais = useMemo(() => new Map(REGIMES.map((r) => [r.valor, somarItens(montarItens(tabela, { motivo: 'abertura', regime: r.valor, kit: null, comLocal: false, funcionarios: 0 }))])), [tabela]);

  const trocarPrecos = (novos: PrecoComercial[]) => {
    const ids = new Set(novos.map((n) => `${n.servico_id}|${n.regime}`));
    aoMudar({ ...tabela, precos: [...tabela.precos.filter((p) => !ids.has(`${p.servico_id}|${p.regime}`)), ...novos] });
  };
  async function alterarServico(s: ServicoComercial, patch: Partial<ServicoComercial>) {
    const { data, error } = await criarClienteNavegador().from('comercial_servicos').update(patch).eq('id', s.id).select('*').single();
    if (error || !data) { avisar('erro', mensagemErro(error)); return false; }
    return data as ServicoComercial;
  }
  async function mover(s: ServicoComercial, d: -1 | 1) {
    const irmaos = servicos.filter((x) => x.ativo && GRUPOS.find((g) => g.cabe(x)) === GRUPOS.find((g) => g.cabe(s)));
    const k = irmaos.findIndex((x) => x.id === s.id);
    const outro = irmaos[k + d];
    if (!outro) return;
    const [a, b] = await Promise.all([alterarServico(s, { ordem: outro.ordem }), alterarServico(outro, { ordem: s.ordem === outro.ordem ? s.ordem + d : s.ordem })]);
    if (a && b) aoMudar({ ...tabela, servicos: tabela.servicos.map((x) => (x.id === a.id ? a : x.id === b.id ? b : x)) });
  }
  async function ligar(s: ServicoComercial, ativo: boolean) {
    const novo = await alterarServico(s, { ativo });
    if (!novo) return;
    aoMudar({ ...tabela, servicos: tabela.servicos.map((x) => (x.id === novo.id ? novo : x)) });
    avisar('sucesso', ativo ? `${s.nome} voltou para a tabela.` : `${s.nome} saiu da tabela. As propostas já feitas não mudam.`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-texto-suave">A proposta usa o valor praticado e mostra o cheio como desconto. Mudar aqui vale para as próximas: as propostas já feitas guardam o preço do dia.</p>
        {pode && <div className="flex gap-2"><Botao variante="secundario" onClick={() => setReajuste(true)}><Percent className="h-4 w-4" /> Reajustar valores</Botao><Botao onClick={() => setServico('novo')}><Plus className="h-4 w-4" /> Novo serviço</Botao></div>}
      </div>
      <Cartao className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-sm sm:min-w-[860px]">
          <thead>
            <tr className="border-b border-borda text-xs text-texto-suave">
              <th scope="col" className="sticky left-0 z-10 bg-white px-3 py-3 text-left font-medium sm:px-5">Serviço</th>
              {REGIMES.map((r) => <th key={r.valor} scope="col" className="w-[17%] px-3 py-3 text-right font-medium">{r.rotulo}</th>)}
              {pode && <th className="w-12" aria-label="Ações" />}
            </tr>
          </thead>
          <tbody>
            {GRUPOS.map((g) => {
              const linhas = servicos.filter((s) => s.ativo && g.cabe(s));
              if (!linhas.length) return null;
              return (
                <Fragment key={g.titulo}>
                  <tr className="border-b border-borda bg-superficie"><th colSpan={pode ? 6 : 5} scope="colgroup" className="px-3 py-2 text-left text-xs font-semibold text-texto sm:px-5"><span className="sticky left-3 sm:left-5">{g.titulo} <span className="ml-1.5 font-normal text-texto-suave">{g.dica}</span></span></th></tr>
                  {linhas.map((s) => (
                    <tr key={s.id} className="border-b border-borda last:border-0">
                      <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2.5 text-left font-normal sm:px-5">
                        <span className="block font-medium text-texto">{s.nome}</span>
                        {s.exige_local && <span className="text-xs text-texto-fraco">Só com endereço físico</span>}
                      </th>
                      {s.chave === 'conselho' ? <td colSpan={4} className="px-3 py-2.5 text-right text-xs text-texto-suave">A taxa vem do kit da profissão.</td> : REGIMES.map((r) => {
                        const p = precoDe(tabela, s.id, r.valor);
                        const conteudo = !p ? <span className="text-texto-fraco">{pode ? '+ preço' : '—'}</span> : p.cobranca === 'por_funcionario' ? (
                          <><span className="block font-medium tabular-nums text-texto">{reais(p.valor)}</span><span className="block text-[11px] text-texto-suave">por funcionário acima de {p.franquia}</span></>
                        ) : (
                          <><span className="block font-medium tabular-nums text-texto">{reais(p.praticado)}</span>{p.valor > p.praticado && <span className="block text-[11px] tabular-nums text-texto-fraco">cheio {reais(p.valor)}</span>}</>
                        );
                        return (
                          <td key={r.valor} className="p-1 text-right align-middle">
                            {pode ? <button type="button" onClick={() => setCelula({ servico: s, regime: r.valor })} aria-label={`${s.nome}, ${r.rotulo}: ${p ? reais(p.praticado) : 'sem preço'}`} className="w-full rounded-lg px-2 py-1.5 text-right hover:bg-marca-50">{conteudo}</button> : <span className="block px-2 py-1.5">{conteudo}</span>}
                          </td>
                        );
                      })}
                      {pode && (
                        <td className="pr-3 text-right">
                          <MenuMais tamanho="sm" rotulo={`Ações de ${s.nome}`} itens={[
                            { rotulo: 'Editar serviço', icone: PencilLine, aoClicar: () => setServico(s) },
                            { rotulo: 'Subir na lista', icone: ArrowUp, aoClicar: () => void mover(s, -1) },
                            { rotulo: 'Descer na lista', icone: ArrowDown, aoClicar: () => void mover(s, 1) },
                            { rotulo: 'Tirar da tabela', icone: EyeOff, aoClicar: () => void ligar(s, false), separar: true },
                          ]} />
                        </td>
                      )}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            {([['Honorário mensal', 'mensal', 'mensal_tabela'], ['Abertura, sem kit', 'pontual', 'pontual_tabela'], ['Primeiro mês', 'primeiro_mes', null]] as const).map(([rotulo, campo, cheio], i) => (
              <tr key={rotulo} className={cn('bg-superficie/70', i === 0 && 'border-t-2 border-borda-forte')}>
                <th scope="row" className={cn('sticky left-0 z-10 bg-superficie px-3 py-2 text-left text-sm sm:px-5', i === 2 ? 'font-semibold text-texto' : 'font-medium text-texto-suave')}>{rotulo}</th>
                {REGIMES.map((r) => {
                  const t = totais.get(r.valor)!;
                  return <td key={r.valor} className="px-3 py-2 text-right"><span className={cn('tabular-nums', i === 2 ? 'font-semibold text-texto' : 'font-medium text-texto')}>{t[campo] > 0 ? reais(t[campo]) : '—'}</span>{cheio && t[cheio] > t[campo] && <span className="block text-[11px] tabular-nums text-texto-fraco">cheio {reais(t[cheio])}</span>}</td>;
                })}
                {pode && <td />}
              </tr>
            ))}
          </tfoot>
        </table>
      </Cartao>
      {inativos.length > 0 && pode && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-texto-suave">Fora da tabela: {inativos.map((s) => <button key={s.id} type="button" onClick={() => void ligar(s, true)} className="inline-flex items-center gap-1 rounded-full border border-borda bg-white px-2.5 py-1 hover:border-marca-300"><Undo2 className="h-3 w-3" /> {s.nome}</button>)}</div>
      )}

      {celula && <EditorPreco {...celula} atual={tabela.precos.find((p) => p.servico_id === celula.servico.id && p.regime === celula.regime) ?? null} aoFechar={() => setCelula(null)} aoSalvar={(l) => { trocarPrecos(l); setCelula(null); }} />}
      {servico && (
        <EditorServico
          inicial={servico === 'novo' ? null : servico} servicos={tabela.servicos} permissoes={permissoes} aoFechar={() => setServico(null)}
          aoSalvar={(s) => { aoMudar({ ...tabela, servicos: tabela.servicos.some((x) => x.id === s.id) ? tabela.servicos.map((x) => (x.id === s.id ? s : x)) : [...tabela.servicos, s] }); setServico(null); }}
        />
      )}
      {reajuste && <Reajuste tabela={tabela} aoFechar={() => setReajuste(false)} aoSalvar={(l) => { trocarPrecos(l); setReajuste(false); }} />}
    </div>
  );
}

function EditorPreco({ servico, regime, atual, aoFechar, aoSalvar }: { servico: ServicoComercial; regime: RegimeComercial; atual: PrecoComercial | null; aoFechar: () => void; aoSalvar: (l: PrecoComercial[]) => void }) {
  const { avisar } = useAvisos();
  const [p, setP] = useState({ valor: atual?.valor ?? null, praticado: atual?.praticado ?? null, cobranca: atual?.cobranca ?? ('fixo' as const), franquia: atual?.franquia ?? 0, ativo: atual ? atual.ativo !== false : true } as { valor: number | null; praticado: number | null; cobranca: PrecoComercial['cobranca']; franquia: number; ativo: boolean });
  const [tambem, setTambem] = useState<RegimeComercial[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const porFuncionario = p.cobranca === 'por_funcionario';
  const acima = !porFuncionario && p.praticado !== null && p.valor !== null && p.praticado > p.valor;

  async function salvar() {
    if (p.ativo && p.valor === null && p.praticado === null) { avisar('alerta', 'Digite o valor.'); return; }
    setOcupado(true);
    const praticado = porFuncionario ? 0 : p.praticado ?? p.valor ?? 0;
    const base = { servico_id: servico.id, valor: Math.max(p.valor ?? praticado, porFuncionario ? 0 : praticado), praticado, cobranca: p.cobranca, franquia: porFuncionario ? p.franquia : 0, quantidade: atual?.quantidade ?? 1, ativo: p.ativo };
    const { data, error } = await criarClienteNavegador().from('comercial_precos').upsert([regime, ...tambem].map((r) => ({ ...base, regime: r })), { onConflict: 'servico_id,regime' }).select('*');
    setOcupado(false);
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', p.ativo ? 'Preço salvo.' : `${servico.nome} não aparece mais no ${rotuloRegimeCurto(regime)}.`);
    aoSalvar((data as Record<string, unknown>[]).map(numerico));
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo={servico.nome} descricao={REGIMES.find((r) => r.valor === regime)?.rotulo} rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao onClick={() => void salvar()} carregando={ocupado}>Salvar preço</Botao></>}>
      <div className="space-y-4">
        <Interruptor rotulo="A casa oferece este serviço neste regime" ligado={p.ativo} aoMudar={(ativo) => setP({ ...p, ativo })} />
        {p.ativo && (
          <>
            {servico.grupo === 'mensal' && <Segmentos rotulo="Cobrança" opcoes={[{ valor: 'fixo' as const, rotulo: 'Valor fixo' }, { valor: 'por_funcionario' as const, rotulo: 'Por funcionário' }]} valor={p.cobranca} aoMudar={(cobranca) => setP({ ...p, cobranca })} />}
            {porFuncionario ? (
              <div className="grid gap-3 sm:grid-cols-2"><CampoMoeda rotulo="Valor por funcionário" valor={p.valor} autoFocus aoMudar={(valor) => setP({ ...p, valor })} /><CampoInteiro rotulo="Franquia" sufixo="funcionários" valor={p.franquia} dica="Até este número não cobra." aoMudar={(v) => setP({ ...p, franquia: v ?? 0 })} /></div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2"><CampoMoeda rotulo="Valor cheio" valor={p.valor} aoMudar={(valor) => setP({ ...p, valor })} dica="Aparece como preço de tabela." /><CampoMoeda rotulo="Valor praticado" valor={p.praticado} autoFocus aoMudar={(praticado) => setP({ ...p, praticado })} dica="É o que entra na proposta." /></div>
            )}
            {acima && <AvisoCaixa tom="info">O praticado está acima do cheio. Ao salvar, o cheio sobe para o mesmo valor.</AvisoCaixa>}
          </>
        )}
        <div>
          <span className="mb-1.5 block text-sm font-medium text-texto-suave">Usar o mesmo em</span>
          <div className="flex flex-wrap gap-1.5">{REGIMES.filter((r) => r.valor !== regime).map((r) => { const m = tambem.includes(r.valor); return <button key={r.valor} type="button" aria-pressed={m} onClick={() => setTambem(m ? tambem.filter((x) => x !== r.valor) : [...tambem, r.valor])} className={cn('rounded-full border px-3 py-1 text-xs font-medium', m ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda bg-white text-texto-suave hover:border-marca-300')}>{r.rotulo}</button>; })}</div>
        </div>
      </div>
    </Modal>
  );
}

const chaveNova = (nome: string, existentes: string[]) => {
  const base = chaveTexto(nome).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50).padEnd(2, 'x');
  let c = base; let n = 2;
  while (existentes.includes(c)) c = `${base}_${n++}`;
  return c;
};

function EditorServico({ inicial, servicos, permissoes, aoFechar, aoSalvar }: { inicial: ServicoComercial | null; servicos: ServicoComercial[]; permissoes: PermissoesComercial; aoFechar: () => void; aoSalvar: (s: ServicoComercial) => void }) {
  const { avisar } = useAvisos();
  const [s, setS] = useState(inicial ?? { nome: '', grupo: 'mensal' as const, natureza: 'honorario' as const, escopo: '', observacao: '', motivos: ['abertura', 'transferencia'] as MotivoProposta[], motivos_opcional: [] as MotivoProposta[], exige_local: false, processo_tipo: null, processo_orgao: null } as Partial<ServicoComercial> & Pick<ServicoComercial, 'nome' | 'grupo' | 'natureza' | 'escopo' | 'observacao' | 'motivos' | 'motivos_opcional' | 'exige_local' | 'processo_tipo' | 'processo_orgao'>);
  const [ocupado, setOcupado] = useState(false);
  const entrada = (m: MotivoProposta) => (s.motivos.includes(m) ? 'sim' : s.motivos_opcional.includes(m) ? 'opcional' : 'nao');
  const mudarMotivo = (m: MotivoProposta, v: 'sim' | 'opcional' | 'nao') => setS({ ...s, motivos: v === 'sim' ? [...s.motivos.filter((x) => x !== m), m] : s.motivos.filter((x) => x !== m), motivos_opcional: v === 'opcional' ? [...s.motivos_opcional.filter((x) => x !== m), m] : s.motivos_opcional.filter((x) => x !== m) });

  async function salvar() {
    if (!s.nome.trim()) { avisar('alerta', 'Dê um nome ao serviço.'); return; }
    setOcupado(true);
    const linha = { nome: s.nome.trim(), grupo: s.grupo, natureza: s.grupo === 'mensal' ? 'honorario' : s.natureza, escopo: s.escopo.trim(), observacao: s.observacao.trim(), motivos: s.motivos, motivos_opcional: s.motivos_opcional, exige_local: s.exige_local, processo_tipo: s.processo_tipo, processo_orgao: s.processo_tipo ? s.processo_orgao : null };
    const b = criarClienteNavegador();
    const { data, error } = inicial
      ? await b.from('comercial_servicos').update(linha).eq('id', inicial.id).eq('updated_at', inicial.updated_at).select('*').maybeSingle()
      : await b.from('comercial_servicos').insert({ ...linha, chave: chaveNova(s.nome, servicos.map((x) => x.chave)), ordem: Math.max(0, ...servicos.map((x) => x.ordem)) + 10 }).select('*').single();
    setOcupado(false);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    if (!data) { avisar('erro', 'Outra pessoa alterou este serviço. Recarregue a página.'); return; }
    avisar('sucesso', inicial ? 'Serviço salvo.' : 'Serviço criado. Agora coloque os preços de cada regime.');
    aoSalvar(data as ServicoComercial);
  }

  return (
    <Modal aberto largura="lg" aoFechar={aoFechar} titulo={inicial ? 'Editar serviço' : 'Novo serviço'} rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao onClick={() => void salvar()} carregando={ocupado}>Salvar serviço</Botao></>}>
      <div className="space-y-4">
        <Campo rotulo="Nome" value={s.nome} maxLength={120} autoFocus={!inicial} onChange={(e) => setS({ ...s, nome: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Segmentos rotulo="Quando cobra" opcoes={[{ valor: 'mensal' as const, rotulo: 'Todo mês' }, { valor: 'pontual' as const, rotulo: 'Uma vez' }]} valor={s.grupo} aoMudar={(grupo) => setS({ ...s, grupo })} />
          {s.grupo === 'pontual' && <Segmentos rotulo="O que é" opcoes={[{ valor: 'honorario' as const, rotulo: 'Honorário' }, { valor: 'repasse' as const, rotulo: 'Taxa de terceiro' }]} valor={s.natureza} aoMudar={(natureza) => setS({ ...s, natureza })} />}
        </div>
        <AreaTexto rotulo="O que está incluído" rows={4} maxLength={4000} value={s.escopo} placeholder="Sai na proposta impressa, abaixo do serviço." onChange={(e) => setS({ ...s, escopo: e.target.value })} />
        <div>
          <span className="mb-1.5 block text-sm font-medium text-texto-suave">Em que tipo de proposta entra</span>
          <ul className="divide-y divide-borda rounded-xl border border-borda">
            {MOTIVOS.filter((m) => m.valor !== 'avulso').map((m) => <li key={m.valor} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"><span className="text-sm text-texto">{m.rotulo}</span><Segmentos className="w-auto" tamanho="sm" opcoes={[{ valor: 'sim' as const, rotulo: 'Entra' }, { valor: 'opcional' as const, rotulo: 'Opcional' }, { valor: 'nao' as const, rotulo: 'Não' }]} valor={entrada(m.valor)} aoMudar={(v) => mudarMotivo(m.valor, v)} /></li>)}
          </ul>
        </div>
        <Interruptor rotulo="Só entra quando há endereço físico" ligado={s.exige_local} aoMudar={(exige_local) => setS({ ...s, exige_local })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoOpcoes grupo="processo_tipo_servico" rotulo="Processo que abre na implantação" valor={s.processo_tipo} podeGerenciar={permissoes.opcoes} placeholder="Nenhum" dica="Vai para o Controle Legalização quando a proposta é aceita." aoMudar={(processo_tipo) => setS({ ...s, processo_tipo })} />
          {s.processo_tipo && <CampoOpcoes grupo="processo_orgao" rotulo="Órgão" valor={s.processo_orgao} podeGerenciar={permissoes.opcoes} placeholder="A definir" aoMudar={(processo_orgao) => setS({ ...s, processo_orgao })} />}
        </div>
        <Campo rotulo="Observação interna" value={s.observacao} maxLength={600} onChange={(e) => setS({ ...s, observacao: e.target.value })} />
      </div>
    </Modal>
  );
}

/** Reajuste em lote com prévia. O índice é digitado: o portal não escolhe um. */
function Reajuste({ tabela, aoFechar, aoSalvar }: { tabela: TabelaComercial; aoFechar: () => void; aoSalvar: (l: PrecoComercial[]) => void }) {
  const { avisar } = useAvisos();
  const [percentual, setPercentual] = useState<number | null>(null);
  const [grupo, setGrupo] = useState<'mensal' | 'pontual' | 'todos'>('mensal');
  const [regimes, setRegimes] = useState<RegimeComercial[]>(REGIMES.map((r) => r.valor));
  const [passo, setPasso] = useState<'0.01' | '1' | '5' | '10'>('1');
  const [ocupado, setOcupado] = useState(false);
  const servicos = new Map(tabela.servicos.filter((s) => s.ativo && s.natureza === 'honorario' && (grupo === 'todos' || s.grupo === grupo)).map((s) => [s.id, s]));
  const novo = (v: number) => { const p = Number(passo); return centavos(Math.round((v * (1 + (percentual ?? 0) / 100)) / p) * p); };
  const linhas = tabela.precos
    .filter((p) => p.ativo !== false && servicos.has(p.servico_id) && regimes.includes(p.regime) && (p.valor > 0 || p.praticado > 0))
    .map((p) => ({ p, s: servicos.get(p.servico_id)!, valor: novo(p.valor), praticado: novo(p.praticado) }))
    .sort((a, b) => REGIMES.findIndex((r) => r.valor === a.p.regime) - REGIMES.findIndex((r) => r.valor === b.p.regime) || a.s.ordem - b.s.ordem);
  const mudam = linhas.filter((l) => l.valor !== l.p.valor || l.praticado !== l.p.praticado);

  async function salvar() {
    setOcupado(true);
    const { data, error } = await criarClienteNavegador().from('comercial_precos')
      .upsert(mudam.map(({ p, valor, praticado }) => ({ servico_id: p.servico_id, regime: p.regime, valor, praticado, cobranca: p.cobranca, franquia: p.franquia, quantidade: p.quantidade, ativo: true })), { onConflict: 'servico_id,regime' }).select('*');
    setOcupado(false);
    if (error || !data) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', `${data.length} preços reajustados.`);
    aoSalvar((data as Record<string, unknown>[]).map(numerico));
  }

  return (
    <Modal aberto largura="lg" aoFechar={aoFechar} titulo="Reajustar valores" rodape={<><Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao><Botao disabled={!percentual || mudam.length === 0} onClick={() => void salvar()} carregando={ocupado}>Aplicar em {mudam.length} {mudam.length === 1 ? 'preço' : 'preços'}</Botao></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
          <CampoPercentual rotulo="Percentual" valor={percentual} autoFocus placeholder="0,00" aoMudar={setPercentual} />
          <Segmentos rotulo="Arredondar para" opcoes={[{ valor: '0.01' as const, rotulo: 'Centavos' }, { valor: '1' as const, rotulo: 'R$ 1' }, { valor: '5' as const, rotulo: 'R$ 5' }, { valor: '10' as const, rotulo: 'R$ 10' }]} valor={passo} aoMudar={setPasso} />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <Segmentos className="w-auto" rotulo="O que reajustar" opcoes={[{ valor: 'mensal' as const, rotulo: 'Mensais' }, { valor: 'pontual' as const, rotulo: 'De uma vez' }, { valor: 'todos' as const, rotulo: 'Tudo' }]} valor={grupo} aoMudar={setGrupo} />
          <div><span className="mb-1.5 block text-sm font-medium text-texto-suave">Regimes</span><div className="flex flex-wrap gap-1.5 pt-1">{REGIMES.map((r) => { const m = regimes.includes(r.valor); return <button key={r.valor} type="button" aria-pressed={m} onClick={() => setRegimes(m ? regimes.filter((x) => x !== r.valor) : [...regimes, r.valor])} className={cn('rounded-full border px-3 py-1 text-xs font-medium', m ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda bg-white text-texto-suave')}>{rotuloRegimeCurto(r.valor)}</button>; })}</div></div>
        </div>
        <div className="max-h-80 overflow-y-auto rounded-xl border border-borda">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-superficie text-xs text-texto-suave"><tr><th className="px-3 py-2 text-left font-medium">Serviço</th><th className="px-3 py-2 text-left font-medium">Regime</th><th className="px-3 py-2 text-right font-medium">Cheio</th><th className="px-3 py-2 text-right font-medium">Praticado</th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.p.id} className="border-t border-borda">
                  <td className="px-3 py-1.5 text-texto">{l.s.nome}{l.p.cobranca === 'por_funcionario' && <Selo className="ml-2 text-[10px]">por funcionário</Selo>}</td>
                  <td className="px-3 py-1.5 text-texto-suave">{rotuloRegimeCurto(l.p.regime)}</td>
                  {([['valor', l.p.valor, l.valor], ['praticado', l.p.praticado, l.praticado]] as const).map(([k, antes, depois]) => <td key={k} className="px-3 py-1.5 text-right tabular-nums">{antes !== depois ? <><span className="text-texto-fraco">{reais(antes)}</span> <span className="font-medium text-texto">{reais(depois)}</span></> : <span className="text-texto-suave">{antes > 0 ? reais(antes) : '—'}</span>}</td>)}
                </tr>
              ))}
              {linhas.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-texto-suave">Nenhum preço neste filtro.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-texto-fraco">Taxas públicas não entram no reajuste. Os honorários dos clientes atuais também não mudam: para eles, use a Carteira.</p>
      </div>
    </Modal>
  );
}
