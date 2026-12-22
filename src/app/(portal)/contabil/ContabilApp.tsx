'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  Building2,
  CalendarClock,
  Calculator,
  ClipboardCheck,
  FileText,
  HandCoins,
  IdCard,
  KeyRound,
  ListChecks,
  Package,
  Palette,
  Sheet,
  TrendingUp,
  Columns3,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  ListPlus,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

import { DialogoIncluirContabil, type EmpresaParaIncluir } from '@/components/contabil/DialogoIncluirContabil';
import { EditorConteudoAba } from '@/components/contabil/EditorConteudoAba';
import { EditorEstrutura } from '@/components/contabil/EditorEstrutura';
import { FiltroMultiplo } from '@/components/contabil/FiltroMultiplo';
import { GradeContabil, type FiltrosColuna } from '@/components/contabil/GradeContabil';
import { ImportarContabil } from '@/components/contabil/ImportarContabil';
import { useContabil } from '@/components/contabil/MesContabil';
import { DialogoPreencherLote, colunasParaLote, liberarMesTravado, type GrupoAlvos } from '@/components/contabil/PreencherLote';
import {
  AreaTexto,
  Botao,
  Campo,
  Carregando,
  EstadoErro,
  EstadoVazio,
  Modal,
  ModalConfirmacao,
  Popover,
  Selecao,
  Selo,
  cn,
  useAvisos,
} from '@/components/ui';
import {
  CATEGORIAS,
  CATEGORIAS_ATIVAS,
  calcularPrazo,
  categoriaDe,
  comparar,
  formatarCnpjContabil,
  lerEntrada,
  normalizar,
  textoDoValor,
  valorDaCelula,
  type AbaContabil,
  type AcessoContabil,
  type CategoriaContabil,
  type ColunaContabil,
  type LinhaContabil,
  type PendenciaContabil,
  type PlanilhaContabil,
  type ValorCelula,
} from '@/lib/contabil';
import { calcularFormula, ehFormula, recalcularDependentes } from '@/lib/contabil-formulas';
import type { ResultadoLote } from '@/lib/contabil-lote';
import { rotuloMes, rotuloPeriodo } from '@/lib/contabil-mes';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { BlocoConteudo } from '@/types/banco';

const CORES_DESTAQUE = ['#fde68a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff'];

function lerLocal<T>(chave: string, padrao: T): T {
  try {
    const v = localStorage.getItem(chave);
    return v ? (JSON.parse(v) as T) : padrao;
  } catch {
    return padrao;
  }
}
function gravarLocal(chave: string, valor: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    /* navegação privada: só não lembra */
  }
}

/** Alvo das gravações: a empresa (matriz) ou a linha da aba. */
function alvoDe(aba: AbaContabil, linha: LinhaContabil): { alvo: 'empresa' | 'linha'; id: string } {
  if (aba.tipo === 'matriz') return { alvo: 'empresa', id: linha.id };
  return { alvo: 'linha', id: linha.linha_id ?? linha.empresa_id ?? linha.id };
}

/** Chave do filtro de responsável em `filtrarLinhas(ignorar)` (não colide com chave de coluna). */
const FILTRO_RESPONSAVEL = '@responsavel';
const SEM_RESPONSAVEL = '(sem responsável)';
function nomeDoResponsavel(l: LinhaContabil): string {
  return String(l.responsavel ?? '').trim() || SEM_RESPONSAVEL;
}

/** Ícone de cada guia da planilha (pelo id da aba); as demais usam o ícone genérico. */
const ICONE_ABA: Record<string, typeof Sheet> = {
  fechamento: ClipboardCheck,
  lucros_reinf: HandCoins,
  faturamento: TrendingUp,
  transferidas: ArrowRightLeft,
  baixadas: Archive,
  senhas: KeyRound,
  patrimonios: Package,
  legendas: Palette,
  prazos_entrega: CalendarClock,
};

