'use client';

import { useEffect, useState } from 'react';

import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Clock, FileDown, Fingerprint, Globe, KeyRound, Laptop, ShieldAlert, ShieldCheck, Trash2, Users } from 'lucide-react';

import { Botao, CabecalhoCartao, Cartao, Carregando, EstadoErro, Selo, cn, useAvisos } from '@/components/ui';
import { rotuloArea } from '@/lib/permissoes';
import { DIAS_SEMANA, EXPEDIENTE_PADRAO, FUSO, formatarDia, moduloDaTabela, type Expediente } from '@/lib/monitoramento';
import { linkPessoa, type Alerta } from '@/lib/monitoramento-painel';
import { criarClienteNavegador } from '@/lib/supabase/client';

const ICONE: Record<Alerta['tipo'], typeof ShieldAlert> = {
  login_falhou: KeyRound,
  fora_expediente: Clock,
  novo_aparelho: Laptop,
  novo_ip: Globe,
  ips_simultaneos: Users,
  exclusoes: Trash2,
  exportacao: FileDown,
  confidencial: Fingerprint,
  erros: AlertTriangle,
};

const GRAVIDADE = {
  alta: { rotulo: 'Alta', tom: 'erro' as const, icone: 'bg-erro-suave text-erro' },
  media: { rotulo: 'Média', tom: 'alerta' as const, icone: 'bg-alerta-suave text-alerta' },
  baixa: { rotulo: 'Baixa', tom: 'neutro' as const, icone: 'bg-slate-100 text-texto-suave' },
};

function lista(v: unknown): string {
  return Array.isArray(v) ? v.filter(Boolean).join(', ') : String(v ?? '');
}

function detalheDoAlerta(a: Alerta): string {
  const d = (a.detalhe ?? {}) as Record<string, unknown>;
  const dia = typeof d.dia === 'string' ? formatarDia(d.dia, true) : null;
  switch (a.tipo) {
    case 'login_falhou':
      return [d.email && `e-mail ${d.email}`, dia, d.ips && `IP ${lista(d.ips)}`].filter(Boolean).join(' · ');
    case 'fora_expediente':
      return [dia, d.de && d.ate && `entre ${d.de} e ${d.ate}`].filter(Boolean).join(' · ');
    case 'novo_aparelho':
      return [d.ip && `IP ${d.ip}`].filter(Boolean).join(' · ');
    case 'novo_ip':
      return d.ip ? `IP ${d.ip}` : '';
    case 'ips_simultaneos':
      return d.ips ? `IPs ${lista([...new Set(d.ips as string[])])}` : '';
    case 'exclusoes':
      return [dia, d.tabelas && `em ${lista((d.tabelas as string[]).map((t) => moduloDaTabela(t)))}`].filter(Boolean).join(' · ');
    case 'exportacao':
      return d.tabela ? moduloDaTabela(String(d.tabela)) : '';
    case 'confidencial':
      return [dia, d.tabela && moduloDaTabela(String(d.tabela))].filter(Boolean).join(' · ');
    case 'erros':
      return [dia, d.exemplos && `ex.: ${lista(d.exemplos)}`].filter(Boolean).join(' · ');
    default:
      return '';
  }
}

