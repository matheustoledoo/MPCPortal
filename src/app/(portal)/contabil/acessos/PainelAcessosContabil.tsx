'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { ChevronDown, ChevronRight, Lock, Repeat, Search, ShieldCheck, UserCog, Users, X } from 'lucide-react';

import { SubstituirFuncoes } from '@/app/(portal)/contabil/acessos/SubstituirFuncoes';

import { Botao, Campo, Carregando, EstadoErro, EstadoVazio, Selo, cn, useAvisos } from '@/components/ui';
import type { AbaContabil, ColunaContabil } from '@/lib/contabil';
import { normalizar } from '@/lib/contabil';
import { criarClienteNavegador } from '@/lib/supabase/client';

interface ConfigAcesso {
  abas: string[] | null;
  colunas_ocultas: Record<string, string[]>;
  colunas_leitura: Record<string, string[]>;
  linhas_modo: 'todas' | 'responsavel' | 'selecionadas';
  linhas_responsaveis: string[];
  linhas_empresas: string[];
  pode_editar: boolean;
  pode_criar: boolean;
  pode_excluir: boolean;
  pode_exportar: boolean;
  ver_segredos: boolean;
  updated_at?: string;
}

interface Membro {
  id: string;
  nome: string;
  email: string;
  area: string | null;
  role: string;
  admin_contabil: boolean;
  acesso: ConfigAcesso | null;
}

type EmpresaResumo = { id: string; codigo: string | null; razao_social: string; responsavel: string | null; responsavel_id: string | null };

const PADRAO: ConfigAcesso = {
  abas: null,
  colunas_ocultas: {},
  colunas_leitura: {},
  linhas_modo: 'todas',
  linhas_responsaveis: [],
  linhas_empresas: [],
  pode_editar: true,
  pode_criar: false,
  pode_excluir: false,
  pode_exportar: true,
  ver_segredos: false,
};

const ACOES: { chave: keyof Pick<ConfigAcesso, 'pode_editar' | 'pode_criar' | 'pode_excluir' | 'pode_exportar' | 'ver_segredos'>; rotulo: string; dica: string }[] = [
  { chave: 'pode_editar', rotulo: 'Editar células', dica: 'Alterar valores nas colunas liberadas para edição.' },
  { chave: 'pode_criar', rotulo: 'Incluir empresas e linhas', dica: 'Nova empresa na matriz, inclusão das pendências da Legalização e novas linhas nas listas.' },
  { chave: 'pode_excluir', rotulo: 'Excluir linhas', dica: 'Excluir linhas das listas. Empresas da matriz só o administrador do Contábil exclui.' },
  { chave: 'pode_exportar', rotulo: 'Exportar para Excel', dica: 'Baixar a aba com as colunas e linhas que a pessoa vê.' },
  { chave: 'ver_segredos', rotulo: 'Ver senhas', dica: 'Revelar logins e senhas dos sistemas financeiros. Cada revelação fica registrada na auditoria.' },
];

type Estado = 'edita' | 'le' | 'oculta';

