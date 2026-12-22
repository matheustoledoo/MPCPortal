'use client';

import { useEffect, useMemo, useState } from 'react';

import {
  AlertTriangle,
  Bookmark,
  CalendarDays,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Landmark,
  Link2,
  MapPin,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';

import { Destaque, ZonaArquivos, arquivosDaColagem, paraResumo, useEnvioLegislacao } from '@/app/(portal)/legislacao/comum';
import { ListaAnexos } from '@/components/arquivos/Anexos';
import { Botao, ModalConfirmacao, Selo, cn, useAvisos } from '@/components/ui';
import {
  abrangencia,
  citacao,
  dataCurta,
  linkSeguro,
  normalizar,
  rotuloTipoNorma,
  situacaoDe,
  trechosComTermo,
  type Norma,
  type ResumoNorma,
} from '@/lib/legislacao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { AnexoArquivo } from '@/types/banco';

const LIMITE_INICIAL = 12000;

/** Ficha do item: texto, nota da equipe, arquivos e ações. */
export function FichaNorma({
  id,
  resumo,
  termo,
  salvo,
  podeEditar,
  podeExcluir,
  aoFechar,
  aoAlternarSalvo,
  aoEditar,
  aoMudar,
}: {
  id: string;
  resumo: ResumoNorma | null;
  termo: string;
  salvo: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
  aoFechar: () => void;
  aoAlternarSalvo: () => void;
  aoEditar: () => void;
  aoMudar: (n: ResumoNorma) => void;
}) {
  const { avisar } = useAvisos();
  const supabase = useMemo(() => criarClienteNavegador(), []);
  const [norma, setNorma] = useState<Norma | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'sem-acesso'>('carregando');
  const [procurar, setProcurar] = useState(termo);
  const [textoInteiro, setTextoInteiro] = useState(false);
  const [lixeira, setLixeira] = useState(false);
  const [mudando, setMudando] = useState(false);

  // Texto completo só ao abrir (a lista não carrega).
  useEffect(() => {
    let ativo = true;
    void supabase
      .from('legislacao_normas')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (!ativo) return;
        setNorma((data as Norma | null) ?? null);
        setEstado(data ? 'pronto' : 'sem-acesso');
      });
    void supabase.rpc('legislacao_registrar_leitura', { p_norma: id });
    return () => {
      ativo = false;
    };
  }, [id, supabase]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) aoFechar();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);

  async function atualizar(campos: Partial<Norma>, sucesso?: string): Promise<boolean> {
    if (!norma) return false;
    setMudando(true);
    const { data, error } = await supabase.from('legislacao_normas').update(campos).eq('id', norma.id).select('*').maybeSingle();
    setMudando(false);
    if (error || !data) {
      avisar('erro', error?.message ?? 'Não foi possível salvar.');
      return false;
    }
    setNorma(data as Norma);
    aoMudar(paraResumo(data as Norma));
    if (sucesso) avisar('sucesso', sucesso);
    return true;
  }

  const { enviar, enviando } = useEnvioLegislacao(id, async (novos: AnexoArquivo[]) => {
    if (!norma) return;
    await atualizar({ anexos: [...norma.anexos, ...novos] }, novos.length === 1 ? 'Arquivo adicionado.' : `${novos.length} arquivos adicionados.`);
  });

  const n = norma ?? (resumo ? ({ ...resumo, conteudo: '', nota_interna: '', texto_busca: '' } as Norma) : null);
  const naLixeira = !!n?.excluida_em;
  const editavel = podeEditar && !naLixeira && estado === 'pronto';
  const link = linkSeguro(n?.link_oficial);
  const sit = n ? situacaoDe(n.situacao) : null;

  const conteudo = norma?.conteudo ?? '';
  const ocorrencias = useMemo(() => {
    const p = normalizar(procurar).trim();
    if (p.length < 2 || !conteudo) return 0;
    return normalizar(conteudo).split(p).length - 1;
  }, [procurar, conteudo]);
  const trechos = useMemo(() => (termo && conteudo ? trechosComTermo(conteudo, termo) : []), [termo, conteudo]);
  const mostrarTudo = textoInteiro || conteudo.length <= LIMITE_INICIAL || ocorrencias > 0;

  async function copiar(texto: string, aviso: string) {
    try {
      await navigator.clipboard.writeText(texto);
      avisar('sucesso', aviso);
    } catch {
      avisar('alerta', 'Não foi possível copiar automaticamente.');
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/25" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <aside
        className="flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl"
        role="dialog"
        aria-label={n?.titulo ?? 'Item da Legislação'}
        onPaste={(e) => {
          if (!editavel) return;
          const arquivos = arquivosDaColagem(e);
          if (arquivos.length) {
            e.preventDefault();
            void enviar(arquivos);
          }
        }}
      >
        <header className="border-b border-borda px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              {n && (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-texto-suave">
                  <span className="font-semibold text-marca-800">{citacao(n)}</span>
                  <span>· {rotuloTipoNorma(n.tipo)}</span>
                  {sit && <Selo tom={sit.tom}>{sit.rotulo}</Selo>}
                  {n.fixada && (
                    <span className="inline-flex items-center gap-1 text-marca-700">
                      <Pin className="h-3 w-3" /> fixado
                    </span>
                  )}
                </p>
              )}
              <h2 className="mt-1 text-lg font-semibold leading-snug text-texto">{n?.titulo ?? (estado === 'carregando' ? 'Carregando…' : 'Item não encontrado')}</h2>
            </div>
            <Botao variante="fantasma" tamanho="icone" onClick={aoFechar} aria-label="Fechar">
              <X className="h-4 w-4" />
            </Botao>
          </div>

          {n && estado !== 'sem-acesso' && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {link && (
                <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-marca-700 px-3 text-xs font-medium text-white hover:bg-marca-800">
                  <ExternalLink className="h-3.5 w-3.5" /> Fonte oficial
                </a>
              )}
              <Botao variante={salvo ? 'sutil' : 'secundario'} tamanho="sm" onClick={aoAlternarSalvo} aria-pressed={salvo}>
                <Bookmark className={cn('h-4 w-4', salvo && 'fill-current')} /> {salvo ? 'Salvo' : 'Salvar'}
              </Botao>
              <Botao variante="secundario" tamanho="sm" onClick={() => void copiar(citacao(n) + (n.titulo ? ` — ${n.titulo}` : ''), 'Citação copiada.')}>
                <Copy className="h-4 w-4" /> Copiar citação
              </Botao>
              <Botao variante="secundario" tamanho="sm" onClick={() => void copiar(`${window.location.origin}/legislacao?item=${n.id}`, 'Link copiado — só abre para quem tem acesso à Legislação.')}>
                <Link2 className="h-4 w-4" /> Copiar link
              </Botao>
              {editavel && (
                <>
                  <Botao variante="secundario" tamanho="sm" onClick={aoEditar}>
                    <Pencil className="h-4 w-4" /> Editar
                  </Botao>
                  <Botao variante="fantasma" tamanho="sm" disabled={mudando} onClick={() => void atualizar({ fixada: !n.fixada }, n.fixada ? 'Desafixado.' : 'Fixado no topo para a equipe.')}>
                    {n.fixada ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />} {n.fixada ? 'Desafixar' : 'Fixar'}
                  </Botao>
                </>
              )}
              {podeExcluir && estado === 'pronto' && (
                naLixeira ? (
                  <Botao variante="secundario" tamanho="sm" disabled={mudando} onClick={() => void atualizar({ excluida_em: null }, 'Restaurado.')}>
                    <RotateCcw className="h-4 w-4" /> Restaurar
                  </Botao>
                ) : (
                  <Botao variante="fantasma" tamanho="sm" className="text-erro hover:bg-erro-suave hover:text-erro" onClick={() => setLixeira(true)}>
                    <Trash2 className="h-4 w-4" /> Lixeira
                  </Botao>
                )
              )}
            </div>
          )}
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {estado === 'sem-acesso' && (
            <p className="rounded-lg bg-alerta-suave px-4 py-3 text-sm text-texto">
              Este item não existe mais ou está na lixeira. Se precisar dele, fale com quem administra a Legislação e ajuda.
            </p>
          )}

          {naLixeira && (
            <p className="flex items-start gap-2 rounded-lg bg-erro-suave px-4 py-3 text-sm text-texto">
              <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-erro" /> Na lixeira desde {new Date(n!.excluida_em!).toLocaleString('pt-BR')}. Só quem pode excluir vê este item; restaure para voltar a aparecer para a equipe.
            </p>
          )}

          {n && (
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Info icone={MapPin} rotulo="Onde vale" valor={abrangencia(n)} />
              {n.orgao && <Info icone={Landmark} rotulo="Órgão" valor={n.orgao} />}
              {n.data_publicacao && <Info icone={CalendarDays} rotulo="Publicação" valor={dataCurta(n.data_publicacao)} />}
              {n.vigencia_inicio && <Info icone={CalendarDays} rotulo="Vigência a partir de" valor={dataCurta(n.vigencia_inicio)} />}
              {(n.areas.length > 0 || n.assuntos.length > 0) && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-texto-fraco">Áreas e assuntos</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    {n.areas.map((a) => (
                      <span key={a} className="rounded-full bg-slate-100 px-2 py-0.5 text-texto-suave">{a}</span>
                    ))}
                    {n.assuntos.map((a) => (
                      <span key={a} className="rounded-full bg-marca-50 px-2 py-0.5 text-marca-800">#{a}</span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {n && n.situacao !== 'vigente' && (
            <p className="flex items-start gap-2 rounded-lg bg-alerta-suave px-4 py-3 text-sm text-texto">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-alerta" />
              Situação informada no cadastro: <strong>{sit?.rotulo.toLowerCase()}</strong>. Confira a redação atual na fonte oficial antes de aplicar.
            </p>
          )}

          {n?.ementa && (
            <section>
              <Titulo>Ementa / resumo</Titulo>
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-texto">
                <Destaque texto={n.ementa} termo={termo} />
              </p>
            </section>
          )}

          {norma?.nota_interna && (
            <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <Titulo icone={StickyNote}>Nota da equipe — como aplicamos aqui</Titulo>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-texto">
                <Destaque texto={norma.nota_interna} termo={termo} />
              </p>
            </section>
          )}

          {trechos.length > 0 && (
            <section>
              <Titulo icone={Search}>Onde “{termo}” aparece no texto</Titulo>
              <ul className="space-y-1.5">
                {trechos.map((t, i) => (
                  <li key={i} className="rounded-lg bg-superficie px-3 py-2 text-sm text-texto-suave">
                    <Destaque texto={t} termo={termo} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {estado === 'pronto' && (
            <section>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Titulo icone={FileText} semMargem>
                  Texto
                </Titulo>
                {conteudo && (
                  <>
                    <div className="relative ml-auto">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-texto-fraco" />
                      <input
                        value={procurar}
                        onChange={(e) => setProcurar(e.target.value)}
                        placeholder="Procurar no texto…"
                        className="h-8 w-48 rounded-lg border border-borda bg-white pl-8 pr-2 text-xs outline-none focus:border-marca-400"
                        aria-label="Procurar no texto"
                      />
                    </div>
                    {normalizar(procurar).trim().length >= 2 && (
                      <span className="text-xs tabular-nums text-texto-fraco">
                        {ocorrencias} {ocorrencias === 1 ? 'ocorrência' : 'ocorrências'}
                      </span>
                    )}
                    <Botao variante="fantasma" tamanho="sm" onClick={() => void copiar(conteudo, 'Texto copiado.')}>
                      <Copy className="h-3.5 w-3.5" /> Copiar
                    </Botao>
                  </>
                )}
              </div>
              {conteudo ? (
                <div className="rounded-xl border border-borda bg-white">
                  <div className="whitespace-pre-wrap break-words px-4 py-3 text-[14px] leading-relaxed text-texto">
                    <Destaque texto={mostrarTudo ? conteudo : conteudo.slice(0, LIMITE_INICIAL)} termo={procurar} />
                    {!mostrarTudo && '…'}
                  </div>
                  {!mostrarTudo && (
                    <button type="button" onClick={() => setTextoInteiro(true)} className="w-full border-t border-borda py-2 text-sm font-medium text-marca-700 hover:bg-marca-50">
                      Mostrar o texto inteiro ({Math.round(conteudo.length / 1000)} mil caracteres)
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-sm text-texto-fraco">
                  {n?.anexos.length ? 'O conteúdo está nos arquivos abaixo.' : link ? 'O texto não foi colado aqui — use a fonte oficial.' : 'Sem texto cadastrado.'}
                </p>
              )}
            </section>
          )}

          {estado === 'pronto' && n && (
            <section>
              <Titulo icone={FileText}>Arquivos ({n.anexos.length})</Titulo>
              <ListaAnexos
                anexos={n.anexos}
                aoRemover={
                  editavel
                    ? (a) => void atualizar({ anexos: n.anexos.filter((x) => x.caminho !== a.caminho) }, `“${a.nome}” tirado do item.`)
                    : undefined
                }
              />
              {n.anexos.length === 0 && !editavel && <p className="text-sm text-texto-fraco">Nenhum arquivo.</p>}
              {editavel && (
                <div className="mt-3">
                  <ZonaArquivos compacta enviando={enviando} aoEscolher={(f) => void enviar(f)} />
                </div>
              )}
            </section>
          )}
        </div>

        {n && (
          <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-borda px-5 py-3 text-[11px] text-texto-fraco">
            {n.criado_por_nome && <span>Cadastrado por {n.criado_por_nome} em {new Date(n.created_at).toLocaleDateString('pt-BR')}</span>}
            {n.atualizado_por_nome && <span>· Atualizado por {n.atualizado_por_nome} em {new Date(n.updated_at).toLocaleString('pt-BR')}</span>}
            <span className="ml-auto inline-flex items-center gap-1">
              <Eye className="h-3 w-3" /> {n.visualizacoes} {n.visualizacoes === 1 ? 'consulta' : 'consultas'}
            </span>
          </footer>
        )}
      </aside>

      <ModalConfirmacao
        aberto={lixeira}
        aoFechar={() => setLixeira(false)}
        titulo="Mandar para a lixeira?"
        mensagem={
          <>
            <strong>{n?.titulo}</strong> deixa de aparecer para a equipe. O texto e os arquivos continuam guardados e o item pode ser restaurado pela Lixeira.
          </>
        }
        rotuloConfirmar="Mandar para a lixeira"
        carregando={mudando}
        aoConfirmar={async () => {
          if (await atualizar({ excluida_em: new Date().toISOString() }, 'Item enviado para a lixeira.')) {
            setLixeira(false);
            aoFechar();
          }
        }}
      />
    </div>
  );
}

function Info({ icone: Icone, rotulo, valor }: { icone: typeof MapPin; rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-texto-fraco">{rotulo}</dt>
      <dd className="mt-0.5 flex items-center gap-1.5 text-texto">
        <Icone className="h-3.5 w-3.5 text-texto-fraco" /> {valor}
      </dd>
    </div>
  );
}

function Titulo({ children, icone: Icone, semMargem = false }: { children: React.ReactNode; icone?: typeof MapPin; semMargem?: boolean }) {
  return (
    <h3 className={cn('flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco', !semMargem && 'mb-2')}>
      {Icone && <Icone className="h-3.5 w-3.5" />}
      {children}
    </h3>
  );
}
