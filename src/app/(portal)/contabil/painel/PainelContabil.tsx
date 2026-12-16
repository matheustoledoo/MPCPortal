'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CircleCheckBig,
  Gauge,
  GitCompareArrows,
  Link2,
  RefreshCw,
  Scale,
  Sparkles,
  TrendingUp,
  UserCheck,
  UserX,
} from 'lucide-react';

import { Anel, BarraSegmentada, BarrasEmpilhadas, BarrasSimples } from '@/components/contabil/Graficos';
import { FiltroResponsavel } from '@/components/contabil/FiltroResponsavel';
import { useContabil } from '@/components/contabil/MesContabil';
import { usePlanilhasContabil } from '@/components/contabil/useContabil';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { Botao, CabecalhoCartao, Carregando, Cartao, EstadoErro, cn } from '@/components/ui';
import { CATEGORIAS, brl, normalizar, type LinhaContabil, type PessoaContabil } from '@/lib/contabil';
import {
  CLASSES_FECHAMENTO,
  MESES_CURTOS,
  MESES_EXTENSO,
  alertasDeLimite,
  atrasosDeFechamento,
  cargaPorResponsavel,
  competencias,
  contarPor,
  divergenciasLegalizacao,
  faturamentoPorMes,
  hojeIso,
  naCarteira,
  obrigacoesReinf,
  prazosDeEncerramento,
  resumirConciliacoes,
  resumirMes,
  type LimitesFaturamento,
} from '@/lib/contabil-painel';
import { anoDe, chaveFech, rotuloMes } from '@/lib/contabil-mes';
import { criarClienteNavegador } from '@/lib/supabase/client';

