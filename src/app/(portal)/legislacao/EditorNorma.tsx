'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { Check, Info, Plus, Save } from 'lucide-react';

import { ZonaArquivos, arquivosDaColagem, paraResumo, useEnvioLegislacao } from '@/app/(portal)/legislacao/comum';
import { ListaAnexos } from '@/components/arquivos/Anexos';
import { Botao, Campo, Modal, ModalConfirmacao, cn, useAvisos } from '@/components/ui';
import { apagarArquivo } from '@/lib/arquivos';
import {
  AREAS_SUGERIDAS,
  ESFERAS,
  SITUACOES,
  TIPOS_NORMA,
  UFS,
  citacao,
  linkSeguro,
  separarAssuntos,
  type EsferaNorma,
  type Norma,
  type ResumoNorma,
  type SituacaoNorma,
  type TipoNorma,
} from '@/lib/legislacao';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { AnexoArquivo } from '@/types/banco';

const ORGAOS = [
  'Receita Federal (RFB)',
  'PGFN',
  'Comitê Gestor do Simples Nacional (CGSN)',
  'CONFAZ',
  'Secretaria da Fazenda (SEFAZ)',
  'Prefeitura municipal',
  'Ministério do Trabalho e Emprego',
  'INSS',
  'Caixa (FGTS)',
  'Junta Comercial',
  'DREI',
  'Conselho Federal de Contabilidade (CFC)',
  'Comitê de Pronunciamentos Contábeis (CPC)',
  'Presidência da República',
  'Congresso Nacional',
  'STF',
  'STJ',
  'CARF',
];

interface Formulario {
  titulo: string;
  tipo: TipoNorma;
  numero: string;
  data_publicacao: string;
  vigencia_inicio: string;
  esfera: EsferaNorma;
  uf: string;
  municipio: string;
  orgao: string;
  situacao: SituacaoNorma;
  ementa: string;
  conteudo: string;
  nota_interna: string;
  link_oficial: string;
  assuntos: string;
  areas: string[];
  anexos: AnexoArquivo[];
  fixada: boolean;
}

const VAZIO: Formulario = {
  titulo: '',
  tipo: 'lei',
  numero: '',
  data_publicacao: '',
  vigencia_inicio: '',
  esfera: 'federal',
  uf: '',
  municipio: '',
  orgao: '',
  situacao: 'vigente',
  ementa: '',
  conteudo: '',
  nota_interna: '',
  link_oficial: '',
  assuntos: '',
  areas: [],
  anexos: [],
  fixada: false,
};

function doBanco(n: Norma): Formulario {
  return {
    titulo: n.titulo,
    tipo: n.tipo,
    numero: n.numero ?? '',
    data_publicacao: n.data_publicacao ?? '',
    vigencia_inicio: n.vigencia_inicio ?? '',
    esfera: n.esfera,
    uf: n.uf ?? '',
    municipio: n.municipio ?? '',
    orgao: n.orgao ?? '',
    situacao: n.situacao,
    ementa: n.ementa,
    conteudo: n.conteudo,
    nota_interna: n.nota_interna,
    link_oficial: n.link_oficial ?? '',
    assuntos: n.assuntos.join(', '),
    areas: n.areas,
    anexos: n.anexos,
    fixada: n.fixada,
  };
}