export function PainelAcessosContabil({ souAdminGeral }: { souAdminGeral: boolean }) {
  const { avisar } = useAvisos();
  const supabase = useMemo(() => criarClienteNavegador(), []);
  const [membros, setMembros] = useState<Membro[] | null>(null);
  const [abas, setAbas] = useState<AbaContabil[]>([]);
  const [colunas, setColunas] = useState<ColunaContabil[]>([]);
  const [empresas, setEmpresas] = useState<EmpresaResumo[]>([]);
  const [responsaveis, setResponsaveis] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [config, setConfig] = useState<ConfigAcesso>(PADRAO);
  const [alterado, setAlterado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState('');
  const [abertas, setAbertas] = useState<string[]>([]);
  const [buscaEmpresa, setBuscaEmpresa] = useState('');
  const [substituir, setSubstituir] = useState<{ de: string | null } | null>(null);

  const carregar = useCallback(async () => {
    const [m, a, c, e, r] = await Promise.all([
      supabase.rpc('contabil_membros'),
      supabase.from('contabil_abas').select('id, nome, tipo, restrita, descricao, ordem, ativa').order('ordem'),
      supabase.from('contabil_colunas').select('id, aba_id, chave, rotulo, grupo, tipo, ordem, fixa, oculta, campo_empresa').order('ordem'),
      supabase.from('contabil_empresas').select('id, codigo, razao_social, responsavel, responsavel_id').order('razao_social'),
      supabase.rpc('contabil_responsaveis'),
    ]);
    const falha = [m, a, c, e, r].find((x) => x.error);
    if (falha?.error) return setErro(falha.error.message);
    setMembros((m.data ?? []) as Membro[]);
    setAbas((a.data ?? []) as AbaContabil[]);
    setColunas((c.data ?? []) as ColunaContabil[]);
    setEmpresas((e.data ?? []) as EmpresaResumo[]);
    setResponsaveis((r.data ?? []) as string[]);
  }, [supabase]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const membro = membros?.find((m) => m.id === selecionado) ?? null;
  const editavel = !!membro && !membro.admin_contabil && membro.role !== 'admin';

  function escolher(m: Membro) {
    if (alterado && !window.confirm('Há alterações não salvas. Descartar?')) return;
    setSelecionado(m.id);
    setConfig(m.acesso ? { ...PADRAO, ...m.acesso } : PADRAO);
    setAlterado(false);
    setAbertas([]);
  }

  function mudar(p: Partial<ConfigAcesso>) {
    setConfig((c) => ({ ...c, ...p }));
    setAlterado(true);
  }

  const abasVisiveis = abas.filter((a) => a.ativa !== false);
  const abaLiberada = (a: AbaContabil) => (config.abas === null ? !a.restrita : config.abas.includes(a.id));

  function alternarAba(a: AbaContabil) {
    const atuais = config.abas ?? abasVisiveis.filter((x) => !x.restrita).map((x) => x.id);
    mudar({ abas: atuais.includes(a.id) ? atuais.filter((x) => x !== a.id) : [...atuais, a.id] });
  }

  function estadoColuna(aba: string, chave: string): Estado {
    if (config.colunas_ocultas[aba]?.includes(chave)) return 'oculta';
    if (config.colunas_leitura[aba]?.includes(chave)) return 'le';
    return 'edita';
  }

  function definirColuna(aba: string, chaves: string[], estado: Estado) {
    const ocultas = (config.colunas_ocultas[aba] ?? []).filter((k) => !chaves.includes(k));
    const leitura = (config.colunas_leitura[aba] ?? []).filter((k) => !chaves.includes(k));
    if (estado === 'oculta') ocultas.push(...chaves);
    if (estado === 'le') leitura.push(...chaves);
    mudar({
      colunas_ocultas: { ...config.colunas_ocultas, [aba]: ocultas },
      colunas_leitura: { ...config.colunas_leitura, [aba]: leitura },
    });
  }

  async function salvar() {
    if (!membro) return;
    setSalvando(true);
    // Remove listas vazias para guardar só o que restringe.
    const limpar = (o: Record<string, string[]>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v.length));
    const { error } = await supabase.rpc('contabil_definir_acesso', {
      p_usuario: membro.id,
      p_config: { ...config, colunas_ocultas: limpar(config.colunas_ocultas), colunas_leitura: limpar(config.colunas_leitura) },
    });
    setSalvando(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', `Acesso de ${membro.nome} salvo. Vale a partir da próxima atualização da planilha dela.`);
    setAlterado(false);
    await carregar();
  }

  const resumo = (m: Membro) => {
    if (m.role === 'admin') return { texto: 'Administrador geral', tom: 'marca' as const };
    if (m.admin_contabil) return { texto: 'Administrador do Contábil', tom: 'marca' as const };
    if (!m.acesso) return { texto: 'Padrão', tom: 'neutro' as const };
    return { texto: 'Personalizado', tom: 'info' as const };
  };

  const carteira = (id: string) => empresas.filter((e) => e.responsavel_id === id).length;

  if (erro) return <div className="p-6"><EstadoErro mensagem={erro} aoTentarNovamente={() => void carregar()} /></div>;
  if (!membros) return <Carregando />;

  const termo = normalizar(busca.trim());
  const lista = membros.filter((m) => !termo || normalizar(`${m.nome} ${m.email}`).includes(termo));
  const termoEmp = normalizar(buscaEmpresa.trim());
  const empresasFiltradas = termoEmp
    ? empresas.filter((e) => normalizar(e.razao_social).includes(termoEmp) || e.codigo === buscaEmpresa.trim()).slice(0, 30)
    : [];

  return (
    <div className="grid gap-5 p-5 sm:p-7 lg:grid-cols-[320px_1fr]">
      <SubstituirFuncoes
        aberto={!!substituir}
        deInicial={substituir?.de ?? null}
        aoFechar={() => {
          setSubstituir(null);
          void carregar();
        }}
      />
      {/* Pessoas */}
      <div className="space-y-3">
        <Botao variante="secundario" className="w-full" onClick={() => setSubstituir({ de: null })} title="Passar a carteira de alguém que saiu (ou mudou de área) para outra pessoa, ou distribuir entre várias">
          <Repeat className="h-4 w-4" /> Substituir funções
        </Botao>
        <Campo value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoa" iconeInicial={<Search className="h-4 w-4" />} />
        {!lista.length ? (
          <EstadoVazio
            icone={<Users className="h-6 w-6" />}
            titulo="Ninguém com acesso ao Contábil"
            descricao="Libere a tela do Contábil para a pessoa em Usuários. Depois, ajuste aqui o que ela vê."
          />
        ) : (
          <ul className="divide-y divide-borda overflow-hidden rounded-xl border border-borda bg-white">
            {lista.map((m) => {
              const r = resumo(m);
              return (
                <li key={m.id}>
                  <button
                    onClick={() => escolher(m)}
                    className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50', m.id === selecionado && 'bg-marca-50')}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marca-100 text-xs font-semibold text-marca-800">
                      {m.nome.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-texto">{m.nome}</span>
                      <span className="block truncate text-xs text-texto-suave">
                        {carteira(m.id) > 0 && <strong className="font-medium text-texto">{carteira(m.id)} empresa(s) · </strong>}
                        {m.email}
                      </span>
                    </span>
                    <Selo tom={r.tom}>{r.texto}</Selo>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs leading-relaxed text-texto-suave">
          Aparecem aqui as pessoas com a tela do Contábil liberada. {souAdminGeral ? 'Para liberar a tela ou tornar alguém administrador do Contábil, use ' : 'Para liberar a tela a mais alguém, peça ao administrador geral em '}
          {souAdminGeral ? <Link href="/usuarios" className="text-marca-700 underline">Usuários</Link> : 'Usuários'}.
        </p>
      </div>

      {/* Configuração */}
      <div className="min-w-0">
        {!membro ? (
          <EstadoVazio icone={<UserCog className="h-6 w-6" />} titulo="Escolha uma pessoa" descricao="Selecione alguém na lista para ver e ajustar o que essa pessoa acessa na planilha do Contábil." />
        ) : !editavel ? (
          <div className="rounded-xl border border-borda bg-white p-6">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-marca-600" />
              <div>
                <p className="font-semibold text-texto">{membro.nome}</p>
                <p className="text-sm text-texto-suave">
                  {membro.role === 'admin' ? 'Administrador geral' : 'Administrador do Contábil'}: vê todas as abas, colunas e empresas, inclusive senhas, e gerencia a estrutura e os acessos do Contábil.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-borda bg-white px-5 py-4">
              <div>
                <p className="font-semibold text-texto">{membro.nome}</p>
                <p className="text-xs text-texto-suave">
                  {membro.acesso?.updated_at ? `Acesso alterado em ${new Date(membro.acesso.updated_at).toLocaleString('pt-BR')}` : 'Usando o acesso padrão: todas as abas não restritas, edita, não inclui nem exclui, não vê senhas.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {carteira(membro.id) > 0 && (
                  <Botao variante="secundario" onClick={() => setSubstituir({ de: membro.id })}>
                    <Repeat className="h-4 w-4" /> Substituir funções
                  </Botao>
                )}
                <Botao
                  variante="secundario"
                  onClick={() => {
                    setConfig(PADRAO);
                    setAlterado(true);
                  }}
                >
                  Voltar ao padrão
                </Botao>
                <Botao onClick={() => void salvar()} carregando={salvando} disabled={!alterado}>
                  Salvar acesso
                </Botao>
              </div>
            </div>

            {/* O que pode fazer */}
            <section className="rounded-xl border border-borda bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-texto">O que pode fazer</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {ACOES.map((a) => (
                  <label key={a.chave} className={cn('flex items-start gap-3 rounded-lg border px-3 py-2.5', config[a.chave] ? 'border-marca-200 bg-marca-50/50' : 'border-borda')}>
                    <input type="checkbox" className="mt-0.5" checked={config[a.chave]} onChange={(e) => mudar({ [a.chave]: e.target.checked })} />
                    <span>
                      <span className="block text-sm font-medium text-texto">{a.rotulo}</span>
                      <span className="block text-xs text-texto-suave">{a.dica}</span>
                    </span>
                  </label>
                ))}
              </div>
            </section>

            {/* Empresas (linhas) */}
            <section className="rounded-xl border border-borda bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-texto">Empresas que vê (linhas)</h2>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['todas', 'Todas as empresas'],
                    ['responsavel', 'Só as dos responsáveis escolhidos'],
                    ['selecionadas', 'Só empresas escolhidas'],
                  ] as const
                ).map(([v, r]) => (
                  <button
                    key={v}
                    onClick={() => mudar({ linhas_modo: v })}
                    className={cn('rounded-lg border px-3 py-1.5 text-sm', config.linhas_modo === v ? 'border-marca-300 bg-marca-50 font-semibold text-marca-800' : 'border-borda text-texto-suave hover:bg-slate-50')}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {config.linhas_modo === 'responsavel' && (
                <div className="mt-3">
                  <p className="mb-2 text-xs text-texto-suave">Vê as empresas cujo responsável (coluna RESPONSÁVEL da matriz) está marcado:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {responsaveis.map((r) => {
                      const ativo = config.linhas_responsaveis.includes(r);
                      return (
                        <button
                          key={r}
                          onClick={() => mudar({ linhas_responsaveis: ativo ? config.linhas_responsaveis.filter((x) => x !== r) : [...config.linhas_responsaveis, r] })}
                          className={cn('rounded-full border px-2.5 py-1 text-xs', ativo ? 'border-marca-300 bg-marca-600 text-white' : 'border-borda text-texto hover:bg-slate-50')}
                        >
                          {r} <span className={ativo ? 'text-white/70' : 'text-texto-fraco'}>{empresas.filter((e) => e.responsavel === r).length}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {config.linhas_modo === 'selecionadas' && (
                <div className="mt-3 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {config.linhas_empresas.map((id) => {
                      const e = empresas.find((x) => x.id === id);
                      return (
                        <span key={id} className="inline-flex items-center gap-1 rounded-full bg-marca-50 px-2.5 py-1 text-xs text-marca-800">
                          {e ? `${e.codigo ? `${e.codigo} · ` : ''}${e.razao_social}` : 'Empresa removida'}
                          <button onClick={() => mudar({ linhas_empresas: config.linhas_empresas.filter((x) => x !== id) })} aria-label="Remover">
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                    {!config.linhas_empresas.length && <span className="text-xs text-texto-suave">Nenhuma empresa escolhida: a pessoa não verá linhas.</span>}
                  </div>
                  <div className="relative max-w-md">
                    <Campo value={buscaEmpresa} onChange={(e) => setBuscaEmpresa(e.target.value)} placeholder="Adicionar empresa (nome ou código)" iconeInicial={<Search className="h-4 w-4" />} />
                    {empresasFiltradas.length > 0 && (
                      <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-borda bg-white shadow-lg">
                        {empresasFiltradas.map((e) => (
                          <li key={e.id}>
                            <button
                              onClick={() => {
                                if (!config.linhas_empresas.includes(e.id)) mudar({ linhas_empresas: [...config.linhas_empresas, e.id] });
                                setBuscaEmpresa('');
                              }}
                              className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                            >
                              {e.codigo && <span className="mr-2 text-texto-fraco">{e.codigo}</span>}
                              {e.razao_social}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
              <p className="mt-3 text-xs text-texto-suave">Vale para todas as abas por empresa. Linhas de listas sem empresa ligada só aparecem para quem vê todas as empresas.</p>
            </section>

            {/* Abas e colunas */}
            <section className="rounded-xl border border-borda bg-white p-5">
              <h2 className="mb-1 text-sm font-semibold text-texto">Abas e colunas</h2>
              <p className="mb-3 text-xs text-texto-suave">Marque as abas que a pessoa abre. Em cada aba, escolha por coluna: edita, só vê ou oculta.</p>
              <ul className="divide-y divide-borda rounded-lg border border-borda">
                {abasVisiveis.map((a) => {
                  const liberada = abaLiberada(a);
                  const cols = colunas.filter((c) => c.aba_id === a.id && !c.oculta);
                  const aberta = abertas.includes(a.id);
                  const qtdOcultas = (config.colunas_ocultas[a.id] ?? []).length;
                  const qtdLeitura = (config.colunas_leitura[a.id] ?? []).length;
                  return (
                    <li key={a.id}>
                      <div className="flex items-center gap-3 px-3 py-2.5">
                        <input type="checkbox" checked={liberada} onChange={() => alternarAba(a)} aria-label={`Liberar ${a.nome}`} />
                        <button
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          onClick={() => setAbertas((s) => (aberta ? s.filter((x) => x !== a.id) : [...s, a.id]))}
                          disabled={!cols.length}
                        >
                          {cols.length ? aberta ? <ChevronDown className="h-4 w-4 text-texto-fraco" /> : <ChevronRight className="h-4 w-4 text-texto-fraco" /> : <span className="w-4" />}
                          <span className={cn('text-sm', liberada ? 'font-medium text-texto' : 'text-texto-fraco')}>{a.nome}</span>
                          {a.restrita && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-alerta">
                              <Lock className="h-3 w-3" /> restrita
                            </span>
                          )}
                        </button>
                        {liberada && cols.length > 0 && (
                          <span className="shrink-0 text-xs text-texto-suave">
                            {qtdOcultas || qtdLeitura ? [qtdOcultas && `${qtdOcultas} ocultas`, qtdLeitura && `${qtdLeitura} só leitura`].filter(Boolean).join(' · ') : 'todas as colunas'}
                          </span>
                        )}
                      </div>
                      {aberta && cols.length > 0 && (
                        <div className={cn('border-t border-borda bg-superficie px-3 py-3', !liberada && 'pointer-events-none opacity-50')}>
                          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-texto-suave">Todas:</span>
                            {(['edita', 'le', 'oculta'] as Estado[]).map((e) => (
                              <button key={e} onClick={() => definirColuna(a.id, cols.filter((c) => !c.fixa || e !== 'oculta').map((c) => c.chave), e)} className="rounded border border-borda bg-white px-2 py-0.5 hover:bg-slate-50">
                                {e === 'edita' ? 'Edita' : e === 'le' ? 'Só vê' : 'Oculta'}
                              </button>
                            ))}
                          </div>
                          <div className="grid gap-1 sm:grid-cols-2">
                            {cols.map((c) => {
                              const est = estadoColuna(a.id, c.chave);
                              const calculada = c.tipo === 'soma' || c.tipo === 'prazo' || c.tipo === 'referencia';
                              return (
                                <div key={c.chave} className="flex items-center gap-2 rounded px-1.5 py-1 hover:bg-white">
                                  <span className="min-w-0 flex-1 truncate text-xs text-texto" title={c.grupo ? `${c.grupo} — ${c.rotulo}` : c.rotulo}>
                                    {c.grupo && <span className="text-texto-fraco">{c.grupo} · </span>}
                                    {c.rotulo}
                                  </span>
                                  <div className="flex shrink-0 overflow-hidden rounded border border-borda text-[11px]">
                                    {(['edita', 'le', 'oculta'] as Estado[]).map((e) => {
                                      const bloqueado = (e === 'edita' && calculada) || (e === 'oculta' && c.fixa);
                                      return (
                                        <button
                                          key={e}
                                          disabled={bloqueado}
                                          onClick={() => definirColuna(a.id, [c.chave], e)}
                                          title={bloqueado ? (c.fixa ? 'Coluna de identificação da empresa: sempre aparece.' : 'Coluna calculada: ninguém edita.') : undefined}
                                          className={cn(
                                            'px-1.5 py-0.5 disabled:cursor-not-allowed disabled:opacity-30',
                                            est === e && !bloqueado
                                              ? e === 'oculta'
                                                ? 'bg-erro text-white'
                                                : e === 'le'
                                                  ? 'bg-slate-600 text-white'
                                                  : 'bg-marca-600 text-white'
                                              : 'bg-white text-texto-suave hover:bg-slate-50',
                                          )}
                                        >
                                          {e === 'edita' ? 'Edita' : e === 'le' ? 'Vê' : 'Oculta'}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
