'use client';

import { useCallback, useMemo, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight, Ban, Building2, CalendarClock, CircleCheck, CircleX, Copy, FileDown, FileSignature, Lock, Mail, MessageCircle, MessageSquareText, NotebookPen, Pencil, Phone, Rocket,
  RotateCcw, Send, Target, Trash2,
} from 'lucide-react';

import { DialogoAcao, type AcaoProposta } from '@/app/(portal)/comercial/propostas/AcoesProposta';
import { EditorProposta, type AnexosVinculo } from '@/app/(portal)/comercial/propostas/EditorProposta';
import { HistoricoProposta } from '@/app/(portal)/comercial/propostas/HistoricoProposta';
import { ImplantarProposta, ResultadoImplantacao } from '@/app/(portal)/comercial/propostas/ImplantarProposta';
import { BotaoAnexar, ListaAnexos } from '@/components/arquivos/Anexos';
import { AvisoCaixa, LinhaResumo, LinkBotao, MenuMais, SeloProposta, Trilha, type ItemMenu, type PassoTrilha } from '@/components/comercial/Pecas';
import { PreviaDocumento } from '@/components/comercial/PreviaDocumento';
import { AvatarPessoa } from '@/components/equipe/Pessoas';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, Cartao, Modal, ModalConfirmacao, Selo, cn, useAvisos } from '@/components/ui';
import { dataCurta, hojeIso, mascararDocumento, mensagemErro, porcento, quando, reais, rotuloMotivo, rotuloRegime } from '@/lib/comercial/comum';
import { carregarEventos, carregarProposta, carregarVinculos, type PessoaComercial } from '@/lib/comercial/dados';
import { formularioDaProposta, linhaDoFormulario, textoPronto, type FormularioProposta } from '@/lib/comercial/formulario';
import { documentoDaProposta, documentoDaVersao, htmlContrato, htmlProposta } from '@/lib/comercial/impressao';
import type { TabelaComercial } from '@/lib/comercial/propostas';
import { preencherTexto, valoresDaProposta } from '@/lib/comercial/textos';
import { abrirParaImprimir, nomeDeArquivo } from '@/lib/impressao';
import { mascararTelefone } from '@/lib/mascaras';
import { linkWhatsApp } from '@/lib/prospeccao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { AnexoArquivo } from '@/types/banco';
import type { Diagnostico, EventoProposta, PermissoesComercial, Planejamento, Proposta, Simulacao, TextoComercial, VinculosComercial } from '@/types/comercial';

