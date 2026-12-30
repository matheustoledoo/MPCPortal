'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import Link from 'next/link';
import {
  ArrowUpRight, Building2, Calculator, ChartNoAxesCombined, ClipboardCheck, FilePlus2, FileX2, Hash, ListChecks, Repeat2, RotateCcw, Save, SearchCheck, Settings2, ShoppingBag, Star,
  TextQuote, Trash2, UserRound,
} from 'lucide-react';

import { BuscaCnae, cnaesDoPacote } from '@/components/comercial/BuscaCnae';
import { ItensProposta } from '@/components/comercial/ItensProposta';
import { AvisoCaixa, CampoInteiro, CampoMoeda, Interruptor, LinhaResumo, Segmentos, TituloBloco } from '@/components/comercial/Pecas';
import { SeletorCliente } from '@/components/comercial/SeletorCliente';
import { SeletorPessoas } from '@/components/equipe/Pessoas';
import { AreaTexto, Botao, Campo, Cartao, Selecao, Selo, cn, useAvisos } from '@/components/ui';
import { CampoOpcoes } from '@/components/ui/CampoOpcoes';
import { formatarCnae, soDigitos } from '@/lib/comercial/cnae';
import { consultarCnpj, type DadosCnpj } from '@/lib/comercial/cnpj';
import { MOTIVOS, REGIMES, dataCurta, foraDoSimples, hojeIso, limparDocumento, mascararDocumento, mensagemErro, porcento, reais, regimeDePartida, rotuloRegime, somarDias } from '@/lib/comercial/comum';
import { SEM_VINCULOS, carregarVinculos, type ClienteComercial, type PessoaComercial } from '@/lib/comercial/dados';
import { LIMITE_TEXTO, contextoDe, problemasDoFormulario, textoPronto, type FormularioProposta } from '@/lib/comercial/formulario';
import { avisosDaProposta, itensAlterados, kitValePara, montarItens, reaplicarTabela, somarItens, type ContextoProposta, type TabelaComercial } from '@/lib/comercial/propostas';
import { VARIAVEIS } from '@/lib/comercial/textos';
import { mascararTelefone } from '@/lib/mascaras';
import { UFS } from '@/lib/prospeccao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { CnaeProposta, KitComercial, MostrarProposta, MotivoProposta, PacoteCnae, PermissoesComercial, TextoComercial, VinculosComercial } from '@/types/comercial';

const ICONE_MOTIVO: Record<MotivoProposta, typeof FilePlus2> = {
  abertura: FilePlus2, transferencia: Repeat2, alteracao: Settings2, encerramento: FileX2, avulso: ShoppingBag, reajuste: ChartNoAxesCombined,
};

const O_QUE_MOSTRAR: { chave: keyof MostrarProposta; rotulo: string; dica: string }[] = [
  { chave: 'desconto', rotulo: 'Valor de tabela riscado', dica: 'Mostra o “de / por” em cada serviço.' },
  { chave: 'escopo', rotulo: 'O que está incluído', dica: 'Descrição de cada serviço.' },
  { chave: 'cnaes', rotulo: 'CNAEs', dica: 'Lista de atividades da empresa.' },
  { chave: 'simulacao', rotulo: 'Simulação tributária', dica: 'Comparação dos regimes, se houver uma anexada.' },
  { chave: 'diagnostico', rotulo: 'Resultado do diagnóstico', dica: 'Pontuação e áreas, se houver um anexado.' },
  { chave: 'assinatura', rotulo: 'Campo de assinatura', dica: 'Espaço para o cliente assinar o aceite.' },
];

export interface AnexosVinculo { diagnostico: { id: string; titulo: string } | null; simulacao: { id: string; titulo: string } | null; planejamento: { id: string; titulo: string } | null }
export const SEM_ANEXOS: AnexosVinculo = { diagnostico: null, simulacao: null, planejamento: null };

const mesmoContexto = (a: ContextoProposta, b: ContextoProposta) =>
  a.motivo === b.motivo && a.regime === b.regime && a.kit?.id === b.kit?.id && a.comLocal === b.comLocal && a.funcionarios === b.funcionarios;

