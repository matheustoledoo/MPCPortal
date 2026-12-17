'use client';

import { useMemo } from 'react';

import Link from 'next/link';
import { ChevronRight, MessageCircle, MousePointerClick, ShieldAlert } from 'lucide-react';

import { CabecalhoCartao, Cartao, Selo, cn } from '@/components/ui';
import { rotuloRole } from '@/lib/permissoes';
import {
  EXPEDIENTE_PADRAO,
  diaDaSemana,
  formatarDia,
  formatarDuracao,
  formatarHaQuanto,
  formatarHoraDoDia,
  formatarHoras,
  listarDias,
  rotuloRota,
} from '@/lib/monitoramento';
import {
  aproveitamento,
  faixaDe,
  linkPessoa,
  mediaAtivaPorDia,
  pessoasPorTime,
  seriePorDia,
  serieDaPessoa,
  telasDe,
  totaisDe,
  type PessoaOnline,
  type PessoaResumo,
  type Resumo,
} from '@/lib/monitoramento-painel';

import { ORDEM_TIMES, rotuloTime, statusAoVivo } from './VisaoGeral';
import { Avatar, BarraEstados, BarrasUso, FaixaDia, Kpi, MiniBarras, PontoEstado } from './Visuais';

function CartaoPessoa({ p, resumo, dias, online }: { p: PessoaResumo; resumo: Resumo; dias: string[]; online: Map<string, PessoaOnline> }) {
  const st = statusAoVivo(p, online);
  const faixa = useMemo(() => faixaDe(resumo.faixas, p.id), [resumo.faixas, p.id]);
  const serie = useMemo(() => serieDaPessoa(resumo.serie, dias, p.id), [resumo.serie, dias, p.id]);
  const telas = useMemo(() => telasDe(resumo.telas.filter((t) => t.u === p.id), resumo.visitas.filter((v) => v.u === p.id)).slice(0, 3), [resumo.telas, resumo.visitas, p.id]);
  const ap = aproveitamento(p);
  const ultimoDia = resumo.ate;

  return (
    <Link
      href={linkPessoa(p.id, resumo.de, resumo.ate)}
      className={cn('group flex flex-col rounded-xl border bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-marca-300 hover:shadow-md', st.online ? 'border-green-200' : 'border-borda')}
    >
      <div className="flex items-start gap-3">
        <Avatar nome={p.nome} online={st.online} estado={st.estado} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-texto group-hover:text-marca-700">{p.nome}</p>
          <p className="truncate text-xs text-texto-fraco">
            {p.cargo || rotuloRole(p.role)}
            {!p.ativo && ' · desativado'}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-texto-fraco transition group-hover:translate-x-0.5 group-hover:text-marca-700" />
      </div>

      <div className="mt-2 min-h-[2.25rem] text-xs">
        {st.online ? (
          <>
            <PontoEstado estado={st.estado} online comTexto />
            <p className="mt-0.5 truncate text-texto-suave">em {rotuloRota(st.rota)}</p>
          </>
        ) : (
          <p className="text-texto-suave">
            <PontoEstado estado={null} online={false} /> <span className="ml-1">Offline · visto {formatarHaQuanto(p.ultimo_visto ?? p.ultimo_acesso)}</span>
          </p>
        )}
      </div>

      <div className="mt-2">
        <p className="mb-1 text-[10px] font-medium tracking-wide text-texto-fraco uppercase">{formatarDia(ultimoDia, true)} em blocos de 15 min</p>
        <FaixaDia blocos={faixa} />
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2">
        <div>
          <dt className="text-[10px] tracking-wide text-texto-fraco uppercase">Ativo</dt>
          <dd className="text-sm font-semibold tabular-nums text-texto">{formatarDuracao(p.ativos * 60)}</dd>
        </div>
        <div>
          <dt className="text-[10px] tracking-wide text-texto-fraco uppercase">Média/dia</dt>
          <dd className="text-sm font-semibold tabular-nums text-texto">{p.dias ? formatarDuracao(mediaAtivaPorDia(p) * 60) : '—'}</dd>
        </div>
        <div>
          <dt className="text-[10px] tracking-wide text-texto-fraco uppercase">Uso real</dt>
          <dd className="text-sm font-semibold tabular-nums text-texto">{ap == null ? '—' : `${Math.round(ap * 100)}%`}</dd>
        </div>
        <div>
          <dt className="text-[10px] tracking-wide text-texto-fraco uppercase">Chegada</dt>
          <dd className="text-sm tabular-nums text-texto-suave">{formatarHoraDoDia(p.chegada_s)}</dd>
        </div>
        <div>
          <dt className="text-[10px] tracking-wide text-texto-fraco uppercase">Saída</dt>
          <dd className="text-sm tabular-nums text-texto-suave">{formatarHoraDoDia(p.saida_s)}</dd>
        </div>
        <div>
          <dt className="text-[10px] tracking-wide text-texto-fraco uppercase">Alterações</dt>
          <dd className="text-sm tabular-nums text-texto-suave">{p.acoes.toLocaleString('pt-BR')}</dd>
        </div>
      </dl>

      <BarraEstados a={p.ativos} o={p.ociosos} f={p.fundo} className="mt-3" />

      {dias.length > 1 && (
        <div className="mt-3">
          <p className="mb-1 text-[10px] font-medium tracking-wide text-texto-fraco uppercase">Ativo por dia</p>
          <MiniBarras valores={serie} rotulos={dias.map((d) => formatarDia(d))} />
        </div>
      )}

      <div className="mt-3 flex-1">
        <p className="mb-1 text-[10px] font-medium tracking-wide text-texto-fraco uppercase">Onde passou mais tempo</p>
        {telas.length === 0 ? (
          <p className="text-xs text-texto-fraco">Sem telas registradas.</p>
        ) : (
          <ul className="space-y-0.5">
            {telas.map((t) => (
              <li key={t.rotulo} className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate text-texto-suave">{t.rotulo}</span>
                <span className="shrink-0 tabular-nums text-texto">{formatarDuracao(t.ativos * 60)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-borda pt-2 text-[11px] text-texto-fraco">
        <span>{p.logins} login(s)</span>
        <span className="inline-flex items-center gap-0.5">
          <MousePointerClick className="h-3 w-3" /> {p.cliques.toLocaleString('pt-BR')}
        </span>
        <span className="inline-flex items-center gap-0.5">
          <MessageCircle className="h-3 w-3" /> {p.mensagens.toLocaleString('pt-BR')}
        </span>
        {p.falhas > 0 && (
          <span className="inline-flex items-center gap-0.5 font-medium text-erro">
            <ShieldAlert className="h-3 w-3" /> {p.falhas} senha(s) errada(s)
          </span>
        )}
        {p.excluiu > 0 && <span className="font-medium text-erro">{p.excluiu} exclusão(ões)</span>}
      </div>
    </Link>
  );
}

function BlocoTime({ time, pessoas, resumo, dias, online, detalhado }: { time: string; pessoas: PessoaResumo[]; resumo: Resumo; dias: string[]; online: Map<string, PessoaOnline>; detalhado: boolean }) {
  const ids = useMemo(() => new Set(pessoas.map((p) => p.id)), [pessoas]);
  const t = useMemo(() => totaisDe(pessoas), [pessoas]);
  const serie = useMemo(() => seriePorDia(resumo.serie, dias, ids), [resumo.serie, dias, ids]);
  const expediente = resumo.expediente ?? EXPEDIENTE_PADRAO;
  const onlineAgora = pessoas.filter((p) => online.has(p.id)).length;
  const ordenadas = [...pessoas].sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)) || b.ativos - a.ativos || a.nome.localeCompare(b.nome));
  const mediaDia = t.pessoaDias ? (t.ativos / t.pessoaDias) * 60 : 0;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold text-texto">{rotuloTime(time)}</h2>
        <Selo>{pessoas.length} pessoa(s)</Selo>
        {onlineAgora > 0 && <Selo tom="sucesso">{onlineAgora} online agora</Selo>}
      </div>
      {detalhado && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Kpi rotulo="Tempo ativo do time" valor={formatarHoras(t.ativos)} detalhe={`ocioso ${formatarHoras(t.ociosos)}`} />
            <Kpi rotulo="Média por pessoa/dia" valor={mediaDia ? formatarDuracao(mediaDia) : '—'} detalhe={`${t.pessoaDias} pessoa-dia com uso`} />
            <Kpi rotulo="Chegada · saída" valor={t.chegada_s != null ? `${formatarHoraDoDia(t.chegada_s)}–${formatarHoraDoDia(t.saida_s)}` : '—'} detalhe="média do time" />
            <Kpi rotulo="Alterações" valor={t.acoes.toLocaleString('pt-BR')} detalhe={`${t.criou} criações · ${t.editou} edições · ${t.excluiu} exclusões`} />
            <Kpi rotulo="Logins" valor={t.logins} detalhe={t.falhas ? <span className="text-erro">{t.falhas} senha(s) errada(s)</span> : `${t.paginas.toLocaleString('pt-BR')} telas abertas`} />
          </div>
          {dias.length > 1 && (
            <Cartao>
              <CabecalhoCartao titulo={`Uso por dia — ${rotuloTime(time)}`} descricao="Somando as pessoas do time." />
              <div className="px-5 pb-4 pt-3">
                <BarrasUso
                  altura={110}
                  pontos={serie.map((s) => ({
                    chave: s.dia,
                    rotulo: formatarDia(s.dia),
                    titulo: formatarDia(s.dia, true),
                    a: s.a,
                    o: s.o,
                    f: s.f,
                    apagado: !expediente.dias.includes(diaDaSemana(s.dia)),
                    extra: [{ rotulo: 'Pessoas com uso', valor: String(s.pessoas) }],
                  }))}
                />
              </div>
            </Cartao>
          )}
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {ordenadas.map((p) => (
          <CartaoPessoa key={p.id} p={p} resumo={resumo} dias={dias} online={online} />
        ))}
      </div>
    </section>
  );
}

export function VisaoTimes({
  resumo,
  pessoas,
  online,
  time,
  aoEscolher,
}: {
  resumo: Resumo;
  pessoas: PessoaResumo[];
  online: Map<string, PessoaOnline>;
  time: string | null;
  aoEscolher: (time: string | null) => void;
}) {
  const dias = useMemo(() => listarDias(resumo.de, resumo.ate), [resumo.de, resumo.ate]);
  const times = useMemo(() => pessoasPorTime(pessoas, ORDEM_TIMES), [pessoas]);
  const escolhido = time ? times.find((g) => g.time === time) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Times">
        <button
          type="button"
          role="tab"
          aria-selected={!time}
          onClick={() => aoEscolher(null)}
          className={cn('rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-inset transition-colors', !time ? 'bg-marca-700 text-white ring-marca-700' : 'bg-white text-texto-suave ring-borda hover:ring-marca-300')}
        >
          Todos os times <span className="ml-1 text-xs opacity-80">{pessoas.length}</span>
        </button>
        {times.map((g) => {
          const on = time === g.time;
          const n = g.pessoas.filter((p) => online.has(p.id)).length;
          return (
            <button
              key={g.time}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => aoEscolher(g.time)}
              className={cn('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-inset transition-colors', on ? 'bg-marca-700 text-white ring-marca-700' : 'bg-white text-texto-suave ring-borda hover:ring-marca-300')}
            >
              {rotuloTime(g.time)}
              <span className="text-xs opacity-80">{g.pessoas.length}</span>
              {n > 0 && <span className={cn('h-1.5 w-1.5 rounded-full', on ? 'bg-white' : 'bg-sucesso')} aria-label={`${n} online`} />}
            </button>
          );
        })}
      </div>

      {escolhido ? (
        <BlocoTime time={escolhido.time} pessoas={escolhido.pessoas} resumo={resumo} dias={dias} online={online} detalhado />
      ) : time ? (
        <p className="text-sm text-texto-fraco">Ninguém neste time.</p>
      ) : (
        times.map((g) => <BlocoTime key={g.time} time={g.time} pessoas={g.pessoas} resumo={resumo} dias={dias} online={online} detalhado={false} />)
      )}
    </div>
  );
}