export function ContabilApp({
  abas: abasIniciais,
  acesso,
  abaInicial,
  pendenciasIniciais,
  abrirPendencias,
  empresaInicial,
  podeLegalizacao,
  situacaoInicial = null,
  buscaInicial = '',
  responsavelInicial = null,
}: {
  abas: AbaContabil[];
  acesso: AcessoContabil;
  abaInicial: string | null;
  pendenciasIniciais: number;
  abrirPendencias: boolean;
  empresaInicial: string | null;
  podeLegalizacao: boolean;
  situacaoInicial?: CategoriaContabil | null;
  buscaInicial?: string;
  responsavelInicial?: string | null;
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const { mes, confirmar } = useContabil();
  const supabase = useMemo(() => criarClienteNavegador(), []);

  const [abas, setAbas] = useState(abasIniciais);
  const [abaId, setAbaId] = useState<string | null>(abaInicial);
  // Uma planilha por aba e por mês ("aba|AAAA-MM"): cada mês tem os próprios valores.
  const [planilhas, setPlanilhas] = useState<Record<string, PlanilhaContabil>>({});
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [busca, setBusca] = useState(buscaInicial);
  const [categorias, setCategorias] = useState<CategoriaContabil[]>(situacaoInicial ? [situacaoInicial] : []);
  // Responsáveis marcados no filtro (pode ser mais de um).
  const [responsaveisFiltro, setResponsaveisFiltro] = useState<string[]>([]);
  const [respPedido] = useState(responsavelInicial);
  const [confirmarEdicoes, setConfirmarEdicoes] = useState(true);
  const [importar, setImportar] = useState(false);
  useEffect(() => setConfirmarEdicoes(lerLocal('contabil:confirmar-edicoes', true)), []);
  const [filtros, setFiltros] = useState<Record<string, FiltrosColuna>>({});
  const [ordenacao, setOrdenacao] = useState<{ chave: string; asc: boolean } | null>(null);
  const [ocultas, setOcultas] = useState<Record<string, string[]>>({});
  const [menuColunas, setMenuColunas] = useState(false);
  const ancoraColunas = useRef<HTMLButtonElement>(null);

  const [linhaAberta, setLinhaAberta] = useState<string | null>(null);
  const [destaque, setDestaque] = useState<string | null>(empresaInicial);

  const [qtdPendencias, setQtdPendencias] = useState(pendenciasIniciais);
  const [modalPendencias, setModalPendencias] = useState(abrirPendencias);
  const [incluir, setIncluir] = useState<{ empresa: EmpresaParaIncluir | null } | null>(null);
  const [novaLinha, setNovaLinha] = useState(false);
  const [estrutura, setEstrutura] = useState(false);
  const [excluir, setExcluir] = useState<LinhaContabil | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  // Preencher em lote: linhas marcadas na grade e o diálogo aberto.
  const [selecao, setSelecao] = useState<Set<string>>(new Set());
  const ultimaMarcada = useRef<string | null>(null);
  const [lote, setLote] = useState<{ grupos: GrupoAlvos[]; titulo?: string } | null>(null);
  const loteGravou = useRef(false);

  const aba = abas.find((a) => a.id === abaId) ?? null;
  const chaveMes = (id: string) => `${id}|${mes}`;
  const planilha = abaId ? planilhas[chaveMes(abaId)] : undefined;
  const podeCriar = acesso.admin || acesso.pode_criar;

  /* ------------------------------------------------------------ carga */

  const carregar = useCallback(
    async (id: string, silencioso = false) => {
      if (!silencioso) setCarregando(true);
      const { data, error } = await supabase.rpc('contabil_planilha', { p_aba: id, p_competencia: mes });
      if (!silencioso) setCarregando(false);
      if (error) {
        if (!silencioso) setErro(error.message);
        return;
      }
      setErro(null);
      setPlanilhas((p) => ({ ...p, [`${id}|${mes}`]: data as PlanilhaContabil }));
    },
    [supabase, mes],
  );

  const contarPendencias = useCallback(async () => {
    const { count } = await supabase.rpc('contabil_pendencias', {}, { count: 'exact', head: true });
    if (typeof count === 'number') setQtdPendencias(count);
  }, [supabase]);

  useEffect(() => {
    if (abaId && !planilhas[`${abaId}|${mes}`]) void carregar(abaId);
  }, [abaId, planilhas, carregar, mes]);

  // Trava/destrava do mês (seletor do topo) e importações recarregam a aba aberta.
  useEffect(() => {
    const aoPedir = () => setPlanilhas({});
    window.addEventListener('contabil:recarregar', aoPedir);
    return () => window.removeEventListener('contabil:recarregar', aoPedir);
  }, []);

  // ?resp=NOME (link da Conferência do Painel): filtra pelo responsável.
  useEffect(() => {
    if (!respPedido || !planilha) return;
    const alvo = respPedido.trim().toUpperCase();
    const nomes = [...new Set(planilha.linhas.map((l) => String(l.responsavel ?? '').trim()).filter(Boolean))];
    const nome = nomes.find((n) => n.toUpperCase() === alvo) ?? nomes.find((n) => alvo.startsWith(n.toUpperCase()) || n.toUpperCase().startsWith(alvo));
    setResponsaveisFiltro(nome ? [nome] : []);
    // só na primeira carga
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planilha?.aba.id]);

  // Mantém a planilha atualizada com o trabalho dos colegas.
  useEffect(() => {
    if (!abaId) return;
    const atualizar = () => {
      if (document.visibilityState === 'visible') {
        void carregar(abaId, true);
        void contarPendencias();
      }
    };
    const t = window.setInterval(atualizar, 60_000);
    window.addEventListener('focus', atualizar);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', atualizar);
    };
  }, [abaId, carregar, contarPendencias]);

  // Colunas que a pessoa escondeu na própria tela (lembradas neste navegador).
  useEffect(() => {
    if (!planilha || !abaId || ocultas[abaId]) return;
    const padrao = planilha.colunas.filter((c) => !c.visivel_padrao).map((c) => c.chave);
    setOcultas((o) => ({ ...o, [abaId]: lerLocal(`contabil:colunas:${abaId}`, padrao) }));
  }, [planilha, abaId, ocultas]);

  // Vindo de um link (?empresa=), abre a empresa na matriz.
  useEffect(() => {
    if (!empresaInicial || !planilha || planilha.aba.tipo !== 'matriz') return;
    const l = planilha.linhas.find((x) => x.empresa_id === empresaInicial || x.legalizacao_id === empresaInicial);
    if (l) {
      setDestaque(l.id);
      setLinhaAberta(l.id);
    }
    // só na primeira carga
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planilha?.aba.id]);

  function trocarAba(id: string) {
    setAbaId(id);
    setSelecao(new Set());
    ultimaMarcada.current = null;
    setOrdenacao(null);
    setLinhaAberta(null);
    setMenuColunas(false);
    const url = new URL(window.location.href);
    url.searchParams.set('aba', id);
    url.searchParams.delete('empresa');
    url.searchParams.delete('pendencias');
    window.history.replaceState(null, '', url.toString());
  }

  /* ------------------------------------------------------- derivados */

  const colunasVisiveis = useMemo(() => {
    if (!planilha || !abaId) return [];
    const esc = ocultas[abaId] ?? planilha.colunas.filter((c) => !c.visivel_padrao).map((c) => c.chave);
    return planilha.colunas.filter((c) => !esc.includes(c.chave) || c.fixa);
  }, [planilha, abaId, ocultas]);

  const temResponsavel = useMemo(() => (planilha?.linhas ?? []).some((l) => l.responsavel), [planilha]);

  const filtrosAba = useMemo(() => (abaId ? (filtros[abaId] ?? {}) : {}), [filtros, abaId]);

  /**
   * Linhas que passam nos filtros da tela. `ignorar` deixa um filtro de fora
   * (a chave da coluna ou FILTRO_RESPONSAVEL): as opções de cada filtro saem
   * das linhas que passam nos OUTROS, como no Excel — assim dá para marcar
   * várias opções no mesmo filtro.
   */
  const filtrarLinhas = useCallback(
    (ignorar?: string) => {
      if (!planilha) return [];
      const termo = normalizar(busca.trim());
      const termoDigitos = busca.replace(/\D/g, '');
      const porEmpresa = planilha.aba.tipo !== 'lista';
      const respMarcados = ignorar === FILTRO_RESPONSAVEL ? [] : responsaveisFiltro;
      const porColuna = Object.entries(filtrosAba)
        .filter(([chave, valores]) => chave !== ignorar && valores.length > 0)
        .map(([chave, valores]) => ({ coluna: planilha.colunas.find((x) => x.chave === chave), valores: new Set(valores) }))
        .filter((f): f is { coluna: ColunaContabil; valores: Set<string> } => !!f.coluna);
      return planilha.linhas.filter((l) => {
        if (porEmpresa && categorias.length && !categorias.includes(l.categoria ?? 'ativa')) return false;
        if (respMarcados.length && !respMarcados.includes(nomeDoResponsavel(l))) return false;
        for (const f of porColuna) {
          if (!f.valores.has(textoDoValor(f.coluna, valorDaCelula(l, f.coluna)) || '(vazio)')) return false;
        }
        if (!termo) return true;
        if (termoDigitos.length >= 4 && l.cnpj?.includes(termoDigitos)) return true;
        if (l.codigo && l.codigo === busca.trim()) return true;
        const textos = [l.razao_social, l.codigo, l.responsavel, ...planilha.colunas.filter((c) => c.tipo !== 'segredo').map((c) => textoDoValor(c, valorDaCelula(l, c)))];
        return textos.some((t) => t && normalizar(String(t)).includes(termo));
      });
    },
    [planilha, busca, categorias, responsaveisFiltro, filtrosAba],
  );

  // Opções do filtro de responsável, com quantas linhas cada um tem.
  const opcoesResponsavel = useMemo(() => {
    const cont = new Map<string, number>();
    for (const l of filtrarLinhas(FILTRO_RESPONSAVEL)) {
      const n = nomeDoResponsavel(l);
      cont.set(n, (cont.get(n) ?? 0) + 1);
    }
    return [...cont.entries()].sort((a, b) => (a[0] === SEM_RESPONSAVEL ? 1 : b[0] === SEM_RESPONSAVEL ? -1 : a[0].localeCompare(b[0], 'pt-BR')));
  }, [filtrarLinhas]);

  const linhas = useMemo(() => {
    if (!planilha) return [];
    let lista = filtrarLinhas();
    if (ordenacao) {
      const c = planilha.colunas.find((x) => x.chave === ordenacao.chave);
      if (c) {
        lista = [...lista].sort((a, b) => {
          const r = comparar(valorDaCelula(a, c), valorDaCelula(b, c));
          return ordenacao.asc ? r : -r;
        });
      }
    }
    return lista;
  }, [planilha, filtrarLinhas, ordenacao]);

  const contagemCategorias = useMemo(() => {
    const m: Partial<Record<CategoriaContabil, number>> = {};
    for (const l of planilha?.linhas ?? []) {
      const k = l.categoria ?? 'ativa';
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  }, [planilha]);

  const linhaSelecionada = planilha?.linhas.find((l) => l.id === linhaAberta) ?? null;
  const podeLote = !!planilha && !!aba && aba.tipo !== 'referencia' && (acesso.admin || acesso.pode_editar) && colunasParaLote(liberarMesTravado(planilha)).length > 0;
  const filtrosAtivos = categorias.length + (responsaveisFiltro.length ? 1 : 0) + Object.values(filtrosAba).filter((v) => v.length).length + (busca ? 1 : 0);

  /* --------------------------------------------------------- ações */

  function atualizarLinha(id: string, mudar: (l: LinhaContabil) => LinhaContabil) {
    if (!abaId) return;
    const k = `${abaId}|${mes}`;
    setPlanilhas((p) => {
      const pl = p[k];
      if (!pl) return p;
      return { ...p, [k]: { ...pl, linhas: pl.linhas.map((l) => (l.id === id ? mudar(l) : l)) } };
    });
  }

  /**
   * Grava uma célula no mês escolhido. "=…" é fórmula: calcula com os valores
   * da linha e grava {f, v}. Depois recalcula as fórmulas da linha que
   * dependem da célula. Com "Confirmar cada edição" ligado, pergunta antes.
   * Devolve false se a pessoa desistiu ou o banco recusou.
   */
  const salvar = useCallback(
    async (linha: LinhaContabil, coluna: ColunaContabil, entrada: ValorCelula): Promise<boolean> => {
      if (!aba || !planilha) return false;
      const formula = ehFormula(entrada) ? String(entrada).trim() : null;
      let valor: ValorCelula = entrada;
      if (formula) {
        if (coluna.campo_empresa) {
          avisar('alerta', `A coluna “${coluna.rotulo}” não aceita fórmula.`);
          return false;
        }
        const r = calcularFormula(formula, linha, planilha.colunas, coluna.chave);
        if (r.erro) {
          avisar('erro', `Fórmula com erro: ${r.erro}`);
          return false;
        }
        valor = r.valor;
      }
      const nome = String(linha.razao_social ?? linha.dados.razao_social ?? linha.dados.empresa ?? 'esta linha');
      const periodo = coluna.escopo && coluna.escopo !== 'cadastro' && coluna.escopo !== 'legado' ? ` (${rotuloPeriodo(coluna.escopo, mes)})` : '';
      if (confirmarEdicoes) {
        const antes = textoDoValor(coluna, valorDaCelula(linha, coluna)) || 'vazio';
        const depois = formula ? `${formula} → ${textoDoValor(coluna, valor) || 'vazio'}` : textoDoValor(coluna, valor) || 'vazio';
        const ok = await confirmar({
          titulo: 'Confirmar alteração?',
          mensagem: (
            <>
              <span className="block"><strong>{coluna.rotulo}</strong>{periodo} de <strong>{nome}</strong></span>
              <span className="mt-1 block">De “{antes}” para “{depois}”.</span>
              <span className="mt-2 block text-xs text-texto-fraco">Para não perguntar a cada célula, desligue “Confirmar cada edição” na barra da planilha.</span>
            </>
          ),
          rotuloConfirmar: 'Gravar',
        });
        if (!ok) return false;
      }
      const anterior = linha;
      const campo = coluna.campo_empresa as 'codigo' | 'razao_social' | 'cnpj' | 'responsavel' | null;
      const nova = (l: LinhaContabil): LinhaContabil => {
        if (campo) return { ...l, [campo]: valor === null ? null : String(valor) };
        const dados = { ...l.dados };
        const formulas = { ...(l.formulas ?? {}) };
        if (valor === null) delete dados[coluna.chave];
        else dados[coluna.chave] = valor;
        if (formula) formulas[coluna.chave] = formula;
        else delete formulas[coluna.chave];
        return { ...l, dados, formulas };
      };
      atualizarLinha(linha.id, nova);
      const { alvo, id } = alvoDe(aba, linha);
      const { data, error } = await supabase.rpc('contabil_salvar', {
        p_aba: aba.id,
        p_alvo: alvo,
        p_id: id,
        p_coluna: coluna.chave,
        p_valor: formula ? { f: formula, v: valor } : valor,
        p_competencia: mes,
      });
      if (error) {
        atualizarLinha(linha.id, () => anterior);
        avisar('erro', error.message);
        return false;
      }
      const novoId = (data as { id?: string } | null)?.id;
      if (alvo === 'linha' && novoId && !linha.linha_id) atualizarLinha(linha.id, (l) => ({ ...l, linha_id: novoId }));
      if (campo === 'cnpj' || campo === 'razao_social') void contarPendencias();

      // Fórmulas da linha que usam esta célula.
      const dependentes = recalcularDependentes(nova(linha), planilha.colunas, coluna.chave);
      if (dependentes.length) {
        atualizarLinha(linha.id, (l) => ({ ...l, dados: { ...l.dados, ...Object.fromEntries(dependentes.map((d) => [d.chave, d.v])) } }));
        const alvoLote = alvoDe(aba, { ...linha, linha_id: linha.linha_id ?? novoId ?? null });
        const r = await supabase.rpc('contabil_salvar_lote', {
          p_aba: aba.id,
          p_competencia: mes,
          p_itens: [{ alvo: alvoLote.alvo, id: alvoLote.id, dados: Object.fromEntries(dependentes.map((d) => [d.chave, { f: d.f, v: d.v }])) }],
        });
        if (r.error) avisar('alerta', `A célula foi gravada, mas as fórmulas que dependem dela não: ${r.error.message}`);
      }
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aba, planilha, supabase, avisar, contarPendencias, mes, confirmarEdicoes, confirmar],
  );

  const revelar = useCallback(
    async (linha: LinhaContabil, coluna: ColunaContabil) => {
      if (!aba || !linha.linha_id) return null;
      const { data, error } = await supabase.rpc('contabil_revelar', { p_aba: aba.id, p_id: linha.linha_id, p_coluna: coluna.chave });
      if (error) {
        avisar('erro', error.message);
        return null;
      }
      return (data as string | null) ?? '';
    },
    [aba, supabase, avisar],
  );

  async function anotar(linha: LinhaContabil, coluna: string | null, nota: string | null, cor: string | null) {
    if (!aba) return;
    const { alvo, id } = alvoDe(aba, linha);
    if (alvo === 'linha' && !linha.linha_id) {
      avisar('alerta', 'Preencha algum campo desta empresa nesta aba antes de anotar.');
      return;
    }
    if (coluna === null && cor !== null && !(await confirmar({ titulo: cor ? 'Destacar a linha?' : 'Tirar o destaque?', mensagem: cor ? 'A linha fica marcada com a cor escolhida para todos.' : 'A marca de cor sai da linha.', rotuloConfirmar: cor ? 'Destacar' : 'Tirar' }))) return;
    if (coluna !== null && !(await confirmar({ titulo: nota ? 'Salvar anotação?' : 'Apagar anotação?', mensagem: nota ? `A anotação fica na célula para todos${planilha?.colunas.find((c) => c.chave === coluna)?.escopo === 'mensal' ? ` (em ${rotuloMes(mes)})` : ''}.` : 'A anotação desta célula será apagada.', rotuloConfirmar: nota ? 'Salvar' : 'Apagar' }))) return;
    const { error } = await supabase.rpc('contabil_anotar', { p_aba: aba.id, p_alvo: alvo, p_id: id, p_coluna: coluna, p_nota: nota ?? '', p_cor: cor, p_competencia: mes });
    if (error) return avisar('erro', error.message);
    atualizarLinha(linha.id, (l) => {
      const notas = { ...l.notas };
      if (coluna) {
        if (nota) notas[coluna] = nota;
        else delete notas[coluna];
      }
      return { ...l, notas, cor: cor === null ? l.cor : cor || null };
    });
  }

  async function mudarCategoria(linha: LinhaContabil, categoria: CategoriaContabil) {
    if (!(await confirmar({ titulo: 'Mudar a situação da empresa?', mensagem: `${linha.razao_social ?? 'A empresa'} passa de “${categoriaDe(linha.categoria).rotulo}” para “${categoriaDe(categoria).rotulo}” em todas as abas.`, rotuloConfirmar: 'Mudar' }))) return;
    const anterior = linha.categoria;
    atualizarLinha(linha.id, (l) => ({ ...l, categoria }));
    const { error } = await supabase.rpc('contabil_definir_categoria', { p_id: linha.empresa_id ?? linha.id, p_categoria: categoria });
    if (error) {
      atualizarLinha(linha.id, (l) => ({ ...l, categoria: anterior }));
      return avisar('erro', error.message);
    }
    // A situação aparece nas outras abas também.
    setPlanilhas((p) => (abaId && p[`${abaId}|${mes}`] ? { [`${abaId}|${mes}`]: p[`${abaId}|${mes}`] } : {}));
  }

  async function confirmarExclusao() {
    if (!aba || !excluir) return;
    setExcluindo(true);
    const { alvo, id } = alvoDe(aba, excluir);
    const { error } = await supabase.rpc('contabil_excluir', { p_aba: aba.id, p_alvo: alvo, p_id: id });
    setExcluindo(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', aba.tipo === 'matriz' ? 'Empresa excluída da matriz.' : 'Linha excluída.');
    setExcluir(null);
    setLinhaAberta(null);
    if (aba.tipo === 'matriz') {
      setPlanilhas({});
      void contarPendencias();
    } else void carregar(aba.id, true);
  }

  /* ------------------------------------------------- preencher em lote */

  const nomeDaLinha = (l: LinhaContabil) => String(l.razao_social ?? l.dados.razao_social ?? l.dados.empresa ?? 'Linha');
  const alvoLote = (l: LinhaContabil) => (aba ? { id: alvoDe(aba, l).id, nome: nomeDaLinha(l) } : { id: l.id, nome: nomeDaLinha(l) });

  const marcarLinha = useCallback(
    (linha: LinhaContabil, intervalo: boolean) => {
      setSelecao((atual) => {
        const nova = new Set(atual);
        const ultima = ultimaMarcada.current;
        if (intervalo && ultima && ultima !== linha.id) {
          const a = linhas.findIndex((l) => l.id === ultima);
          const b = linhas.findIndex((l) => l.id === linha.id);
          if (a >= 0 && b >= 0) {
            const marcar = !atual.has(linha.id);
            for (const l of linhas.slice(Math.min(a, b), Math.max(a, b) + 1)) {
              if (marcar) nova.add(l.id);
              else nova.delete(l.id);
            }
            ultimaMarcada.current = linha.id;
            return nova;
          }
        }
        if (nova.has(linha.id)) nova.delete(linha.id);
        else nova.add(linha.id);
        ultimaMarcada.current = linha.id;
        return nova;
      });
    },
    [linhas],
  );

  const marcarTodas = useCallback(
    (marcar: boolean) =>
      setSelecao((atual) => {
        const nova = new Set(atual);
        for (const l of linhas) {
          if (marcar) nova.add(l.id);
          else nova.delete(l.id);
        }
        return nova;
      }),
    [linhas],
  );

  function abrirLote(somente?: LinhaContabil) {
    if (!planilha) return;
    if (somente) {
      setLote({ titulo: `Preencher vários meses — ${nomeDaLinha(somente)}`, grupos: [{ chave: 'linha', rotulo: 'Só esta empresa', alvos: [alvoLote(somente)] }] });
      return;
    }
    const marcadas = planilha.linhas.filter((l) => selecao.has(l.id));
    const grupos: GrupoAlvos[] = [];
    if (marcadas.length) grupos.push({ chave: 'selecao', rotulo: 'Linhas marcadas', alvos: marcadas.map(alvoLote) });
    grupos.push({ chave: 'filtradas', rotulo: linhas.length === planilha.linhas.length ? 'Todas as linhas da aba' : 'Todas as filtradas na tela', alvos: linhas.map(alvoLote) });
    setLote({ grupos });
  }

  /** Fórmulas da mesma linha que usam as colunas preenchidas (só nos meses em que o banco avisou que há fórmula). */
  async function recalcularDepoisDoLote(r: ResultadoLote, ids: string[], colunas: string[]) {
    if (!aba || !r.formulasEm.length) return;
    for (const comp of r.formulasEm) {
      const { data } = await supabase.rpc('contabil_planilha', { p_aba: aba.id, p_competencia: comp });
      const pl = data as PlanilhaContabil | null;
      if (!pl) continue;
      const itens: { alvo: string; id: string; dados: Record<string, { f: string; v: ValorCelula }> }[] = [];
      for (const l of pl.linhas) {
        const alvo = alvoDe(aba, l);
        if (!ids.includes(alvo.id) && !ids.includes(l.id)) continue;
        const mudadas = new Map<string, { f: string; v: ValorCelula }>();
        for (const chave of colunas) for (const d of recalcularDependentes(l, pl.colunas, chave)) mudadas.set(d.chave, { f: d.f, v: d.v });
        if (mudadas.size) itens.push({ alvo: alvo.alvo, id: alvo.id, dados: Object.fromEntries(mudadas) });
      }
      if (itens.length) {
        const res = await supabase.rpc('contabil_salvar_lote', { p_aba: aba.id, p_competencia: comp, p_itens: itens });
        if (res.error) avisar('alerta', `Os valores foram gravados, mas as fórmulas que dependem deles em ${rotuloMes(comp)} não: ${res.error.message}`);
      }
    }
  }

  async function exportar() {
    if (!planilha || !aba) return;
    const XLSX = await import('xlsx');
    const cols = colunasVisiveis.filter((c) => c.tipo !== 'segredo');
    const porEmpresa = aba.tipo !== 'lista';
    const cab = [...(porEmpresa ? ['Situação'] : []), ...cols.map((c) => (c.grupo && !c.fixa ? `${c.grupo} — ${c.rotulo}` : c.rotulo))];
    const dados = linhas.map((l) => [
      ...(porEmpresa ? [categoriaDe(l.categoria).rotulo] : []),
      ...cols.map((c) => {
        const v = valorDaCelula(l, c);
        if (typeof v === 'number') return v;
        return textoDoValor(c, v);
      }),
    ]);
    const ws = XLSX.utils.aoa_to_sheet([cab, ...dados]);
    ws['!cols'] = cab.map((_, i) => ({ wch: i === 0 && porEmpresa ? 16 : Math.max(10, Math.round((cols[i - (porEmpresa ? 1 : 0)]?.largura ?? 100) / 7)) }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: dados.length, c: cab.length - 1 } }) };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, aba.nome.slice(0, 31));
    XLSX.writeFile(wb, `Contabil_${aba.nome.replace(/[^\w]+/g, '_')}_${mes}.xlsx`);
  }

  function limparFiltros() {
    setBusca('');
    setCategorias([]);
    setResponsaveisFiltro([]);
    if (abaId) setFiltros((f) => ({ ...f, [abaId]: {} }));
  }

  /* ---------------------------------------------------------- render */

  if (!abas.length) {
    return (
      <div className="p-6">
        <EstadoVazio
          icone={<Lock className="h-6 w-6" />}
          titulo="Nenhuma aba liberada para você"
          descricao="O administrador do Contábil ainda não liberou abas da planilha para o seu usuário."
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col">
      {/* Alerta: empresas da Legalização sem cadastro no Contábil */}
      {qtdPendencias > 0 && (
        <button
          onClick={() => setModalPendencias(true)}
          className="sem-impressao flex items-center gap-3 border-b border-amber-200 bg-alerta-suave px-5 py-2.5 text-left text-sm text-texto transition hover:bg-amber-100 sm:px-7"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-alerta" />
          <span className="min-w-0 flex-1">
            <strong>{qtdPendencias === 1 ? '1 empresa ativa da Legalização' : `${qtdPendencias} empresas ativas da Legalização`}</strong>{' '}
            {qtdPendencias === 1 ? 'ainda não está' : 'ainda não estão'} na planilha do Contábil.
          </span>
          <span className="shrink-0 text-xs font-semibold text-marca-700">Ver e incluir →</span>
        </button>
      )}

      {/* Guias */}
      <div className="sem-impressao flex items-end gap-1 overflow-x-auto border-b border-borda bg-white px-3 pt-2 sm:px-5">
        {abas.map((a) => (
          <button
            key={a.id}
            onClick={() => trocarAba(a.id)}
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-t-lg border border-b-0 px-3.5 py-2 text-sm transition',
              a.id === abaId ? 'border-borda bg-superficie font-semibold text-marca-800' : 'border-transparent text-texto-suave hover:bg-slate-50 hover:text-texto',
            )}
            title={a.descricao ?? undefined}
          >
            {(() => {
              const Icone = ICONE_ABA[a.id] ?? (a.tipo === 'referencia' ? FileText : Sheet);
              return <Icone className={cn('h-3.5 w-3.5', a.id === abaId ? 'text-marca-600' : 'text-texto-fraco')} />;
            })()}
            {a.nome}
            {a.restrita && <Lock className="h-3 w-3 text-alerta" aria-label="Aba restrita" />}
          </button>
        ))}
        <div className="ml-auto flex shrink-0 items-center gap-1 pb-1.5 pl-3">
          <Link href="/contabil/ganho-de-capital" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-texto-suave hover:bg-slate-100 hover:text-texto">
            <Calculator className="h-3.5 w-3.5" /> Ganho de capital
          </Link>
          {acesso.admin && (
            <>
              <button onClick={() => setEstrutura(true)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-texto-suave hover:bg-slate-100 hover:text-texto">
                <Settings2 className="h-3.5 w-3.5" /> Estrutura
              </button>
              <Link href="/contabil/acessos" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-texto-suave hover:bg-slate-100 hover:text-texto">
                <ShieldCheck className="h-3.5 w-3.5" /> Acessos
              </Link>
            </>
          )}
        </div>
      </div>

      {aba?.tipo === 'referencia' ? (
        <div className="mx-auto w-full max-w-3xl px-5 py-6 sm:px-7">
          {aba.descricao && <p className="mb-5 text-sm text-texto-suave">{aba.descricao}</p>}
          {carregando && !planilha ? (
            <Carregando />
          ) : (
            <EditorConteudoAba
              key={`${aba.id}-${planilha ? 'p' : 'a'}`}
              abaId={aba.id}
              nomeAba={aba.nome}
              blocos={(planilha?.aba.conteudo ?? aba.conteudo ?? []) as BlocoConteudo[]}
              podeEditar={acesso.admin || acesso.pode_editar}
              aoSalvar={(b) => {
                setAbas((as) => as.map((a) => (a.id === aba.id ? { ...a, conteudo: b } : a)));
                setPlanilhas((p) => {
                  const k = `${aba.id}|${mes}`;
                  return p[k] ? { ...p, [k]: { ...p[k], aba: { ...p[k].aba, conteudo: b } } } : p;
                });
              }}
            />
          )}
        </div>
      ) : (
        <>
          {/* Barra de ferramentas */}
          <div className="sem-impressao flex flex-wrap items-center gap-2 border-b border-borda bg-superficie px-3 py-2 sm:px-5">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-fraco" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por código, CNPJ, nome ou valor…"
                className="h-9 w-full rounded-lg border border-borda bg-white pl-8 pr-8 text-sm outline-none focus:border-marca-400 focus:ring-2 focus:ring-marca-100"
              />
              {busca && (
                <button onClick={() => setBusca('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-texto-fraco hover:text-texto" aria-label="Limpar busca">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {temResponsavel && (
              <FiltroMultiplo className="w-48" rotulo="Responsável" valores={opcoesResponsavel} selecionados={responsaveisFiltro} aoMudar={setResponsaveisFiltro} />
            )}
            <Botao ref={ancoraColunas} variante="secundario" tamanho="sm" onClick={() => setMenuColunas((v) => !v)}>
              <Columns3 className="h-4 w-4" /> Colunas
            </Botao>
            {filtrosAtivos > 0 && (
              <Botao variante="sutil" tamanho="sm" onClick={limparFiltros}>
                <X className="h-4 w-4" /> Limpar filtros ({filtrosAtivos})
              </Botao>
            )}
            <div className="ml-auto flex items-center gap-2">
              <span className="text-xs text-texto-suave">
                {linhas.length === planilha?.linhas.length ? `${linhas.length} linhas` : `${linhas.length} de ${planilha?.linhas.length ?? 0} linhas`}
              </span>
              <Botao variante="fantasma" tamanho="icone" onClick={() => abaId && void carregar(abaId)} aria-label="Atualizar" title="Atualizar">
                <RefreshCw className={cn('h-4 w-4', carregando && 'animate-spin')} />
              </Botao>
              <label className="hidden items-center gap-1.5 text-xs text-texto-suave lg:flex" title="Pergunta antes de gravar cada célula alterada">
                <input
                  type="checkbox"
                  checked={confirmarEdicoes}
                  onChange={(e) => {
                    setConfirmarEdicoes(e.target.checked);
                    gravarLocal('contabil:confirmar-edicoes', e.target.checked);
                  }}
                />
                Confirmar cada edição
              </label>
              {podeLote && (
                <Botao variante="secundario" tamanho="sm" onClick={() => abrirLote()} title="O mesmo valor em várias empresas, colunas e meses de uma vez">
                  <ListChecks className="h-4 w-4" /> Preencher em lote
                </Botao>
              )}
              {(acesso.admin || acesso.pode_exportar) && (
                <Botao variante="secundario" tamanho="sm" onClick={() => void exportar()} disabled={!linhas.length} title={`Exporta a aba de ${rotuloMes(mes)} (o que está filtrado na tela)`}>
                  <Download className="h-4 w-4" /> Exportar
                </Botao>
              )}
              {(acesso.admin || acesso.pode_editar) && planilha && !planilha.travada && (
                <Botao variante="secundario" tamanho="sm" onClick={() => setImportar(true)} title="Preencher a aba a partir de um arquivo Excel/CSV">
                  <Upload className="h-4 w-4" /> Importar
                </Botao>
              )}
              {podeCriar && aba?.tipo === 'matriz' && (
                <Botao tamanho="sm" onClick={() => setIncluir({ empresa: null })}>
                  <Plus className="h-4 w-4" /> Nova empresa
                </Botao>
              )}
              {podeCriar && aba?.tipo === 'lista' && (
                <Botao tamanho="sm" onClick={() => setNovaLinha(true)}>
                  <Plus className="h-4 w-4" /> Nova linha
                </Botao>
              )}
            </div>
          </div>

          {/* Legenda (situação das empresas) — também filtra */}
          {aba && aba.tipo !== 'lista' && (
            <div className="sem-impressao flex flex-wrap items-center gap-1.5 border-b border-borda bg-white px-3 py-1.5 sm:px-5">
              <span className="mr-1 text-[11px] font-medium uppercase tracking-wide text-texto-fraco">Situação</span>
              {CATEGORIAS.map((c) => {
                const ativo = categorias.includes(c.valor);
                const qtd = contagemCategorias[c.valor] ?? 0;
                if (!qtd) return null;
                return (
                  <button
                    key={c.valor}
                    onClick={() => setCategorias((s) => (ativo ? s.filter((x) => x !== c.valor) : [...s, c.valor]))}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs transition',
                      ativo ? 'border-marca-300 bg-marca-50 font-semibold text-marca-800' : 'border-borda text-texto-suave hover:bg-slate-50',
                    )}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.cor }} />
                    {c.rotulo}
                    <span className="text-texto-fraco">{qtd}</span>
                  </button>
                );
              })}
              <button
                onClick={() => setCategorias(categorias.length === CATEGORIAS_ATIVAS.length && CATEGORIAS_ATIVAS.every((c) => categorias.includes(c)) ? [] : [...CATEGORIAS_ATIVAS])}
                className="ml-1 text-xs font-medium text-marca-700 hover:underline"
              >
                Só carteira em andamento
              </button>
            </div>
          )}

          {planilha?.travada && (
            <div className="sem-impressao flex items-center gap-2 border-b border-amber-200 bg-alerta-suave px-5 py-2 text-xs text-texto">
              <Lock className="h-3.5 w-3.5 text-alerta" />
              <span>
                <strong>{rotuloMes(mes, true)} está travado.</strong> As colunas por período deste mês ficam só para leitura; o cadastro das empresas continua editável.
              </span>
            </div>
          )}

          {podeLote && selecao.size > 0 && (
            <div className="sem-impressao flex flex-wrap items-center gap-2 border-b border-marca-200 bg-marca-50 px-3 py-1.5 text-xs text-marca-900 sm:px-5">
              <strong className="tabular-nums">{selecao.size}</strong> {selecao.size === 1 ? 'linha marcada' : 'linhas marcadas'}
              <Botao tamanho="sm" onClick={() => abrirLote()}>
                <ListChecks className="h-4 w-4" /> Preencher em lote
              </Botao>
              {linhas.some((l) => !selecao.has(l.id)) && (
                <button type="button" onClick={() => marcarTodas(true)} className="font-medium text-marca-700 hover:underline">
                  Marcar as {linhas.length} da tela
                </button>
              )}
              <button type="button" onClick={() => setSelecao(new Set())} className="font-medium text-marca-700 hover:underline">
                Limpar seleção
              </button>
              <span className="ml-auto hidden text-marca-800/70 md:inline">Dica: Shift + clique marca o intervalo entre duas linhas.</span>
            </div>
          )}

          {/* Planilha */}
          <div className="flex flex-col" style={{ height: 'calc(100dvh - 15rem)', minHeight: 420 }}>
            {erro ? (
              <EstadoErro mensagem={erro} aoTentarNovamente={() => abaId && void carregar(abaId)} />
            ) : !planilha ? (
              <Carregando texto="Carregando a planilha…" />
            ) : !planilha.colunas.length ? (
              <EstadoVazio titulo="Nenhuma coluna liberada" descricao="Nesta aba, todas as colunas estão ocultas para você." />
            ) : (
              <GradeContabil
                colunas={colunasVisiveis}
                linhas={linhas}
                ordenacao={ordenacao}
                aoOrdenar={setOrdenacao}
                filtros={filtrosAba}
                aoFiltrar={(chave, valores) => abaId && setFiltros((f) => ({ ...f, [abaId]: { ...(f[abaId] ?? {}), [chave]: valores } }))}
                linhasDoFiltro={filtrarLinhas}
                aoSalvar={salvar}
                aoAbrirLinha={(l) => {
                  setLinhaAberta(l.id);
                  setDestaque(l.id);
                }}
                aoRevelar={revelar}
                linhaEmDestaque={destaque}
                selecao={podeLote ? selecao : undefined}
                aoSelecionar={podeLote ? marcarLinha : undefined}
                aoSelecionarTodas={podeLote ? marcarTodas : undefined}
              />
            )}
          </div>
        </>
      )}

      {/* Menu de colunas */}
      {menuColunas && planilha && abaId && (
        <Popover ancora={ancoraColunas} aberto aoFechar={() => setMenuColunas(false)} largura={300}>
          <MenuColunas
            colunas={planilha.colunas}
            ocultas={ocultas[abaId] ?? []}
            aoMudar={(lista) => {
              setOcultas((o) => ({ ...o, [abaId]: lista }));
              gravarLocal(`contabil:colunas:${abaId}`, lista);
            }}
          />
        </Popover>
      )}

      {/* Painel da linha */}
      {linhaSelecionada && planilha && aba && (
        <PainelLinha
          aba={aba}
          planilha={planilha}
          linha={linhaSelecionada}
          podeLegalizacao={podeLegalizacao}
          aoFechar={() => setLinhaAberta(null)}
          aoSalvar={salvar}
          aoRevelar={revelar}
          aoAnotar={anotar}
          aoMudarCategoria={mudarCategoria}
          aoPreencherVarios={podeLote ? () => abrirLote(linhaSelecionada ?? undefined) : undefined}
          aoExcluir={
            (aba.tipo === 'matriz' && acesso.admin) || (aba.tipo === 'lista' && (acesso.admin || acesso.pode_excluir))
              ? () => setExcluir(linhaSelecionada)
              : undefined
          }
        />
      )}

      <ModalPendencias
        aberto={modalPendencias}
        podeIncluir={podeCriar}
        podeLegalizacao={podeLegalizacao}
        aoFechar={() => setModalPendencias(false)}
        aoIncluir={(e) => setIncluir({ empresa: e })}
        aoIncluirLote={() => {
          void contarPendencias();
          setPlanilhas({});
        }}
        quantidade={qtdPendencias}
        aoContar={setQtdPendencias}
      />

      <DialogoIncluirContabil
        aberto={!!incluir}
        empresa={incluir?.empresa ?? null}
        aoFechar={() => setIncluir(null)}
        aoIncluir={(id) => {
          void contarPendencias();
          setPlanilhas({});
          setDestaque(id);
          const matriz = abas.find((a) => a.tipo === 'matriz');
          if (matriz && abaId !== matriz.id) trocarAba(matriz.id);
        }}
      />

      {novaLinha && planilha && aba && (
        <ModalNovaLinha
          aba={aba}
          colunas={planilha.colunas}
          aoFechar={() => setNovaLinha(false)}
          aoCriar={() => {
            setNovaLinha(false);
            void carregar(aba.id, true);
          }}
        />
      )}

      {importar && planilha && aba && (
        <ImportarContabil
          aba={aba}
          planilha={planilha}
          aoFechar={() => setImportar(false)}
          aoImportar={() => {
            setImportar(false);
            void carregar(aba.id);
          }}
        />
      )}

      {estrutura && (
        <EditorEstrutura
          abas={abas}
          abaAtual={abaId}
          aoFechar={() => setEstrutura(false)}
          aoMudar={async () => {
            const { data } = await supabase.rpc('contabil_minhas_abas');
            if (data) setAbas(data as AbaContabil[]);
            setPlanilhas({});
            setOcultas({});
            router.refresh();
          }}
        />
      )}

      {lote && planilha && aba && (
        <DialogoPreencherLote
          aberto
          aoFechar={() => {
            setLote(null);
            // Outros meses também mudaram: ao fechar, tudo volta do banco
            // (com o diálogo aberto, recarregar desmontaria o resultado).
            if (loteGravou.current) {
              loteGravou.current = false;
              setPlanilhas({});
            }
          }}
          abaId={aba.id}
          colunas={liberarMesTravado(planilha)}
          grupos={lote.grupos}
          admin={acesso.admin}
          titulo={lote.titulo}
          aoConcluir={(r, ids, colunas) => {
            if (r.alteradas > 0) loteGravou.current = true;
            if (r.alteradas > 0) avisar('sucesso', `${r.alteradas.toLocaleString('pt-BR')} ${r.alteradas === 1 ? 'célula preenchida' : 'células preenchidas'}.`);
            void recalcularDepoisDoLote(r, ids, colunas);
          }}
        />
      )}

      <ModalConfirmacao
        aberto={!!excluir}
        aoFechar={() => setExcluir(null)}
        aoConfirmar={() => void confirmarExclusao()}
        carregando={excluindo}
        titulo={aba?.tipo === 'matriz' ? 'Excluir empresa da matriz?' : 'Excluir linha?'}
        mensagem={
          aba?.tipo === 'matriz'
            ? 'A empresa e as linhas dela em todas as abas do Contábil serão excluídas (fica registrado na auditoria). Para empresas que saíram do escritório, prefira mudar a situação para Transferida ou Baixada.'
            : 'A linha será excluída desta aba (fica registrado na auditoria).'
        }
        rotuloConfirmar="Excluir"
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Colunas visíveis na tela                                                    */
/* -------------------------------------------------------------------------- */