/** Monta e altera a proposta: cliente, serviços, CNAEs e textos, com os totais sempre à vista. */
export function EditorProposta({
  inicial, nova, tabela, textos, orgaos, pessoas, permissoes, anexados = SEM_ANEXOS, aviso, salvando, aoSalvar, aoCancelar,
}: {
  inicial: FormularioProposta;
  nova: boolean;
  tabela: TabelaComercial;
  textos: TextoComercial[];
  orgaos: string[];
  pessoas: PessoaComercial[];
  permissoes: PermissoesComercial;
  anexados?: AnexosVinculo;
  aviso?: string;
  salvando: boolean;
  aoSalvar: (f: FormularioProposta, opcoes: { criarLead: boolean }) => void;
  aoCancelar: () => void;
}) {
  const { avisar } = useAvisos();
  const [f, setF] = useState(inicial);
  const [ctxItens, setCtxItens] = useState(() => contextoDe(inicial, tabela, orgaos));
  const [alterado, setAlterado] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [criarLead, setCriarLead] = useState(true);
  const [receita, setReceita] = useState<{ dados: DadosCnpj; preenchidos: string[] } | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [vinculos, setVinculos] = useState<VinculosComercial>(SEM_VINCULOS);
  const topo = useRef<HTMLDivElement>(null);

  const ctx = useMemo(() => contextoDe(f, tabela, orgaos), [f, tabela, orgaos]);
  const totais = useMemo(() => somarItens(f.itens), [f.itens]);
  const problemas = useMemo(() => problemasDoFormulario(f), [f]);
  const avisos = useMemo(() => avisosDaProposta(ctx, f.itens, totais, Number(hojeIso().slice(0, 4))), [ctx, f.itens, totais]);
  // Itens mexidos à mão + montagem diferente = a pessoa decide se refaz pela tabela.
  const pendente = !mesmoContexto(ctx, ctxItens) && itensAlterados(montarItens(tabela, ctxItens), tabela, ctx);

  function mudar(patch: Partial<FormularioProposta>) {
    setF((a) => ({ ...a, ...patch }));
    setAlterado(true);
  }

  /** Muda o que define a tabela. Se ninguém mexeu nos itens, eles são refeitos na hora. */
  function mudarMontagem(patch: Partial<FormularioProposta>) {
    const novo = { ...f, ...patch };
    const depois = contextoDe(novo, tabela, orgaos);
    setAlterado(true);
    if (itensAlterados(f.itens, tabela, ctxItens)) { setF(novo); return; }
    setF({ ...novo, itens: montarItens(tabela, depois) });
    setCtxItens(depois);
  }

  function mudarCliente(c: ClienteComercial) {
    const trocou = c.lead_id !== f.cliente.lead_id || c.empresa_id !== f.cliente.empresa_id;
    if (!trocou || !nova) { mudar({ cliente: c }); return; }
    const regime = regimeDePartida(c.tributacao);
    mudarMontagem({
      cliente: c,
      ...(regime ? { regime } : {}),
      ...(c.empresa_id && !c.lead_id && f.motivo === 'abertura' ? { motivo: 'avulso' as const, kit_id: null } : {}),
      ...(c.responsavel_id ? { responsavel_id: c.responsavel_id } : {}),
      diagnostico_id: null, simulacao_id: null, planejamento_id: null,
    });
  }

  // O que já existe deste cliente (diagnóstico, simulação…) pode entrar na proposta.
  const { lead_id: lead, empresa_id: empresa } = f.cliente;
  useEffect(() => {
    let vivo = true;
    if (!lead && !empresa) { setVinculos(SEM_VINCULOS); return; }
    void carregarVinculos(criarClienteNavegador(), lead, empresa).then((v) => { if (vivo) setVinculos(v); });
    return () => { vivo = false; };
  }, [lead, empresa]);

  useEffect(() => {
    if (!alterado) return;
    const sair = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', sair);
    return () => window.removeEventListener('beforeunload', sair);
  }, [alterado]);

  async function buscarNaReceita() {
    const doc = limparDocumento(f.cliente.cnpj);
    if (!doc || doc.length !== 14) { avisar('alerta', 'Digite o CNPJ completo (14 posições).'); return; }
    setConsultando(true);
    try {
      const d = await consultarCnpj(doc);
      const c = { ...f.cliente };
      const feito: string[] = [];
      const completar = (campo: 'nome' | 'cidade' | 'uf' | 'telefone' | 'email', valor: string | null, rotulo: string) => {
        if (valor && !c[campo]?.trim()) { c[campo] = valor; feito.push(rotulo); }
      };
      completar('nome', d.razao_social, 'nome');
      completar('cidade', d.cidade, 'cidade');
      completar('uf', d.uf, 'estado');
      completar('telefone', d.telefone, 'telefone');
      completar('email', d.email, 'e-mail');
      const patch: Partial<FormularioProposta> = { cliente: c };
      if (f.capital_social === null && d.capital) { patch.capital_social = d.capital; feito.push('capital social'); }
      if (f.cnaes.length === 0 && d.cnaes.length) { patch.cnaes = d.cnaes; feito.push(`${d.cnaes.length} CNAE${d.cnaes.length > 1 ? 's' : ''}`); }
      if (d.regime && nova && d.regime !== f.regime) { patch.regime = d.regime; feito.push('regime'); }
      // CNPJ ativo não é abertura: a empresa já existe.
      if (nova && f.motivo === 'abertura' && !f.cliente.lead_id && !f.cliente.empresa_id) { patch.motivo = 'transferencia'; patch.kit_id = null; feito.push('motivo (a empresa já existe)'); }
      mudarMontagem(patch);
      setReceita({ dados: d, preenchidos: feito });
    } catch (e) {
      setReceita(null);
      avisar('alerta', mensagemErro(e));
    } finally {
      setConsultando(false);
    }
  }

  async function escolherKit(kit: KitComercial | null) {
    mudarMontagem({ kit_id: kit?.id ?? null });
    if (!kit?.cnae_pacote_id || f.cnaes.length > 0) return;
    const { data } = await criarClienteNavegador().from('comercial_cnae_pacotes').select('*').eq('id', kit.cnae_pacote_id).maybeSingle();
    if (!data) return;
    const pacote = data as PacoteCnae;
    setF((a) => (a.cnaes.length ? a : { ...a, cnaes: cnaesDoPacote(pacote) }));
    avisar('info', `CNAEs do pacote “${pacote.titulo}” incluídos.`);
  }

  function adicionarCnaes(novos: CnaeProposta[], pacote?: PacoteCnae) {
    const tem = new Set(f.cnaes.map((c) => soDigitos(c.codigo)));
    const entram = novos.filter((c) => !tem.has(soDigitos(c.codigo))).map((c) => ({ ...c, principal: f.cnaes.length ? false : c.principal }));
    if (!entram.length) { avisar('info', 'Estes CNAEs já estão na proposta.'); return; }
    const lista = [...f.cnaes, ...entram];
    if (!lista.some((c) => c.principal)) lista[0] = { ...lista[0], principal: true };
    mudar({ cnaes: lista });
    if (pacote) avisar('sucesso', `${entram.length} CNAE${entram.length > 1 ? 's' : ''} do pacote “${pacote.titulo}” incluído${entram.length > 1 ? 's' : ''}.`);
  }

  function salvar() {
    setTentou(true);
    const erros = Object.values(problemas);
    if (erros.length) {
      avisar('alerta', erros[0]!);
      topo.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    aoSalvar(f, { criarLead: criarLead && podeCriarLead });
  }

  const podeCriarLead = nova && permissoes.editarProspeccao && !f.cliente.lead_id && !f.cliente.empresa_id;
  const kits = tabela.kits.filter((k) => k.ativo || k.id === f.kit_id);
  const erro = (k: keyof typeof problemas) => (tentou ? problemas[k] : undefined);
  const hoje = hojeIso();
  const doze = totais.mensal * 12 + (totais.pontual - totais.pontual_repasse);
  const anexar = (tipo: 'diagnostico' | 'simulacao' | 'planejamento') => {
    const lista = tipo === 'diagnostico' ? vinculos.diagnosticos : tipo === 'simulacao' ? vinculos.simulacoes : vinculos.planejamentos;
    const opcoes = lista.map((x) => ({ id: x.id, titulo: `${x.titulo} · ${dataCurta(x.data)}` }));
    const atual = anexados[tipo];
    return atual && !opcoes.some((o) => o.id === atual.id) ? [atual, ...opcoes] : opcoes;
  };
  const paraOutraTela = `${f.cliente.lead_id ? `lead=${f.cliente.lead_id}` : f.cliente.empresa_id ? `empresa=${f.cliente.empresa_id}` : ''}`;

  return (
    <div ref={topo} className="scroll-mt-4" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar(); } }}>
      {aviso && <AvisoCaixa tom="info" className="mb-4">{aviso}</AvisoCaixa>}
      <div className="grid gap-5 pb-24 xl:grid-cols-[minmax(0,1fr)_340px] xl:pb-0">
        <div className="min-w-0 space-y-5">
          {/* 1. Cliente */}
          <Cartao className="p-4 sm:p-5">
            <TituloBloco icone={<UserRound className="h-4 w-4" />} descricao="Puxe um lead da Prospecção ou um cliente da carteira: os dados vêm junto e a proposta fica ligada a ele.">Cliente</TituloBloco>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="sm:col-span-2 lg:col-span-4">
                <SeletorCliente cliente={f.cliente} aoMudar={mudarCliente} permissoes={permissoes} erro={erro('nome')} autoFocus={nova && !f.cliente.nome} />
              </div>
              <div className="sm:col-span-2">
                <Campo
                  rotulo="CNPJ ou CPF"
                  value={mascararDocumento(f.cliente.cnpj)}
                  erro={erro('cnpj')}
                  placeholder="Se já tiver"
                  onChange={(e) => { mudar({ cliente: { ...f.cliente, cnpj: limparDocumento(e.target.value) } }); setReceita(null); }}
                />
                {(f.cliente.cnpj?.length ?? 0) === 14 && !receita && (
                  <button type="button" onClick={() => void buscarNaReceita()} disabled={consultando} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-marca-700 hover:underline disabled:opacity-60">
                    <SearchCheck className="h-3.5 w-3.5" /> {consultando ? 'Consultando…' : 'Preencher com os dados da Receita'}
                  </button>
                )}
              </div>
              {receita && (
                <AvisoCaixa
                  tom={receita.dados.ativa ? 'dica' : 'alerta'}
                  className="sm:col-span-2 lg:col-span-6"
                  acoes={receita.dados.razao_social && receita.dados.razao_social !== f.cliente.nome && !f.cliente.empresa_id && !f.cliente.lead_id ? (
                    <Botao type="button" variante="secundario" tamanho="sm" onClick={() => mudar({ cliente: { ...f.cliente, nome: receita.dados.razao_social } })}>Usar razão social</Botao>
                  ) : undefined}
                >
                  <b>{receita.dados.razao_social}</b> · {receita.dados.situacao ?? 'situação não informada'}
                  {receita.dados.regime_fonte && ` · ${receita.dados.regime_fonte}`}
                  <span className="block text-xs text-texto-suave">
                    {receita.preenchidos.length ? `Preenchido: ${receita.preenchidos.join(', ')}.` : 'Os campos já estavam preenchidos; nada mudou.'}
                    {!receita.dados.ativa && ' A empresa não está ativa na Receita: confirme antes de propor.'}
                  </span>
                </AvisoCaixa>
              )}
              <div className="lg:col-span-2"><Campo rotulo="Contato" value={f.cliente.contato ?? ''} maxLength={160} placeholder="Com quem você fala" onChange={(e) => mudar({ cliente: { ...f.cliente, contato: e.target.value } })} /></div>
              <div className="lg:col-span-2"><Campo rotulo="WhatsApp" inputMode="tel" value={mascararTelefone(f.cliente.whatsapp ?? '')} onChange={(e) => mudar({ cliente: { ...f.cliente, whatsapp: e.target.value.replace(/\D/g, '').slice(0, 11) || null } })} /></div>
              <div className="lg:col-span-2"><Campo rotulo="E-mail" type="email" value={f.cliente.email ?? ''} maxLength={200} erro={erro('email')} onChange={(e) => mudar({ cliente: { ...f.cliente, email: e.target.value } })} /></div>
              <div className="lg:col-span-2"><Campo rotulo="Cidade" value={f.cliente.cidade ?? ''} maxLength={120} onChange={(e) => mudar({ cliente: { ...f.cliente, cidade: e.target.value } })} /></div>
              <div className="lg:col-span-1">
                <Selecao rotulo="Estado" value={f.cliente.uf ?? ''} onChange={(e) => mudar({ cliente: { ...f.cliente, uf: e.target.value || null } })}>
                  <option value="">—</option>
                  {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
                </Selecao>
              </div>
              <div className="lg:col-span-3">
                <CampoOpcoes grupo="lead_segmento" rotulo="Segmento" valor={f.cliente.segmento} aoMudar={(v) => mudar({ cliente: { ...f.cliente, segmento: v } })} podeGerenciar={permissoes.opcoes} permiteLivre />
              </div>
              {podeCriarLead && f.cliente.nome.trim() && (
                <label className="flex items-start gap-2 text-sm text-texto sm:col-span-2 lg:col-span-6">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-marca-700" checked={criarLead} onChange={(e) => setCriarLead(e.target.checked)} />
                  <span>Cadastrar também na Prospecção <span className="text-texto-fraco">— o funil, os retornos e a agenda acompanham esta proposta.</span></span>
                </label>
              )}
            </div>
          </Cartao>

          {/* 2. Montagem */}
          <Cartao className="p-4 sm:p-5">
            <TituloBloco icone={<Settings2 className="h-4 w-4" />} descricao="Define o que a tabela de honorários coloca na proposta.">O que será feito</TituloBloco>
            <div role="radiogroup" aria-label="Motivo da proposta" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {MOTIVOS.map((m) => {
                const Icone = ICONE_MOTIVO[m.valor];
                const ativo = f.motivo === m.valor;
                return (
                  <button
                    key={m.valor}
                    type="button"
                    role="radio"
                    aria-checked={ativo}
                    onClick={() => mudarMontagem({ motivo: m.valor, ...(kitValePara(m.valor) ? {} : { kit_id: null }), ...(m.valor === 'reajuste' && permissoes.admin && nova ? { restrita: true } : {}) })}
                    className={cn('flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors', ativo ? 'border-marca-400 bg-marca-50/70 ring-1 ring-marca-300' : 'border-borda bg-white hover:border-marca-200')}
                  >
                    <Icone className={cn('mt-0.5 h-4 w-4 shrink-0', ativo ? 'text-marca-700' : 'text-texto-fraco')} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-texto">{m.rotulo}</span>
                      <span className="block text-xs text-texto-suave">{m.explicacao}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <Segmentos rotulo="Regime tributário" opcoes={REGIMES.map((r) => ({ valor: r.valor, rotulo: r.curto, dica: r.rotulo }))} valor={f.regime} aoMudar={(v) => mudarMontagem({ regime: v })} />
                {foraDoSimples(f.cliente.tributacao) && (
                  <p className="mt-1.5 text-xs text-alerta">
                    {f.regime === 'presumido' || f.regime === 'real' ? 'O cadastro só diz “Não optante”: confirme se é Presumido ou Real.' : 'No cadastro, este cliente está fora do Simples.'}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <CampoInteiro rotulo="Funcionários" valor={f.funcionarios} aoMudar={(v) => mudarMontagem({ funcionarios: Math.min(100_000, v ?? 0) })} />
                <CampoMoeda rotulo="Faturamento por mês" valor={f.faturamento_mensal} aoMudar={(v) => mudar({ faturamento_mensal: v })} placeholder="Estimado" />
              </div>
              {kitValePara(f.motivo) && kits.length > 0 && (
                <div>
                  <span className="mb-1.5 block text-sm font-medium text-texto-suave">Kit da profissão</span>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kit da profissão">
                    {[null, ...kits].map((k) => (
                      <button key={k?.id ?? 'nenhum'} type="button" role="radio" aria-checked={(k?.id ?? null) === f.kit_id} onClick={() => void escolherKit(k)}
                        className={cn('rounded-full border px-3 py-1 text-sm', (k?.id ?? null) === f.kit_id ? 'border-marca-400 bg-marca-50 font-medium text-marca-800' : 'border-borda-forte bg-white text-texto-suave hover:border-marca-300')}>
                        {k?.nome ?? 'Nenhum'}
                      </button>
                    ))}
                  </div>
                  {ctx.kit && (
                    <p className="mt-1.5 text-xs text-texto-suave">
                      Inclui registro no {ctx.kit.conselho_sigla}{ctx.kit.taxa_conselho ? ` (${reais(ctx.kit.taxa_conselho)})` : ''}, alvará, Vigilância e certificado.
                      {ctx.kit.capital_ate ? ` Taxa do conselho para capital até ${reais(ctx.kit.capital_ate)}.` : ''}
                    </p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 items-start gap-3">
                <CampoMoeda rotulo="Capital social" valor={f.capital_social} aoMudar={(v) => mudar({ capital_social: v })} placeholder="Se souber" />
                <div className="pt-7"><Interruptor rotulo="Tem endereço físico" dica="Com local, entra a Vigilância Sanitária." ligado={f.com_local} aoMudar={(v) => mudarMontagem({ com_local: v })} /></div>
              </div>
            </div>
            {ctx.kit?.capital_ate && f.capital_social && f.capital_social > ctx.kit.capital_ate ? (
              <AvisoCaixa tom="alerta" className="mt-3">O capital informado passa de {reais(ctx.kit.capital_ate)}: a taxa do {ctx.kit.conselho_sigla} muda de faixa. Confirme o valor no conselho.</AvisoCaixa>
            ) : null}
          </Cartao>

          {/* 3. Serviços e valores */}
          <Cartao className="p-4 sm:p-5">
            <TituloBloco
              icone={<ListChecks className="h-4 w-4" />}
              descricao={`Valores da tabela para ${rotuloRegime(f.regime)}. Tudo pode ser ajustado.`}
              acoes={!pendente && itensAlterados(f.itens, tabela, ctx) && f.motivo !== 'avulso' ? (
                <Botao type="button" variante="fantasma" tamanho="sm" onClick={() => { mudar({ itens: montarItens(tabela, ctx) }); setCtxItens(ctx); }}>
                  <RotateCcw className="h-3.5 w-3.5" /> Voltar à tabela
                </Botao>
              ) : undefined}
            >
              Serviços e valores
            </TituloBloco>
            {pendente && (
              <AvisoCaixa
                tom="alerta"
                className="mb-4"
                acoes={
                  <>
                    <Botao type="button" tamanho="sm" onClick={() => { mudar({ itens: reaplicarTabela(f.itens, tabela, ctxItens, ctx) }); setCtxItens(ctx); }}>Atualizar valores</Botao>
                    <Botao type="button" tamanho="sm" variante="secundario" onClick={() => setCtxItens(ctx)}>Manter como está</Botao>
                  </>
                }
              >
                Você mudou a montagem depois de ajustar os itens. Quer atualizar pela tabela? Os itens que você criou continuam.
              </AvisoCaixa>
            )}
            {erro('itens') && <p className="mb-3 text-sm font-medium text-erro">{problemas.itens}</p>}
            <div className="space-y-6">
              <ItensProposta grupo="mensal" itens={f.itens} aoMudar={(itens) => mudar({ itens })} tabela={tabela} ctx={ctx} />
              <ItensProposta grupo="pontual" itens={f.itens} aoMudar={(itens) => mudar({ itens })} tabela={tabela} ctx={ctx} />
            </div>
          </Cartao>

          {/* 4. CNAEs */}
          <Cartao className="p-4 sm:p-5">
            <TituloBloco icone={<Hash className="h-4 w-4" />} descricao="Procure por atividade, código ou use um pacote que o escritório já montou.">Atividades (CNAE)</TituloBloco>
            <BuscaCnae jaTem={f.cnaes.map((c) => c.codigo)} aoAdicionar={adicionarCnaes} />
            {f.cnaes.length > 0 && (
              <ul className="mt-3 divide-y divide-borda rounded-xl border border-borda bg-white">
                {f.cnaes.map((c) => (
                  <li key={c.codigo} className="flex items-center gap-3 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => mudar({ cnaes: f.cnaes.map((x) => ({ ...x, principal: x.codigo === c.codigo })) })}
                      className={cn('shrink-0 rounded p-1', c.principal ? 'text-marca-700' : 'text-slate-300 hover:text-marca-400')}
                      title={c.principal ? 'Atividade principal' : 'Marcar como principal'}
                      aria-label={c.principal ? `${c.descricao}: atividade principal` : `Marcar ${c.descricao} como principal`}
                    >
                      <Star className="h-4 w-4" fill={c.principal ? 'currentColor' : 'none'} />
                    </button>
                    <span className="min-w-0 flex-1 text-sm text-texto"><span className="font-semibold tabular-nums">{formatarCnae(c.codigo)}</span> {c.descricao}</span>
                    {c.principal && <Selo tom="marca" className="hidden text-[10px] sm:inline-flex">Principal</Selo>}
                    {c.anexo && <Selo className="text-[10px]">{c.anexo}</Selo>}
                    <button type="button" onClick={() => { const resto = f.cnaes.filter((x) => x.codigo !== c.codigo); if (resto.length && !resto.some((x) => x.principal)) resto[0] = { ...resto[0], principal: true }; mudar({ cnaes: resto }); }} className="shrink-0 rounded p-1 text-texto-fraco hover:text-erro" aria-label={`Remover ${c.descricao}`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>

          {/* 5. Textos */}
          <Cartao className="p-4 sm:p-5">
            <TituloBloco icone={<TextQuote className="h-4 w-4" />} descricao={<>Variáveis entre chaves duplas são preenchidas sozinhas: {VARIAVEIS.slice(0, 5).map((v) => `{{${v.nome}}}`).join(' ')}…</>}>Textos da proposta</TituloBloco>
            {erro('textos') && <p className="mb-3 text-sm font-medium text-erro">{problemas.textos}</p>}
            <div className="space-y-4">
              {([['apresentacao', 'Apresentação', 'proposta_apresentacao', 5], ['condicoes', 'Condições (uma por linha)', 'proposta_condicoes', 5]] as const).map(([campo, rotulo, chave, linhas]) => {
                const padrao = textoPronto(textos, chave);
                return (
                  <div key={campo}>
                    <AreaTexto rotulo={rotulo} rows={linhas} maxLength={LIMITE_TEXTO} value={f[campo]} onChange={(e) => mudar({ [campo]: e.target.value })} />
                    {padrao && padrao !== f[campo] && <button type="button" onClick={() => mudar({ [campo]: padrao })} className="mt-1 text-xs font-medium text-marca-700 hover:underline">Usar o texto padrão</button>}
                  </div>
                );
              })}
              <AreaTexto rotulo="Observações para o cliente" rows={3} maxLength={LIMITE_TEXTO} value={f.observacoes} onChange={(e) => mudar({ observacoes: e.target.value })} placeholder="Prazos, particularidades do caso, o que foi combinado…" />
              <AreaTexto rotulo="Nota interna (o cliente não vê)" rows={2} maxLength={LIMITE_TEXTO} value={f.nota_interna} onChange={(e) => mudar({ nota_interna: e.target.value })} />
            </div>
          </Cartao>

          {/* 6. Opções */}
          <Cartao className="p-4 sm:p-5">
            <TituloBloco icone={<Settings2 className="h-4 w-4" />}>Validade, responsável e o que aparece</TituloBloco>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <Campo rotulo="Validade" type="date" min={hoje} value={f.validade ?? ''} onChange={(e) => mudar({ validade: e.target.value || null })} />
                <div className="mt-1.5 flex gap-1.5">
                  {[7, 15, 30].map((d) => (
                    <button key={d} type="button" onClick={() => mudar({ validade: somarDias(hoje, d) })} className={cn('rounded-full border px-2.5 py-0.5 text-xs', f.validade === somarDias(hoje, d) ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda-forte text-texto-suave hover:border-marca-300')}>{d} dias</button>
                  ))}
                </div>
              </div>
              <SeletorPessoas rotulo="Responsável" pessoas={f.restrita ? pessoas.filter((p) => p.role === 'admin') : pessoas} selecionadas={f.responsavel_id ? [f.responsavel_id] : []} multiplo={false} vazio="Sem responsável" aoMudar={(ids) => mudar({ responsavel_id: ids[0] ?? null })} />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {O_QUE_MOSTRAR.map((o) => (
                <Interruptor key={o.chave} rotulo={o.rotulo} dica={o.dica} ligado={f.mostrar[o.chave] !== false} aoMudar={(v) => mudar({ mostrar: { ...f.mostrar, [o.chave]: v } })} />
              ))}
            </div>
            {permissoes.admin && (
              <div className="mt-4 border-t border-borda pt-4">
                <Interruptor
                  rotulo="Só administradores veem esta proposta"
                  dica="Use quando a proposta revela o honorário de um cliente atual. O responsável precisa ser administrador."
                  ligado={f.restrita}
                  aoMudar={(v) => {
                    const admin = pessoas.find((p) => p.id === f.responsavel_id)?.role === 'admin';
                    mudar({ restrita: v, ...(v && !admin ? { responsavel_id: null } : {}) });
                  }}
                />
              </div>
            )}
          </Cartao>
        </div>

        {/* Resumo */}
        <aside className="min-w-0">
          <div className="space-y-4 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
            <Cartao className="overflow-hidden">
              <div className="bg-marca-800 px-4 py-4 text-white">
                <p className="text-xs text-marca-100">Investimento no primeiro mês</p>
                <p className="text-2xl font-semibold tabular-nums">{reais(totais.primeiro_mes)}</p>
              </div>
              <div className="px-4 py-3">
                <LinhaResumo rotulo="Por mês" valor={reais(totais.mensal)} forte />
                {totais.desconto_mensal > 0 && <LinhaResumo rotulo="Tabela" valor={<span className="line-through">{reais(totais.mensal_tabela)}</span>} suave detalhe={`${porcento((totais.desconto_mensal / totais.mensal_tabela) * 100)} de desconto`} />}
                <div className="my-2 border-t border-borda" />
                <LinhaResumo rotulo="Uma única vez" valor={reais(totais.pontual)} forte />
                {totais.desconto_pontual > 0 && <LinhaResumo rotulo="Tabela" valor={<span className="line-through">{reais(totais.pontual_tabela)}</span>} suave detalhe={`${porcento((totais.desconto_pontual / totais.pontual_tabela) * 100)} de desconto`} />}
                {totais.pontual_repasse > 0 && <LinhaResumo rotulo="Taxas de terceiros" valor={reais(totais.pontual_repasse)} suave detalhe="Não é receita do escritório" />}
                {totais.opcionais > 0 && <LinhaResumo rotulo="Opcionais" valor={reais(totais.opcionais)} suave detalhe="Fora da soma" />}
                <div className="my-2 border-t border-borda" />
                <LinhaResumo rotulo="Receita da casa em 12 meses" valor={reais(doze)} suave detalhe="Sem as taxas de terceiros" />
                {f.faturamento_mensal && totais.mensal > 0 ? <LinhaResumo rotulo="Honorário sobre o faturamento" valor={porcento((totais.mensal / f.faturamento_mensal) * 100, 2)} suave /> : null}
              </div>
              <div className="flex gap-2 border-t border-borda bg-superficie px-4 py-3">
                <Botao type="button" className="flex-1 justify-center" onClick={salvar} carregando={salvando}><Save className="h-4 w-4" /> {nova ? 'Criar proposta' : 'Salvar'}</Botao>
                <Botao type="button" variante="secundario" onClick={aoCancelar}>Cancelar</Botao>
              </div>
            </Cartao>

            {avisos.map((a) => <AvisoCaixa key={a.texto} tom={a.tom}>{a.texto}</AvisoCaixa>)}

            <Cartao className="p-4">
              <h3 className="text-sm font-semibold text-texto">Estudos do cliente</h3>
              <p className="mb-3 text-xs text-texto-suave">O que for escolhido sai na proposta impressa.</p>
              <div className="space-y-3">
                {([
                  ['simulacao', 'Simulação tributária', Calculator, `/comercial/simulador?${paraOutraTela}`, 'simulacao_id'],
                  ['diagnostico', 'Diagnóstico de maturidade', ClipboardCheck, `/comercial/diagnosticos?novo=1&${paraOutraTela}`, 'diagnostico_id'],
                  ['planejamento', 'Planejamento Lucro Real', ChartNoAxesCombined, `/comercial/planejamento?novo=1&${paraOutraTela}`, 'planejamento_id'],
                ] as const).map(([tipo, rotulo, Icone, href, campo]) => {
                  const opcoes = anexar(tipo);
                  return (
                    <div key={tipo}>
                      <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-texto-suave"><Icone className="h-3.5 w-3.5" /> {rotulo}</span>
                      {opcoes.length ? (
                        <select value={f[campo] ?? ''} onChange={(e) => mudar({ [campo]: e.target.value || null })} aria-label={rotulo} className="h-9 w-full rounded-lg border border-borda-forte bg-white px-2 text-sm text-texto">
                          <option value="">Não anexar</option>
                          {opcoes.map((o) => <option key={o.id} value={o.id}>{o.titulo}</option>)}
                        </select>
                      ) : (
                        <Link href={href} target="_blank" className="inline-flex items-center gap-1 text-xs font-medium text-marca-700 hover:underline">Fazer agora em outra aba <ArrowUpRight className="h-3 w-3" /></Link>
                      )}
                    </div>
                  );
                })}
              </div>
              {vinculos.propostas.length > 0 && nova && (
                <p className="mt-3 border-t border-borda pt-3 text-xs text-texto-suave">
                  <Building2 className="mr-1 inline h-3.5 w-3.5" /> Este cliente já tem {vinculos.propostas.length} proposta{vinculos.propostas.length > 1 ? 's' : ''}: {vinculos.propostas.slice(0, 3).map((p, i) => <span key={p.id}>{i > 0 && ', '}<Link href={`/comercial/propostas/${p.id}`} target="_blank" className="font-medium text-marca-700 hover:underline">{p.codigo}</Link></span>)}.
                </p>
              )}
            </Cartao>
          </div>
        </aside>
      </div>

      {/* Barra fixa em tela pequena */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-borda bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] xl:hidden">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold tabular-nums text-texto">{reais(totais.mensal)}/mês</p>
          <p className="truncate text-xs tabular-nums text-texto-suave">+ {reais(totais.pontual)} de uma vez</p>
        </div>
        <Botao type="button" variante="secundario" onClick={aoCancelar}>Cancelar</Botao>
        <Botao type="button" onClick={salvar} carregando={salvando}><Save className="h-4 w-4" /> {nova ? 'Criar' : 'Salvar'}</Botao>
      </div>
    </div>
  );
}
