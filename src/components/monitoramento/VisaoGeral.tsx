'use client';

import { useMemo, useState } from 'react';

import Link from 'next/link';
import { ArrowDown, ArrowUp, ChevronRight, Clock, Database, LogIn, Radio, ShieldAlert, Timer, Users } from 'lucide-react';

import { CabecalhoCartao, Cartao, Selo, cn } from '@/components/ui';
import { rotuloArea } from '@/lib/permissoes';
import {
  EXPEDIENTE_PADRAO,
  avisoMedicao,
  diaDaSemana,
  formatarDia,
  formatarDuracao,
  formatarHaQuanto,
  formatarHoraDoDia,
  formatarHoras,
  listarDias,
  rotuloRota,
  type Expediente,
} from '@/lib/monitoramento';
import {
  aproveitamento,
  ativosPorHora,
  calorDe,
  linkPessoa,
  mediaAtivaPorDia,
  modulosDe,
  pessoasPorTime,
  seriePorDia,
  telasDe,
  totaisDe,
  type Alerta,
  type PessoaOnline,
  type PessoaResumo,
  type Resumo,
} from '@/lib/monitoramento-painel';

import { ListaAlertas } from './Seguranca';
import { Avatar, BarraEstados, BarrasHora, BarrasHorizontais, BarrasUso, IconeDispositivo, Kpi, MapaCalor, PontoEstado } from './Visuais';

export const ORDEM_TIMES = ['legalizacao', 'contabil', 'fiscal', 'departamento_pessoal', 'qualidade', 'administracao', 'sem_time'];

export function rotuloTime(time: string): string {
  return time === 'sem_time' ? 'Sem time' : rotuloArea(time as never);
}

/** Status mais recente de cada pessoa: o "agora" (atualizado a cada 30 s) vence o resumo. */
export function statusAoVivo(p: PessoaResumo, online: Map<string, PessoaOnline>) {
  const o = online.get(p.id);
  return o ? { online: true, estado: o.estado, rota: o.rota, desde: o.desde, dispositivo: o.dispositivo } : { online: false, estado: null, rota: null, desde: null, dispositivo: p.dispositivo };
}

/* -------------------------------------------------------------------------- */

