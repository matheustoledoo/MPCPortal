'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import Link from 'next/link';
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Globe, Laptop, Mail, ShieldAlert } from 'lucide-react';

import { Botao, CabecalhoCartao, Cartao, Carregando, EstadoErro, EstadoVazio, Selo, cn } from '@/components/ui';
import { ListaRegistros } from '@/components/monitoramento/ListaRegistros';
import { ListaAlertas } from '@/components/monitoramento/Seguranca';
import { SeletorPeriodo } from '@/components/monitoramento/SeletorPeriodo';
import { rotuloTime, statusAoVivo } from '@/components/monitoramento/VisaoGeral';
import { Avatar, BarrasHorizontais, BarrasUso, IconeDispositivo, Kpi, LinhaDoTempo, MapaCalor, PontoEstado } from '@/components/monitoramento/Visuais';
import { rotuloRole } from '@/lib/permissoes';
import {
  DIAS_SEMANA,
  EXPEDIENTE_PADRAO,
  FUSO,
  avisoMedicao,
  diaDaSemana,
  formatarDia,
  formatarDuracao,
  formatarHaQuanto,
  formatarHoraDoDia,
  lerPeriodo,
  listarDias,
  rotuloRota,
  somarDias,
} from '@/lib/monitoramento';
import {
  aproveitamento,
  calorDe,
  ehRegistroDeUltimoAcesso,
  mediaAtivaPorDia,
  modulosDe,
  seriePorDia,
  telasDe,
  totaisDoDia,
  type Alerta,
  type AparelhosPessoa,
  type DiaPessoa,
  type PessoaOnline,
  type Resumo,
} from '@/lib/monitoramento-painel';
import { criarClienteNavegador } from '@/lib/supabase/client';

function hora(iso: string | null) {
  return iso ? new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' }) : '—';
}
function dataHora(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
}