const SEGMENTOS = CLASSES_FECHAMENTO.filter((c) => c.valor !== 'fora');
const brlCurto = (v: number) =>
  v >= 1_000_000 ? `R$ ${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : v >= 1000 ? `R$ ${Math.round(v / 1000).toLocaleString('pt-BR')} mil` : brl(v);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const dataBr = (iso: string) => iso.split('-').reverse().join('/');

export function PainelContabil({ nome, limites, pendenciasLegalizacao }: { nome: string; limites: LimitesFaturamento; pendenciasLegalizacao: number }) {
  const { mes, emTrabalho } = useContabil();
  const { dados, carregando, erro, recarregar } = usePlanilhasContabil(['fechamento', 'faturamento', 'lucros_reinf', 'baixadas'], { competencia: mes, serie: true });
  const [responsavel, setResponsavel] = useState<string | null>(null);
  const [pessoas, setPessoas] = useState<PessoaContabil[] | null>(null);
  useEffect(() => {
    void criarClienteNavegador()
      .rpc('contabil_pessoas')
      .then(({ data, error }) => setPessoas(error ? [] : ((data as PessoaContabil[] | null) ?? [])));
  }, [dados]);

  const matriz = dados.fechamento;
  const todas = useMemo(() => matriz?.linhas ?? [], [matriz]);
  const linhas = useMemo(
    () => todas.filter((l) => !responsavel || String(l.responsavel ?? '').trim().toUpperCase() === responsavel),
    [todas, responsavel],
  );
  const idsVisiveis = useMemo(() => new Set(linhas.map((l) => l.empresa_id)), [linhas]);
  const porEmpresa = useCallback(
    (outras: LinhaContabil[] | undefined) => (outras ?? []).filter((l) => !responsavel || idsVisiveis.has(l.empresa_id)),
    [responsavel, idsVisiveis],
  );

  const comps = useMemo(() => competencias(matriz?.colunas ?? []), [matriz]);
  const resumos = useMemo(() => comps.map((c) => resumirMes(linhas, c)), [comps, linhas]);
  // O mês do painel é o escolhido no topo (o mesmo da planilha e do fechamento).
  const atual = useMemo(() => comps.find((c) => c.chave === chaveFech(mes)) ?? null, [comps, mes]);
  const resumoAtual = resumos.find((r) => r.competencia.chave === atual?.chave) ?? null;
  const atrasos = useMemo(() => atrasosDeFechamento(linhas, comps, atual), [linhas, comps, atual]);
  const carga = useMemo(() => cargaPorResponsavel(todas, atual), [todas, atual]);
  const conciliacoes = useMemo(() => resumirConciliacoes(linhas, matriz?.colunas ?? []), [linhas, matriz]);
  const carteira = linhas.filter(naCarteira);

  const fatLinhas = useMemo(() => porEmpresa(dados.faturamento?.linhas), [porEmpresa, dados.faturamento]);
  const faturamento = useMemo(() => faturamentoPorMes(fatLinhas, dados.faturamento?.colunas ?? []), [fatLinhas, dados.faturamento]);
  const anoFat = anoDe(mes);
  const totalFat = faturamento.reduce((s, m) => s + m.total, 0);
  const mesesComFat = faturamento.filter((m) => m.total > 0);
  const limitesAlerta = useMemo(() => alertasDeLimite(fatLinhas, anoFat, limites), [fatLinhas, anoFat, limites]);

  const hoje = hojeIso();
  const prazos = useMemo(() => prazosDeEncerramento(porEmpresa(dados.baixadas?.linhas), hoje), [porEmpresa, dados.baixadas, hoje]);
  const prazosAbertos = prazos.filter((p) => p.situacao === 'vencido' || p.situacao === 'proximo');
  const reinf = useMemo(() => obrigacoesReinf(porEmpresa(dados.lucros_reinf?.linhas), dados.lucros_reinf?.colunas ?? []), [porEmpresa, dados.lucros_reinf]);
  const proximaReinf = reinf.filter((r) => r.prazo && r.prazo >= hoje).sort((a, b) => a.prazo!.localeCompare(b.prazo!))[0] ?? null;
  const divergencias = useMemo(() => divergenciasLegalizacao(linhas), [linhas]);
  const semResponsavel = carteira.filter((l) => !String(l.responsavel ?? '').trim() || String(l.responsavel).trim().toUpperCase() === 'N/A');
  const tributacao = contarPor(carteira, (l) => String(l.dados.tributacao ?? ''));
  const prioridades = contarPor(carteira, (l) => String(l.dados.prioridade ?? '')).filter((p) => /^P\d$/.test(p.rotulo)).sort((a, b) => a.rotulo.localeCompare(b.rotulo));

  const primeiroNome = nome.split(' ')[0] ?? '';
  const linkFechamento = (chave?: string) =>
    `/contabil/fechamento?${new URLSearchParams({ mes: chave ? chave.replace(/^fech_(\d{4})_(\d{2})$/, '$1-$2') : mes, ...(responsavel ? { resp: responsavel } : {}) })}`;
  const comMes = (href: string) => `${href}${href.includes('?') ? '&' : '?'}mes=${mes}`;
  const conferencia = useMemo(() => conferir(todas, pessoas ?? []), [todas, pessoas]);

  if (erro && !matriz) {
    return (
      <>
        <CabecalhoPagina titulo="Painel do Contábil" />
        <div className="p-7"><EstadoErro mensagem={erro} aoTentarNovamente={() => void recarregar()} /></div>
      </>
    );
  }

  return (
    <>
      <CabecalhoPagina
        titulo={primeiroNome ? `Bom trabalho, ${primeiroNome}` : 'Painel do Contábil'}
        descricao={`Como está a carteira do Contábil em ${rotuloMes(mes)}: fechamento, conciliações, faturamento, prazos e o que pede atenção. Troque o mês no topo para ver outro período.`}
        acoes={
          <>
            <Botao variante="fantasma" tamanho="icone" onClick={() => void recarregar()} aria-label="Atualizar" title="Atualizar">
              <RefreshCw className={cn('h-4 w-4', carregando && 'animate-spin')} />
            </Botao>
            <Link href={comMes('/contabil')} className="inline-flex items-center gap-1.5 rounded-lg bg-marca-700 px-3 py-2 text-sm font-medium text-white hover:bg-marca-800">
              Abrir planilha <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      {!matriz ? (
        carregando ? (
          <div className="p-7"><Carregando texto="Montando o painel do Contábil…" /></div>
        ) : (
          <div className="p-7 text-sm text-texto-suave">A matriz (aba Fechamento) não está liberada para você. Peça ao administrador do Contábil.</div>
        )
      ) : (
        <div className="space-y-5 p-5 sm:p-7">
          <FiltroResponsavel linhas={todas.filter(naCarteira)} valor={responsavel} aoMudar={setResponsavel} nomePerfil={nome} />

          {/* Indicadores */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Bloco href={comMes('/contabil')} rotulo="Carteira em andamento" valor={carteira.length.toLocaleString('pt-BR')} icone={<Building2 className="h-4.5 w-4.5" />}
              detalhe={tributacao.slice(0, 4).map((t) => `${t.rotulo} ${t.total}`).join(' · ')} />
            <Bloco href={linkFechamento(atual?.chave)} rotulo={atual ? `Fechamento de ${MESES_EXTENSO[atual.mes - 1]}` : 'Fechamento'} tom="sucesso"
              valor={resumoAtual ? pct(resumoAtual.progresso) : '—'} icone={<CircleCheckBig className="h-4.5 w-4.5" />}
              detalhe={resumoAtual ? `${resumoAtual.encerrado} de ${resumoAtual.base} empresas encerradas` : 'A coluna Fechamento não está visível para você'} />
            <Bloco href={linkFechamento()} rotulo="Fechamentos atrasados" tom={atrasos.length ? 'alerta' : 'sucesso'} valor={atrasos.length.toLocaleString('pt-BR')}
              icone={<AlertTriangle className="h-4.5 w-4.5" />} detalhe={atual ? `empresas com mês anterior a ${MESES_CURTOS[atual.mes - 1]} ainda em aberto` : '—'} />
            {dados.faturamento ? (
              <Bloco href={comMes('/contabil?aba=faturamento')} rotulo={`Faturamento lançado ${anoFat}`} tom="info" valor={brlCurto(totalFat)} icone={<TrendingUp className="h-4.5 w-4.5" />}
                detalhe={mesesComFat.length ? `média de ${brlCurto(totalFat / mesesComFat.length)} por mês lançado` : 'nenhum mês lançado'} />
            ) : (
              <Bloco href="/contabil?pendencias=1" rotulo="Sem cadastro no Contábil" tom="alerta" valor={pendenciasLegalizacao} icone={<Link2 className="h-4.5 w-4.5" />} detalhe="empresas ativas da Legalização" />
            )}
          </div>

          {/* Fechamento mês a mês + mês em trabalho */}
          {comps.length > 0 && (
            <div className="grid gap-5 xl:grid-cols-3">
              <Cartao className="xl:col-span-2">
                <CabecalhoCartao
                  titulo="Posição do fechamento, mês a mês"
                  descricao="Empresas por situação em cada competência. Clique num mês para abrir o quadro de fechamento."
                />
                <div className="px-5 pb-4 pt-3">
                  <BarrasEmpilhadas
                    colunas={resumos.map((r) => ({
                      chave: r.competencia.chave,
                      rotulo: MESES_CURTOS[r.competencia.mes - 1],
                      topo: r.base ? pct(r.progresso) : '',
                      destaque: r.competencia.chave === atual?.chave,
                      aoClicar: () => window.location.assign(linkFechamento(r.competencia.chave)),
                      segmentos: SEGMENTOS.map((s) => ({ rotulo: s.rotulo, valor: r[s.valor as 'encerrado'], cor: s.barra })),
                    }))}
                    legenda={SEGMENTOS.map((s) => ({ rotulo: s.rotulo, valor: 0, cor: s.barra }))}
                  />
                </div>
              </Cartao>

              <Cartao className="flex flex-col">
                <CabecalhoCartao
                  titulo={atual ? `Fechamento de ${atual.rotulo}` : 'Fechamento do mês'}
                  descricao={mes === emTrabalho ? 'O mês em trabalho: o mais recente com fechamento em curso.' : `Mês escolhido no topo. O mês em trabalho é ${rotuloMes(emTrabalho)}.`}
                />
                {resumoAtual && (
                  <div className="flex flex-1 flex-col gap-4 p-5">
                    <div className="flex items-center gap-4">
                      <Anel valor={resumoAtual.progresso} tamanho={88} espessura={9}>
                        <div>
                          <p className="text-lg font-semibold tabular-nums text-texto">{pct(resumoAtual.progresso)}</p>
                          <p className="text-[10px] text-texto-fraco">encerrado</p>
                        </div>
                      </Anel>
                      <ul className="flex-1 space-y-1.5 text-sm">
                        {SEGMENTOS.map((s) => (
                          <li key={s.valor} className="flex items-center gap-2">
                            <span className={cn('h-2.5 w-2.5 rounded-sm', s.barra)} />
                            <span className="flex-1 text-texto-suave">{s.rotulo}</span>
                            <span className="font-semibold tabular-nums text-texto">{resumoAtual[s.valor as 'encerrado']}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="rounded-lg bg-superficie px-3 py-2 text-xs text-texto-suave">
                      Faltam <strong className="text-texto">{resumoAtual.base - resumoAtual.encerrado}</strong> empresa(s) para fechar {atual?.rotuloCurto}.{' '}
                      {resumoAtual.fora > 0 && `${resumoAtual.fora} marcada(s) como fora do escopo não entram na conta.`}
                    </p>
                    <Link href={linkFechamento(atual?.chave)} className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-marca-700 hover:underline">
                      Abrir o quadro de fechamento <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                )}
              </Cartao>
            </div>
          )}

          {/* Carga por responsável + conciliações */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Cartao>
              <CabecalhoCartao titulo="Carteira por responsável" descricao={atual ? `Empresas de cada pessoa e o fechamento de ${atual.rotuloCurto}.` : 'Empresas de cada pessoa.'} />
              <ul className="divide-y divide-borda">
                {carga.map((c) => (
                  <li key={c.responsavel}>
                    <button
                      type="button"
                      onClick={() => setResponsavel(responsavel === c.responsavel ? null : c.responsavel)}
                      className={cn('w-full px-5 py-3 text-left transition-colors hover:bg-superficie', responsavel === c.responsavel && 'bg-marca-50/60')}
                    >
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex items-center gap-2 font-medium text-texto">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-marca-100 text-[11px] font-semibold text-marca-800">
                            {c.responsavel.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                          </span>
                          {c.responsavel}
                          {c.prioritarias > 0 && <span className="rounded-full bg-erro-suave px-1.5 py-0.5 text-[10px] font-semibold text-erro" title="Empresas P0 ou P1">{c.prioritarias} P0/P1</span>}
                        </span>
                        <span className="text-xs text-texto-suave">
                          <strong className="tabular-nums text-texto">{c.carteira}</strong> empresas · {c.base ? pct(c.encerrado / c.base) : '—'} fechado
                        </span>
                      </div>
                      <BarraSegmentada className="mt-2" segmentos={SEGMENTOS.map((s) => ({ rotulo: s.rotulo, valor: c[s.valor as 'encerrado'], cor: s.barra }))} />
                    </button>
                  </li>
                ))}
              </ul>
            </Cartao>

            <Cartao>
              <CabecalhoCartao titulo="Conciliações da carteira" descricao="% conciliado (OK) entre as empresas da carteira em que se aplica. Sem marcação conta como ainda não conciliada." />
              {conciliacoes.length === 0 ? (
                <p className="p-5 text-sm text-texto-suave">As colunas de conciliação não estão visíveis para você.</p>
              ) : (
                <ul className="grid gap-x-6 gap-y-2.5 p-5 sm:grid-cols-2">
                  {conciliacoes.map((c) => (
                    <li key={c.chave} title={`OK ${c.ok} · não se aplica ${c.na} · pendente ${c.pendente} · atenção ${c.atencao} · sem marcação ${c.vazio}`}>
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate text-texto-suave">{c.rotulo}</span>
                        <span className={cn('font-semibold tabular-nums', c.taxa >= 0.9 ? 'text-sucesso' : c.taxa >= 0.5 ? 'text-texto' : 'text-alerta')}>{pct(c.taxa)}</span>
                      </div>
                      <BarraSegmentada
                        className="mt-1 h-1.5"
                        segmentos={[
                          { rotulo: 'OK', valor: c.ok, cor: 'bg-sucesso' },
                          { rotulo: 'Pendente / atenção', valor: c.pendente + c.atencao, cor: 'bg-alerta' },
                          { rotulo: 'Sem marcação', valor: c.vazio, cor: 'bg-slate-300' },
                        ]}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {conciliacoes.length > 0 && (
                <div className="flex flex-wrap justify-end gap-3 border-t border-borda px-5 py-2.5 text-[11px] text-texto-suave">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sucesso" /> OK</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-alerta" /> Pendente / atenção</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-300" /> Sem marcação</span>
                  <span>NA/SM não entram na conta</span>
                </div>
              )}
            </Cartao>
          </div>

          {/* Faturamento + composição */}
          <div className="grid gap-5 xl:grid-cols-3">
            {dados.faturamento && (
              <Cartao className="xl:col-span-2">
                <CabecalhoCartao
                  titulo={`Faturamento lançado em ${anoFat}`}
                  descricao="Soma dos valores lançados na aba Faturamento, por mês. Passe o mouse para ver o total e quantas empresas lançaram."
                  acoes={<Link href={comMes('/contabil?aba=faturamento')} className="text-xs font-medium text-marca-700 hover:underline">Abrir aba</Link>}
                />
                <div className="px-5 pb-4 pt-3">
                  <BarrasSimples
                    altura={230}
                    itens={faturamento.map((m) => ({ chave: m.chave, rotulo: MESES_CURTOS[m.mes - 1], titulo: `${MESES_EXTENSO[m.mes - 1]} de ${m.ano}`, valor: m.total, destaque: m.chave === atual?.chave.replace('fech', 'fat') }))}
                    formatar={brlCurto}
                    detalhe={(k) => {
                      const m = faturamento.find((x) => x.chave === k);
                      return m ? `${m.empresas} empresa(s) com valor lançado` : undefined;
                    }}
                  />
                </div>
              </Cartao>
            )}
            <Cartao className={cn(!dados.faturamento && 'xl:col-span-3')}>
              <CabecalhoCartao titulo="Composição da carteira" descricao="Situação, tributação e prioridade." />
              <div className="space-y-4 p-5">
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">Situação</p>
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORIAS.map((c) => {
                      const n = linhas.filter((l) => (l.categoria ?? 'ativa') === c.valor).length;
                      return n ? (
                        <Link key={c.valor} href={comMes(`/contabil?situacao=${c.valor}`)} className="inline-flex items-center gap-1.5 rounded-full border border-borda px-2.5 py-0.5 text-xs text-texto-suave hover:bg-superficie">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.cor }} />
                          {c.rotulo} <strong className="tabular-nums text-texto">{n}</strong>
                        </Link>
                      ) : null;
                    })}
                  </div>
                </div>
                <Distribuicao titulo="Tributação (carteira)" itens={tributacao} />
                {prioridades.length > 0 && <Distribuicao titulo="Prioridade (carteira)" itens={prioridades} />}
              </div>
            </Cartao>
          </div>

          <Conferencia dados={conferencia} carregando={pessoas === null} mes={mes} />

          {/* Radar de atenção */}
          <Cartao>
            <CabecalhoCartao
              titulo={<span className="inline-flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-marca-600" /> Radar do Contábil</span>}
              descricao="O portal cruza as abas da planilha com a Legalização e as tabelas legais e aponta o que merece um olhar. São alertas para conferência — quem decide é a equipe."
            />
            <div className="grid gap-px overflow-hidden rounded-b-xl bg-borda md:grid-cols-2 xl:grid-cols-3 md:max-xl:[&>*:last-child:nth-child(odd)]:col-span-2 xl:[&>*:last-child:nth-child(3n+1)]:col-span-3 xl:[&>*:last-child:nth-child(3n+2)]:col-span-2">
              <Radar
                icone={<CalendarClock className="h-4 w-4" />}
                tom={prazosAbertos.some((p) => p.situacao === 'vencido') ? 'erro' : prazosAbertos.length ? 'alerta' : 'ok'}
                titulo="Declarações de encerramento"
                valor={prazosAbertos.length}
                texto={prazosAbertos.length ? `${prazosAbertos.filter((p) => p.situacao === 'vencido').length} vencida(s) sem entrega anotada · ${prazosAbertos.filter((p) => p.situacao === 'proximo').length} vencem em 30 dias` : 'Nenhum prazo de DEFIS, ECD ou ECF em aberto.'}
                href={comMes('/contabil/obrigacoes')}
                itens={prazosAbertos.slice(0, 3).map((p) => `${p.declaracao} · ${String(p.linha.dados.razao_social ?? '')} · ${dataBr(p.data)}`)}
              />
              {proximaReinf && (
                <Radar
                  icone={<CalendarClock className="h-4 w-4" />}
                  tom={proximaReinf.pendente + proximaReinf.semMarcacao ? 'alerta' : 'ok'}
                  titulo={`${proximaReinf.rotulo} — até ${dataBr(proximaReinf.prazo!)}`}
                  valor={proximaReinf.pendente + proximaReinf.semMarcacao}
                  texto={`${proximaReinf.entregue} entregue(s) · ${proximaReinf.pendente} pendente(s) · ${proximaReinf.semMarcacao} sem marcação`}
                  href={`${comMes('/contabil/obrigacoes')}#reinf`}
                />
              )}
              <Radar
                icone={<Gauge className="h-4 w-4" />}
                tom={limitesAlerta.some((a) => a.percentual >= 1) ? 'erro' : limitesAlerta.length ? 'alerta' : 'ok'}
                titulo="Perto do limite do MEI / Simples"
                valor={limitesAlerta.length}
                texto={
                  limites.mei || limites.simples
                    ? `Faturamento lançado em ${anoFat} acima de 80% do teto anual (MEI ${limites.mei ? brlCurto(limites.mei) : '—'} · Simples ${limites.simples ? brlCurto(limites.simples) : '—'}, tabelas das Ferramentas). Não considera limite proporcional de início de atividade.`
                    : 'Tabelas do MEI e do Simples não cadastradas nas Ferramentas.'
                }
                itens={limitesAlerta.slice(0, 3).map((a) => `${a.regime} · ${String(a.linha.razao_social ?? '')} · ${pct(a.percentual)}`)}
                hrefItem={limitesAlerta.slice(0, 3).map((a) => `/contabil/empresas/${a.linha.empresa_id}`)}
              />
              <Radar
                icone={<GitCompareArrows className="h-4 w-4" />}
                tom={divergencias.length ? 'alerta' : 'ok'}
                titulo="Situação diferente da Legalização"
                valor={divergencias.length}
                texto="Em andamento aqui e inativa na Legalização (ou o contrário)."
                itens={divergencias.slice(0, 3).map((l) => `${String(l.razao_social ?? '')} · Legalização: ${l.legalizacao?.situacao ?? '—'}`)}
                hrefItem={divergencias.slice(0, 3).map((l) => `/contabil/empresas/${l.empresa_id}`)}
              />
              <Radar
                icone={<Link2 className="h-4 w-4" />}
                tom={pendenciasLegalizacao ? 'alerta' : 'ok'}
                titulo="Na Legalização, fora do Contábil"
                valor={pendenciasLegalizacao}
                texto="Empresas ativas da Legalização que ainda não têm cadastro na matriz."
                href="/contabil?pendencias=1"
              />
              <Radar
                icone={<UserX className="h-4 w-4" />}
                tom={semResponsavel.length ? 'alerta' : 'ok'}
                titulo="Carteira sem responsável"
                valor={semResponsavel.length}
                texto="Empresas em andamento sem responsável definido na matriz."
                itens={semResponsavel.slice(0, 3).map((l) => String(l.razao_social ?? ''))}
                hrefItem={semResponsavel.slice(0, 3).map((l) => `/contabil/empresas/${l.empresa_id}`)}
              />
              {atrasos.length > 0 && (
                <Radar
                  icone={<Scale className="h-4 w-4" />}
                  tom="alerta"
                  titulo="Mais meses em aberto"
                  valor={atrasos[0].meses.length}
                  texto="Empresas com mais competências anteriores ainda pendentes ou em andamento."
                  itens={atrasos.slice(0, 3).map((a) => `${String(a.linha.razao_social ?? '')} · ${a.meses.map((m) => MESES_CURTOS[m.mes - 1]).join(', ')}`)}
                  hrefItem={atrasos.slice(0, 3).map((a) => `/contabil/empresas/${a.linha.empresa_id}`)}
                />
              )}
            </div>
          </Cartao>
        </div>
      )}
    </>
  );
}

