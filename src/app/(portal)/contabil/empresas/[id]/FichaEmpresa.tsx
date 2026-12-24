'use client';

import { useMemo, useState } from 'react';

import Link from 'next/link';
import {
  ArrowLeft,
  Calculator,
  ClipboardList,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  History,
  KanbanSquare,
  Link2,
  Printer,
  StickyNote,
} from 'lucide-react';

import { BlocoComercial } from '@/components/comercial/BlocoComercial';
import { Anel, BarrasSimples } from '@/components/contabil/Graficos';
import { Botao, CabecalhoCartao, Cartao, cn, useAvisos } from '@/components/ui';
import {
  categoriaDe,
  formatarCnpjContabil,
  textoDoValor,
  tomDoStatus,
  valorDaCelula,
  type AcessoContabil,
  type CategoriaContabil,
  type ColunaContabil,
  type LinhaContabil,
  type TipoAba,
  type ValorCelula,
} from '@/lib/contabil';
import {
  MESES_CURTOS,
  MESES_EXTENSO,
  classificarConciliacao,
  classificarFechamento,
  competencias,
  entraNoMes,
  type ClasseConciliacao,
  type ClasseFechamento,
} from '@/lib/contabil-painel';
import { MOLDES, periodosDoAno, rotuloMes } from '@/lib/contabil-mes';
import { abrirParaImprimir, agoraBr, esc } from '@/lib/impressao';

export interface DadosFicha {
  empresa: {
    id: string;
    codigo: string | null;
    razao_social: string;
    cnpj: string | null;
    responsavel: string | null;
    categoria: CategoriaContabil;
    cor: string | null;
    legalizacao_id: string | null;
    created_at: string;
    updated_at: string;
  };
  abas: {
    aba: { id: string; nome: string; tipo: TipoAba };
    colunas: Pick<ColunaContabil, 'chave' | 'rotulo' | 'tipo' | 'grupo' | 'campo_empresa' | 'referencia' | 'formula'>[];
    linhas: { id: string; dados: Record<string, ValorCelula>; notas: Record<string, string>; updated_at: string }[];
  }[];
  historico: {
    quando: string;
    quem: string;
    acao: string;
    aba: string | null;
    mudancas: { chave: string; rotulo: string; antes: ValorCelula; depois: ValorCelula }[];
    campos: string[] | null;
  }[];
  legalizacao: {
    id: string;
    razao_social: string;
    cidade: string | null;
    tributacao: string | null;
    situacao: string | null;
    status: string | null;
    data_inicio: string | null;
    data_saida: string | null;
    alvara: string | null;
    avcb_clcb_validade: string | null;
    vigilancia_sanitaria_validade: string | null;
    processos_abertos: number | null;
    processo_proximo_prazo: string | null;
    socio: string | null;
    seguimento: string | null;
  } | null;
  acesso: AcessoContabil;
  /** Mês da ficha (AAAA-MM) e valores do ano por período. */
  competencia?: string;
  serie?: { aba: string; periodo: string; dados: Record<string, ValorCelula> }[];
  obrigacoes?: { id: string; titulo: string; vencimento: string; status: string; responsavel: string | null }[];
}

/**
 * A ficha mostra o ano do mês escolhido. Os blocos "mês a mês" foram escritos
 * sobre as colunas fech_AAAA_MM / fat_AAAA_MM: aqui elas são remontadas a
 * partir da série do ano (os mesmos valores da planilha de cada mês).
 */
function comSerie(f: DadosFicha): DadosFicha {
  if (!f.competencia || !f.serie) return f;
  const ano = Number(f.competencia.slice(0, 4));
  const copia: DadosFicha = { ...f, abas: f.abas.map((a) => ({ ...a, colunas: [...a.colunas], linhas: [...a.linhas] })) };
  const montar = (abaId: string, molde: (typeof MOLDES)['fechamento']) => {
    const a = copia.abas.find((x) => x.aba.id === abaId || (abaId === 'matriz' && x.aba.tipo === 'matriz'));
    if (!a || !a.colunas.some((c) => c.chave === molde.coluna)) return;
    const extra: Record<string, ValorCelula> = {};
    for (const p of f.serie!) {
      if (p.aba !== a.aba.id || !/^\d{4}-\d{2}$/.test(p.periodo)) continue;
      const v = p.dados[molde.coluna];
      if (v !== undefined && v !== null && v !== '') extra[molde.chave(p.periodo)] = v;
    }
    a.colunas = [
      ...a.colunas,
      ...periodosDoAno('mensal', ano).map((p) => ({ chave: molde.chave(p), rotulo: molde.rotulo(p), tipo: molde.tipo, grupo: molde.grupo(p), campo_empresa: null, referencia: null, formula: null })),
    ];
    if (a.linhas[0]) a.linhas[0] = { ...a.linhas[0], dados: { ...a.linhas[0].dados, ...extra } };
  };
  montar('matriz', MOLDES.fechamento);
  montar('faturamento', MOLDES.faturamento);
  return copia;
}