export function ListaAlertas({ alertas, de, ate, limite }: { alertas: Alerta[]; de: string; ate: string; limite?: number }) {
  const [verTodos, setVerTodos] = useState(false);
  const visiveis = limite && !verTodos ? alertas.slice(0, limite) : alertas;
  if (alertas.length === 0) {
    return (
      <div className="flex items-center gap-3 px-5 py-8 text-sm text-texto-suave">
        <CheckCircle2 className="h-5 w-5 text-sucesso" /> Nenhum alerta no período.
      </div>
    );
  }
  return (
    <>
      <ul className="divide-y divide-borda">
        {visiveis.map((a, i) => {
          const Icone = ICONE[a.tipo] ?? ShieldAlert;
          const g = GRAVIDADE[a.gravidade];
          const det = detalheDoAlerta(a);
          return (
            <li key={`${a.tipo}-${a.usuario_id}-${a.em}-${i}`} className="flex items-start gap-3 px-5 py-3">
              <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', g.icone)}>
                <Icone className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-texto">
                  {a.usuario_id ? (
                    <Link href={linkPessoa(a.usuario_id, de, ate)} className="font-medium hover:text-marca-700 hover:underline">
                      {a.nome ?? 'Usuário'}
                    </Link>
                  ) : (
                    <span className="font-medium text-texto-suave">E-mail desconhecido</span>
                  )}
                  {a.area && <span className="text-xs text-texto-fraco"> · {rotuloArea(a.area)}</span>}
                  <span className="text-texto-suave"> — </span>
                  {a.titulo}
                </p>
                <p className="mt-0.5 text-[11px] text-texto-fraco">
                  {new Date(a.em).toLocaleString('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  {det && ` · ${det}`}
                </p>
              </div>
              <Selo tom={g.tom}>{g.rotulo}</Selo>
            </li>
          );
        })}
      </ul>
      {limite && alertas.length > limite && (
        <div className="border-t border-borda px-5 py-2 text-center">
          <button type="button" onClick={() => setVerTodos((v) => !v)} className="text-xs font-medium text-marca-700 hover:underline">
            {verTodos ? 'Mostrar menos' : `Ver todos os ${alertas.length} alertas`}
          </button>
        </div>
      )}
    </>
  );
}

function EditorExpediente({ expediente, aoSalvar }: { expediente: Expediente; aoSalvar: () => void }) {
  const { avisar } = useAvisos();
  const [inicio, setInicio] = useState(expediente.inicio);
  const [fim, setFim] = useState(expediente.fim);
  const [dias, setDias] = useState<number[]>(expediente.dias);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    setInicio(expediente.inicio);
    setFim(expediente.fim);
    setDias(expediente.dias);
  }, [expediente]);
  const mudou = inicio !== expediente.inicio || fim !== expediente.fim || [...dias].sort().join() !== [...expediente.dias].sort().join();
  const valido = /^\d{2}:\d{2}$/.test(inicio) && /^\d{2}:\d{2}$/.test(fim) && inicio < fim;

  async function salvar() {
    setSalvando(true);
    const { error } = await criarClienteNavegador().rpc('monitor_salvar_expediente', { p_expediente: { inicio, fim, dias: [...dias].sort() } });
    setSalvando(false);
    if (error) avisar('erro', `Não foi possível salvar o expediente (${error.message}).`);
    else {
      avisar('sucesso', 'Expediente salvo. Os alertas de uso fora do horário já usam o novo horário.');
      aoSalvar();
    }
  }

  return (
    <div className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-texto-suave">
          Início
          <input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} className="mt-1 block h-9 rounded-lg border border-borda-forte bg-white px-2 text-sm text-texto" />
        </label>
        <label className="text-xs text-texto-suave">
          Fim
          <input type="time" value={fim} onChange={(e) => setFim(e.target.value)} className="mt-1 block h-9 rounded-lg border border-borda-forte bg-white px-2 text-sm text-texto" />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias de expediente">
        {[1, 2, 3, 4, 5, 6, 7].map((d) => {
          const on = dias.includes(d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => setDias((atual) => (on ? atual.filter((x) => x !== d) : [...atual, d]))}
              className={cn('h-8 w-11 rounded-lg text-xs font-medium ring-1 ring-inset', on ? 'bg-marca-700 text-white ring-marca-700' : 'bg-white text-texto-suave ring-borda-forte')}
              aria-pressed={on}
            >
              {DIAS_SEMANA[d]}
            </button>
          );
        })}
      </div>
      {!valido && <p className="text-xs text-erro">O início precisa ser antes do fim.</p>}
      <div className="flex items-center gap-2">
        <Botao tamanho="sm" onClick={() => void salvar()} disabled={!mudou || !valido} carregando={salvando}>
          Salvar expediente
        </Botao>
        {mudou && (
          <Botao
            tamanho="sm"
            variante="fantasma"
            onClick={() => {
              setInicio(expediente.inicio);
              setFim(expediente.fim);
              setDias(expediente.dias);
            }}
          >
            Desfazer
          </Botao>
        )}
      </div>
      <p className="text-[11px] text-texto-fraco">Usado no mapa de calor, nas linhas do tempo e no alerta “uso fora do expediente” (15 min ou mais ativos fora do horário).</p>
    </div>
  );
}