function MenuColunas({ colunas, ocultas, aoMudar }: { colunas: ColunaContabil[]; ocultas: string[]; aoMudar: (v: string[]) => void }) {
  const grupos = useMemo(() => {
    const m = new Map<string, ColunaContabil[]>();
    for (const c of colunas) {
      if (c.fixa) continue;
      const g = c.grupo ?? 'Geral';
      m.set(g, [...(m.get(g) ?? []), c]);
    }
    return [...m.entries()];
  }, [colunas]);

  return (
    <div className="flex max-h-[60vh] flex-col">
      <div className="flex items-center justify-between border-b border-borda px-3 py-2">
        <p className="text-xs font-semibold text-texto">Colunas na sua tela</p>
        <div className="flex gap-2 text-xs">
          <button className="text-marca-700 hover:underline" onClick={() => aoMudar([])}>Todas</button>
          <button className="text-marca-700 hover:underline" onClick={() => aoMudar(colunas.filter((c) => !c.visivel_padrao).map((c) => c.chave))}>Padrão</button>
        </div>
      </div>
      <div className="overflow-y-auto p-2">
        {grupos.map(([g, cols]) => {
          const todasVisiveis = cols.every((c) => !ocultas.includes(c.chave));
          return (
            <div key={g} className="mb-2">
              <label className="flex items-center gap-2 px-1 py-1 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">
                <input
                  type="checkbox"
                  checked={todasVisiveis}
                  onChange={() =>
                    aoMudar(todasVisiveis ? [...new Set([...ocultas, ...cols.map((c) => c.chave)])] : ocultas.filter((k) => !cols.some((c) => c.chave === k)))
                  }
                />
                {g}
              </label>
              {cols.map((c) => (
                <label key={c.chave} className="flex items-center gap-2 rounded px-1 py-1 pl-5 text-sm text-texto hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={!ocultas.includes(c.chave)}
                    onChange={() => aoMudar(ocultas.includes(c.chave) ? ocultas.filter((k) => k !== c.chave) : [...ocultas, c.chave])}
                  />
                  {c.rotulo}
                </label>
              ))}
            </div>
          );
        })}
      </div>
      <p className="border-t border-borda px-3 py-2 text-[11px] text-texto-fraco">Só muda a sua visualização. O que cada pessoa pode ver é definido pelo administrador do Contábil.</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Painel lateral da linha                                                     */
/* -------------------------------------------------------------------------- */

function PainelLinha({
  aba,
  planilha,
  linha,
  podeLegalizacao,
  aoFechar,
  aoSalvar,
  aoRevelar,
  aoAnotar,
  aoMudarCategoria,
  aoPreencherVarios,
  aoExcluir,
}: {
  aba: AbaContabil;
  planilha: PlanilhaContabil;
  linha: LinhaContabil;
  podeLegalizacao: boolean;
  aoPreencherVarios?: () => void;
  aoFechar: () => void;
  aoSalvar: (l: LinhaContabil, c: ColunaContabil, v: ValorCelula) => Promise<boolean>;
  aoRevelar: (l: LinhaContabil, c: ColunaContabil) => Promise<string | null>;
  aoAnotar: (l: LinhaContabil, coluna: string | null, nota: string | null, cor: string | null) => Promise<void>;
  aoMudarCategoria: (l: LinhaContabil, c: CategoriaContabil) => Promise<void>;
  aoExcluir?: () => void;
}) {
  const acesso = planilha.acesso;
  const cat = categoriaDe(linha.categoria);
  const grupos = useMemo(() => {
    const m = new Map<string, ColunaContabil[]>();
    for (const c of planilha.colunas) {
      const g = c.fixa ? 'Cadastro' : (c.grupo ?? 'Geral');
      m.set(g, [...(m.get(g) ?? []), c]);
    }
    return [...m.entries()];
  }, [planilha.colunas]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) aoFechar();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);

  const leg = linha.legalizacao;
  const divergencia =
    leg && leg.situacao
      ? leg.situacao !== 'ativa' && CATEGORIAS_ATIVAS.includes(linha.categoria ?? 'ativa')
        ? 'Na Legalização esta empresa está inativa, mas aqui ainda aparece como carteira em andamento.'
        : leg.situacao === 'ativa' && (linha.categoria === 'baixada' || linha.categoria === 'transferida')
          ? `Na Legalização esta empresa está ativa, mas aqui está como ${cat.rotulo.toLowerCase()}.`
          : null
      : null;

  const titulo = linha.razao_social ?? String(linha.dados.empresa ?? linha.dados.razao_social ?? 'Linha');

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/20" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <aside className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl" role="dialog" aria-label={titulo}>
        <header className="border-b border-borda px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: cat.cor }} />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-texto-suave">{aba.nome}{linha.codigo ? ` · código ${linha.codigo}` : ''}</p>
              <h2 className="truncate text-base font-semibold text-texto" title={titulo}>{titulo}</h2>
              {linha.cnpj && <p className="text-xs text-texto-suave">{formatarCnpjContabil(linha.cnpj)}</p>}
            </div>
            <Botao variante="fantasma" tamanho="icone" onClick={aoFechar} aria-label="Fechar">
              <X className="h-4 w-4" />
            </Botao>
          </div>

          {aba.tipo !== 'lista' && linha.empresa_id && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                value={linha.categoria ?? 'ativa'}
                onChange={(e) => void aoMudarCategoria(linha, e.target.value as CategoriaContabil)}
                disabled={!acesso.pode_editar}
                className="h-8 rounded-lg border border-borda bg-white px-2 text-xs"
                aria-label="Situação da empresa"
              >
                {CATEGORIAS.map((c) => (
                  <option key={c.valor} value={c.valor}>{c.rotulo}</option>
                ))}
              </select>
              <Link href={`/contabil/empresas/${linha.empresa_id}`} className="inline-flex items-center gap-1 rounded-lg border border-marca-200 bg-marca-50 px-2 py-1 text-xs font-medium text-marca-800 hover:bg-marca-100">
                <IdCard className="h-3.5 w-3.5" /> Ficha 360
              </Link>
              {linha.legalizacao_id ? (
                podeLegalizacao ? (
                  <Link href={`/legalizacao?empresa=${linha.legalizacao_id}`} className="inline-flex items-center gap-1 rounded-lg border border-borda px-2 py-1 text-xs text-marca-700 hover:bg-marca-50">
                    <Building2 className="h-3.5 w-3.5" /> Ver na Legalização <ExternalLink className="h-3 w-3" />
                  </Link>
                ) : (
                  <Selo tom="info">Ligada à Legalização</Selo>
                )
              ) : (
                <Selo tom="neutro">Sem cadastro na Legalização</Selo>
              )}
              {leg && <span className="text-xs text-texto-suave">Legalização: {leg.situacao === 'ativa' ? 'ativa' : 'inativa'}{leg.tributacao ? ` · ${leg.tributacao}` : ''}{leg.status ? ` · ${leg.status}` : ''}</span>}
            </div>
          )}
          {aoPreencherVarios && (
            <button
              type="button"
              onClick={aoPreencherVarios}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-marca-200 bg-white px-2.5 py-1.5 text-xs font-medium text-marca-800 hover:bg-marca-50"
              title="Ex.: OK nas conciliações de janeiro a outubro desta empresa, de uma vez"
            >
              <ListChecks className="h-3.5 w-3.5" /> Preencher vários meses de uma vez
            </button>
          )}
          {divergencia && (
            <p className="mt-2 flex items-start gap-2 rounded-lg bg-alerta-suave px-3 py-2 text-xs text-texto">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-alerta" /> {divergencia}
            </p>
          )}
          {acesso.pode_editar && (
            <div className="mt-3 flex items-center gap-1.5">
              <span className="text-[11px] text-texto-fraco">Destaque:</span>
              {CORES_DESTAQUE.map((c) => (
                <button
                  key={c}
                  onClick={() => void aoAnotar(linha, null, null, linha.cor === c ? '' : c)}
                  className={cn('h-5 w-5 rounded-full border', linha.cor === c ? 'border-texto ring-2 ring-marca-200' : 'border-borda')}
                  style={{ background: c }}
                  aria-label={`Destacar com ${c}`}
                />
              ))}
              {linha.cor && (
                <button onClick={() => void aoAnotar(linha, null, null, '')} className="text-[11px] text-texto-suave hover:underline">
                  tirar
                </button>
              )}
            </div>
          )}
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {grupos.map(([g, cols]) => (
            <section key={g}>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">{g}</h3>
              <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
                {cols.map((c) => (
                  <CampoPainel
                    key={c.chave}
                    linha={linha}
                    coluna={c}
                    podeEditar={acesso.pode_editar && !c.somente_leitura}
                    verSegredos={acesso.ver_segredos}
                    aoSalvar={aoSalvar}
                    aoRevelar={aoRevelar}
                    aoAnotar={aoAnotar}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer className="flex items-center justify-between border-t border-borda px-5 py-3">
          <p className="text-[11px] text-texto-fraco">Alterado em {new Date(linha.updated_at).toLocaleString('pt-BR')}</p>
          {aoExcluir && (
            <Botao variante="perigo" tamanho="sm" onClick={aoExcluir}>
              <Trash2 className="h-4 w-4" /> Excluir
            </Botao>
          )}
        </footer>
      </aside>
    </div>
  );
}

function CampoPainel({
  linha,
  coluna: c,
  podeEditar,
  verSegredos,
  aoSalvar,
  aoRevelar,
  aoAnotar,
}: {
  linha: LinhaContabil;
  coluna: ColunaContabil;
  podeEditar: boolean;
  verSegredos: boolean;
  aoSalvar: (l: LinhaContabil, c: ColunaContabil, v: ValorCelula) => Promise<boolean>;
  aoRevelar: (l: LinhaContabil, c: ColunaContabil) => Promise<string | null>;
  aoAnotar: (l: LinhaContabil, coluna: string | null, nota: string | null, cor: string | null) => Promise<void>;
}) {
  const valor = valorDaCelula(linha, c);
  const calculada = c.tipo === 'soma' || c.tipo === 'prazo' || c.tipo === 'referencia';
  const editavel = podeEditar && !calculada && (c.tipo !== 'segredo' || verSegredos);
  const largo = c.tipo === 'longo';
  const valorInput = c.tipo === 'data' || c.tipo === 'mes' ? String(valor ?? '') : textoDoValor(c, valor);
  const [texto, setTexto] = useState(valorInput);
  const [revelado, setRevelado] = useState<string | null>(null);
  const [anotando, setAnotando] = useState(false);
  const [nota, setNota] = useState(linha.notas[c.chave] ?? '');

  useEffect(() => setTexto(valorInput), [valorInput]);
  useEffect(() => setNota(linha.notas[c.chave] ?? ''), [linha.notas, c.chave]);
  useEffect(() => {
    if (revelado === null) return;
    const t = window.setTimeout(() => setRevelado(null), 20_000);
    return () => window.clearTimeout(t);
  }, [revelado]);

  async function confirmar(novo: string) {
    if (novo === valorInput) return;
    const v = novo.trim().startsWith('=') ? novo.trim() : c.tipo === 'data' || c.tipo === 'mes' ? novo || null : lerEntrada(c, novo);
    if (!(await aoSalvar(linha, c, v))) setTexto(valorInput);
  }

  const prazo = c.tipo === 'prazo' ? calcularPrazo(c.formula?.regra, linha.dados[c.formula?.data ?? 'data_baixa'], linha.dados[c.formula?.tributacao ?? 'tributacao']) : null;
  const listaId = `opc-${c.chave}`;

  return (
    <div className={cn('min-w-0', largo && 'sm:col-span-2')}>
      <div className="mb-1 flex items-center gap-1">
        <label className="truncate text-xs font-medium text-texto-suave" title={c.descricao ?? c.rotulo}>{c.rotulo}</label>
        {c.somente_leitura && !calculada && <Lock className="h-3 w-3 text-texto-fraco" />}
        {podeEditar && !calculada && (
          <button onClick={() => setAnotando((v) => !v)} className={cn('ml-auto rounded p-0.5', linha.notas[c.chave] ? 'text-alerta' : 'text-texto-fraco hover:text-texto')} title="Anotação">
            <MessageSquare className="h-3 w-3" />
          </button>
        )}
      </div>
      {c.tipo === 'segredo' ? (
        <div className="flex h-9 items-center gap-2 rounded-lg border border-borda bg-slate-50 px-2.5 text-sm">
          <span className="flex-1 truncate font-mono">{revelado ?? (valor ? '••••••' : '')}</span>
          {verSegredos && linha.linha_id && valor && (
            <button
              onClick={async () => setRevelado(revelado === null ? await aoRevelar(linha, c) : null)}
              className="text-texto-suave hover:text-texto"
              aria-label={revelado === null ? 'Mostrar' : 'Ocultar'}
            >
              {revelado === null ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>
          )}
        </div>
      ) : !editavel ? (
        <div className="min-h-9 rounded-lg border border-transparent bg-slate-50 px-2.5 py-2 text-sm text-texto" title={prazo?.regra}>
          {textoDoValor(c, valor) || <span className="text-texto-fraco">—</span>}
          {prazo && <p className="mt-0.5 text-[11px] text-texto-suave">{prazo.regra}</p>}
        </div>
      ) : largo ? (
        <AreaTexto value={texto} rows={3} maxLength={5000} onChange={(e) => setTexto(e.target.value)} onBlur={() => void confirmar(texto)} />
      ) : c.tipo === 'data' ? (
        <Campo type="date" value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => void confirmar(texto)} />
      ) : c.tipo === 'mes' ? (
        <Campo type="month" value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => void confirmar(texto)} />
      ) : (
        <>
          <Campo
            value={texto}
            list={c.opcoes.length ? listaId : undefined}
            maxLength={500}
            inputMode={c.tipo === 'moeda' || c.tipo === 'numero' ? 'decimal' : undefined}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={() => void confirmar(texto)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          {c.opcoes.length > 0 && (
            <datalist id={listaId}>
              {c.opcoes.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          )}
        </>
      )}
      {anotando ? (
        <div className="mt-1.5 space-y-1.5">
          <AreaTexto value={nota} rows={2} maxLength={2000} placeholder="Anotação desta célula (como o comentário do Excel)" onChange={(e) => setNota(e.target.value)} />
          <div className="flex justify-end gap-1.5">
            <Botao variante="sutil" tamanho="sm" onClick={() => setAnotando(false)}>Cancelar</Botao>
            <Botao
              tamanho="sm"
              onClick={async () => {
                await aoAnotar(linha, c.chave, nota.trim() || null, null);
                setAnotando(false);
              }}
            >
              Salvar anotação
            </Botao>
          </div>
        </div>
      ) : (
        linha.notas[c.chave] && <p className="mt-1 whitespace-pre-wrap rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">{linha.notas[c.chave]}</p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Pendências: empresas da Legalização sem cadastro no Contábil                */
/* -------------------------------------------------------------------------- */

function ModalPendencias({
  aberto,
  podeIncluir,
  podeLegalizacao,
  aoFechar,
  aoIncluir,
  aoIncluirLote,
  quantidade,
  aoContar,
}: {
  aberto: boolean;
  podeIncluir: boolean;
  podeLegalizacao: boolean;
  aoFechar: () => void;
  aoIncluir: (e: EmpresaParaIncluir) => void;
  aoIncluirLote: () => void;
  quantidade: number;
  aoContar: (n: number) => void;
}) {
  const { avisar } = useAvisos();
  const { confirmar } = useContabil();
  const [lista, setLista] = useState<PendenciaContabil[] | null>(null);
  const [busca, setBusca] = useState('');
  const [emLote, setEmLote] = useState(false);
  const [categoriaLote, setCategoriaLote] = useState<'ativa' | 'nao_fazemos'>('ativa');
  const [responsavelLote, setResponsavelLote] = useState<string | null>(null);
  const [responsaveis, setResponsaveis] = useState<string[]>([]);
  const [progresso, setProgresso] = useState<{ feitas: number; total: number } | null>(null);
  const [falhas, setFalhas] = useState<{ razao_social: string; erro: string }[]>([]);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    if (!aberto) return;
    void criarClienteNavegador()
      .rpc('contabil_pendencias')
      .then(({ data }) => {
        const l = (data as PendenciaContabil[] | null) ?? [];
        setLista(l);
        aoContar(l.length);
      });
    // recarrega quando a quantidade muda (após incluir)
  }, [aberto, quantidade, aoContar, recarga]);

  useEffect(() => {
    if (!aberto) {
      setEmLote(false);
      setFalhas([]);
      return;
    }
    void criarClienteNavegador()
      .rpc('contabil_responsaveis')
      .then(({ data }) => setResponsaveis((data as string[] | null) ?? []));
  }, [aberto]);

  const termo = normalizar(busca.trim());
  const visiveis = (lista ?? []).filter((p) => !termo || normalizar(p.razao_social).includes(termo) || (p.cnpj ?? '').includes(busca.replace(/\D/g, '') || '§'));

  /** Inclui todas as empresas visíveis (respeita o filtro), 4 por vez. */
  async function incluirTodas() {
    const alvo = visiveis;
    if (!alvo.length) return;
    const meis = alvo.filter((p) => p.tributacao?.toUpperCase().includes('MEI')).length;
    const ok = await confirmar({
      titulo: `Incluir ${alvo.length} empresa(s) no Contábil?`,
      mensagem: (
        <>
          <span className="block">
            {termo ? `As ${alvo.length} empresa(s) do filtro “${busca.trim()}”` : `Todas as ${alvo.length} empresa(s) pendentes`} entram na matriz do Contábil
            {categoriaLote === 'nao_fazemos' ? ' marcadas como “não fazemos a contabilidade”' : ' como ativas'}
            {responsavelLote ? `, com ${responsavelLote} como responsável` : ', sem responsável definido'}.
          </span>
          {categoriaLote === 'ativa' && meis > 0 && <span className="mt-1 block">{meis} MEI(s) entram na situação MEI.</span>}
          <span className="mt-2 block text-xs text-texto-suave">Os dados de cadastro (tributação, município, início) vêm da Legalização. Prioridade P4; código e porte ficam para completar na planilha.</span>
        </>
      ),
      rotuloConfirmar: `Incluir ${alvo.length}`,
    });
    if (!ok) return;
    const supabase = criarClienteNavegador();
    const erros: { razao_social: string; erro: string }[] = [];
    let feitas = 0;
    setFalhas([]);
    setProgresso({ feitas: 0, total: alvo.length });
    for (let i = 0; i < alvo.length; i += 4) {
      await Promise.all(
        alvo.slice(i, i + 4).map(async (p) => {
          const categoria = categoriaLote === 'nao_fazemos' ? 'nao_fazemos' : p.tributacao?.toUpperCase().includes('MEI') ? 'mei' : 'ativa';
          const { error } = await supabase.rpc('contabil_incluir_empresa', {
            p_dados: { responsavel: responsavelLote, categoria, dados: { prioridade: categoria === 'nao_fazemos' ? 'NÃO FAZER' : 'P4' } },
            p_legalizacao: p.id,
          });
          if (error) erros.push({ razao_social: p.razao_social, erro: error.message });
          feitas += 1;
          setProgresso({ feitas, total: alvo.length });
        }),
      );
    }
    setProgresso(null);
    setFalhas(erros);
    setEmLote(false);
    const incluidas = alvo.length - erros.length;
    if (incluidas) avisar('sucesso', `${incluidas} empresa(s) incluída(s) no Contábil.`);
    if (erros.length) avisar('alerta', `${erros.length} empresa(s) não foram incluídas — veja o motivo na lista.`);
    setBusca('');
    setRecarga((n) => n + 1);
    aoIncluirLote();
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Empresas da Legalização sem cadastro no Contábil"
      descricao="Empresas ativas na Legalização que ainda não aparecem na planilha do Contábil. Inclua as que o Contábil atende ou registre como “não fazemos a contabilidade” para tirá-las deste alerta."
      largura="lg"
    >
      {lista === null ? (
        <Carregando />
      ) : !lista.length ? (
        <EstadoVazio titulo="Nada pendente" descricao="Todas as empresas ativas da Legalização estão no Contábil." />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <Campo value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar por nome ou CNPJ" iconeInicial={<Search className="h-4 w-4" />} />
            </div>
            {podeIncluir && !progresso && (
              <Botao variante={emLote ? 'secundario' : 'primario'} onClick={() => setEmLote((v) => !v)} disabled={!visiveis.length}>
                <ListPlus className="h-4 w-4" /> {termo ? `Incluir as ${visiveis.length} filtradas` : `Incluir todas (${visiveis.length})`}
              </Botao>
            )}
          </div>
          {emLote && !progresso && (
            <div className="space-y-3 rounded-lg border border-marca-200 bg-marca-50/50 p-3">
              <p className="text-sm text-texto">
                Incluir <strong>{visiveis.length}</strong> empresa(s) de uma vez{termo ? ' (só as do filtro)' : ''}. Escolha como elas entram:
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Selecao rotulo="Situação" value={categoriaLote} onChange={(e) => setCategoriaLote(e.target.value as 'ativa' | 'nao_fazemos')}>
                  <option value="ativa">Ativa (MEI entra como MEI)</option>
                  <option value="nao_fazemos">Não fazemos a contabilidade</option>
                </Selecao>
                <Selecao rotulo="Responsável" value={responsavelLote ?? ''} onChange={(e) => setResponsavelLote(e.target.value || null)}>
                  <option value="">Sem responsável por enquanto</option>
                  {responsaveis.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </Selecao>
              </div>
              <div className="flex justify-end gap-2">
                <Botao variante="secundario" tamanho="sm" onClick={() => setEmLote(false)}>Cancelar</Botao>
                <Botao tamanho="sm" onClick={() => void incluirTodas()}>
                  <Plus className="h-4 w-4" /> Incluir {visiveis.length}
                </Botao>
              </div>
            </div>
          )}
          {progresso && (
            <div className="rounded-lg border border-borda bg-superficie p-3">
              <p className="mb-2 text-sm text-texto">Incluindo {progresso.feitas} de {progresso.total}…</p>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-marca-600 transition-all" style={{ width: `${(progresso.feitas / progresso.total) * 100}%` }} />
              </div>
            </div>
          )}
          {falhas.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-alerta-suave p-3 text-xs text-texto">
              <p className="mb-1 font-semibold">Não incluídas ({falhas.length}):</p>
              <ul className="max-h-32 space-y-0.5 overflow-y-auto">
                {falhas.map((f) => (
                  <li key={f.razao_social}>• {f.razao_social} — {f.erro}</li>
                ))}
              </ul>
            </div>
          )}
          <ul className="max-h-[55vh] divide-y divide-borda overflow-y-auto rounded-lg border border-borda">
            {visiveis.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-texto">{p.razao_social}</p>
                  <p className="text-xs text-texto-suave">
                    {[formatarCnpjContabil(p.cnpj), p.cidade, p.tributacao, `na Legalização desde ${new Date(p.created_at).toLocaleDateString('pt-BR')}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {podeLegalizacao && (
                  <Link href={`/legalizacao?empresa=${p.id}`} className="shrink-0 rounded p-1.5 text-texto-suave hover:bg-slate-100 hover:text-texto" title="Abrir na Legalização">
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                )}
                {podeIncluir ? (
                  <Botao tamanho="sm" variante="secundario" onClick={() => aoIncluir({ id: p.id, razao_social: p.razao_social, cnpj: p.cnpj, cidade: p.cidade, tributacao: p.tributacao })}>
                    <Plus className="h-4 w-4" /> Incluir
                  </Botao>
                ) : null}
              </li>
            ))}
          </ul>
          {!podeIncluir && <p className="text-xs text-texto-suave">Você não tem permissão para incluir empresas. Avise o administrador do Contábil.</p>}
        </div>
      )}
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Nova linha (abas de lista: Transferidas, Baixadas, Patrimônios…)            */
/* -------------------------------------------------------------------------- */

function ModalNovaLinha({ aba, colunas, aoFechar, aoCriar }: { aba: AbaContabil; colunas: ColunaContabil[]; aoFechar: () => void; aoCriar: () => void }) {
  const { avisar } = useAvisos();
  const { mes: competencia } = useContabil();
  const editaveis = colunas.filter((c) => !c.somente_leitura && !['soma', 'prazo', 'referencia', 'segredo'].includes(c.tipo));
  const [valores, setValores] = useState<Record<string, string>>({});
  const [empresa, setEmpresa] = useState<{ id: string; razao_social: string } | null>(null);
  const [termo, setTermo] = useState('');
  const [sugestoes, setSugestoes] = useState<{ id: string; razao_social: string; codigo: string | null; cnpj: string | null }[]>([]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (termo.trim().length < 2) {
      setSugestoes([]);
      return;
    }
    const t = window.setTimeout(async () => {
      const { data } = await criarClienteNavegador().rpc('contabil_buscar_empresas', { p_termo: termo });
      setSugestoes(((data as typeof sugestoes | null) ?? []).slice(0, 8));
    }, 250);
    return () => window.clearTimeout(t);
  }, [termo]);

  function escolher(e: (typeof sugestoes)[number]) {
    setEmpresa(e);
    setTermo('');
    setSugestoes([]);
    // Preenche o que a aba costuma repetir da matriz.
    setValores((v) => ({
      ...v,
      ...(colunas.some((c) => c.chave === 'codigo') && e.codigo ? { codigo: e.codigo } : {}),
      ...(colunas.some((c) => c.chave === 'empresa') ? { empresa: e.razao_social } : {}),
      ...(colunas.some((c) => c.chave === 'razao_social') ? { razao_social: e.razao_social } : {}),
      ...(colunas.some((c) => c.chave === 'cnpj') && e.cnpj ? { cnpj: e.cnpj } : {}),
    }));
  }

  async function criar() {
    const dados: Record<string, ValorCelula> = {};
    for (const c of editaveis) {
      const t = valores[c.chave];
      if (t === undefined || !t.trim()) continue;
      dados[c.chave] = c.tipo === 'data' || c.tipo === 'mes' ? t : lerEntrada(c, t);
    }
    if (!Object.keys(dados).length) return avisar('alerta', 'Preencha pelo menos um campo.');
    setSalvando(true);
    const { error } = await criarClienteNavegador().rpc('contabil_incluir_linha', { p_aba: aba.id, p_dados: dados, p_empresa: empresa?.id ?? null, p_competencia: competencia });
    setSalvando(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', 'Linha incluída.');
    aoCriar();
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={`Nova linha — ${aba.nome}`}
      largura="lg"
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar} disabled={salvando}>Cancelar</Botao>
          <Botao onClick={() => void criar()} carregando={salvando}>Incluir</Botao>
        </>
      }
    >
      <div className="space-y-4">
        <div className="relative">
          {empresa ? (
            <div className="flex items-center gap-2 rounded-lg border border-borda bg-superficie px-3 py-2 text-sm">
              <Building2 className="h-4 w-4 text-marca-600" />
              <span className="flex-1 truncate">Ligada a <strong>{empresa.razao_social}</strong></span>
              <button onClick={() => setEmpresa(null)} className="text-texto-suave hover:text-texto" aria-label="Desligar"><X className="h-4 w-4" /></button>
            </div>
          ) : (
            <Campo rotulo="Empresa da matriz (opcional)" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Busque por código, CNPJ ou nome para ligar a linha" iconeInicial={<Search className="h-4 w-4" />} />
          )}
          {sugestoes.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-borda bg-white shadow-lg">
              {sugestoes.map((s) => (
                <li key={s.id}>
                  <button onClick={() => escolher(s)} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50">
                    {s.codigo ? <span className="mr-2 text-texto-fraco">{s.codigo}</span> : null}
                    {s.razao_social}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {editaveis.map((c) =>
            c.tipo === 'longo' ? (
              <div key={c.chave} className="sm:col-span-2">
                <AreaTexto rotulo={c.rotulo} rows={2} value={valores[c.chave] ?? ''} onChange={(e) => setValores((v) => ({ ...v, [c.chave]: e.target.value }))} />
              </div>
            ) : c.opcoes.length && (c.tipo === 'lista' || c.tipo === 'status') ? (
              <Selecao key={c.chave} rotulo={c.rotulo} value={valores[c.chave] ?? ''} onChange={(e) => setValores((v) => ({ ...v, [c.chave]: e.target.value }))}>
                <option value="">—</option>
                {c.opcoes.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </Selecao>
            ) : (
              <Campo
                key={c.chave}
                rotulo={c.rotulo}
                type={c.tipo === 'data' ? 'date' : c.tipo === 'mes' ? 'month' : 'text'}
                value={valores[c.chave] ?? ''}
                onChange={(e) => setValores((v) => ({ ...v, [c.chave]: e.target.value }))}
              />
            ),
          )}
        </div>
      </div>
    </Modal>
  );
}
