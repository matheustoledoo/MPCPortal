'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Link from 'next/link';
import {
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Download,
  Eye,
  FileDown,
  FileUp,
  KeyRound,
  LogIn,
  LogOut,
  Monitor,
  MousePointerClick,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';

import { Botao, Carregando, EstadoErro, EstadoVazio, cn } from '@/components/ui';
import { AREAS, rotuloArea } from '@/lib/permissoes';
import { FUSO, TIPOS_REGISTRO, formatarDia, moduloDaTabela, rotuloRota, rotuloTipoRegistro } from '@/lib/monitoramento';
import { descreverRegistro, linkPessoa, type PaginaRegistros, type PessoaResumo, type Registro } from '@/lib/monitoramento-painel';
import { criarClienteNavegador } from '@/lib/supabase/client';

const GRUPOS: { chave: string; rotulo: string; tipos: string[] }[] = [
  { chave: 'acesso', rotulo: 'Entradas e saídas', tipos: ['login', 'logout', 'abriu'] },
  { chave: 'navegacao', rotulo: 'Telas', tipos: ['pagina'] },
  { chave: 'cliques', rotulo: 'Cliques', tipos: ['clique'] },
  { chave: 'dados', rotulo: 'Alterações de dados', tipos: ['criou', 'editou', 'excluiu', 'importou', 'exportou', 'confidencial'] },
  { chave: 'seguranca', rotulo: 'Segurança e erros', tipos: ['login_falhou', 'erro'] },
];

function iconeDe(r: Registro) {
  const cls = 'h-3.5 w-3.5';
  if (r.tipo === 'dados') {
    const a = (r.acao ?? '').toUpperCase();
    if (a === 'INSERT') return <Plus className={cls} />;
    if (a === 'UPDATE') return <Pencil className={cls} />;
    if (a === 'DELETE') return <Trash2 className={cls} />;
    if (a === 'EXPORT') return <FileDown className={cls} />;
    if (a === 'IMPORT') return <FileUp className={cls} />;
    return <KeyRound className={cls} />;
  }
  switch (r.tipo) {
    case 'login':
      return <LogIn className={cls} />;
    case 'logout':
      return <LogOut className={cls} />;
    case 'abriu':
      return <Monitor className={cls} />;
    case 'pagina':
      return <Eye className={cls} />;
    case 'clique':
      return <MousePointerClick className={cls} />;
    case 'erro':
      return <CircleAlert className={cls} />;
    case 'login_falhou':
      return <ShieldAlert className={cls} />;
    default:
      return <Monitor className={cls} />;
  }
}

const TOM_ICONE = {
  neutro: 'bg-slate-100 text-texto-suave',
  info: 'bg-info-suave text-info',
  alerta: 'bg-alerta-suave text-alerta',
  erro: 'bg-erro-suave text-erro',
} as const;

function diaLocal(iso: string) {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: FUSO });
}
function horaLocal(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
function valorCurto(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  const t = typeof v === 'string' ? v : JSON.stringify(v);
  return t.length > 220 ? `${t.slice(0, 220)}…` : t;
}

/** O que mudou num registro de auditoria (antes → depois), lido sob demanda. */
function DiffAuditoria({ id }: { id: number }) {
  const [estado, setEstado] = useState<{ carregando: boolean; erro?: string; linha?: { acao: string; tabela: string; registro_id: string | null; dados_anteriores: Record<string, unknown> | null; dados_novos: Record<string, unknown> | null; campos_alterados: string[] | null; contexto: unknown } }>({ carregando: true });

  useEffect(() => {
    let vivo = true;
    void criarClienteNavegador()
      .from('audit_logs')
      .select('acao, tabela, registro_id, dados_anteriores, dados_novos, campos_alterados, contexto')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) setEstado({ carregando: false, erro: error.message });
        else setEstado({ carregando: false, linha: (data ?? undefined) as never });
      });
    return () => {
      vivo = false;
    };
  }, [id]);

  if (estado.carregando) return <p className="py-2 text-xs text-texto-fraco">Carregando o que mudou…</p>;
  if (estado.erro) return <p className="py-2 text-xs text-erro">Não foi possível ler a auditoria ({estado.erro}).</p>;
  const l = estado.linha;
  if (!l) return <p className="py-2 text-xs text-texto-fraco">Registro de auditoria não encontrado.</p>;
  const antes = l.dados_anteriores ?? {};
  const depois = l.dados_novos ?? {};
  const campos = (l.campos_alterados?.length ? l.campos_alterados : Object.keys(l.acao === 'DELETE' ? antes : depois)).filter((c) => !['updated_at', 'created_at'].includes(c)).slice(0, 40);

  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-borda bg-white">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-borda bg-superficie px-3 py-1.5 text-[11px] text-texto-suave">
        <span>
          Tabela <code className="text-texto">{l.tabela}</code>
        </span>
        {l.registro_id && (
          <span>
            Registro <code className="text-texto">{l.registro_id.slice(0, 40)}</code>
          </span>
        )}
      </div>
      {campos.length === 0 ? (
        <p className="px-3 py-2 text-xs text-texto-fraco">Sem campos para mostrar{l.contexto ? `: ${valorCurto(l.contexto)}` : '.'}</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] tracking-wide text-texto-fraco uppercase">
              <th className="px-3 py-1.5 font-medium">Campo</th>
              {l.acao !== 'INSERT' && <th className="px-3 py-1.5 font-medium">Antes</th>}
              {l.acao !== 'DELETE' && <th className="px-3 py-1.5 font-medium">Depois</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {campos.map((c) => (
              <tr key={c} className="align-top">
                <td className="px-3 py-1.5 font-medium text-texto">{c}</td>
                {l.acao !== 'INSERT' && <td className="max-w-[320px] break-words px-3 py-1.5 text-texto-suave line-through decoration-slate-300">{valorCurto(antes[c])}</td>}
                {l.acao !== 'DELETE' && <td className="max-w-[320px] break-words px-3 py-1.5 text-texto">{valorCurto(depois[c])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/**
 * Feed unificado: uso do portal (entradas, telas, cliques, erros, logins
 * falhos) + alterações de dados da auditoria. Filtros por pessoa, time, tipo
 * e texto; paginação por "carregar mais"; exportação do que está carregado.
 */
export function ListaRegistros({
  de,
  ate,
  pessoas,
  usuarioFixo,
  areaInicial,
  compacto = false,
}: {
  de: string;
  ate: string;
  pessoas: PessoaResumo[];
  usuarioFixo?: string;
  areaInicial?: string | null;
  compacto?: boolean;
}) {
  const [grupos, setGrupos] = useState<string[]>([]);
  const [usuario, setUsuario] = useState<string>(usuarioFixo ?? '');
  const [area, setArea] = useState<string>(areaInicial ?? '');
  const [busca, setBusca] = useState('');
  const [buscaAtiva, setBuscaAtiva] = useState('');
  const [itens, setItens] = useState<Registro[]>([]);
  const [mais, setMais] = useState(false);
  const [proximo, setProximo] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const pedido = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setBuscaAtiva(busca.trim()), 400);
    return () => clearTimeout(t);
  }, [busca]);

  const tipos = useMemo(() => (grupos.length ? GRUPOS.filter((g) => grupos.includes(g.chave)).flatMap((g) => g.tipos) : null), [grupos]);

  const carregar = useCallback(
    async (antes: string | null) => {
      const n = ++pedido.current;
      setCarregando(true);
      setErro(null);
      const { data, error } = await criarClienteNavegador().rpc('monitor_registros', {
        p_de: de,
        p_ate: ate,
        p_usuario: usuarioFixo ?? (usuario || null),
        p_area: usuarioFixo ? null : area || null,
        p_tipos: tipos,
        p_busca: buscaAtiva || null,
        p_antes: antes,
        p_limite: 100,
      });
      if (n !== pedido.current) return;
      setCarregando(false);
      if (error) {
        setErro(error.message);
        return;
      }
      const pagina = data as PaginaRegistros;
      setItens((atual) => (antes ? [...atual, ...pagina.itens] : pagina.itens));
      setMais(pagina.mais);
      setProximo(pagina.proximo);
    },
    [de, ate, usuario, usuarioFixo, area, tipos, buscaAtiva],
  );

  useEffect(() => {
    void carregar(null);
  }, [carregar]);

  async function exportar() {
    const XLSX = await import('xlsx');
    const linhas = itens.map((r) => {
      const d = descreverRegistro(r);
      return [
        new Date(r.em).toLocaleString('pt-BR', { timeZone: FUSO }),
        r.nome ?? (typeof r.detalhe?.email === 'string' ? r.detalhe.email : '—'),
        rotuloArea(r.area),
        rotuloTipoRegistro(r.tipo, r.acao),
        d.texto,
        d.complemento ?? '',
        r.rota ? rotuloRota(r.rota) : '',
        r.rota ?? '',
        r.tabela ? moduloDaTabela(r.tabela) : '',
        r.tabela ?? '',
        r.ip ?? '',
      ];
    });
    const cab = ['Quando', 'Pessoa', 'Time', 'Tipo', 'O que fez', 'Detalhe', 'Tela', 'Endereço', 'Módulo', 'Tabela', 'IP'];
    const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
    ws['!cols'] = [{ wch: 19 }, { wch: 22 }, { wch: 16 }, { wch: 18 }, { wch: 42 }, { wch: 40 }, { wch: 26 }, { wch: 30 }, { wch: 22 }, { wch: 26 }, { wch: 15 }];
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: cab.length - 1 } }) };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Registros');
    const quem = usuarioFixo ? (pessoas.find((p) => p.id === usuarioFixo)?.nome ?? 'pessoa').split(' ')[0] : 'portal';
    XLSX.writeFile(wb, `Monitoramento_${quem}_${de}_a_${ate}.xlsx`);
  }

  const porDia = useMemo(() => {
    const g: { dia: string; itens: Registro[] }[] = [];
    for (const r of itens) {
      const d = diaLocal(r.em);
      const ult = g[g.length - 1];
      if (ult && ult.dia === d) ult.itens.push(r);
      else g.push({ dia: d, itens: [r] });
    }
    return g;
  }, [itens]);

  const pessoasOrdenadas = useMemo(() => [...pessoas].sort((a, b) => a.nome.localeCompare(b.nome)), [pessoas]);
  const temFiltro = grupos.length > 0 || (!usuarioFixo && (usuario || area)) || buscaAtiva;

  return (
    <div>
      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-texto-fraco" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por tela, botão, tabela, pessoa ou e-mail…"
            className="h-8 w-full rounded-lg border border-borda-forte bg-white pl-8 pr-7 text-xs text-texto placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500"
            aria-label="Buscar nos registros"
          />
          {busca && (
            <button onClick={() => setBusca('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-texto-fraco hover:text-texto" aria-label="Limpar busca">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {!usuarioFixo && (
          <>
            <select value={area} onChange={(e) => setArea(e.target.value)} className="h-8 rounded-lg border border-borda-forte bg-white px-2 text-xs text-texto" aria-label="Time">
              <option value="">Todos os times</option>
              {AREAS.map((a) => (
                <option key={a.valor} value={a.valor}>
                  {a.rotulo}
                </option>
              ))}
            </select>
            <select value={usuario} onChange={(e) => setUsuario(e.target.value)} className="h-8 max-w-52 rounded-lg border border-borda-forte bg-white px-2 text-xs text-texto" aria-label="Pessoa">
              <option value="">Todas as pessoas</option>
              {pessoasOrdenadas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </>
        )}
        <Botao variante="secundario" tamanho="sm" onClick={() => void exportar()} disabled={itens.length === 0}>
          <Download className="h-3.5 w-3.5" /> Excel ({itens.length})
        </Botao>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {GRUPOS.map((g) => {
          const on = grupos.includes(g.chave);
          return (
            <button
              key={g.chave}
              type="button"
              onClick={() => setGrupos((atual) => (on ? atual.filter((x) => x !== g.chave) : [...atual, g.chave]))}
              className={cn('rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset transition-colors', on ? 'bg-marca-700 text-white ring-marca-700' : 'bg-white text-texto-suave ring-borda-forte hover:ring-marca-300')}
              aria-pressed={on}
            >
              {g.rotulo}
            </button>
          );
        })}
        {temFiltro && (
          <button
            type="button"
            onClick={() => {
              setGrupos([]);
              setBusca('');
              if (!usuarioFixo) {
                setUsuario('');
                setArea('');
              }
            }}
            className="ml-1 text-[11px] font-medium text-marca-700 hover:underline"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {/* Lista */}
      <div className={cn('mt-3', !compacto && 'min-h-40')}>
        {erro ? (
          <EstadoErro mensagem={erro} aoTentarNovamente={() => void carregar(null)} />
        ) : itens.length === 0 && carregando ? (
          <Carregando texto="Carregando registros…" />
        ) : itens.length === 0 ? (
          <EstadoVazio icone={<Search className="h-5 w-5" />} titulo="Nenhum registro" descricao="Nada encontrado neste período com estes filtros." />
        ) : (
          <div className="space-y-4">
            {porDia.map((g) => (
              <section key={g.dia}>
                <h3 className="sticky top-0 z-10 -mx-1 mb-1 bg-superficie-elevada/95 px-1 py-1 text-[11px] font-semibold tracking-wide text-texto-suave uppercase backdrop-blur">
                  {formatarDia(g.dia, true)} · {g.itens.length} registro(s)
                </h3>
                <ol className="divide-y divide-borda rounded-lg border border-borda">
                  {g.itens.map((r) => {
                    const d = descreverRegistro(r);
                    const expandivel = r.tipo === 'dados' ? Boolean(r.audit_id) : Boolean(r.detalhe && Object.keys(r.detalhe).length);
                    const estaAberto = aberto === r.chave;
                    return (
                      <li key={r.chave} className="px-3 py-2">
                        <div className="flex items-start gap-2.5">
                          <span className="w-16 shrink-0 pt-0.5 text-[11px] tabular-nums text-texto-fraco">{horaLocal(r.em)}</span>
                          <span className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full', TOM_ICONE[d.tom])} aria-hidden>
                            {iconeDe(r)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm leading-snug text-texto">
                              {!usuarioFixo && (
                                <>
                                  {r.usuario_id ? (
                                    <Link href={linkPessoa(r.usuario_id, de, ate)} className="font-medium text-texto hover:text-marca-700 hover:underline">
                                      {r.nome ?? 'Usuário'}
                                    </Link>
                                  ) : (
                                    <span className="font-medium text-texto-suave">{typeof r.detalhe?.email === 'string' ? r.detalhe.email : 'Desconhecido'}</span>
                                  )}
                                  {r.area && <span className="text-xs text-texto-fraco"> · {rotuloArea(r.area)}</span>}
                                  <span className="text-texto-suave"> — </span>
                                </>
                              )}
                              {d.texto}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-texto-fraco">
                              {d.complemento && <span className="text-texto-suave">{d.complemento}</span>}
                              {r.tipo !== 'clique' && r.tipo !== 'pagina' && r.rota && <span>{rotuloRota(r.rota)}</span>}
                              {r.ip && <span className="tabular-nums">IP {r.ip}</span>}
                              {expandivel && (
                                <button type="button" onClick={() => setAberto(estaAberto ? null : r.chave)} className="inline-flex items-center gap-0.5 font-medium text-marca-700 hover:underline">
                                  {estaAberto ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                                  {r.tipo === 'dados' ? 'o que mudou' : 'detalhes'}
                                </button>
                              )}
                            </p>
                            {estaAberto && r.tipo === 'dados' && r.audit_id && <DiffAuditoria id={r.audit_id} />}
                            {estaAberto && r.tipo !== 'dados' && r.detalhe && (
                              <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-lg bg-superficie px-3 py-2 text-[11px]">
                                {Object.entries(r.detalhe).map(([k, v]) => (
                                  <Fragment key={k}>
                                    <dt className="text-texto-fraco">{k}</dt>
                                    <dd className="break-words text-texto-suave">{valorCurto(v)}</dd>
                                  </Fragment>
                                ))}
                              </dl>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
            {mais && (
              <div className="flex justify-center">
                <Botao variante="secundario" tamanho="sm" carregando={carregando} onClick={() => void carregar(proximo)}>
                  Carregar mais
                </Botao>
              </div>
            )}
          </div>
        )}
      </div>
      <p className="mt-3 text-[11px] text-texto-fraco">
        Tipos registrados: {TIPOS_REGISTRO.map((t) => t.rotulo.toLowerCase()).join(', ')}. O rastreador do portal não grava nada do que é digitado (textos, mensagens, senhas); o “o que mudou” das alterações vem da auditoria do banco, que já existia.
      </p>
    </div>
  );
}