export interface ProcessoFicha {
  id: string;
  tipo_servico: string | null;
  status: string | null;
  orgao: string | null;
  protocolo: string | null;
  prazo: string | null;
  responsavel: string | null;
}

export interface TarefaFicha {
  id: string;
  titulo: string;
  status: string;
  vencimento: string | null;
  prioridade: string | null;
}

const COR_FECH: Record<ClasseFechamento, string> = {
  encerrado: 'bg-sucesso text-white',
  andamento: 'bg-info text-white',
  pendente: 'bg-alerta text-white',
  vazio: 'bg-slate-100 text-texto-fraco',
  fora: 'bg-slate-50 text-texto-fraco',
};
const COR_CONC: Record<ClasseConciliacao, string> = {
  ok: 'border-green-200 bg-sucesso-suave text-sucesso',
  na: 'border-slate-200 bg-slate-50 text-texto-suave',
  pendente: 'border-amber-200 bg-alerta-suave text-alerta',
  atencao: 'border-amber-200 bg-alerta-suave text-alerta',
  vazio: 'border-dashed border-borda bg-white text-texto-fraco',
};

const dataBr = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const brlCurto = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: v >= 10000 ? 0 : 2 });

/** Linha "da matriz" no formato da planilha, para reaproveitar as regras de exibição. */
function comoLinha(dados: Record<string, ValorCelula>, e: DadosFicha['empresa']): LinhaContabil {
  return { id: e.id, linha_id: null, empresa_id: e.id, legalizacao_id: e.legalizacao_id, codigo: e.codigo, razao_social: e.razao_social, cnpj: e.cnpj, responsavel: e.responsavel, categoria: e.categoria, cor: e.cor, dados, notas: {}, updated_at: e.updated_at };
}

