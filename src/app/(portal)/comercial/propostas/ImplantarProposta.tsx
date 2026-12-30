'use client';

import { useEffect, useState } from 'react';

import Link from 'next/link';
import { ArrowUpRight, Building2, Calculator, CheckCircle2, ClipboardList, Handshake, ListTodo, Lock, Plus, Rocket, Trash2, WalletCards } from 'lucide-react';

import { AvisoCaixa, CampoInteiro, CampoMoeda, Segmentos } from '@/components/comercial/Pecas';
import { SeletorPessoas } from '@/components/equipe/Pessoas';
import { BuscaEmpresa } from '@/components/processos/BuscaEmpresa';
import { Botao, Campo, Combo, Modal, cn, useAvisos } from '@/components/ui';
import { CampoOpcoes } from '@/components/ui/CampoOpcoes';
import { hojeIso, limparDocumento, mascararDocumento, mensagemErro, novoId, reais } from '@/lib/comercial/comum';
import type { PessoaComercial } from '@/lib/comercial/dados';
import {
  TIPOS_EMPRESA, empresaDaProposta, fichaDaIntegracao, pedeIntegracao, processosSugeridos, tarefasSugeridas, type EmpresaNova, type ProcessoSugerido, type TarefaSugerida,
} from '@/lib/comercial/implantacao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { Implantacao, PermissoesComercial, Proposta } from '@/types/comercial';