export function PessoaMonitoramento({ id, hoje, inicial }: { id: string; hoje: string; inicial: { de?: string; ate?: string; dia?: string } }) {
  const p0 = lerPeriodo(inicial.de, inicial.ate, hoje);
  const [de, setDe] = useState(p0.de);
  const [ate, setAte] = useState(p0.ate);
  const [dia, setDia] = useState(inicial.dia && inicial.dia >= p0.de && inicial.dia <= p0.ate ? inicial.dia : p0.ate);

  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [doDia, setDoDia] = useState<DiaPessoa | null>(null);
  const [erroDia, setErroDia] = useState<string | null>(null);
  const [aparelhos, setAparelhos] = useState<AparelhosPessoa | null>(null);
  const [alertas, setAlertas] = useState<Alerta[] | null>(null);
  const [agora, setAgora] = useState<PessoaOnline[]>([]);
  const [relogio, setRelogio] = useState(() => new Date());

  useEffect(() => {
    const q = new URLSearchParams({ de, ate });
    if (dia !== ate) q.set('dia', dia);
    window.history.replaceState(null, '', `?${q.toString()}`);
  }, [de, ate, dia]);

  const carregarResumo = useCallback(async () => {
    const { data, error } = await criarClienteNavegador().rpc('monitor_resumo', { p_de: de, p_ate: ate });
    if (error) setErro(error.message);
    else {
      setErro(null);
      setResumo(data as Resumo);
    }
  }, [de, ate]);

  const carregarDia = useCallback(async () => {
    const { data, error } = await criarClienteNavegador().rpc('monitor_pessoa_dia', { p_usuario: id, p_dia: dia });
    if (error) setErroDia(error.message);
    else {
      setErroDia(null);
      setDoDia(data as DiaPessoa);
    }
  }, [id, dia]);

  useEffect(() => {
    void carregarResumo();
    setAlertas(null);
    void criarClienteNavegador()
      .rpc('monitor_alertas', { p_de: de, p_ate: ate })
      .then(({ data }) => setAlertas(((data as Alerta[]) ?? []).filter((a) => a.usuario_id === id)));
  }, [carregarResumo, de, ate, id]);

  useEffect(() => {
    setDoDia(null);
    void carregarDia();
  }, [carregarDia]);

  useEffect(() => {
    void criarClienteNavegador()
      .rpc('monitor_pessoa_aparelhos', { p_usuario: id })
      .then(({ data }) => setAparelhos((data as AparelhosPessoa) ?? { aparelhos: [], ips: [] }));
  }, [id]);

  // Ao vivo: status a cada 30 s; o dia de hoje e o resumo a cada 60 s.
  useEffect(() => {
    const status = async () => {
      const { data } = await criarClienteNavegador().rpc('monitor_agora');
      setAgora((data as PessoaOnline[]) ?? []);
      setRelogio(new Date());
    };
    void status();
    const t1 = setInterval(() => document.visibilityState === 'visible' && void status(), 30_000);
    const t2 = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (dia === hoje) void carregarDia();
      if (ate === hoje) void carregarResumo();
    }, 60_000);
    return () => {
      clearInterval(t1);
      clearInterval(t2);
    };
  }, [dia, ate, hoje, carregarDia, carregarResumo]);

  const p = resumo?.pessoas.find((x) => x.id === id) ?? null;
  const ids = useMemo(() => new Set([id]), [id]);
  const dias = useMemo(() => listarDias(de, ate), [de, ate]);
  const serie = useMemo(() => (resumo ? seriePorDia(resumo.serie, dias, ids) : []), [resumo, dias, ids]);
  const primeiroUltimo = useMemo(() => new Map((resumo?.serie ?? []).filter((s) => s.u === id).map((s) => [s.d, `${s.p}–${s.ul}`])), [resumo, id]);
  const telas = useMemo(() => (resumo ? telasDe(resumo.telas, resumo.visitas, ids) : []), [resumo, ids]);
  const modulos = useMemo(() => (resumo ? modulosDe(resumo.modulos, ids) : []), [resumo, ids]);
  const calor = useMemo(() => (resumo ? calorDe(resumo.calor, ids) : new Map<string, number>()), [resumo, ids]);
  const expediente = resumo?.expediente ?? EXPEDIENTE_PADRAO;
  const totDia = useMemo(() => (doDia ? totaisDoDia(doDia.minutos) : null), [doDia]);
  const online = useMemo(() => new Map(agora.map((a) => [a.usuario_id, a])), [agora]);

  async function exportar() {
    if (!resumo || !p) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const folha = (nome: string, cab: string[], linhas: (string | number)[][]) => {
      const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
      ws['!cols'] = cab.map((c) => ({ wch: Math.max(12, c.length + 2) }));
      XLSX.utils.book_append_sheet(wb, ws, nome);
    };
    folha(
      'Dia a dia',
      ['Dia', 'Semana', 'Primeiro sinal', 'Último sinal', 'Ativo (min)', 'Ocioso (min)', 'Segundo plano (min)', 'Total aberto (min)'],
      serie.map((s) => {
        const [pr, ul] = (primeiroUltimo.get(s.dia) ?? '—–—').split('–');
        return [formatarDia(s.dia, true), DIAS_SEMANA[diaDaSemana(s.dia)], pr, ul, s.a, s.o, s.f, s.a + s.o + s.f];
      }),
    );
    folha('Telas', ['Tela', 'Módulo', 'Ativo (min)', 'Aberto (min)', 'Aberturas'], telas.map((t) => [t.rotulo, t.modulo, t.ativos, t.minutos, t.visitas]));
    folha('Alterações', ['Módulo', 'Criou', 'Editou', 'Excluiu', 'Outras', 'Total'], modulos.map((m) => [m.modulo, m.criou, m.editou, m.excluiu, m.outros, m.total]));
    folha(
      'Aparelhos',
      ['Dispositivo', 'Navegador', 'Sistema', 'Tela', 'Sessões', 'Primeira vez', 'Última vez'],
      (aparelhos?.aparelhos ?? []).map((a) => [a.dispositivo ?? '', a.navegador ?? '', a.sistema ?? '', a.tela ?? '', a.sessoes, dataHora(a.primeiro), dataHora(a.ultimo)]),
    );
    folha('IPs', ['IP', 'Vezes', 'Primeira vez', 'Última vez'], (aparelhos?.ips ?? []).map((i) => [i.ip, i.vezes, dataHora(i.primeiro), dataHora(i.ultimo)]));
    XLSX.writeFile(wb, `Monitoramento_${p.nome.replace(/[^\wÀ-ÿ]+/g, '_')}_${de}_a_${ate}.xlsx`);
  }

  if (erro) return <EstadoErro mensagem={erro} aoTentarNovamente={() => void carregarResumo()} />;
  if (!resumo) return <Carregando texto="Carregando a pessoa…" />;
  if (!p) return <EstadoVazio titulo="Pessoa não encontrada" descricao="Este usuário não existe ou foi removido." acao={<Link href="/monitoramento" className="text-sm font-medium text-marca-700 hover:underline">Voltar ao monitoramento</Link>} />;

  const st = statusAoVivo(p, online);
  const ao = online.get(id);
  const ap = aproveitamento(p);
  const voltar = `/monitoramento?de=${de}&ate=${ate}&aba=times${p.area ? `&time=${p.area}` : ''}`;
  const podeAvancar = dia < ate;
  const podeVoltar = dia > de;

  return (
    <div className="space-y-5 p-5 sm:p-7">
      <Link href={voltar} className="inline-flex items-center gap-1 text-xs font-medium text-texto-suave hover:text-marca-700">
        <ArrowLeft className="h-3.5 w-3.5" /> {rotuloTime(p.area ?? 'sem_time')} · Monitoramento
      </Link>

      <Cartao className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar nome={p.nome} tamanho="lg" online={st.online} estado={st.estado} />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight text-texto">{p.nome}</h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-texto-suave">
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5" /> {p.email}
                </span>
                <span className="text-texto-fraco">·</span>
                <span>{rotuloTime(p.area ?? 'sem_time')}</span>
                <span className="text-texto-fraco">·</span>
                <span>{p.cargo || rotuloRole(p.role)}</span>
                {!p.ativo && <Selo tom="erro">Desativado</Selo>}
              </p>
              <div className="mt-1.5 text-sm">
                {ao ? (
                  <span className="inline-flex flex-wrap items-center gap-x-2">
                    <PontoEstado estado={ao.estado} online comTexto />
                    <span className="text-texto-suave">em {rotuloRota(ao.rota)}</span>
                    <span className="inline-flex items-center gap-1 text-xs text-texto-fraco">
                      <IconeDispositivo dispositivo={ao.dispositivo} /> {[ao.navegador, ao.sistema].filter(Boolean).join(' · ')} · desde {hora(ao.desde)}
                      {ao.abas > 1 && ` · ${ao.abas} abas`}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-texto-suave">
                    <PontoEstado estado={null} online={false} /> Offline · visto {formatarHaQuanto(p.ultimo_visto ?? p.ultimo_acesso, relogio)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <Botao variante="secundario" tamanho="sm" onClick={() => void exportar()}>
            <Download className="h-3.5 w-3.5" /> Exportar Excel
          </Botao>
        </div>
        <div className="mt-4 border-t border-borda pt-4">
          <SeletorPeriodo
            de={de}
            ate={ate}
            hoje={hoje}
            aoMudar={(d, a) => {
              const x = lerPeriodo(d, a, hoje);
              setDe(x.de);
              setAte(x.ate);
              setDia(x.ate);
            }}
          />
        </div>
      </Cartao>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi rotulo="Dias com uso" valor={`${p.dias}/${dias.length}`} detalhe={`${p.sessoes} sessão(ões)`} />
        <Kpi rotulo="Tempo ativo" valor={formatarDuracao(p.ativos * 60)} detalhe="usando de fato" destaque />
        <Kpi rotulo="Média/dia" valor={p.dias ? formatarDuracao(mediaAtivaPorDia(p) * 60) : '—'} detalhe="ativo por dia de uso" />
        <Kpi rotulo="Uso real" valor={ap == null ? '—' : `${Math.round(ap * 100)}%`} detalhe="do tempo com o portal aberto" />
        <Kpi rotulo="Ocioso" valor={formatarDuracao(p.ociosos * 60)} detalhe={`2º plano ${formatarDuracao(p.fundo * 60)}`} />
        <Kpi rotulo="Chegada média" valor={formatarHoraDoDia(p.chegada_s)} detalhe="primeiro sinal do dia" />
        <Kpi rotulo="Saída média" valor={formatarHoraDoDia(p.saida_s)} detalhe="último sinal do dia" />
        <Kpi rotulo="Logins" valor={p.logins} detalhe={p.falhas ? <span className="text-erro">{p.falhas} senha(s) errada(s)</span> : 'nenhuma senha errada'} />
      </div>

      <Cartao className="px-5 py-3">
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {[
            ['Telas abertas', p.paginas],
            ['Cliques', p.cliques],
            ['Criou', p.criou],
            ['Editou', p.editou],
            ['Excluiu', p.excluiu],
            ['Importou', p.importou],
            ['Exportou', p.exportou],
            ['Dado confidencial', p.confidencial],
            ['Mensagens', p.mensagens],
            ['Tarefas criadas', p.tarefas],
            ['Posts no fórum', p.posts],
            ['Erros de tela', p.erros],
          ].map(([r, v]) => (
            <div key={r as string} className="flex items-baseline gap-1.5">
              <dt className="text-xs text-texto-suave">{r}</dt>
              <dd className={cn('font-semibold tabular-nums', (r === 'Excluiu' || r === 'Erros de tela') && Number(v) > 0 ? 'text-erro' : 'text-texto')}>{Number(v).toLocaleString('pt-BR')}</dd>
            </div>
          ))}
        </dl>
      </Cartao>

      {dias.length > 1 && (
        <Cartao>
          <CabecalhoCartao
            titulo="Dia a dia"
            descricao={
              <>
                Clique num dia para ver a linha do tempo dele logo abaixo.
                {avisoMedicao(de) && <span className="mt-0.5 block text-alerta">{avisoMedicao(de)}</span>}
              </>
            }
          />
          <div className="px-5 pb-4 pt-3">
            <BarrasUso
              vazio={avisoMedicao(de) ?? 'Sem tempo de uso registrado neste período.'}
              selecionado={dia}
              aoClicar={setDia}
              pontos={serie.map((s) => ({
                chave: s.dia,
                rotulo: formatarDia(s.dia),
                titulo: `${DIAS_SEMANA[diaDaSemana(s.dia)]}, ${formatarDia(s.dia, true)}`,
                a: s.a,
                o: s.o,
                f: s.f,
                apagado: !expediente.dias.includes(diaDaSemana(s.dia)),
                extra: primeiroUltimo.get(s.dia) ? [{ rotulo: 'Primeiro–último sinal', valor: primeiroUltimo.get(s.dia)! }] : [],
              }))}
            />
          </div>
        </Cartao>
      )}

      <Cartao>
        <CabecalhoCartao
          titulo={`Linha do tempo — ${DIAS_SEMANA[diaDaSemana(dia)]}, ${formatarDia(dia, true)}`}
          descricao="Minuto a minuto: passe o mouse para ver a hora, o estado e a tela."
          acoes={
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => podeVoltar && setDia(somarDias(dia, -1))} disabled={!podeVoltar} className="rounded-lg p-1.5 text-texto-suave hover:bg-superficie disabled:opacity-30" aria-label="Dia anterior">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input type="date" value={dia} min={de} max={ate} onChange={(e) => e.target.value && setDia(e.target.value)} className="h-8 rounded-lg border border-borda-forte bg-white px-2 text-xs text-texto" aria-label="Dia" />
              <button type="button" onClick={() => podeAvancar && setDia(somarDias(dia, 1))} disabled={!podeAvancar} className="rounded-lg p-1.5 text-texto-suave hover:bg-superficie disabled:opacity-30" aria-label="Próximo dia">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          }
        />
        <div className="space-y-4 px-5 pb-5 pt-3">
          {erroDia ? (
            <EstadoErro mensagem={erroDia} aoTentarNovamente={() => void carregarDia()} />
          ) : !doDia ? (
            <Carregando texto="Carregando o dia…" />
          ) : (
            <>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <span>
                  <span className="text-texto-suave">Ativo</span> <b className="tabular-nums">{formatarDuracao((totDia?.a ?? 0) * 60)}</b>
                </span>
                <span>
                  <span className="text-texto-suave">Ocioso</span> <b className="tabular-nums">{formatarDuracao((totDia?.o ?? 0) * 60)}</b>
                </span>
                <span>
                  <span className="text-texto-suave">Segundo plano</span> <b className="tabular-nums">{formatarDuracao((totDia?.f ?? 0) * 60)}</b>
                </span>
                <span>
                  <span className="text-texto-suave">Primeiro → último sinal</span>{' '}
                  <b className="tabular-nums">{totDia?.primeiro != null ? `${formatarHoraDoDia(totDia.primeiro * 60)} → ${formatarHoraDoDia((totDia.ultimo ?? 0) * 60 + 60)}` : '—'}</b>
                </span>
                <span>
                  <span className="text-texto-suave">Sessões</span> <b className="tabular-nums">{doDia.sessoes.length}</b>
                </span>
                <span>
                  <span className="text-texto-suave">Alterações</span> <b className="tabular-nums">{doDia.dados.filter((d) => !ehRegistroDeUltimoAcesso(d)).length}</b>
                </span>
              </div>
              {doDia.minutos.length === 0 && doDia.sessoes.length === 0 && doDia.eventos.length === 0 ? (
                <p className="rounded-lg bg-superficie px-4 py-6 text-center text-sm text-texto-fraco">Nenhum uso do portal neste dia.</p>
              ) : (
                <LinhaDoTempo dia={dia} minutos={doDia.minutos} sessoes={doDia.sessoes} eventos={doDia.eventos} expediente={expediente} agora={relogio} />
              )}

              {doDia.sessoes.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-borda">
                  <table className="w-full min-w-[760px] text-xs">
                    <thead>
                      <tr className="border-b border-borda bg-superficie text-left text-[10px] tracking-wide text-texto-fraco uppercase">
                        <th className="px-3 py-2 font-medium">Sessão (aba)</th>
                        <th className="px-3 py-2 font-medium">Como terminou</th>
                        <th className="px-3 py-2 text-right font-medium">Ativo</th>
                        <th className="px-3 py-2 text-right font-medium">Ocioso</th>
                        <th className="px-3 py-2 text-right font-medium">2º plano</th>
                        <th className="px-3 py-2 text-right font-medium">Telas</th>
                        <th className="px-3 py-2 font-medium">Aparelho</th>
                        <th className="px-3 py-2 font-medium">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-borda">
                      {doDia.sessoes.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2 tabular-nums text-texto">
                            {hora(s.inicio)} → {s.aberta ? <span className="font-medium text-sucesso">aberta agora</span> : hora(s.fim)}
                            {s.login && <Selo tom="info" className="ml-1.5">login</Selo>}
                          </td>
                          <td className="px-3 py-2 text-texto-suave">{s.aberta ? '—' : s.motivo === 'logout' ? 'Clicou em Sair' : 'Fechou a aba / ficou sem sinal'}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-texto">{formatarDuracao(s.ativos)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{formatarDuracao(s.ociosos)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{formatarDuracao(s.fundo)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{s.paginas}</td>
                          <td className="px-3 py-2 text-texto-suave">
                            <span className="inline-flex items-center gap-1">
                              <IconeDispositivo dispositivo={s.dispositivo} /> {[s.navegador, s.sistema].filter(Boolean).join(' · ') || '—'}
                              {s.tela && <span className="text-texto-fraco">· {s.tela}</span>}
                            </span>
                          </td>
                          <td className="px-3 py-2 tabular-nums text-texto-suave">{s.ip ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div>
                <p className="mb-2 text-xs font-semibold text-texto">Tudo o que fez neste dia</p>
                <ListaRegistros key={dia} de={dia} ate={dia} pessoas={[p]} usuarioFixo={id} compacto />
              </div>
            </>
          )}
        </div>
      </Cartao>

      <div className="grid gap-5 xl:grid-cols-5">
        <Cartao className="xl:col-span-3">
          <CabecalhoCartao titulo="Quando costuma usar" descricao="Minutos ativos por dia da semana e hora, no período." />
          <div className="px-5 pb-4 pt-3">
            <MapaCalor mapa={calor} expediente={expediente} />
          </div>
        </Cartao>
        <Cartao className="xl:col-span-2">
          <CabecalhoCartao titulo="Telas onde passou mais tempo" />
          <div className="px-5 pb-4 pt-3">
            <BarrasHorizontais
              itens={telas.slice(0, 10).map((t) => ({
                chave: t.rotulo,
                rotulo: (
                  <>
                    {t.rotulo} <span className="text-[11px] text-texto-fraco">· {t.modulo}</span>
                  </>
                ),
                valor: t.ativos,
                texto: formatarDuracao(t.ativos * 60),
                sub: `aberta ${t.visitas.toLocaleString('pt-BR')} vez(es) · ${formatarDuracao(t.minutos * 60)} com a tela aberta`,
              }))}
              vazio="Nenhuma tela registrada no período."
            />
          </div>
        </Cartao>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Cartao>
          <CabecalhoCartao titulo="O que alterou" descricao="Por módulo (auditoria do banco)." />
          <div className="px-5 pb-4 pt-3">
            <BarrasHorizontais
              itens={modulos.map((m) => ({
                chave: m.modulo,
                rotulo: m.modulo,
                valor: m.total,
                texto: m.total.toLocaleString('pt-BR'),
                sub: [m.criou && `${m.criou} criados`, m.editou && `${m.editou} editados`, m.excluiu && `${m.excluiu} excluídos`, m.outros && `${m.outros} outros`].filter(Boolean).join(' · '),
              }))}
              vazio="Nenhuma alteração de dados no período."
            />
          </div>
        </Cartao>
        <Cartao>
          <CabecalhoCartao
            titulo={
              <span className="inline-flex items-center gap-2">
                <Laptop className="h-4 w-4 text-texto-suave" /> Aparelhos e IPs
              </span>
            }
            descricao="Todo o histórico, não só o período."
          />
          <div className="space-y-4 px-5 pb-4 pt-3">
            {!aparelhos ? (
              <p className="text-sm text-texto-fraco">Carregando…</p>
            ) : aparelhos.aparelhos.length === 0 && aparelhos.ips.length === 0 ? (
              <p className="text-sm text-texto-fraco">Nenhum aparelho registrado ainda.</p>
            ) : (
              <>
                <ul className="space-y-2">
                  {aparelhos.aparelhos.map((a, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <IconeDispositivo dispositivo={a.dispositivo} className="mt-0.5 text-texto-suave" />
                      <div className="min-w-0">
                        <p className="text-texto">{[a.navegador, a.sistema].filter(Boolean).join(' · ') || 'Aparelho sem identificação'}</p>
                        <p className="text-[11px] text-texto-fraco">
                          {a.sessoes} sessão(ões) · desde {dataHora(a.primeiro)} · última {formatarHaQuanto(a.ultimo, relogio)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
                {aparelhos.ips.length > 0 && (
                  <div>
                    <p className="mb-1 flex items-center gap-1 text-[11px] font-medium tracking-wide text-texto-fraco uppercase">
                      <Globe className="h-3 w-3" /> Endereços de internet (IP)
                    </p>
                    <ul className="space-y-1">
                      {aparelhos.ips.slice(0, 12).map((i) => (
                        <li key={i.ip} className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="tabular-nums text-texto">{i.ip}</span>
                          <span className="text-texto-fraco">
                            {i.vezes}× · {formatarHaQuanto(i.ultimo, relogio)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </Cartao>
        <Cartao>
          <CabecalhoCartao
            titulo={
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-marca-700" /> Alertas
              </span>
            }
            descricao="Desta pessoa, no período."
          />
          {alertas ? <ListaAlertas alertas={alertas} de={de} ate={ate} limite={6} /> : <Carregando texto="Calculando…" />}
        </Cartao>
      </div>

      <Cartao className="p-5">
        <h2 className="mb-3 text-sm font-semibold text-texto">Registros do período</h2>
        <ListaRegistros key={`${de}-${ate}`} de={de} ate={ate} pessoas={[p]} usuarioFixo={id} />
      </Cartao>
    </div>
  );
}