export function FichaEmpresa({
  ficha: fichaBanco,
  processos,
  tarefas,
  podeLegalizacao,
  comercial = null,
}: {
  ficha: DadosFicha;
  processos: ProcessoFicha[] | null;
  tarefas: TarefaFicha[] | null;
  podeLegalizacao: boolean;
  /** Propostas e simulações da empresa; null = sem acesso ao Comercial. */
  comercial?: { editar: boolean } | null;
}) {
  const { avisar } = useAvisos();
  const ficha = useMemo(() => comSerie(fichaBanco), [fichaBanco]);
  const mesFicha = ficha.competencia ?? null;
  const e = ficha.empresa;
  const cat = categoriaDe(e.categoria);
  const matriz = ficha.abas.find((a) => a.aba.tipo === 'matriz');
  const dadosMatriz = matriz?.linhas[0]?.dados ?? {};
  const linhaMatriz = comoLinha(dadosMatriz, e);
  const comps = competencias(matriz?.colunas ?? []);
  const conciliacoes = (matriz?.colunas ?? []).filter((c) => c.chave.startsWith('conc_'));
  const faturamento = ficha.abas.find((a) => a.aba.id === 'faturamento');
  const dadosFat = faturamento?.linhas[0]?.dados ?? {};
  const mesesFat = (faturamento?.colunas ?? []).filter((c) => /^fat_\d{4}_\d{2}$/.test(c.chave));
  const totalFat = mesesFat.reduce((s, c) => s + (typeof dadosFat[c.chave] === 'number' ? (dadosFat[c.chave] as number) : 0), 0);
  const fechados = comps.filter((c) => classificarFechamento(dadosMatriz[c.chave]) === 'encerrado').length;
  const contaveis = comps.filter((c) => entraNoMes(linhaMatriz, c.chave)).length;
  const concOk = conciliacoes.filter((c) => classificarConciliacao(dadosMatriz[c.chave]) === 'ok').length;
  const concAplic = conciliacoes.filter((c) => classificarConciliacao(dadosMatriz[c.chave]) !== 'na').length;
  const notas = Object.entries(matriz?.linhas[0]?.notas ?? {});
  const [verTudoHist, setVerTudoHist] = useState(false);

  const historico = useMemo(() => ficha.historico.filter((h) => h.mudancas.length > 0 || h.acao === 'INSERT'), [ficha.historico]);
  const nomeAba = (id: string | null) => ficha.abas.find((a) => a.aba.id === id)?.aba.nome ?? '';

  function copiarCnpj() {
    if (!e.cnpj) return;
    void navigator.clipboard?.writeText(formatarCnpjContabil(e.cnpj)).then(() => avisar('sucesso', 'CNPJ copiado.'));
  }

  function imprimir() {
    const secoes = ficha.abas
      .filter((a) => a.colunas.length && a.linhas.length)
      .map((a) => {
        const linhas = a.linhas
          .map((l) =>
            a.colunas
              .map((c) => {
                const v = valorDaCelula(comoLinha(l.dados, e), c as ColunaContabil);
                return v === null || v === '' ? '' : `<tr><td class="k">${esc(c.rotulo)}</td><td>${esc(textoDoValor(c, v))}</td></tr>`;
              })
              .join(''),
          )
          .join('<tr><td colspan="2"></td></tr>');
        return linhas ? `<h2>${esc(a.aba.nome)}</h2><table>${linhas}</table>` : '';
      })
      .join('');
    const ok = abrirParaImprimir(
      `Ficha — ${e.razao_social}`,
      `<div class="marca">META PLANO · CONTÁBIL</div><h1>${esc(e.razao_social)}</h1>
       <p class="sub">${esc([e.codigo ? `Código ${e.codigo}` : '', formatarCnpjContabil(e.cnpj), cat.rotulo, e.responsavel ? `Responsável: ${e.responsavel}` : ''].filter(Boolean).join(' · '))}<br>Gerado em ${esc(agoraBr())}</p>${secoes}`,
    );
    if (!ok) avisar('erro', 'O navegador bloqueou a janela de impressão.');
  }

  return (
    <>
      {/* Cabeçalho da empresa */}
      <div className="border-b border-borda bg-white px-5 py-5 sm:px-7">
        <Link href={mesFicha ? `/contabil?mes=${mesFicha}` : '/contabil'} className="sem-impressao mb-3 inline-flex items-center gap-1 text-xs font-medium text-texto-suave hover:text-marca-700">
          <ArrowLeft className="h-3.5 w-3.5" /> Planilha do Contábil{mesFicha ? ` · ${rotuloMes(mesFicha)}` : ''}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-sm" style={{ background: e.categoria === 'ativa' ? '#9b1c24' : cat.cor }}>
              {e.razao_social.replace(/^[\d.\s]+/, '').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('')}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold leading-tight text-texto">{e.razao_social}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: cat.fundo === 'transparent' ? '#dcfce7' : cat.fundo, color: cat.cor }}>{cat.rotulo}</span>
                {['tributacao', 'porte', 'prioridade', 'movimento', 'volume'].map((k) =>
                  dadosMatriz[k] ? (
                    <span key={k} className={cn('rounded-full px-2 py-0.5 font-semibold', k === 'tributacao' ? 'bg-info-suave text-info' : tomDoStatus(dadosMatriz[k]) || 'bg-slate-100 text-texto-suave')}>
                      {String(dadosMatriz[k])}
                    </span>
                  ) : null,
                )}
                {e.codigo && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-texto-suave">#{e.codigo}</span>}
                {e.cnpj && (
                  <button type="button" onClick={copiarCnpj} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium tabular-nums text-texto-suave hover:bg-slate-200" title="Copiar CNPJ">
                    {formatarCnpjContabil(e.cnpj)} <Copy className="h-3 w-3" />
                  </button>
                )}
                {e.responsavel && <span className="text-texto-suave">Responsável: <strong className="text-texto">{e.responsavel}</strong></span>}
              </div>
              {(dadosMatriz.atividade || dadosMatriz.municipio) && (
                <p className="mt-1.5 text-xs text-texto-suave">{[dadosMatriz.atividade, dadosMatriz.municipio && `${dadosMatriz.municipio}${dadosMatriz.uf ? `/${dadosMatriz.uf}` : ''}`].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          </div>
          <div className="sem-impressao flex flex-wrap gap-2">
            <Link href={`/contabil?empresa=${e.id}${mesFicha ? `&mes=${mesFicha}` : ''}`} className="inline-flex items-center gap-1.5 rounded-lg bg-marca-700 px-3 py-2 text-sm font-medium text-white hover:bg-marca-800">
              <FileSpreadsheet className="h-4 w-4" /> Abrir na planilha
            </Link>
            <Link href="/contabil/ganho-de-capital" className="inline-flex items-center gap-1.5 rounded-lg border border-borda bg-white px-3 py-2 text-sm font-medium text-texto hover:bg-slate-50">
              <Calculator className="h-4 w-4" /> Ganho de capital
            </Link>
            <Botao variante="secundario" onClick={imprimir}>
              <Printer className="h-4 w-4" /> Imprimir ficha
            </Botao>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-5 sm:p-7">
        {/* Resumo */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Cartao className="flex items-center gap-4 p-5">
            <Anel valor={contaveis ? fechados / contaveis : 0} tamanho={58} espessura={6} />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-texto-suave">Fechamentos do ano</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-texto">{fechados} de {contaveis}</p>
              <p className="text-xs text-texto-suave">meses encerrados</p>
            </div>
          </Cartao>
          <Cartao className="flex items-center gap-4 p-5">
            <Anel valor={concAplic ? concOk / concAplic : 0} tamanho={58} espessura={6} cor="text-info" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-texto-suave">Conciliações</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-texto">{concOk} de {concAplic}</p>
              <p className="text-xs text-texto-suave">OK entre as que se aplicam</p>
            </div>
          </Cartao>
          <Cartao className="p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-texto-suave">Faturamento lançado</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-texto">{faturamento ? brlCurto(totalFat) : '—'}</p>
            <p className="mt-1 text-xs text-texto-suave">{faturamento ? `${mesesFat.filter((c) => typeof dadosFat[c.chave] === 'number' && dadosFat[c.chave] !== 0).length} mês(es) com valor` : 'Aba Faturamento não liberada'}</p>
          </Cartao>
          <Cartao className="p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-texto-suave">No escritório desde</p>
            <p className="mt-2 text-2xl font-semibold text-texto">{dadosMatriz.inicio ? textoDoValor({ tipo: 'mes', campo_empresa: null }, dadosMatriz.inicio) : '—'}</p>
            <p className="mt-1 text-xs text-texto-suave">
              {dadosMatriz.saida ? `Saída: ${textoDoValor({ tipo: 'mes', campo_empresa: null }, dadosMatriz.saida)}` : dadosMatriz.data_abertura ? `Abertura: ${dataBr(String(dadosMatriz.data_abertura))}` : ' '}
            </p>
          </Cartao>
        </div>

        {/* Linha do ano */}
        {comps.length > 0 && (
          <Cartao>
            <CabecalhoCartao titulo={`Posição do fechamento — ${comps[0].ano}`} descricao="Como cada competência está marcada na matriz." />
            <div className="grid grid-cols-4 gap-2 p-5 sm:grid-cols-6 lg:grid-cols-12">
              {comps.map((c) => {
                const v = String(dadosMatriz[c.chave] ?? '');
                const k = classificarFechamento(v);
                const conta = k !== 'vazio' || entraNoMes(linhaMatriz, c.chave);
                return (
                  <div key={c.chave} className={cn('rounded-lg px-2 py-2.5 text-center', conta ? COR_FECH[k] : 'bg-slate-50 text-texto-fraco')} title={`${MESES_EXTENSO[c.mes - 1]}: ${v || 'sem marcação'}`}>
                    <p className="text-[11px] font-semibold uppercase">{MESES_CURTOS[c.mes - 1]}</p>
                    <p className="mt-0.5 truncate text-[10px] opacity-90">{v ? v.replace('Sem movimento/ ', 'S/M ') : conta ? '—' : 'fora do período'}</p>
                  </div>
                );
              })}
            </div>
          </Cartao>
        )}

        <div className="grid gap-5 xl:grid-cols-3">
          <div className="space-y-5 xl:col-span-2">
            {conciliacoes.length > 0 && (
              <Cartao>
                <CabecalhoCartao titulo={mesFicha ? `Conciliações de ${rotuloMes(mesFicha)}` : 'Conciliações mensais'} descricao="OK · NA/SM (não se aplica / sem movimento) · pendente ou anotação que pede atenção." />
                <div className="grid gap-2 p-5 sm:grid-cols-2 lg:grid-cols-3">
                  {conciliacoes.map((c) => {
                    const v = String(dadosMatriz[c.chave] ?? '');
                    const k = classificarConciliacao(v);
                    return (
                      <div key={c.chave} className={cn('flex items-center justify-between gap-2 rounded-lg border px-3 py-2', COR_CONC[k])}>
                        <span className="truncate text-xs text-texto">{c.rotulo}</span>
                        <span className="shrink-0 text-[11px] font-semibold">{v || '—'}</span>
                      </div>
                    );
                  })}
                </div>
              </Cartao>
            )}

            {faturamento && mesesFat.length > 0 && (
              <Cartao>
                <CabecalhoCartao titulo={`Faturamento lançado — ${mesesFat[0].chave.slice(4, 8)}`} descricao={`Total ${brlCurto(totalFat)}. Valores da aba Faturamento.`} />
                <div className="px-5 pb-4 pt-3">
                  <BarrasSimples
                    altura={120}
                    itens={mesesFat.map((c) => ({ chave: c.chave, rotulo: MESES_CURTOS[Number(c.chave.slice(-2)) - 1], valor: typeof dadosFat[c.chave] === 'number' ? (dadosFat[c.chave] as number) : 0 }))}
                    formatar={brlCurto}
                  />
                </div>
              </Cartao>
            )}

            {ficha.abas
              .filter((a) => a.colunas.length > 0 && a.linhas.length > 0 && a.aba.id !== 'faturamento')
              .map((a) => (
                <SecaoAba key={a.aba.id} aba={a} empresa={e} />
              ))}
          </div>

          <div className="space-y-5">
            {notas.length > 0 && (
              <Cartao>
                <CabecalhoCartao titulo={<span className="inline-flex items-center gap-1.5"><StickyNote className="h-4 w-4 text-alerta" /> Notas da planilha</span>} />
                <ul className="divide-y divide-borda">
                  {notas.map(([k, n]) => (
                    <li key={k} className="px-5 py-3 text-xs">
                      <p className="font-semibold text-texto-suave">{matriz?.colunas.find((c) => c.chave === k)?.rotulo ?? k}</p>
                      <p className="mt-0.5 whitespace-pre-line text-texto">{n}</p>
                    </li>
                  ))}
                </ul>
              </Cartao>
            )}

            <Cartao>
              <CabecalhoCartao
                titulo={<span className="inline-flex items-center gap-1.5"><Link2 className="h-4 w-4 text-marca-600" /> Legalização</span>}
                acoes={ficha.legalizacao && podeLegalizacao ? <Link href={`/legalizacao?empresa=${ficha.legalizacao.id}`} className="text-xs font-medium text-marca-700 hover:underline">Abrir</Link> : undefined}
              />
              {!e.legalizacao_id ? (
                <p className="px-5 py-4 text-sm text-texto-suave">Esta empresa não está ligada a um cadastro da Legalização (o vínculo é feito pelo CNPJ).</p>
              ) : !ficha.legalizacao ? (
                <p className="px-5 py-4 text-sm text-texto-suave">Ligada à Legalização. Os dados de lá não estão liberados para você.</p>
              ) : (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 px-5 py-4 text-xs">
                  <Info rotulo="Situação" valor={ficha.legalizacao.situacao === 'ativa' ? 'Ativa' : ficha.legalizacao.situacao === 'inativa' ? 'Inativa' : ficha.legalizacao.situacao} destaque={ficha.legalizacao.situacao !== 'ativa' && e.categoria !== 'baixada' && e.categoria !== 'transferida'} />
                  <Info rotulo="Status" valor={ficha.legalizacao.status} />
                  <Info rotulo="Cidade" valor={ficha.legalizacao.cidade} />
                  <Info rotulo="Tributação" valor={ficha.legalizacao.tributacao} />
                  <Info rotulo="Início" valor={dataBr(ficha.legalizacao.data_inicio)} />
                  <Info rotulo="Alvará" valor={ficha.legalizacao.alvara} />
                  <Info rotulo="AVCB/CLCB" valor={dataBr(ficha.legalizacao.avcb_clcb_validade)} />
                  <Info rotulo="Vig. Sanitária" valor={dataBr(ficha.legalizacao.vigilancia_sanitaria_validade)} />
                  <Info rotulo="Sócio" valor={ficha.legalizacao.socio} />
                  <Info rotulo="Segmento" valor={ficha.legalizacao.seguimento} />
                </dl>
              )}
            </Cartao>

            {processos && (
              <Cartao>
                <CabecalhoCartao titulo={<span className="inline-flex items-center gap-1.5"><ClipboardList className="h-4 w-4 text-marca-600" /> Controle Legalização</span>} />
                {processos.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-texto-suave">Nenhum processo para esta empresa.</p>
                ) : (
                  <ul className="divide-y divide-borda">
                    {processos.map((p) => (
                      <li key={p.id}>
                        <Link href={`/controle-legalizacao?processo=${p.id}`} className="flex items-center gap-2 px-5 py-2.5 text-xs hover:bg-superficie">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-texto">{p.tipo_servico ?? 'Processo'}</span>
                            <span className="block truncate text-texto-suave">{[p.orgao, p.protocolo, p.prazo ? `prazo ${dataBr(p.prazo)}` : null].filter(Boolean).join(' · ')}</span>
                          </span>
                          {p.status && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold', tomDoStatus(p.status) || 'bg-slate-100')}>{p.status}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
            )}

            {tarefas && (
              <Cartao>
                <CabecalhoCartao
                  titulo={<span className="inline-flex items-center gap-1.5"><KanbanSquare className="h-4 w-4 text-marca-600" /> Tarefas</span>}
                  acoes={<Link href="/tarefas?nova=1" className="text-xs font-medium text-marca-700 hover:underline">Nova tarefa</Link>}
                />
                {tarefas.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-texto-suave">Nenhuma tarefa ligada a esta empresa.</p>
                ) : (
                  <ul className="divide-y divide-borda">
                    {tarefas.map((t) => (
                      <li key={t.id}>
                        <Link href={`/tarefas?tarefa=${t.id}`} className="flex items-center gap-2 px-5 py-2.5 text-xs hover:bg-superficie">
                          <span className={cn('min-w-0 flex-1 truncate font-medium', t.status === 'concluida' ? 'text-texto-fraco line-through' : 'text-texto')}>{t.titulo}</span>
                          {t.vencimento && <span className="shrink-0 tabular-nums text-texto-suave">{dataBr(t.vencimento)}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
            )}

            {comercial && e.legalizacao_id && <BlocoComercial empresa={e.legalizacao_id} podeEditar={comercial.editar} className="p-4 shadow-sm" />}

            <Cartao>
              <CabecalhoCartao titulo={<span className="inline-flex items-center gap-1.5"><History className="h-4 w-4 text-marca-600" /> Histórico de alterações</span>} descricao="Quem mudou o quê, nas colunas que você vê." />
              {historico.length === 0 ? (
                <p className="px-5 py-4 text-sm text-texto-suave">Nenhuma alteração registrada desde a importação.</p>
              ) : (
                <ol className="relative space-y-4 px-5 py-4">
                  {(verTudoHist ? historico : historico.slice(0, 8)).map((h, i) => (
                    <li key={i} className="relative pl-5">
                      <span className="absolute left-0 top-1.5 h-2 w-2 rounded-full bg-marca-500 ring-4 ring-marca-50" />
                      <p className="text-xs text-texto">
                        <strong>{h.quem}</strong> <span className="text-texto-suave">· {new Date(h.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })}</span>
                      </p>
                      <p className="text-[11px] text-texto-fraco">
                        {h.acao === 'INSERT' ? `Criou o registro em ${nomeAba(h.aba) || 'Contábil'}${h.mudancas.length ? ` com ${h.mudancas.length} campo(s) preenchido(s)` : ''}` : `Alterou ${nomeAba(h.aba) || 'Contábil'}`}
                      </p>
                      {h.acao !== 'INSERT' && h.mudancas.length > 0 && (
                        <ul className="mt-1 space-y-0.5">
                          {h.mudancas.slice(0, 6).map((m) => (
                            <li key={m.chave} className="text-[11px] text-texto-suave">
                              <span className="font-medium text-texto">{m.rotulo}</span>: <span className="line-through opacity-70">{String(m.antes ?? '—')}</span> → <span className="font-medium text-texto">{String(m.depois ?? '—')}</span>
                            </li>
                          ))}
                          {h.mudancas.length > 6 && <li className="text-[11px] text-texto-fraco">+{h.mudancas.length - 6} campo(s)</li>}
                        </ul>
                      )}
                    </li>
                  ))}
                  {historico.length > 8 && (
                    <li>
                      <button type="button" onClick={() => setVerTudoHist((v) => !v)} className="text-xs font-medium text-marca-700 hover:underline">
                        {verTudoHist ? 'Mostrar menos' : `Ver todas as ${historico.length} alterações`}
                      </button>
                    </li>
                  )}
                </ol>
              )}
            </Cartao>
          </div>
        </div>
      </div>
    </>
  );
}

function Info({ rotulo, valor, destaque }: { rotulo: string; valor: string | null | undefined; destaque?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-texto-fraco">{rotulo}</dt>
      <dd className={cn('truncate font-medium', destaque ? 'text-alerta' : 'text-texto')} title={valor ?? undefined}>{valor || '—'}</dd>
    </div>
  );
}

/** Uma aba da planilha como ficha: campos agrupados como na planilha (só os preenchidos). */
function SecaoAba({ aba, empresa }: { aba: DadosFicha['abas'][number]; empresa: DadosFicha['empresa'] }) {
  const [vazios, setVazios] = useState(false);
  const ignorar = new Set(['codigo', 'razao_social', 'cnpj']);
  const colunas = aba.colunas.filter(
    (c) => !ignorar.has(c.chave) && !c.chave.startsWith('conc_') && !/^fech_\d{4}_\d{2}$/.test(c.chave),
  );
  if (!colunas.length) return null;

  return (
    <Cartao>
      <CabecalhoCartao
        titulo={aba.aba.nome}
        descricao={aba.aba.tipo === 'lista' ? `${aba.linhas.length} registro(s) desta empresa` : undefined}
        acoes={
          <>
            <button type="button" onClick={() => setVazios((v) => !v)} className="text-xs font-medium text-texto-suave hover:text-texto">
              {vazios ? 'Ocultar vazios' : 'Mostrar vazios'}
            </button>
            <Link href={`/contabil?aba=${aba.aba.id}&empresa=${empresa.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-marca-700 hover:underline">
              Editar <ExternalLink className="h-3 w-3" />
            </Link>
          </>
        }
      />
      {aba.linhas.map((l) => {
        const linha = comoLinha(l.dados, empresa);
        const grupos = new Map<string, typeof colunas>();
        for (const c of colunas) {
          const v = valorDaCelula(linha, c as ColunaContabil);
          if (!vazios && (v === null || v === '')) continue;
          const g = c.grupo ?? 'Cadastro';
          grupos.set(g, [...(grupos.get(g) ?? []), c]);
        }
        if (!grupos.size) return <p key={l.id} className="px-5 py-4 text-sm text-texto-suave">Nada preenchido nesta aba.</p>;
        return (
          <div key={l.id} className="divide-y divide-borda border-b border-borda last:border-b-0">
            {[...grupos.entries()].map(([g, cs]) => (
              <div key={g} className="px-5 py-4">
                {grupos.size > 1 && <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">{g}</p>}
                <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {cs.map((c) => {
                    const v = valorDaCelula(linha, c as ColunaContabil);
                    const t = textoDoValor(c, v);
                    const status = c.tipo === 'status' || c.tipo === 'prazo';
                    return (
                      <div key={c.chave} className={cn('min-w-0', c.tipo === 'longo' && 'sm:col-span-2 lg:col-span-3')}>
                        <dt className="text-[11px] text-texto-fraco">{c.rotulo}</dt>
                        <dd className="mt-0.5 text-sm text-texto">
                          {!t ? (
                            <span className="text-texto-fraco">—</span>
                          ) : status ? (
                            <span className={cn('rounded px-1.5 py-0.5 text-xs font-semibold', tomDoStatus(v) || 'bg-slate-100')}>{t}</span>
                          ) : (
                            <span className={cn(c.tipo === 'longo' ? 'whitespace-pre-line' : 'break-words', (c.tipo === 'moeda' || c.tipo === 'soma') && 'tabular-nums')}>{t}</span>
                          )}
                          {l.notas?.[c.chave] && <span className="ml-1 inline-block h-2 w-2 rounded-full bg-alerta align-middle" title={l.notas[c.chave]} />}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ))}
          </div>
        );
      })}
    </Cartao>
  );
}