function Bloco({ icone: Icone, titulo, descricao, ligado, aoLigar, bloqueado, children }: {
  icone: typeof Building2; titulo: string; descricao: string; ligado: boolean; aoLigar?: (v: boolean) => void; bloqueado?: string; children?: React.ReactNode;
}) {
  return (
    <section className={cn('rounded-xl border', ligado && !bloqueado ? 'border-marca-200 bg-white' : 'border-borda bg-superficie')}>
      <label className={cn('flex items-start gap-3 px-4 py-3', !bloqueado && aoLigar && 'cursor-pointer')}>
        {bloqueado ? <Lock className="mt-0.5 h-4 w-4 shrink-0 text-texto-fraco" /> : aoLigar ? (
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-marca-700" checked={ligado} onChange={(e) => aoLigar(e.target.checked)} />
        ) : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sucesso" />}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-semibold text-texto"><Icone className="h-4 w-4 text-marca-600" /> {titulo}</span>
          <span className="block text-xs text-texto-suave">{bloqueado ?? descricao}</span>
        </span>
      </label>
      {ligado && !bloqueado && children && <div className="border-t border-borda px-4 py-4">{children}</div>}
    </section>
  );
}

/** Links do que a implantação já criou. */
export function ResultadoImplantacao({ implantacao: i, permissoes }: { implantacao: Implantacao; permissoes: PermissoesComercial }) {
  const itens: { rotulo: string; texto: string; href: string | null }[] = [
    ...(i.empresa_id ? [{ rotulo: i.empresa_nova ? 'Empresa cadastrada' : 'Empresa vinculada', texto: i.empresa_nome ?? 'Abrir', href: permissoes.legalizacao ? `/legalizacao?empresa=${i.empresa_id}` : null }] : []),
    ...(i.contabil && i.empresa_id ? [{ rotulo: 'Planilha Contábil', texto: 'Empresa na matriz do Contábil', href: permissoes.contabil ? `/contabil/empresas/legalizacao/${i.empresa_id}` : null }] : []),
    ...(i.processos ?? []).map((p) => ({ rotulo: 'Processo', texto: p.titulo || 'Processo', href: permissoes.processos ? `/controle-legalizacao?processo=${p.id}` : null })),
    ...(i.integracao_id ? [{ rotulo: 'Integração', texto: 'Roteiro da reunião de integração', href: permissoes.integracao ? `/integracao-clientes/${i.integracao_id}` : null }] : []),
    ...(i.tarefas ?? []).map((t) => ({ rotulo: 'Tarefa', texto: t.titulo, href: permissoes.tarefas ? `/tarefas?tarefa=${t.id}` : null })),
    ...(i.honorario ? [{ rotulo: 'Planilha ADM', texto: `Honorário gravado a partir de ${i.honorario_competencia ?? '—'}`, href: permissoes.admin && i.empresa_id ? `/legalizacao?empresa=${i.empresa_id}` : null }] : []),
  ];
  return (
    <ul className="divide-y divide-borda">
      {itens.map((x, k) => (
        <li key={k} className="flex items-center gap-2 py-2 text-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-sucesso" />
          <span className="min-w-0 flex-1"><span className="block text-[11px] text-texto-fraco">{x.rotulo}</span><span className="block truncate text-texto">{x.texto}</span></span>
          {x.href && <Link href={x.href} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-marca-700 hover:underline">Abrir <ArrowUpRight className="h-3 w-3" /></Link>}
        </li>
      ))}
    </ul>
  );
}

/**
 * A proposta aceita vira trabalho: empresa na Planilha Legalização e na matriz
 * do Contábil, processos no Controle Legalização, reunião na Integração de
 * clientes, tarefas para a equipe e (administrador) o honorário na Planilha
 * ADM — de uma vez só.
 */
export function ImplantarProposta({ proposta: p, pessoas, permissoes, aoFechar, aoConcluir }: {
  proposta: Proposta; pessoas: PessoaComercial[]; permissoes: PermissoesComercial; aoFechar: () => void; aoConcluir: () => void;
}) {
  const { avisar } = useAvisos();
  const feita = p.implantacao;
  const jaTemEmpresa = feita.empresa_id ?? p.empresa_id;
  const [vinculada, setVinculada] = useState<{ id: string; nome: string; cnpj: string | null } | null>(null);
  const [modo, setModo] = useState<'nova' | 'existente' | 'depois'>(permissoes.criarEmpresas ? 'nova' : permissoes.legalizacao ? 'existente' : 'depois');
  const [empresa, setEmpresa] = useState<EmpresaNova>(() => empresaDaProposta(p));
  const [existente, setExistente] = useState<{ id: string; nome: string; cnpj: string | null } | null>(null);
  // Só quem pode incluir empresas no Contábil vê a opção (null = ainda conferindo).
  const [contabil, setContabil] = useState<{ responsaveis: string[] } | null>(null);
  const [incluirContabil, setIncluirContabil] = useState(pedeIntegracao(p.motivo));
  const [matriz, setMatriz] = useState<{ codigo: string; responsavel: string | null; inicio: string }>({ codigo: '', responsavel: null, inicio: hojeIso().slice(0, 7) });
  const [processos, setProcessos] = useState<ProcessoSugerido[]>(() => processosSugeridos(p));
  const [abrirProcessos, setAbrirProcessos] = useState(true);
  const [integrar, setIntegrar] = useState(pedeIntegracao(p.motivo) && !feita.integracao_id);
  const [reuniao, setReuniao] = useState({ data: '', modalidade: 'Presencial', contadorAnterior: '' });
  const [tarefas, setTarefas] = useState<TarefaSugerida[]>(() => tarefasSugeridas(p));
  const [criarTarefas, setCriarTarefas] = useState(true);
  const [gravarHonorario, setGravarHonorario] = useState(false);
  const [honorario, setHonorario] = useState<{ valor: number | null; competencia: string; dia: number | null }>({ valor: p.mensal, competencia: hojeIso().slice(0, 7), dia: null });
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!jaTemEmpresa) return;
    void criarClienteNavegador().from('legalizacao_empresas').select('id, razao_social, cnpj').eq('id', jaTemEmpresa).maybeSingle().then(({ data }) => {
      const e = data as { id: string; razao_social: string; cnpj: string | null } | null;
      setVinculada({ id: jaTemEmpresa, nome: e?.razao_social ?? feita.empresa_nome ?? p.cliente_nome, cnpj: e?.cnpj ?? null });
    });
  }, [jaTemEmpresa, feita.empresa_nome, p.cliente_nome]);

  useEffect(() => {
    if (!permissoes.contabil || feita.contabil) return;
    const supabase = criarClienteNavegador();
    void Promise.all([supabase.rpc('contabil_acesso_efetivo'), supabase.rpc('contabil_responsaveis')]).then(([a, r]) => {
      const acesso = a.data as { admin?: boolean; pode_criar?: boolean } | null;
      if (acesso?.admin || acesso?.pode_criar) setContabil({ responsaveis: (r.data as string[] | null) ?? [] });
    });
  }, [permissoes.contabil, feita.contabil]);

  const mudarEmpresa = (patch: Partial<EmpresaNova>) => setEmpresa((e) => ({ ...e, ...patch }));
  const mudarProcesso = (id: string, patch: Partial<ProcessoSugerido>) => setProcessos((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const mudarTarefa = (id: string, patch: Partial<TarefaSugerida>) => setTarefas((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const temEmpresa = Boolean(jaTemEmpresa || (modo === 'nova' && empresa.razao_social.trim()) || (modo === 'existente' && existente));
  const processosMarcados = permissoes.criarProcessos && abrirProcessos ? processos.filter((x) => x.incluir) : [];
  const tarefasMarcadas = permissoes.tarefas && criarTarefas ? tarefas.filter((x) => x.incluir && x.titulo.trim()) : [];
  const integra = permissoes.integracao && integrar && !feita.integracao_id;
  const novaEmpresa = !jaTemEmpresa && modo === 'nova';
  const vinculo = !jaTemEmpresa && modo === 'existente' && existente;
  const naMatriz = Boolean(contabil && incluirContabil && temEmpresa);
  const quantos = (novaEmpresa || vinculo ? 1 : 0) + (naMatriz ? 1 : 0) + processosMarcados.length + (integra ? 1 : 0) + tarefasMarcadas.length + (gravarHonorario ? 1 : 0);

  async function implantar() {
    if (novaEmpresa && !empresa.razao_social.trim()) { avisar('alerta', 'Informe a razão social da empresa.'); return; }
    if (!jaTemEmpresa && modo === 'existente' && !existente) { avisar('alerta', 'Escolha a empresa da carteira ou marque “Deixar para depois”.'); return; }
    if (processosMarcados.some((x) => !x.tipo_servico)) { avisar('alerta', 'Escolha o tipo de serviço de cada processo.'); return; }
    if (gravarHonorario && !temEmpresa) { avisar('alerta', 'Cadastre ou vincule a empresa para gravar o honorário.'); return; }
    if (gravarHonorario && (honorario.valor === null || honorario.valor < 0)) { avisar('alerta', 'Informe o valor do honorário.'); return; }
    if (gravarHonorario && honorario.dia !== null && (honorario.dia < 1 || honorario.dia > 31)) { avisar('alerta', 'O dia de vencimento vai de 1 a 31.'); return; }
    if (quantos === 0) { avisar('alerta', 'Marque ao menos uma coisa para criar.'); return; }

    const nome = vinculada?.nome ?? (vinculo ? existente.nome : novaEmpresa ? empresa.razao_social.trim() : p.cliente_nome);
    const cnpj = vinculada?.cnpj ?? (vinculo ? existente.cnpj : novaEmpresa ? empresa.cnpj : p.cliente_cnpj);
    const plano = {
      ...(vinculo ? { empresa_id: existente.id } : {}),
      ...(novaEmpresa ? { empresa: { ...empresa, razao_social: empresa.razao_social.trim(), cnpj: limparDocumento(empresa.cnpj) } } : {}),
      ...(naMatriz ? { contabil: { codigo: matriz.codigo.trim() || (novaEmpresa ? empresa.codigo.trim() : ''), responsavel: matriz.responsavel, inicio: matriz.inicio, categoria: p.regime === 'mei' ? 'mei' : 'ativa', atividade: novaEmpresa ? empresa.tipo : '' } } : {}),
      ...(processosMarcados.length ? { processos: processosMarcados.map((x) => ({ tipo_servico: x.tipo_servico, orgao: x.orgao, prazo: x.prazo, responsavel_id: x.responsavel_id, observacoes: x.origem })) } : {}),
      ...(integra ? { integracao: fichaDaIntegracao(p, { nome, cnpj, dataReuniao: reuniao.data, modalidade: reuniao.modalidade, contadorAnterior: reuniao.contadorAnterior.trim() }) } : {}),
      ...(tarefasMarcadas.length ? { tarefas: tarefasMarcadas.map((x) => ({ titulo: x.titulo.trim(), categoria: x.categoria, vencimento: x.vencimento, responsaveis: x.responsavel_id ? [x.responsavel_id] : [] })) } : {}),
      ...(gravarHonorario ? { honorario: { valor: honorario.valor, competencia: `${honorario.competencia}-01`, dia_vencimento: honorario.dia } } : {}),
    };
    setOcupado(true);
    const { error } = await criarClienteNavegador().rpc('comercial_implantar', { p_id: p.id, p_plano: plano });
    setOcupado(false);
    if (error) { avisar('erro', mensagemErro(error)); return; }
    avisar('sucesso', `Pronto: ${quantos} ${quantos === 1 ? 'item criado' : 'itens criados'} nos outros módulos.`);
    aoConcluir();
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="xl"
      titulo="Implantar cliente"
      descricao={`${p.codigo} · ${p.cliente_nome}. Confira o que vai ser criado nos outros módulos do portal.`}
      rodape={
        <>
          <span className="mr-auto self-center text-xs text-texto-suave">{quantos} {quantos === 1 ? 'item' : 'itens'} para criar</span>
          <Botao variante="secundario" onClick={aoFechar}>Agora não</Botao>
          <Botao onClick={() => void implantar()} carregando={ocupado} disabled={quantos === 0}><Rocket className="h-4 w-4" /> Implantar</Botao>
        </>
      }
    >
      <div className="space-y-3">
        {(feita.processos?.length || feita.tarefas?.length || feita.integracao_id || feita.empresa_id) ? (
          <details className="rounded-xl border border-green-200 bg-sucesso-suave/40 px-4 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-texto">Já criado nesta proposta</summary>
            <ResultadoImplantacao implantacao={feita} permissoes={permissoes} />
          </details>
        ) : null}

        {/* Empresa */}
        {jaTemEmpresa ? (
          <Bloco icone={Building2} titulo="Empresa" descricao={`${vinculada?.nome ?? 'Carregando…'} — já está na Planilha Legalização.`} ligado />
        ) : (
          <Bloco icone={Building2} titulo="Empresa na Planilha Legalização" descricao={contabil ? 'Entra na carteira e na agenda.' : 'Entra na carteira e na agenda. O Contábil recebe o aviso para incluir na matriz.'} ligado bloqueado={!permissoes.legalizacao ? 'Sem acesso à Planilha Legalização. Quem tem acesso pode cadastrar a empresa depois.' : undefined}>
            <Segmentos
              className="mb-4"
              opcoes={[...(permissoes.criarEmpresas ? [{ valor: 'nova' as const, rotulo: 'Cadastrar agora' }] : []), { valor: 'existente' as const, rotulo: 'Já está na carteira' }, { valor: 'depois' as const, rotulo: 'Deixar para depois' }]}
              valor={modo}
              aoMudar={setModo}
            />
            {modo === 'nova' && (
              <div className="grid gap-3 sm:grid-cols-6">
                <div className="sm:col-span-4"><Campo rotulo="Razão social *" value={empresa.razao_social} maxLength={200} onChange={(e) => mudarEmpresa({ razao_social: e.target.value })} dica={p.motivo === 'abertura' ? 'Pode usar o nome provisório e trocar depois do registro.' : undefined} /></div>
                <div className="sm:col-span-2"><Campo rotulo="CNPJ" value={mascararDocumento(empresa.cnpj)} placeholder={p.motivo === 'abertura' ? 'Depois do registro' : ''} onChange={(e) => mudarEmpresa({ cnpj: limparDocumento(e.target.value) })} /></div>
                <div className="sm:col-span-2"><Campo rotulo="Código" value={empresa.codigo} maxLength={20} onChange={(e) => mudarEmpresa({ codigo: e.target.value })} /></div>
                <div className="sm:col-span-2"><Campo rotulo="Cidade" value={empresa.cidade} maxLength={120} onChange={(e) => mudarEmpresa({ cidade: e.target.value })} /></div>
                <div className="sm:col-span-2"><Campo rotulo="Cliente desde" type="date" value={empresa.data_inicio} onChange={(e) => mudarEmpresa({ data_inicio: e.target.value })} /></div>
                <div className="sm:col-span-3"><Campo rotulo="Sócio / responsável" value={empresa.socio} maxLength={200} onChange={(e) => mudarEmpresa({ socio: e.target.value })} /></div>
                <div className="sm:col-span-3"><Campo rotulo="Seguimento" value={empresa.seguimento} maxLength={120} onChange={(e) => mudarEmpresa({ seguimento: e.target.value })} /></div>
                <div className="sm:col-span-2"><CampoOpcoes grupo="empresa_tributacao" rotulo="Tributação" valor={empresa.tributacao || null} aoMudar={(v) => mudarEmpresa({ tributacao: v ?? '' })} podeGerenciar={false} /></div>
                <div className="sm:col-span-2"><Combo rotulo="Tipo" valor={empresa.tipo || null} opcoes={TIPOS_EMPRESA} aoMudar={(v) => mudarEmpresa({ tipo: v ?? '' })} permiteLivre /></div>
                <div className="sm:col-span-2"><SeletorPessoas rotulo="Responsável" pessoas={pessoas} selecionadas={empresa.responsavel_id ? [empresa.responsavel_id] : []} multiplo={false} vazio="A definir" aoMudar={(ids) => mudarEmpresa({ responsavel_id: ids[0] ?? null })} /></div>
              </div>
            )}
            {modo === 'existente' && (
              <BuscaEmpresa rotulo="Empresa da carteira *" valor={existente?.nome ?? ''} autoFocus aoEscolher={(e) => setExistente({ id: e.id, nome: e.razao_social, cnpj: e.cnpj })} aoDigitarLivre={() => setExistente(null)} />
            )}
            {modo === 'depois' && <p className="text-sm text-texto-suave">Os processos e as tarefas ficam só com o nome do cliente. Você pode voltar aqui e vincular a empresa quando ela existir.</p>}
          </Bloco>
        )}

        {/* Contábil */}
        {contabil && (
          <Bloco icone={Calculator} titulo="Planilha Contábil" descricao="Inclui a empresa na matriz, com o cadastro já preenchido. Se já estiver lá, nada muda." ligado={incluirContabil && temEmpresa} aoLigar={temEmpresa ? setIncluirContabil : undefined} bloqueado={temEmpresa ? undefined : 'Cadastre ou vincule a empresa acima para incluir na matriz.'}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Combo rotulo="Responsável no Contábil" valor={matriz.responsavel} opcoes={contabil.responsaveis} aoMudar={(v) => setMatriz((m) => ({ ...m, responsavel: v }))} placeholder="Quem cuida da empresa" />
              <Campo rotulo="Código no Contábil" value={matriz.codigo} maxLength={20} placeholder={modo === 'nova' && empresa.codigo ? empresa.codigo : 'Ex.: 712'} onChange={(e) => setMatriz((m) => ({ ...m, codigo: e.target.value }))} />
              <Campo rotulo="Início no escritório" type="month" value={matriz.inicio} onChange={(e) => setMatriz((m) => ({ ...m, inicio: e.target.value }))} />
            </div>
          </Bloco>
        )}

        {/* Processos */}
        <Bloco icone={ClipboardList} titulo="Processos no Controle Legalização" descricao="Um para cada registro ou licença incluído na proposta." ligado={abrirProcessos && processos.length > 0} aoLigar={processos.length ? setAbrirProcessos : (v) => { setAbrirProcessos(v); if (v) setProcessos([{ id: novoId(), incluir: true, tipo_servico: null, orgao: null, prazo: '', responsavel_id: null, origem: '' }]); }} bloqueado={permissoes.criarProcessos ? undefined : 'Sem permissão para abrir processos no Controle Legalização.'}>
          <ul className="space-y-2">
            {processos.map((x) => (
              <li key={x.id} className={cn('flex gap-3', !x.incluir && 'opacity-55')}>
                <input type="checkbox" className="mt-2.5 h-4 w-4 shrink-0 accent-marca-700" checked={x.incluir} onChange={(e) => mudarProcesso(x.id, { incluir: e.target.checked })} aria-label={`Abrir processo ${x.tipo_servico ?? ''}`} />
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.1fr)_150px_minmax(0,1.3fr)]">
                  <CampoOpcoes grupo="processo_tipo_servico" valor={x.tipo_servico} aoMudar={(v) => mudarProcesso(x.id, { tipo_servico: v })} podeGerenciar={permissoes.opcoes} placeholder="Tipo de serviço" />
                  <CampoOpcoes grupo="processo_orgao" valor={x.orgao} aoMudar={(v) => mudarProcesso(x.id, { orgao: v })} podeGerenciar={permissoes.opcoes} placeholder="Órgão" />
                  <Campo type="date" aria-label="Prazo" value={x.prazo} onChange={(e) => mudarProcesso(x.id, { prazo: e.target.value })} />
                  <SeletorPessoas pessoas={pessoas} selecionadas={x.responsavel_id ? [x.responsavel_id] : []} multiplo={false} vazio="Responsável" aoMudar={(ids) => mudarProcesso(x.id, { responsavel_id: ids[0] ?? null })} />
                </div>
              </li>
            ))}
          </ul>
          <Botao type="button" variante="fantasma" tamanho="sm" className="mt-2" onClick={() => setProcessos((l) => [...l, { id: novoId(), incluir: true, tipo_servico: null, orgao: null, prazo: '', responsavel_id: null, origem: '' }])}><Plus className="h-3.5 w-3.5" /> Outro processo</Botao>
        </Bloco>

        {/* Integração */}
        {feita.integracao_id ? (
          <Bloco icone={Handshake} titulo="Integração de clientes" descricao="Já iniciada nesta proposta." ligado />
        ) : (
          <Bloco icone={Handshake} titulo="Integração de clientes" descricao="Abre o roteiro da reunião de integração, com a ficha já preenchida." ligado={integrar} aoLigar={setIntegrar} bloqueado={permissoes.integracao ? undefined : 'Sem acesso à Integração de clientes.'}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo rotulo="Data da reunião" type="date" value={reuniao.data} onChange={(e) => setReuniao((r) => ({ ...r, data: e.target.value }))} />
              <div className="sm:col-span-2"><Segmentos rotulo="Modalidade" opcoes={['Presencial', 'On-line', 'Telefone'].map((v) => ({ valor: v, rotulo: v }))} valor={reuniao.modalidade} aoMudar={(v) => setReuniao((r) => ({ ...r, modalidade: v }))} /></div>
              {p.motivo === 'transferencia' && <div className="sm:col-span-3"><Campo rotulo="Contador anterior" value={reuniao.contadorAnterior} maxLength={200} onChange={(e) => setReuniao((r) => ({ ...r, contadorAnterior: e.target.value }))} /></div>}
            </div>
          </Bloco>
        )}

        {/* Tarefas */}
        <Bloco icone={ListTodo} titulo="Tarefas para a equipe" descricao="Sugestões do portal: ajuste o texto, o prazo e quem faz." ligado={criarTarefas} aoLigar={setCriarTarefas} bloqueado={permissoes.tarefas ? undefined : 'Sem acesso a Tarefas.'}>
          <ul className="space-y-2.5">
            {tarefas.map((x) => (
              <li key={x.id} className={cn('flex gap-3', !x.incluir && 'opacity-55')}>
                <input type="checkbox" className="mt-2.5 h-4 w-4 shrink-0 accent-marca-700" checked={x.incluir} onChange={(e) => mudarTarefa(x.id, { incluir: e.target.checked })} aria-label={`Criar tarefa ${x.titulo}`} />
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_150px_minmax(0,240px)]">
                  <Campo aria-label="Título da tarefa" value={x.titulo} maxLength={160} placeholder="O que precisa ser feito" onChange={(e) => mudarTarefa(x.id, { titulo: e.target.value })} />
                  <Campo type="date" aria-label="Vencimento" value={x.vencimento} onChange={(e) => mudarTarefa(x.id, { vencimento: e.target.value })} />
                  <SeletorPessoas pessoas={pessoas} selecionadas={x.responsavel_id ? [x.responsavel_id] : []} multiplo={false} vazio="Quem faz" aoMudar={(ids) => mudarTarefa(x.id, { responsavel_id: ids[0] ?? null })} />
                </div>
                <button type="button" onClick={() => setTarefas((l) => l.filter((y) => y.id !== x.id))} className="mt-2 shrink-0 self-start rounded p-1 text-texto-fraco hover:text-erro" aria-label="Remover tarefa"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
          <Botao type="button" variante="fantasma" tamanho="sm" className="mt-2" onClick={() => setTarefas((l) => [...l, { id: novoId(), incluir: true, titulo: '', categoria: 'Comercial', vencimento: '', responsavel_id: p.responsavel_id }])}><Plus className="h-3.5 w-3.5" /> Outra tarefa</Botao>
        </Bloco>

        {/* Honorário */}
        {permissoes.admin && p.mensal > 0 && (
          <Bloco icone={WalletCards} titulo="Honorário na Planilha ADM" descricao={`Grava ${reais(p.mensal)} por mês no histórico de honorários. Só administradores veem.`} ligado={gravarHonorario} aoLigar={setGravarHonorario}>
            {!temEmpresa && <AvisoCaixa tom="alerta" className="mb-3">Cadastre ou vincule a empresa acima para gravar o honorário.</AvisoCaixa>}
            <div className="grid gap-3 sm:grid-cols-3">
              <CampoMoeda rotulo="Valor mensal" valor={honorario.valor} aoMudar={(v) => setHonorario((h) => ({ ...h, valor: v }))} />
              <Campo rotulo="A partir de" type="month" value={honorario.competencia} onChange={(e) => setHonorario((h) => ({ ...h, competencia: e.target.value || hojeIso().slice(0, 7) }))} />
              <CampoInteiro rotulo="Dia de vencimento" valor={honorario.dia} placeholder="Ex.: 10" aoMudar={(v) => setHonorario((h) => ({ ...h, dia: v }))} />
            </div>
          </Bloco>
        )}
      </div>
    </Modal>
  );
}