/** Cadastro e edição: dados da norma, texto, nota da equipe e arquivos. */
export function EditorNorma({ id, aoFechar, aoSalvar }: { id: string | null; aoFechar: () => void; aoSalvar: (n: ResumoNorma) => void }) {
  const { avisar } = useAvisos();
  const supabase = useMemo(() => criarClienteNavegador(), []);
  // Item novo já nasce com id: os arquivos sobem para legislacao/<id>/ antes de salvar.
  const [itemId] = useState(() => id ?? crypto.randomUUID());
  const [f, setF] = useState<Formulario>(VAZIO);
  const original = useRef<Formulario>(VAZIO);
  const enviadosAgora = useRef<string[]>([]);
  const [carregando, setCarregando] = useState(!!id);
  const [salvando, setSalvando] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [sair, setSair] = useState(false);
  const [novaArea, setNovaArea] = useState('');

  useEffect(() => {
    if (!id) return;
    let ativo = true;
    void supabase
      .from('legislacao_normas')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error || !data) {
          avisar('erro', 'Não foi possível abrir o item para edição.');
          aoFechar();
          return;
        }
        const form = doBanco(data as Norma);
        original.current = form;
        setF(form);
        setCarregando(false);
      });
    return () => {
      ativo = false;
    };
    // abre uma vez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const mudou = JSON.stringify(f) !== JSON.stringify(original.current);
  const set = <K extends keyof Formulario>(k: K, v: Formulario[K]) => setF((x) => ({ ...x, [k]: v }));

  const { enviar, enviando } = useEnvioLegislacao(itemId, (novos) => {
    enviadosAgora.current.push(...novos.map((a) => a.caminho));
    setF((x) => ({ ...x, anexos: [...x.anexos, ...novos] }));
  });

  async function descartarEnviados() {
    // Arquivos que subiram nesta edição e não foram salvos não ficam soltos.
    const salvos = new Set(original.current.anexos.map((a) => a.caminho));
    for (const c of enviadosAgora.current.filter((x) => !salvos.has(x))) {
      try {
        await apagarArquivo(supabase, c);
      } catch {
        /* sem permissão para apagar: fica no storage, sem vínculo */
      }
    }
    enviadosAgora.current = [];
  }

  function fechar() {
    if (mudou && !salvando) setSair(true);
    else {
      void descartarEnviados();
      aoFechar();
    }
  }

  function validar() {
    const e: Record<string, string> = {};
    if (!f.titulo.trim()) e.titulo = 'Dê um título (ex.: “Simples Nacional — Estatuto da ME e EPP”).';
    if (f.link_oficial.trim() && !linkSeguro(f.link_oficial)) e.link_oficial = 'Use um endereço que comece com https:// ou http://';
    if (f.vigencia_inicio && f.data_publicacao && f.vigencia_inicio < f.data_publicacao) e.vigencia_inicio = 'A vigência começa antes da publicação? Confira as datas.';
    if (f.esfera === 'municipal' && !f.municipio.trim()) e.municipio = 'Informe o município.';
    return e;
  }

  async function salvar() {
    const e = validar();
    setErros(e);
    if (e.titulo || e.link_oficial || e.municipio) {
      avisar('alerta', 'Confira os campos destacados.');
      return;
    }
    setSalvando(true);
    const linha = {
      titulo: f.titulo.trim(),
      tipo: f.tipo,
      numero: f.numero.trim() || null,
      data_publicacao: f.data_publicacao || null,
      vigencia_inicio: f.vigencia_inicio || null,
      esfera: f.esfera,
      uf: f.esfera === 'estadual' || f.esfera === 'municipal' ? f.uf || null : null,
      municipio: f.esfera === 'municipal' ? f.municipio.trim() || null : null,
      orgao: f.orgao.trim() || null,
      situacao: f.situacao,
      ementa: f.ementa.trim(),
      conteudo: f.conteudo,
      nota_interna: f.nota_interna.trim(),
      link_oficial: linkSeguro(f.link_oficial),
      assuntos: separarAssuntos(f.assuntos),
      areas: f.areas,
      anexos: f.anexos,
      fixada: f.fixada,
    };
    const consulta = id
      ? supabase.from('legislacao_normas').update(linha).eq('id', id).select('*').maybeSingle()
      : supabase.from('legislacao_normas').insert({ id: itemId, ...linha }).select('*').maybeSingle();
    const { data, error } = await consulta;
    setSalvando(false);
    if (error || !data) {
      avisar('erro', error?.message ?? 'Não foi possível salvar.');
      return;
    }
    enviadosAgora.current = [];
    original.current = f;
    avisar('sucesso', id ? 'Alterações salvas.' : 'Item adicionado à Legislação e ajuda.');
    aoSalvar(paraResumo(data as Norma));
  }

  const areas = [...new Set([...AREAS_SUGERIDAS, ...f.areas])];
  const precisaUf = f.esfera === 'estadual' || f.esfera === 'municipal';

  return (
    <>
      <Modal
        aberto
        aoFechar={fechar}
        titulo={id ? 'Editar item' : 'Adicionar à Legislação e ajuda'}
        descricao="Lei, norma, manual ou orientação — com o texto, o link oficial e os arquivos que a equipe precisa consultar."
        largura="xl"
        rodape={
          <>
            <span className="mr-auto hidden text-xs text-texto-fraco sm:inline">
              {f.titulo ? `Vai aparecer como: ${citacao({ tipo: f.tipo, numero: f.numero, data_publicacao: f.data_publicacao || null })} — ${f.titulo}` : ''}
            </span>
            <Botao variante="secundario" onClick={fechar} disabled={salvando}>
              Cancelar
            </Botao>
            <Botao onClick={() => void salvar()} carregando={salvando} disabled={carregando || enviando > 0}>
              <Save className="h-4 w-4" /> Salvar
            </Botao>
          </>
        }
      >
        {carregando ? (
          <p className="py-10 text-center text-sm text-texto-suave">Carregando…</p>
        ) : (
          <div
            className="space-y-5"
            onPaste={(e) => {
              const arquivos = arquivosDaColagem(e);
              if (arquivos.length) {
                e.preventDefault();
                void enviar(arquivos);
              }
            }}
          >
            {/* Identificação */}
            <div className="grid gap-3 sm:grid-cols-6">
              <div className="sm:col-span-3">
                <Rotulo htmlFor="leg-tipo">Tipo</Rotulo>
                <select id="leg-tipo" value={f.tipo} onChange={(e) => set('tipo', e.target.value as TipoNorma)} className="h-10 w-full rounded-lg border border-borda bg-white px-2 text-sm">
                  {(['Legislação', 'Atos da administração', 'Ajuda e uso interno'] as const).map((g) => (
                    <optgroup key={g} label={g}>
                      {TIPOS_NORMA.filter((t) => t.grupo === g).map((t) => (
                        <option key={t.valor} value={t.valor}>{t.rotulo}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <Campo rotulo="Número" value={f.numero} onChange={(e) => set('numero', e.target.value)} placeholder="Ex.: 123/2006 ou RFB nº 2.110/2022" maxLength={60} />
              </div>
              <div className="sm:col-span-6">
                <Campo rotulo="Título *" value={f.titulo} onChange={(e) => set('titulo', e.target.value)} placeholder="Do que se trata, em poucas palavras" maxLength={200} erro={erros.titulo} />
              </div>
              <div className="sm:col-span-2">
                <Campo rotulo="Data de publicação" type="date" value={f.data_publicacao} onChange={(e) => set('data_publicacao', e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <Campo rotulo="Vigência a partir de" type="date" value={f.vigencia_inicio} onChange={(e) => set('vigencia_inicio', e.target.value)} erro={erros.vigencia_inicio} />
              </div>
              <div className="sm:col-span-2">
                <Rotulo htmlFor="leg-situacao">Situação</Rotulo>
                <select id="leg-situacao" value={f.situacao} onChange={(e) => set('situacao', e.target.value as SituacaoNorma)} className="h-10 w-full rounded-lg border border-borda bg-white px-2 text-sm">
                  {SITUACOES.map((s) => (
                    <option key={s.valor} value={s.valor}>{s.rotulo}</option>
                  ))}
                </select>
              </div>
              <div className={precisaUf ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <Rotulo htmlFor="leg-esfera">Esfera</Rotulo>
                <select id="leg-esfera" value={f.esfera} onChange={(e) => set('esfera', e.target.value as EsferaNorma)} className="h-10 w-full rounded-lg border border-borda bg-white px-2 text-sm">
                  {ESFERAS.map((e) => (
                    <option key={e.valor} value={e.valor}>{e.rotulo}</option>
                  ))}
                </select>
              </div>
              {precisaUf && (
                <div className="sm:col-span-1">
                  <Rotulo htmlFor="leg-uf">UF</Rotulo>
                  <select id="leg-uf" value={f.uf} onChange={(e) => set('uf', e.target.value)} className="h-10 w-full rounded-lg border border-borda bg-white px-2 text-sm">
                    <option value="">—</option>
                    {UFS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
              )}
              {f.esfera === 'municipal' && (
                <div className="sm:col-span-3">
                  <Campo rotulo="Município" value={f.municipio} onChange={(e) => set('municipio', e.target.value)} maxLength={120} erro={erros.municipio} />
                </div>
              )}
              <div className={f.esfera === 'municipal' ? 'sm:col-span-6' : precisaUf ? 'sm:col-span-3' : 'sm:col-span-3'}>
                <Campo rotulo="Órgão" value={f.orgao} onChange={(e) => set('orgao', e.target.value)} list="leg-orgaos" placeholder="Quem publicou" maxLength={120} />
                <datalist id="leg-orgaos">
                  {ORGAOS.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>
              </div>
              <div className="sm:col-span-6">
                <Campo
                  rotulo="Link oficial"
                  value={f.link_oficial}
                  onChange={(e) => set('link_oficial', e.target.value)}
                  placeholder="https://www.planalto.gov.br/… (onde conferir a redação atualizada)"
                  inputMode="url"
                  maxLength={1000}
                  erro={erros.link_oficial}
                />
              </div>
            </div>

            {/* Texto */}
            <div className="space-y-3">
              <div>
                <Rotulo htmlFor="leg-ementa">Ementa / resumo</Rotulo>
                <textarea id="leg-ementa" value={f.ementa} onChange={(e) => set('ementa', e.target.value)} rows={2} maxLength={4000} placeholder="O que a norma diz, em uma ou duas frases" className={AREA} />
              </div>
              <div>
                <Rotulo htmlFor="leg-conteudo">Texto</Rotulo>
                <textarea
                  id="leg-conteudo"
                  value={f.conteudo}
                  onChange={(e) => set('conteudo', e.target.value)}
                  rows={9}
                  maxLength={400000}
                  placeholder="Cole aqui o texto da norma, os artigos que a equipe usa ou o passo a passo da ajuda. A busca procura também neste texto."
                  className={cn(AREA, 'font-[450] leading-relaxed')}
                />
                <p className="mt-0.5 text-right text-[11px] text-texto-fraco">{f.conteudo.length.toLocaleString('pt-BR')} / 400.000 caracteres</p>
              </div>
              <div>
                <Rotulo htmlFor="leg-nota">Nota da equipe (como aplicamos aqui)</Rotulo>
                <textarea
                  id="leg-nota"
                  value={f.nota_interna}
                  onChange={(e) => set('nota_interna', e.target.value)}
                  rows={3}
                  maxLength={20000}
                  placeholder="Interpretação adotada pelo escritório, cuidados, exemplos, quem consultar…"
                  className={AREA}
                />
              </div>
            </div>

            {/* Organização */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Rotulo>Áreas</Rotulo>
                <div className="flex flex-wrap gap-1.5">
                  {areas.map((a) => {
                    const marcada = f.areas.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => set('areas', marcada ? f.areas.filter((x) => x !== a) : [...f.areas, a].slice(0, 10))}
                        aria-pressed={marcada}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs',
                          marcada ? 'border-marca-400 bg-marca-50 font-medium text-marca-800' : 'border-borda text-texto-suave hover:bg-superficie',
                        )}
                      >
                        {marcada && <Check className="h-3 w-3" />} {a}
                      </button>
                    );
                  })}
                  <span className="inline-flex items-center gap-1">
                    <input
                      value={novaArea}
                      onChange={(e) => setNovaArea(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && novaArea.trim()) {
                          e.preventDefault();
                          set('areas', [...new Set([...f.areas, novaArea.trim()])].slice(0, 10));
                          setNovaArea('');
                        }
                      }}
                      placeholder="Outra…"
                      maxLength={40}
                      className="h-7 w-24 rounded-full border border-borda px-2.5 text-xs outline-none focus:border-marca-400"
                      aria-label="Outra área"
                    />
                    {novaArea.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          set('areas', [...new Set([...f.areas, novaArea.trim()])].slice(0, 10));
                          setNovaArea('');
                        }}
                        className="rounded-full p-1 text-marca-700 hover:bg-marca-50"
                        aria-label="Incluir área"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>
                </div>
              </div>
              <div>
                <Campo rotulo="Assuntos" value={f.assuntos} onChange={(e) => set('assuntos', e.target.value)} placeholder="simples nacional, icms, folha… (separe por vírgula)" />
                {separarAssuntos(f.assuntos).length > 0 && (
                  <p className="mt-1 flex flex-wrap gap-1 text-[11px] text-marca-700">
                    {separarAssuntos(f.assuntos).map((a) => (
                      <span key={a}>#{a}</span>
                    ))}
                  </p>
                )}
              </div>
              <label className="flex items-center gap-2 text-sm text-texto-suave sm:col-span-2">
                <input type="checkbox" checked={f.fixada} onChange={(e) => set('fixada', e.target.checked)} />
                Fixar no topo da lista (para a equipe toda)
              </label>
            </div>

            {/* Arquivos */}
            <div>
              <Rotulo>Arquivos</Rotulo>
              <ZonaArquivos enviando={enviando} aoEscolher={(lista) => void enviar(lista)} />
              {f.anexos.length > 0 && (
                <ListaAnexos className="mt-3" anexos={f.anexos} aoRemover={(a) => set('anexos', f.anexos.filter((x) => x.caminho !== a.caminho))} />
              )}
            </div>

            <p className="flex items-start gap-2 rounded-lg bg-info-suave px-3 py-2 text-xs text-texto-suave">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" />
              O portal guarda o que for cadastrado aqui e não confere a norma. Informe a situação e o link oficial para a equipe sempre poder verificar a redação vigente.
            </p>
          </div>
        )}
      </Modal>

      <ModalConfirmacao
        aberto={sair}
        aoFechar={() => setSair(false)}
        titulo="Sair sem salvar?"
        mensagem="As alterações deste item (e os arquivos enviados agora) serão descartadas."
        rotuloConfirmar="Descartar"
        aoConfirmar={() => {
          setSair(false);
          void descartarEnviados();
          aoFechar();
        }}
      />
    </>
  );
}

const AREA = 'w-full rounded-lg border border-borda bg-white px-3 py-2 text-sm outline-none focus:border-marca-400 focus:ring-2 focus:ring-marca-100';

function Rotulo({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-texto-suave">
      {children}
    </label>
  );
}