export function PropostaApp({
  inicial, eventosIniciais, vinculosIniciais, simulacao, diagnostico, planejamento, tabela, textos, orgaos, pessoas, permissoes, editarJa, implantarJa,
}: {
  inicial: Proposta;
  eventosIniciais: EventoProposta[];
  vinculosIniciais: VinculosComercial;
  simulacao: Simulacao | null;
  diagnostico: Diagnostico | null;
  planejamento: Planejamento | null;
  tabela: TabelaComercial;
  textos: TextoComercial[];
  orgaos: string[];
  pessoas: PessoaComercial[];
  permissoes: PermissoesComercial;
  editarJa: boolean;
  implantarJa: boolean;
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const [p, setP] = useState(inicial);
  const [eventos, setEventos] = useState(eventosIniciais);
  const [vinculos, setVinculos] = useState(vinculosIniciais);
  const aberta = p.status === 'rascunho' || p.status === 'enviada' || p.status === 'em_negociacao';
  const [editando, setEditando] = useState(editarJa && aberta && permissoes.editar && !p.excluida_em);
  const [salvando, setSalvando] = useState(false);
  const [acao, setAcao] = useState<AcaoProposta | null>(null);
  const [implantando, setImplantando] = useState(implantarJa && p.status === 'aceita' && permissoes.editar);
  const [versao, setVersao] = useState<EventoProposta | null>(null);
  const [lixeira, setLixeira] = useState(false);
  const [semContrato, setSemContrato] = useState(false);

  const responsavel = pessoas.find((x) => x.id === p.responsavel_id);
  const implantada = Object.keys(p.implantacao).length > 0;
  const pode = permissoes.editar && !p.excluida_em;
  const rodape = textoPronto(textos, 'proposta_rodape');
  const extras = useMemo(() => ({
    responsavel: responsavel?.nome ?? '', rodape,
    simulacao: simulacao?.id === p.simulacao_id ? simulacao : null,
    diagnostico: diagnostico?.id === p.diagnostico_id ? diagnostico : null,
  }), [responsavel, rodape, simulacao, diagnostico, p.simulacao_id, p.diagnostico_id]);
  const documento = useMemo(() => htmlProposta(documentoDaProposta(p, extras)), [p, extras]);

  const recarregar = useCallback(async () => {
    const s = criarClienteNavegador();
    const [nova, ev] = await Promise.all([carregarProposta(s, p.id), carregarEventos(s, p.id)]);
    if (nova) {
      setP(nova);
      void carregarVinculos(s, nova.lead_id, nova.empresa_id).then(setVinculos);
    }
    setEventos(ev);
    // O contador do menu e as abas são montados no servidor.
    router.refresh();
  }, [p.id, router]);

  async function gravar(patch: Record<string, unknown>, sucesso?: string): Promise<boolean> {
    const { data, error } = await criarClienteNavegador().from('comercial_propostas').update(patch).eq('id', p.id).select('id');
    if (error) { avisar('erro', mensagemErro(error)); return false; }
    if (!data?.length) { avisar('erro', 'A proposta não foi alterada. Ela pode ter sido excluída ou você não tem permissão.'); return false; }
    if (sucesso) avisar('sucesso', sucesso);
    return true;
  }

  async function salvar(f: FormularioProposta) {
    setSalvando(true);
    // Se outra pessoa salvou enquanto esta tela estava aberta, não passa por cima.
    const atual = await carregarProposta(criarClienteNavegador(), p.id);
    if (atual && atual.updated_at !== p.updated_at) {
      setSalvando(false);
      avisar('alerta', `${atual.atualizado_por_nome ?? 'Outra pessoa'} alterou esta proposta agora há pouco. Copie o que precisar e recarregue a página.`);
      return;
    }
    const ok = await gravar(linhaDoFormulario(f, tabela.kits), 'Proposta salva.');
    if (ok) {
      const mudouEstudo = f.simulacao_id !== p.simulacao_id || f.diagnostico_id !== p.diagnostico_id || f.planejamento_id !== p.planejamento_id;
      setEditando(false);
      window.scrollTo({ top: 0 });
      if (mudouEstudo) window.location.replace(`/comercial/propostas/${p.id}`);
      else await recarregar();
    }
    setSalvando(false);
  }

  function imprimir(html = documento, versaoN?: number) {
    const nome = nomeDeArquivo(`Proposta ${p.codigo}${versaoN ? ` v${versaoN}` : ''} - ${p.cliente_nome}`);
    if (!abrirParaImprimir(nome, html)) avisar('alerta', 'O navegador bloqueou a aba da impressão. Libere pop-ups para o portal.');
  }

  function contrato() {
    const modelo = textos.find((t) => t.chave === 'contrato_modelo' && t.ativo);
    if (!modelo?.corpo.trim()) { setSemContrato(true); return; }
    const { texto } = preencherTexto(modelo.corpo, valoresDaProposta(p, responsavel?.nome ?? '', 'proposta', hojeIso()));
    if (!abrirParaImprimir(nomeDeArquivo(`Contrato ${p.codigo} - ${p.cliente_nome}`), htmlContrato({ titulo: modelo.titulo, codigo: p.codigo, texto, rodape }))) avisar('alerta', 'O navegador bloqueou a aba da impressão. Libere pop-ups para o portal.');
  }

  async function concluir(feita: AcaoProposta, etapa: string | null) {
    setAcao(null);
    const textoAcao: Record<AcaoProposta, string> = {
      enviar: 'Envio registrado e cópia guardada.', contato: 'Contato registrado.', retorno: 'Retorno atualizado.', aceitar: 'Proposta aceita!', recusar: 'Recusa registrada.', cancelar: 'Proposta cancelada.',
      reabrir: 'Proposta reaberta.', nota: 'Anotação salva.',
    };
    avisar('sucesso', `${textoAcao[feita]}${etapa ? ` O lead foi para “${etapa}”.` : ''}`);
    await recarregar();
    if (feita === 'aceitar') setImplantando(true);
  }

  const mudarAnexos = async (anexos: AnexoArquivo[], texto: string) => { if (await gravar({ anexos }, texto)) await recarregar(); };

  if (editando) {
    const anexados: AnexosVinculo = {
      diagnostico: diagnostico ? { id: diagnostico.id, titulo: `${diagnostico.cliente_nome} · ${dataCurta(diagnostico.data)}` } : null,
      simulacao: simulacao ? { id: simulacao.id, titulo: `${simulacao.titulo} · ${dataCurta(simulacao.updated_at)}` } : null,
      planejamento: planejamento ? { id: planejamento.id, titulo: `${planejamento.titulo} · ${dataCurta(planejamento.updated_at)}` } : null,
    };
    return (
      <>
        <CabecalhoPagina titulo={`Editar proposta ${p.codigo}`} descricao={p.cliente_nome} />
        <div className="p-5 sm:p-7">
          <EditorProposta
            inicial={formularioDaProposta(p)} nova={false} tabela={tabela} textos={textos} orgaos={orgaos} pessoas={pessoas} permissoes={permissoes} anexados={anexados}
            aviso={p.versao > 0 ? `Esta proposta já foi enviada (versão ${p.versao}). A cópia do que o cliente recebeu continua no histórico; depois de alterar, envie de novo.` : undefined}
            salvando={salvando} aoSalvar={(f) => void salvar(f)} aoCancelar={() => setEditando(false)}
          />
        </div>
      </>
    );
  }

  /* ------------------------------ Caminho comercial ------------------------------ */
  const ligacao = `${p.lead_id ? `lead=${p.lead_id}` : p.empresa_id ? `empresa=${p.empresa_id}` : ''}&proposta=${p.id}`;
  const diag = diagnostico ? { id: diagnostico.id, status: diagnostico.status, percentual: diagnostico.percentual, nivel: diagnostico.nivel } : vinculos.diagnosticos[0];
  const sim = simulacao ? { id: simulacao.id, melhor: (simulacao.resultado.melhor as string | null) ?? null } : vinculos.simulacoes[0];
  const plan = planejamento ? { id: planejamento.id, melhor: (planejamento.resultado.melhor as string | null) ?? null } : vinculos.planejamentos[0];
  const passos: PassoTrilha[] = [
    diag
      ? { rotulo: 'Diagnóstico', estado: diag.status === 'concluido' ? 'feito' : 'atual', detalhe: `${porcento(diag.percentual, 0)}${diag.nivel ? ` · ${diag.nivel}` : ''}`, href: `/comercial/diagnosticos/${diag.id}` }
      : { rotulo: 'Diagnóstico', estado: 'futuro', detalhe: pode ? 'Fazer agora' : 'Não feito', href: pode ? `/comercial/diagnosticos?novo=1&${ligacao}` : undefined },
    sim
      ? { rotulo: 'Simulação', estado: 'feito', detalhe: sim.melhor ?? 'Ver', href: `/comercial/simulador?simulacao=${sim.id}` }
      : { rotulo: 'Simulação', estado: 'futuro', detalhe: pode ? 'Fazer agora' : 'Não feita', href: pode ? `/comercial/simulador?${ligacao}` : undefined },
    ...(plan || p.regime === 'real' ? [plan
      ? { rotulo: 'Planejamento', estado: 'feito' as const, detalhe: plan.melhor ?? 'Ver', href: `/comercial/planejamento/${plan.id}` }
      : { rotulo: 'Planejamento', estado: 'futuro' as const, detalhe: pode ? 'Fazer agora' : 'Não feito', href: pode ? `/comercial/planejamento?novo=1&${ligacao}` : undefined }] : []),
    { rotulo: 'Envio', estado: p.versao > 0 ? 'feito' : p.status === 'rascunho' ? 'atual' : 'futuro', detalhe: p.enviada_em ? `Versão ${p.versao} · ${dataCurta(p.enviada_em)}` : 'Em montagem', ...(pode && aberta ? { aoClicar: () => setAcao('enviar') } : {}) },
    {
      rotulo: 'Resposta',
      estado: p.status === 'aceita' ? 'feito' : p.status === 'enviada' || p.status === 'em_negociacao' ? 'atual' : 'futuro',
      detalhe: p.status === 'aceita' ? `Aceita em ${dataCurta(p.respondida_em)}` : p.status === 'recusada' ? `Recusada: ${p.motivo_recusa ?? ''}` : p.status === 'cancelada' ? 'Cancelada' : p.status === 'rascunho' ? 'Depois do envio' : 'Aguardando o cliente',
    },
    { rotulo: 'Implantação', estado: implantada ? 'feito' : p.status === 'aceita' ? 'atual' : 'futuro', detalhe: implantada ? `Em ${dataCurta(p.implantacao.em)}` : p.status === 'aceita' ? 'Falta fazer' : 'Depois do aceite', ...(pode && p.status === 'aceita' ? { aoClicar: () => setImplantando(true) } : {}) },
  ];

  const zap = linkWhatsApp(p.whatsapp || p.telefone);
  const hoje = hojeIso();
  const atrasado = Boolean(p.retorno_em && !p.retorno_feito && p.retorno_em < hoje);
  const vencida = aberta && Boolean(p.validade && p.validade < hoje);
  const menu: ItemMenu[] = [
    ...(permissoes.editar ? [{ rotulo: 'Duplicar proposta', icone: Copy, href: `/comercial/propostas/nova?duplicar=${p.id}` }] : []),
    { rotulo: 'Gerar contrato', icone: FileSignature, aoClicar: contrato },
    ...(pode ? [{ rotulo: 'Anotar no histórico', icone: NotebookPen, aoClicar: () => setAcao('nota') }] : []),
    ...(pode && (p.status === 'enviada' || p.status === 'em_negociacao') ? [{ rotulo: 'Marcar retorno', icone: CalendarClock, aoClicar: () => setAcao('retorno') }] : []),
    ...(pode && aberta ? [{ rotulo: 'Cancelar proposta', icone: Ban, aoClicar: () => setAcao('cancelar'), separar: true }] : []),
    ...(permissoes.excluir && !p.excluida_em ? [{ rotulo: 'Mandar para a lixeira', icone: Trash2, aoClicar: () => setLixeira(true), perigoso: true, separar: !(pode && aberta) }] : []),
  ];

  return (
    <>
      <CabecalhoPagina
        titulo={`Proposta ${p.codigo}`}
        descricao={<span className="flex flex-wrap items-center gap-2"><b className="font-semibold text-texto">{p.cliente_nome}</b> · {rotuloMotivo(p.motivo)} · {rotuloRegime(p.regime)}{p.restrita && <Selo tom="alerta"><Lock className="mr-1 inline h-3 w-3" />Só administradores</Selo>}</span>}
        acoes={
          <>
            <Botao variante="secundario" onClick={() => imprimir()}><FileDown className="h-4 w-4" /> PDF</Botao>
            {pode && aberta && <Botao variante="secundario" onClick={() => setEditando(true)}><Pencil className="h-4 w-4" /> Editar</Botao>}
            {pode && p.status === 'rascunho' && <Botao onClick={() => setAcao('enviar')}><Send className="h-4 w-4" /> Enviar</Botao>}
            {pode && p.status === 'aceita' && !implantada && <Botao onClick={() => setImplantando(true)}><Rocket className="h-4 w-4" /> Implantar</Botao>}
            <MenuMais itens={menu} />
          </>
        }
      />
      <div className="space-y-5 p-5 sm:p-7">
        {p.excluida_em && (
          <AvisoCaixa tom="alerta" acoes={permissoes.excluir ? <Botao tamanho="sm" onClick={async () => { if (await gravar({ excluida_em: null }, 'Proposta restaurada.')) await recarregar(); }}>Restaurar</Botao> : undefined}>
            Esta proposta está na lixeira desde {dataCurta(p.excluida_em)}.
          </AvisoCaixa>
        )}
        <Cartao className="px-3 py-3 sm:px-4"><Trilha passos={passos} /></Cartao>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="order-2 min-w-0 space-y-3 xl:order-1">
            <PreviaDocumento html={documento} titulo={`Proposta ${p.codigo} como o cliente vê`} />
          </div>

          <aside className="order-1 min-w-0 space-y-4 xl:order-2">
            <Cartao className="p-4">
              <div className="flex items-center justify-between gap-2">
                <SeloProposta status={p.status} validade={p.validade} implantada={implantada} />
                {responsavel && <span className="flex items-center gap-1.5 text-xs text-texto-suave"><AvatarPessoa pessoa={responsavel} tamanho="xs" /> {responsavel.nome.split(' ').slice(0, 2).join(' ')}</span>}
              </div>
              <div className="mt-3">
                <LinhaResumo rotulo="Por mês" valor={reais(p.mensal)} forte />
                <LinhaResumo rotulo="Uma única vez" valor={reais(p.pontual)} detalhe={p.pontual_repasse > 0 ? `${reais(p.pontual_repasse)} em taxas de terceiros` : undefined} />
                <LinhaResumo rotulo="Primeiro mês" valor={reais(p.mensal + p.pontual)} />
                {p.mensal_referencia - p.mensal >= 0.01 && <p className="text-xs text-alerta">Honorário {reais(p.mensal_referencia - p.mensal)} abaixo do praticado.</p>}
                {(aberta || pode) && <div className="my-2 border-t border-borda" />}
                {aberta && <LinhaResumo rotulo="Validade" valor={p.validade ? <span className={cn(vencida && 'text-erro')}>{dataCurta(p.validade)}</span> : 'Sem data'} detalhe={p.validade ? (vencida ? `Venceu ${quando(p.validade)}` : `Vence ${quando(p.validade)}`) : undefined} />}
                {(p.status === 'enviada' || p.status === 'em_negociacao') && (
                  <LinhaResumo
                    rotulo="Retorno"
                    valor={p.retorno_em ? <span className={cn(atrasado && 'text-erro')}>{dataCurta(p.retorno_em)}{p.retorno_hora ? ` ${p.retorno_hora.slice(0, 5)}` : ''}</span> : pode ? <button type="button" onClick={() => setAcao('retorno')} className="text-sm font-medium text-marca-700 hover:underline">Marcar</button> : '—'}
                    detalhe={p.retorno_em ? (p.retorno_feito ? 'Feito' : `${atrasado ? 'Atrasado' : 'Marcado'} · ${quando(p.retorno_em)}`) : 'Sem retorno marcado'}
                  />
                )}
              </div>
              {pode && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {p.status === 'rascunho' && <Botao className="col-span-2 justify-center" onClick={() => setAcao('enviar')}><Send className="h-4 w-4" /> Enviar ao cliente</Botao>}
                  {(p.status === 'enviada' || p.status === 'em_negociacao') && (
                    <>
                      <Botao className="col-span-2 justify-center" onClick={() => setAcao('contato')}><MessageSquareText className="h-4 w-4" /> Dar retorno</Botao>
                      <Botao variante="secundario" className="justify-center" onClick={() => setAcao('aceitar')}><CircleCheck className="h-4 w-4 text-sucesso" /> Aceitou</Botao>
                      <Botao variante="secundario" className="justify-center" onClick={() => setAcao('recusar')}><CircleX className="h-4 w-4 text-erro" /> Recusou</Botao>
                      <Botao variante="fantasma" tamanho="sm" className="col-span-2 justify-center" onClick={() => setAcao('enviar')}><Send className="h-3.5 w-3.5" /> Enviar de novo</Botao>
                    </>
                  )}
                  {p.status === 'rascunho' && <Botao variante="fantasma" tamanho="sm" className="col-span-2 justify-center" onClick={() => setAcao('aceitar')}>O cliente já aceitou</Botao>}
                  {p.status === 'aceita' && <Botao className="col-span-2 justify-center" onClick={() => setImplantando(true)} variante={implantada ? 'secundario' : 'primario'}><Rocket className="h-4 w-4" /> {implantada ? 'Criar mais itens' : 'Implantar cliente'}</Botao>}
                  {(p.status === 'recusada' || p.status === 'cancelada' || (p.status === 'aceita' && !implantada)) && <Botao variante={p.status === 'aceita' ? 'fantasma' : 'secundario'} tamanho={p.status === 'aceita' ? 'sm' : 'md'} className="col-span-2 justify-center" onClick={() => setAcao('reabrir')}><RotateCcw className="h-4 w-4" /> Reabrir</Botao>}
                </div>
              )}
              {p.status === 'recusada' && p.motivo_recusa && <p className="mt-3 text-sm text-texto-suave">Motivo: <b className="text-texto">{p.motivo_recusa}</b></p>}
            </Cartao>

            <Cartao className="p-4">
              <h2 className="mb-2 text-sm font-semibold text-texto">Cliente</h2>
              <p className="text-sm text-texto">{p.contato || 'Sem contato informado'}</p>
              <p className="text-xs text-texto-suave">{[mascararDocumento(p.cliente_cnpj), [p.cidade, p.uf].filter(Boolean).join(' / '), p.segmento].filter(Boolean).join(' · ') || 'Sem mais dados'}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {zap && <a href={zap} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-borda-forte bg-white px-2.5 py-1 text-xs font-medium text-texto hover:border-marca-300"><MessageCircle className="h-3.5 w-3.5 text-sucesso" /> WhatsApp</a>}
                {(p.telefone || p.whatsapp) && <a href={`tel:${p.telefone || p.whatsapp}`} className="inline-flex items-center gap-1.5 rounded-lg border border-borda-forte bg-white px-2.5 py-1 text-xs font-medium text-texto hover:border-marca-300"><Phone className="h-3.5 w-3.5 text-info" /> {mascararTelefone(p.telefone || p.whatsapp || '')}</a>}
                {p.email && <a href={`mailto:${p.email}`} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-borda-forte bg-white px-2.5 py-1 text-xs font-medium text-texto hover:border-marca-300"><Mail className="h-3.5 w-3.5 shrink-0 text-marca-600" /> <span className="truncate">{p.email}</span></a>}
              </div>
              {((p.lead_id && permissoes.prospeccao) || (p.empresa_id && permissoes.legalizacao)) && (
                <div className="mt-3 space-y-1.5 border-t border-borda pt-3 text-sm">
                  {p.lead_id && permissoes.prospeccao && <Link href={`/prospeccao?lead=${p.lead_id}`} className="flex items-center gap-2 text-marca-700 hover:underline"><Target className="h-4 w-4" /> Lead na Prospecção <ArrowUpRight className="h-3 w-3" /></Link>}
                  {p.empresa_id && permissoes.legalizacao && <Link href={`/legalizacao?empresa=${p.empresa_id}`} className="flex items-center gap-2 text-marca-700 hover:underline"><Building2 className="h-4 w-4" /> Empresa na Planilha Legalização <ArrowUpRight className="h-3 w-3" /></Link>}
                </div>
              )}
              {vinculos.propostas.filter((x) => x.id !== p.id).length > 0 && (
                <div className="mt-3 border-t border-borda pt-3">
                  <p className="mb-1 text-xs font-medium text-texto-suave">Outras propostas deste cliente</p>
                  {vinculos.propostas.filter((x) => x.id !== p.id).slice(0, 5).map((x) => (
                    <Link key={x.id} href={`/comercial/propostas/${x.id}`} className="flex items-center justify-between gap-2 rounded px-1 py-1 text-sm hover:bg-superficie">
                      <span className="font-medium text-texto">{x.codigo}</span><SeloProposta status={x.status} validade={x.validade} implantada={x.implantada} className="text-[10px]" />
                    </Link>
                  ))}
                </div>
              )}
            </Cartao>

            {implantada && (
              <Cartao className="p-4">
                <h2 className="text-sm font-semibold text-texto">O que já foi criado</h2>
                <ResultadoImplantacao implantacao={p.implantacao} permissoes={permissoes} />
              </Cartao>
            )}

            {p.nota_interna && (
              <Cartao className="p-4">
                <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-texto"><Lock className="h-3.5 w-3.5 text-texto-fraco" /> Nota interna</h2>
                <p className="whitespace-pre-line text-sm text-texto-suave">{p.nota_interna}</p>
              </Cartao>
            )}

            <Cartao className="p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-texto">Arquivos</h2>
                {pode && p.anexos.length < 40 && <BotaoAnexar pasta="comercial" donoId={p.id} rotulo="Anexar" variante="sutil" aoEnviar={(novos) => mudarAnexos([...p.anexos, ...novos].slice(0, 40), 'Arquivo anexado.')} />}
              </div>
              {p.anexos.length ? <ListaAnexos anexos={p.anexos} compacto aoRemover={pode ? (a) => void mudarAnexos(p.anexos.filter((x) => x.caminho !== a.caminho), 'Arquivo removido da proposta.') : undefined} />
                : <p className="text-sm text-texto-fraco">Contrato assinado, documentos do cliente, propostas de concorrentes…</p>}
            </Cartao>

            <Cartao className="p-4">
              <h2 className="mb-3 text-sm font-semibold text-texto">Histórico</h2>
              <HistoricoProposta eventos={eventos} aoVerVersao={setVersao} />
            </Cartao>
          </aside>
        </div>
      </div>

      {acao && (
        <DialogoAcao acao={acao} proposta={p} textos={textos} permissoes={permissoes} responsavel={responsavel?.nome ?? ''} aoFechar={() => setAcao(null)} aoConcluir={(a, e) => void concluir(a, e)} aoImprimir={() => imprimir()} />
      )}
      {implantando && <ImplantarProposta proposta={p} pessoas={pessoas} permissoes={permissoes} aoFechar={() => setImplantando(false)} aoConcluir={() => { setImplantando(false); void recarregar(); }} />}
      {versao && (() => {
        const html = htmlProposta(documentoDaVersao(p, versao, extras));
        const n = Number(versao.dados.versao) || undefined;
        return (
          <Modal aberto aoFechar={() => setVersao(null)} largura="xl" titulo={`O que foi enviado — versão ${n ?? ''}`} descricao={versao.descricao}
            rodape={<><Botao variante="secundario" onClick={() => setVersao(null)}>Fechar</Botao><Botao onClick={() => imprimir(html, n)}><FileDown className="h-4 w-4" /> PDF desta versão</Botao></>}>
            <PreviaDocumento html={html} titulo={`Versão ${n ?? ''} da proposta`} />
          </Modal>
        );
      })()}
      <ModalConfirmacao
        aberto={lixeira} aoFechar={() => setLixeira(false)} titulo="Mandar para a lixeira" mensagem={`A proposta ${p.codigo} sai das listas e da agenda. Quem pode excluir consegue restaurá-la pela lixeira.`} rotuloConfirmar="Mandar para a lixeira" perigoso
        aoConfirmar={async () => { setLixeira(false); if (await gravar({ excluida_em: new Date().toISOString() }, 'Proposta na lixeira.')) router.push('/comercial/propostas'); }}
      />
      <Modal
        aberto={semContrato} aoFechar={() => setSemContrato(false)} titulo="Falta o modelo de contrato"
        rodape={<><Botao variante="secundario" onClick={() => setSemContrato(false)}>Fechar</Botao>{permissoes.tabelas && <LinkBotao href="/comercial/tabelas?aba=textos&texto=contrato_modelo">Colar o modelo</LinkBotao>}</>}
      >
        <p className="text-sm text-texto-suave">
          O portal preenche o contrato com os dados da proposta, mas o texto precisa ser o do escritório: ele tem efeito jurídico e não vem pronto.
          {permissoes.tabelas ? ' Cole o modelo uma vez em Tabelas → Textos → “Contrato de prestação de serviços”.' : ' Peça a quem cuida das Tabelas do Comercial para colar o modelo em Textos → “Contrato de prestação de serviços”.'}
        </p>
      </Modal>
    </>
  );
}