export function Seguranca({
  alertas,
  carregando,
  erro,
  expediente,
  de,
  ate,
  aoRecarregar,
}: {
  alertas: Alerta[] | null;
  carregando: boolean;
  erro: string | null;
  expediente: Expediente | null;
  de: string;
  ate: string;
  aoRecarregar: () => void;
}) {
  const contagem = { alta: 0, media: 0, baixa: 0 };
  for (const a of alertas ?? []) contagem[a.gravidade] += 1;

  return (
    <div className="grid gap-5 xl:grid-cols-3">
      <Cartao className="xl:col-span-2">
        <CabecalhoCartao
          titulo={
            <span className="inline-flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-marca-700" /> Alertas do período
            </span>
          }
          descricao="Calculados na hora a partir dos registros: senhas erradas, uso fora do expediente, aparelho ou IP novo, sessões simultâneas em IPs diferentes, exclusões em massa, exportações, acesso a dado confidencial e erros de tela."
          acoes={
            <div className="flex gap-1.5">
              <Selo tom="erro">{contagem.alta} alta</Selo>
              <Selo tom="alerta">{contagem.media} média</Selo>
              <Selo>{contagem.baixa} baixa</Selo>
            </div>
          }
        />
        {erro ? <EstadoErro mensagem={erro} aoTentarNovamente={aoRecarregar} /> : carregando || !alertas ? <Carregando texto="Calculando alertas…" /> : <ListaAlertas alertas={alertas} de={de} ate={ate} />}
      </Cartao>

      <div className="space-y-5">
        <Cartao>
          <CabecalhoCartao titulo="Expediente do escritório" descricao="Horário considerado normal de trabalho." />
          <EditorExpediente expediente={expediente ?? EXPEDIENTE_PADRAO} aoSalvar={aoRecarregar} />
        </Cartao>
        <Cartao>
          <CabecalhoCartao
            titulo={
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-marca-700" /> Como o monitoramento funciona
              </span>
            }
          />
          <div className="space-y-3 px-5 py-4 text-xs leading-relaxed text-texto-suave">
            <div>
              <p className="font-semibold text-texto">O que é registrado</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>Entrada (login), saída (logout) e cada aba aberta, com aparelho, navegador e IP.</li>
                <li>Tempo minuto a minuto: <b>ativo</b> (mexeu no mouse/teclado nos últimos 2 min), <b>ocioso</b> (portal visível, sem interação) e <b>segundo plano</b> (outra aba/janela).</li>
                <li>Telas abertas e cliques em botões e links (só o nome do botão).</li>
                <li>Erros de tela e tentativas de login com senha errada (só o e-mail).</li>
                <li>Alterações de dados vêm da auditoria do banco, que já existia (desde 01/10/2026).</li>
              </ul>
            </div>
            <div>
              <p className="font-semibold text-texto">O que NÃO é registrado</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>Nada do que é digitado: textos, buscas, senhas, valores de planilha.</li>
                <li>Conteúdo de mensagens do chat (só a quantidade enviada).</li>
                <li>Telas de outros sites ou programas fora do portal.</li>
              </ul>
            </div>
            <div>
              <p className="font-semibold text-texto">Acesso e histórico</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>Só o administrador geral vê esta área — o banco recusa qualquer outra pessoa, mesmo com permissões.</li>
                <li>O tempo de uso existe a partir de 17/12/2026. Antes disso, só os logins que o Supabase ainda guardava (desde 10/11/2026).</li>
                <li>Cliques ficam guardados por cerca de 13 meses.</li>
              </ul>
            </div>
            <p className="rounded-lg bg-alerta-suave px-3 py-2 text-alerta">
              LGPD: recomenda-se informar a equipe (na política interna ou no contrato) que o uso do portal é registrado para fins de segurança e gestão.
            </p>
          </div>
        </Cartao>
      </div>
    </div>
  );
}