function AgoraNoPortal({ agora, de, ate }: { agora: PessoaOnline[]; de: string; ate: string }) {
  const ordenado = [...agora].sort((a, b) => b.estado - a.estado || a.nome.localeCompare(b.nome));
  return (
    <Cartao className="flex flex-col">
      <CabecalhoCartao
        titulo={
          <span className="inline-flex items-center gap-2">
            <Radio className="h-4 w-4 text-sucesso" /> Agora no portal
          </span>
        }
        descricao="Atualiza sozinho a cada 30 segundos."
        acoes={<Selo tom={agora.length ? 'sucesso' : 'neutro'}>{agora.length} online</Selo>}
      />
      {ordenado.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-texto-fraco">Ninguém com o portal aberto neste momento.</p>
      ) : (
        <ul className="divide-y divide-borda">
          {ordenado.map((o) => (
            <li key={o.usuario_id}>
              <Link href={linkPessoa(o.usuario_id, de, ate)} className="flex items-center gap-3 px-5 py-2.5 hover:bg-superficie">
                <Avatar nome={o.nome} estado={o.estado} online />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-texto">{o.nome}</p>
                  <p className="truncate text-xs text-texto-suave">
                    {rotuloRota(o.rota)} <span className="text-texto-fraco">· {rotuloArea(o.area)}</span>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <PontoEstado estado={o.estado} online comTexto />
                  <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-texto-fraco">
                    <IconeDispositivo dispositivo={o.dispositivo} className="h-3 w-3" />
                    {o.abas > 1 ? `${o.abas} abas · ` : ''}desde {new Date(o.desde).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

function CartaoTime({ time, pessoas, online, aoAbrir }: { time: string; pessoas: PessoaResumo[]; online: Map<string, PessoaOnline>; aoAbrir: () => void }) {
  const t = totaisDe(pessoas);
  const onlineAgora = pessoas.filter((p) => online.has(p.id));
  const usando = onlineAgora.filter((p) => online.get(p.id)?.estado === 3).length;
  const media = t.pessoaDias ? (t.ativos / t.pessoaDias) * 60 : 0;
  return (
    <button type="button" onClick={aoAbrir} className="group rounded-xl border border-borda bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-marca-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-texto">{rotuloTime(time)}</p>
          <p className="text-xs text-texto-suave">
            {pessoas.length} pessoa(s) · {onlineAgora.length ? <span className="text-sucesso">{onlineAgora.length} online{usando ? ` (${usando} usando)` : ''}</span> : 'ninguém online'}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-texto-fraco transition group-hover:translate-x-0.5 group-hover:text-marca-700" />
      </div>
      <div className="mt-3 flex -space-x-1.5">
        {pessoas.slice(0, 8).map((p) => (
          <span key={p.id} className="rounded-full ring-2 ring-white" title={p.nome}>
            <Avatar nome={p.nome} tamanho="sm" online={online.has(p.id)} estado={online.get(p.id)?.estado} />
          </span>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div>
          <p className="text-[10px] tracking-wide text-texto-fraco uppercase">Ativo</p>
          <p className="text-sm font-semibold tabular-nums text-texto">{formatarHoras(t.ativos)}</p>
        </div>
        <div>
          <p className="text-[10px] tracking-wide text-texto-fraco uppercase">Média/dia</p>
          <p className="text-sm font-semibold tabular-nums text-texto">{media ? formatarDuracao(media) : '—'}</p>
        </div>
        <div>
          <p className="text-[10px] tracking-wide text-texto-fraco uppercase">Alterações</p>
          <p className="text-sm font-semibold tabular-nums text-texto">{t.acoes.toLocaleString('pt-BR')}</p>
        </div>
      </div>
      <BarraEstados a={t.ativos} o={t.ociosos} f={t.fundo} className="mt-3" />
    </button>
  );
}

type ChaveOrdem = 'nome' | 'ativos' | 'ociosos' | 'dias' | 'media' | 'chegada' | 'saida' | 'paginas' | 'cliques' | 'acoes' | 'visto';

function Ranking({ pessoas, online, de, ate }: { pessoas: PessoaResumo[]; online: Map<string, PessoaOnline>; de: string; ate: string }) {
  const [ordem, setOrdem] = useState<{ chave: ChaveOrdem; desc: boolean }>({ chave: 'ativos', desc: true });
  const valor = (p: PessoaResumo, k: ChaveOrdem): number | string => {
    switch (k) {
      case 'nome':
        return p.nome;
      case 'media':
        return mediaAtivaPorDia(p);
      case 'chegada':
        return p.chegada_s ?? Number.POSITIVE_INFINITY;
      case 'saida':
        return p.saida_s ?? -1;
      case 'visto':
        return p.ultimo_visto ?? p.ultimo_acesso ?? '';
      default:
        return p[k];
    }
  };
  const lista = [...pessoas].sort((a, b) => {
    const va = valor(a, ordem.chave);
    const vb = valor(b, ordem.chave);
    const c = typeof va === 'string' ? va.localeCompare(String(vb)) : (va as number) - (vb as number);
    return ordem.desc ? -c : c;
  });
  const Cab = ({ k, children, className }: { k: ChaveOrdem; children: string; className?: string }) => (
    <th className={cn('px-3 py-2 font-medium', className)}>
      <button type="button" onClick={() => setOrdem((o) => ({ chave: k, desc: o.chave === k ? !o.desc : k !== 'nome' && k !== 'chegada' }))} className="inline-flex items-center gap-0.5 hover:text-texto">
        {children}
        {ordem.chave === k && (ordem.desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
      </button>
    </th>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[920px] text-sm">
        <thead>
          <tr className="border-b border-borda text-left text-[11px] tracking-wide text-texto-fraco uppercase">
            <Cab k="nome">Pessoa</Cab>
            <Cab k="ativos" className="text-right">Ativo</Cab>
            <Cab k="ociosos" className="text-right">Ocioso</Cab>
            <th className="px-3 py-2 font-medium">Uso real</th>
            <Cab k="dias" className="text-right">Dias</Cab>
            <Cab k="media" className="text-right">Média/dia</Cab>
            <Cab k="chegada" className="text-right">Chegada</Cab>
            <Cab k="saida" className="text-right">Saída</Cab>
            <Cab k="paginas" className="text-right">Telas</Cab>
            <Cab k="cliques" className="text-right">Cliques</Cab>
            <Cab k="acoes" className="text-right">Alterações</Cab>
            <Cab k="visto">Visto</Cab>
          </tr>
        </thead>
        <tbody className="divide-y divide-borda">
          {lista.map((p) => {
            const st = statusAoVivo(p, online);
            const ap = aproveitamento(p);
            return (
              <tr key={p.id} className="hover:bg-superficie">
                <td className="px-3 py-2">
                  <Link href={linkPessoa(p.id, de, ate)} className="flex items-center gap-2.5">
                    <Avatar nome={p.nome} tamanho="sm" online={st.online} estado={st.estado} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-texto hover:text-marca-700">{p.nome}</span>
                      <span className="block truncate text-[11px] text-texto-fraco">
                        {rotuloArea(p.area)}
                        {!p.ativo && ' · desativado'}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-texto">{formatarDuracao(p.ativos * 60)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{formatarDuracao(p.ociosos * 60)}</td>
                <td className="w-28 px-3 py-2">
                  <BarraEstados a={p.ativos} o={p.ociosos} f={p.fundo} />
                  <span className="text-[10px] tabular-nums text-texto-fraco">{ap == null ? 'sem uso' : `${Math.round(ap * 100)}% ativo`}</span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{p.dias}</td>
                <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{p.dias ? formatarDuracao(mediaAtivaPorDia(p) * 60) : '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{formatarHoraDoDia(p.chegada_s)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{formatarHoraDoDia(p.saida_s)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{p.paginas.toLocaleString('pt-BR')}</td>
                <td className="px-3 py-2 text-right tabular-nums text-texto-suave">{p.cliques.toLocaleString('pt-BR')}</td>
                <td className="px-3 py-2 text-right tabular-nums text-texto-suave">
                  {p.acoes.toLocaleString('pt-BR')}
                  {p.excluiu > 0 && <span className="ml-1 text-[10px] text-erro">({p.excluiu} excl.)</span>}
                </td>
                <td className="px-3 py-2 text-xs text-texto-suave">{st.online ? <PontoEstado estado={st.estado} online comTexto /> : formatarHaQuanto(p.ultimo_visto ?? p.ultimo_acesso)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

export function VisaoGeral({
  resumo,
  pessoas,
  agora,
  online,
  aoAbrirTime,
  alertas,
  aoAbrirSeguranca,
}: {
  resumo: Resumo;
  pessoas: PessoaResumo[];
  agora: PessoaOnline[];
  online: Map<string, PessoaOnline>;
  aoAbrirTime: (time: string) => void;
  alertas: Alerta[] | null;
  aoAbrirSeguranca: () => void;
}) {
  const { de, ate } = resumo;
  const expediente: Expediente = resumo.expediente ?? EXPEDIENTE_PADRAO;
  const ids = useMemo(() => new Set(pessoas.map((p) => p.id)), [pessoas]);
  const t = useMemo(() => totaisDe(pessoas), [pessoas]);
  const dias = useMemo(() => listarDias(de, ate), [de, ate]);
  const serie = useMemo(() => seriePorDia(resumo.serie, dias, ids), [resumo.serie, dias, ids]);
  const calor = useMemo(() => calorDe(resumo.calor, ids), [resumo.calor, ids]);
  const telas = useMemo(() => telasDe(resumo.telas, resumo.visitas, ids).slice(0, 10), [resumo.telas, resumo.visitas, ids]);
  const modulos = useMemo(() => modulosDe(resumo.modulos, ids).slice(0, 8), [resumo.modulos, ids]);
  const times = useMemo(() => pessoasPorTime(pessoas, ORDEM_TIMES), [pessoas]);
  const usando = agora.filter((a) => a.estado === 3).length;
  const mediaDia = t.pessoaDias ? (t.ativos / t.pessoaDias) * 60 : 0;
  const umDia = de === ate;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi rotulo="No portal agora" valor={agora.length} icone={<Radio className="h-4 w-4" />} detalhe={agora.length ? `${usando} usando · ${agora.length - usando} ocioso/2º plano` : 'ninguém online'} destaque={agora.length > 0} />
        <Kpi rotulo="Usaram o portal" valor={`${t.usaram}/${t.pessoas}`} icone={<Users className="h-4 w-4" />} detalhe={umDia ? 'pessoas no dia' : `pessoas no período · ${t.pessoaDias} pessoa-dia`} />
        <Kpi rotulo="Tempo ativo" valor={formatarHoras(t.ativos)} icone={<Timer className="h-4 w-4" />} detalhe={`ocioso ${formatarHoras(t.ociosos)} · 2º plano ${formatarHoras(t.fundo)}`} />
        <Kpi rotulo="Média por pessoa/dia" valor={mediaDia ? formatarDuracao(mediaDia) : '—'} icone={<Clock className="h-4 w-4" />} detalhe={t.chegada_s != null ? `chega ~${formatarHoraDoDia(t.chegada_s)} · sai ~${formatarHoraDoDia(t.saida_s)}` : 'sem uso registrado'} />
        <Kpi
          rotulo="Alterações de dados"
          valor={t.acoes.toLocaleString('pt-BR')}
          icone={<Database className="h-4 w-4" />}
          detalhe={`${t.criou.toLocaleString('pt-BR')} criações · ${t.editou.toLocaleString('pt-BR')} edições · ${t.excluiu.toLocaleString('pt-BR')} exclusões`}
        />
        <Kpi
          rotulo="Logins"
          valor={t.logins.toLocaleString('pt-BR')}
          icone={<LogIn className="h-4 w-4" />}
          detalhe={t.falhas ? <span className="font-medium text-erro">{t.falhas} tentativa(s) com senha errada</span> : 'nenhuma senha errada'}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <AgoraNoPortal agora={agora} de={de} ate={ate} />
        <Cartao className="lg:col-span-2">
          <CabecalhoCartao titulo="Times" descricao="Clique num time para ver cada pessoa." />
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {times.map((g) => (
              <CartaoTime key={g.time} time={g.time} pessoas={g.pessoas} online={online} aoAbrir={() => aoAbrirTime(g.time)} />
            ))}
          </div>
        </Cartao>
      </div>

      <Cartao>
        <CabecalhoCartao
          titulo={umDia ? `Uso por hora — ${formatarDia(de, true)}` : 'Uso por dia'}
          descricao={
            <>
              {umDia ? 'Minutos ativos somados de todas as pessoas, por hora do dia.' : 'Horas com o portal aberto, somando todas as pessoas: ativo (usando de fato), ocioso e em segundo plano.'}
              {avisoMedicao(de) && <span className="mt-0.5 block text-alerta">{avisoMedicao(de)}</span>}
            </>
          }
        />
        <div className="px-5 pb-4 pt-3">
          {umDia ? (
            <BarrasHora valores={ativosPorHora(resumo.calor, ids)} expediente={expediente} dia={diaDaSemana(de)} />
          ) : (
            <BarrasUso
              vazio={avisoMedicao(de) ?? 'Ainda sem tempo de uso registrado neste período.'}
              pontos={serie.map((s) => ({
                chave: s.dia,
                rotulo: formatarDia(s.dia),
                titulo: `${['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][diaDaSemana(s.dia)]}, ${formatarDia(s.dia, true)}`,
                a: s.a,
                o: s.o,
                f: s.f,
                apagado: !expediente.dias.includes(diaDaSemana(s.dia)),
                extra: [{ rotulo: 'Pessoas com uso', valor: String(s.pessoas) }],
              }))}
            />
          )}
        </div>
      </Cartao>

      <div className="grid gap-5 xl:grid-cols-5">
        <Cartao className="xl:col-span-3">
          <CabecalhoCartao titulo="Mapa de calor — quando o portal é usado" descricao="Minutos ativos por dia da semana e hora, somando todas as pessoas do período." />
          <div className="px-5 pb-4 pt-3">
            <MapaCalor mapa={calor} expediente={expediente} />
          </div>
        </Cartao>
        <Cartao className="xl:col-span-2">
          <CabecalhoCartao titulo="Telas mais usadas" descricao="Tempo ativo em cada tela e quantas vezes foi aberta." />
          <div className="px-5 pb-4 pt-3">
            <BarrasHorizontais
              itens={telas.map((x) => ({
                chave: x.rotulo,
                rotulo: (
                  <>
                    {x.rotulo} <span className="text-[11px] text-texto-fraco">· {x.modulo}</span>
                  </>
                ),
                valor: x.ativos,
                texto: formatarDuracao(x.ativos * 60),
                sub: `${x.visitas.toLocaleString('pt-BR')} abertura(s) · ${x.pessoas} pessoa(s)`,
              }))}
              vazio="Nenhuma tela registrada no período."
            />
          </div>
        </Cartao>
      </div>

      <Cartao>
        <CabecalhoCartao titulo="Pessoas" descricao="Clique no título da coluna para ordenar e no nome para ver tudo da pessoa. Uso real = parte do tempo com o portal aberto em que a pessoa estava interagindo." />
        <Ranking pessoas={pessoas} online={online} de={de} ate={ate} />
      </Cartao>

      <div className="grid gap-5 xl:grid-cols-5">
        <Cartao className="xl:col-span-2">
          <CabecalhoCartao titulo="O que foi alterado" descricao="Registros criados, editados e excluídos por módulo (auditoria do banco)." />
          <div className="px-5 pb-4 pt-3">
            <BarrasHorizontais
              itens={modulos.map((m) => ({
                chave: m.modulo,
                rotulo: m.modulo,
                valor: m.total,
                texto: m.total.toLocaleString('pt-BR'),
                sub: [m.criou && `${m.criou.toLocaleString('pt-BR')} criados`, m.editou && `${m.editou.toLocaleString('pt-BR')} editados`, m.excluiu && `${m.excluiu.toLocaleString('pt-BR')} excluídos`, m.outros && `${m.outros} outros`].filter(Boolean).join(' · '),
              }))}
              vazio="Nenhuma alteração de dados no período."
            />
          </div>
        </Cartao>
        <Cartao className="xl:col-span-3">
          <CabecalhoCartao
            titulo={
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-marca-700" /> Alertas recentes
              </span>
            }
            descricao="Senhas erradas, uso fora do expediente, aparelho/IP novo, exclusões em massa, exportações."
            acoes={
              <button type="button" onClick={aoAbrirSeguranca} className="text-xs font-medium text-marca-700 hover:underline">
                Ver segurança
              </button>
            }
          />
          {alertas ? <ListaAlertas alertas={alertas} de={de} ate={ate} limite={6} /> : <p className="px-5 py-6 text-sm text-texto-fraco">Calculando…</p>}
        </Cartao>
      </div>
    </div>
  );
}