const TONS_BLOCO = {
  marca: 'bg-marca-50 text-marca-700 ring-marca-200',
  sucesso: 'bg-sucesso-suave text-sucesso ring-green-200',
  alerta: 'bg-alerta-suave text-alerta ring-amber-200',
  info: 'bg-info-suave text-info ring-blue-200',
} as const;

function Bloco({ href, rotulo, valor, detalhe, icone, tom = 'marca' }: { href: string; rotulo: string; valor: React.ReactNode; detalhe?: string; icone: React.ReactNode; tom?: keyof typeof TONS_BLOCO }) {
  return (
    <Link href={href} className="group block rounded-xl transition-transform hover:-translate-y-0.5">
      <Cartao className="h-full p-5 transition-shadow group-hover:shadow-md">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-texto-suave">{rotulo}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-texto">{valor}</p>
            {detalhe && <p className="mt-1 line-clamp-2 text-xs text-texto-suave">{detalhe}</p>}
          </div>
          <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset', TONS_BLOCO[tom])}>{icone}</div>
        </div>
      </Cartao>
    </Link>
  );
}

function Distribuicao({ titulo, itens }: { titulo: string; itens: { rotulo: string; total: number }[] }) {
  const total = itens.reduce((s, i) => s + i.total, 0) || 1;
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">{titulo}</p>
      <ul className="space-y-1.5">
        {itens.slice(0, 6).map((i) => (
          <li key={i.rotulo} className="flex items-center gap-2 text-xs">
            <span className="w-24 shrink-0 truncate text-texto-suave">{i.rotulo}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-marca-500" style={{ width: `${(i.total / total) * 100}%` }} />
            </div>
            <span className="w-8 text-right font-semibold tabular-nums text-texto">{i.total}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Radar({
  icone,
  titulo,
  valor,
  texto,
  tom,
  href,
  itens = [],
  hrefItem = [],
}: {
  icone: React.ReactNode;
  titulo: string;
  valor: number;
  texto: string;
  tom: 'ok' | 'alerta' | 'erro';
  href?: string;
  itens?: string[];
  hrefItem?: string[];
}) {
  const cor = tom === 'ok' ? 'text-sucesso bg-sucesso-suave' : tom === 'erro' ? 'text-erro bg-erro-suave' : 'text-alerta bg-alerta-suave';
  return (
    <div className="flex flex-col gap-2 bg-white p-5">
      <div className="flex items-start gap-3">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', cor)}>{icone}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-texto">{titulo}</p>
          <p className="text-xs text-texto-suave">{texto}</p>
        </div>
        <span className={cn('rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums', cor)}>{valor}</span>
      </div>
      {itens.length > 0 && (
        <ul className="ml-11 space-y-1">
          {itens.map((t, i) => (
            <li key={t + i} className="truncate text-xs">
              {hrefItem[i] ? (
                <Link href={hrefItem[i]} className="text-texto hover:text-marca-700 hover:underline">{t}</Link>
              ) : (
                <span className="text-texto">{t}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {href && (
        <Link href={href} className="ml-11 mt-auto inline-flex items-center gap-1 text-xs font-medium text-marca-700 hover:underline">
          Ver detalhes <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Conferência: a planilha bate com o cadastro de pessoas?                     */
/* -------------------------------------------------------------------------- */

interface LinhaConferencia {
  pessoa: PessoaContabil | null;
  nome: string;
  /** Empresas na matriz (que você vê) com este responsável. */
  planilha: number;
  carteiraPlanilha: number;
  /** O que o banco registra para a pessoa (contabil_pessoas). */
  banco: number | null;
  ok: boolean;
  obs: string;
}

function conferir(linhas: LinhaContabil[], pessoas: PessoaContabil[]) {
  const porId = new Map<string, LinhaContabil[]>();
  const semVinculo = new Map<string, LinhaContabil[]>();
  for (const l of linhas) {
    if (l.responsavel_id) porId.set(l.responsavel_id, [...(porId.get(l.responsavel_id) ?? []), l]);
    else {
      const nome = String(l.responsavel ?? '').trim() || 'Sem responsável';
      semVinculo.set(nome, [...(semVinculo.get(nome) ?? []), l]);
    }
  }
  const itens: LinhaConferencia[] = pessoas.map((p) => {
    const ls = porId.get(p.id) ?? [];
    const diferenca = ls.length !== p.empresas;
    return {
      pessoa: p,
      nome: p.nome,
      planilha: ls.length,
      carteiraPlanilha: ls.filter(naCarteira).length,
      banco: p.empresas,
      ok: !diferenca && (p.ativo || ls.length === 0),
      obs: !p.ativo
        ? 'Usuária inativa com empresas — use “Substituir funções” em Acessos.'
        : diferenca
          ? 'Parte da carteira está fora do que você pode ver.'
          : '',
    };
  });
  // Responsáveis escritos na planilha que não são usuários do portal.
  for (const [nome, ls] of semVinculo) {
    const na = normalizar(nome) === 'n/a' || nome === 'Sem responsável';
    itens.push({
      pessoa: null,
      nome,
      planilha: ls.length,
      carteiraPlanilha: ls.filter(naCarteira).length,
      banco: null,
      ok: false,
      obs: na ? 'Empresas sem responsável definido (N/A).' : 'Nome que não corresponde a nenhum usuário do portal.',
    });
  }
  const vinculadas = linhas.filter((l) => !!l.responsavel_id).length;
  return { itens: itens.sort((a, b) => Number(!a.pessoa) - Number(!b.pessoa) || b.planilha - a.planilha), total: linhas.length, vinculadas };
}

function Conferencia({ dados, carregando, mes }: { dados: ReturnType<typeof conferir>; carregando: boolean; mes: string }) {
  const problemas = dados.itens.filter((i) => !i.ok && i.planilha > 0).length;
  return (
    <Cartao>
      <CabecalhoCartao
        titulo={<span className="inline-flex items-center gap-1.5"><UserCheck className="h-4 w-4 text-marca-600" /> Conferência: planilha × usuários do portal</span>}
        descricao={`Cada responsável da planilha é um usuário do portal ligado ao Contábil. ${dados.vinculadas} de ${dados.total} empresas da matriz estão ligadas a um usuário; a coluna “No cadastro” é a contagem do banco para a mesma pessoa.`}
        acoes={
          <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', problemas ? 'bg-alerta-suave text-alerta' : 'bg-sucesso-suave text-sucesso')}>
            {problemas ? `${problemas} ponto(s) para ver` : 'Tudo batendo'}
          </span>
        }
      />
      {carregando ? (
        <div className="p-5"><Carregando /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-superficie text-left text-[11px] uppercase tracking-wide text-texto-fraco">
              <tr>
                <th className="px-5 py-2 font-semibold">Responsável</th>
                <th className="px-3 py-2 text-right font-semibold">Na planilha</th>
                <th className="px-3 py-2 text-right font-semibold">Em andamento</th>
                <th className="px-3 py-2 text-right font-semibold">No cadastro</th>
                <th className="px-5 py-2 font-semibold">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {dados.itens.map((i) => (
                <tr key={i.pessoa?.id ?? `t:${i.nome}`}>
                  <td className="px-5 py-2">
                    <span className="font-medium text-texto">{i.nome}</span>
                    {i.pessoa && (
                      <span className="ml-2 text-[11px] text-texto-fraco">
                        {[i.pessoa.admin_contabil ? 'admin do Contábil' : null, i.pessoa.area, i.pessoa.ativo ? null : 'inativa'].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {i.planilha ? (
                      <Link className="text-marca-700 hover:underline" href={`/contabil?mes=${mes}&resp=${encodeURIComponent(i.nome.toUpperCase())}`}>{i.planilha}</Link>
                    ) : (
                      <span className="text-texto-fraco">0</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{i.carteiraPlanilha}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{i.banco ?? '—'}</td>
                  <td className="px-5 py-2 text-xs">
                    {i.ok ? (
                      <span className="inline-flex items-center gap-1 text-sucesso"><CircleCheckBig className="h-3.5 w-3.5" /> {i.planilha ? 'Batendo' : 'Sem empresas na carteira'}</span>
                    ) : (
                      <span className={cn('inline-flex items-center gap-1', i.planilha ? 'text-alerta' : 'text-texto-suave')}>
                        <AlertTriangle className="h-3.5 w-3.5" /> {i.obs}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Cartao>
  );
}
