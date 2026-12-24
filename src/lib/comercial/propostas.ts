/**
 * Montagem da proposta a partir da tabela de honorários (funções puras).
 *
 * A lógica é a da planilha "Propostas": cada regime tem o valor cheio e o
 * valor praticado de cada serviço; o que é mensal soma no honorário, o que é
 * pontual soma na entrada, e as taxas públicas ficam separadas porque não são
 * receita da casa. Nenhum preço está escrito aqui: tudo vem do banco.
 */

import { centavos, novoId } from './comum';
import type {
  GrupoServico, ItemProposta, KitComercial, MotivoProposta, PrecoComercial, RegimeComercial, ServicoComercial,
} from '@/types/comercial';

export interface TabelaComercial {
  servicos: ServicoComercial[];
  precos: PrecoComercial[];
  kits: KitComercial[];
}

export interface ContextoProposta {
  motivo: MotivoProposta;
  regime: RegimeComercial;
  kit: KitComercial | null;
  comLocal: boolean;
  funcionarios: number;
  /** Lista "Órgão" do Controle Legalização: decide o nome do conselho no processo. */
  orgaos?: string[];
}

export interface TotaisProposta {
  mensal_tabela: number;
  mensal: number;
  mensal_referencia: number;
  pontual_tabela: number;
  pontual: number;
  pontual_referencia: number;
  /** Parte do pontual que é taxa pública ou de terceiro. */
  pontual_repasse: number;
  opcionais: number;
  /** O que o cliente paga no primeiro mês: honorário + valores de uma vez. */
  primeiro_mes: number;
  desconto_mensal: number;
  desconto_pontual: number;
  /** Quanto está abaixo do valor praticado (0 quando está dentro). */
  abaixo_mensal: number;
  abaixo_pontual: number;
}

/** Kits montam a abertura; nos outros motivos o conselho e as licenças já existem. */
export const kitValePara = (motivo: MotivoProposta) => motivo === 'abertura';

export const precoDe = (t: Pick<TabelaComercial, 'precos'>, servicoId: string, regime: RegimeComercial) =>
  t.precos.find((p) => p.servico_id === servicoId && p.regime === regime && p.ativo !== false) ?? null;

/** Valor cheio e praticado de um serviço, com a regra por funcionário. */
export function calcularPreco(p: Pick<PrecoComercial, 'valor' | 'praticado' | 'cobranca' | 'franquia'>, funcionarios: number) {
  if (p.cobranca === 'por_funcionario') {
    const acima = Math.max(0, Math.floor(funcionarios) - p.franquia);
    return {
      // Na tabela cheia o serviço vale pelo menos uma unidade: é o que a planilha soma antes do desconto.
      tabela: centavos(p.valor * Math.max(1, acima)),
      praticado: centavos(p.valor * acima),
      obs: acima > 0
        ? `${acima} funcionário${acima > 1 ? 's' : ''} acima da franquia de ${p.franquia}.`
        : `Sem custo até ${p.franquia} funcionários.`,
    };
  }
  return { tabela: centavos(p.valor), praticado: centavos(p.praticado), obs: '' };
}

/** Processo que a implantação abre no Controle Legalização, conforme o motivo. */
function tipoProcesso(s: ServicoComercial, motivo: MotivoProposta): string | null {
  if (s.processo_tipo !== 'Abertura') return s.processo_tipo;
  if (motivo === 'alteracao') return 'Alteração contratual';
  if (motivo === 'encerramento') return 'Baixa';
  return 'Abertura';
}

function orgaoProcesso(s: ServicoComercial, ctx: ContextoProposta): string | null {
  if (s.chave !== 'conselho') return s.processo_orgao;
  const sigla = ctx.kit?.conselho_sigla;
  return sigla && ctx.orgaos?.includes(sigla) ? sigla : s.processo_orgao;
}

/** Um serviço da tabela vira item da proposta. */
export function itemDoServico(s: ServicoComercial, t: TabelaComercial, ctx: ContextoProposta, opcional = false): ItemProposta {
  const base = {
    id: novoId(), servico: s.chave, grupo: s.grupo, natureza: s.natureza, detalhe: s.escopo, quantidade: 1, opcional,
    processo_tipo: tipoProcesso(s, ctx.motivo), processo_orgao: orgaoProcesso(s, ctx),
  };
  if (s.chave === 'conselho') {
    const taxa = centavos(ctx.kit?.taxa_conselho ?? 0);
    const nome = ctx.kit?.conselho_sigla ? `${ctx.kit.conselho_sigla} — ${s.nome}` : s.nome;
    const obs = ctx.kit?.capital_ate ? `Capital social até ${ctx.kit.capital_ate.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.` : '';
    return { ...base, descricao: nome, unitario: taxa, tabela: taxa, valor: taxa, referencia: taxa, obs };
  }
  const p = precoDe(t, s.id, ctx.regime);
  if (!p) return { ...base, descricao: s.nome, unitario: 0, tabela: 0, valor: 0, referencia: 0, obs: 'Sem preço na tabela para este regime.' };
  const v = calcularPreco(p, ctx.funcionarios);
  return { ...base, descricao: s.nome, unitario: v.praticado, tabela: v.tabela, valor: v.praticado, referencia: v.praticado, obs: v.obs };
}

/**
 * Itens que a tabela sugere para o caso. Regra:
 *  · mensais: serviços marcados para o motivo;
 *  · pontuais: na abertura com kit, os itens do kit na ordem da planilha;
 *    sem kit, os marcados para o motivo;
 *  · opcionais: aparecem na proposta sem entrar na soma;
 *  · Vigilância Sanitária (e o que mais exigir local) só com endereço físico.
 */
export function montarItens(t: TabelaComercial, ctx: ContextoProposta): ItemProposta[] {
  if (ctx.motivo === 'avulso') return [];
  const ativos = t.servicos.filter((s) => s.ativo).sort((a, b) => a.ordem - b.ordem);
  const cabe = (s: ServicoComercial) => !s.exige_local || ctx.comLocal;
  // Serviço que a tabela não oferece neste regime não aparece (ex.: PER/DCOMP no Simples).
  const temPreco = (s: ServicoComercial) => s.chave === 'conselho' || !!precoDe(t, s.id, ctx.regime);
  const comKit = !!ctx.kit && kitValePara(ctx.motivo);
  const lista: ItemProposta[] = [];

  for (const s of ativos) {
    if (s.grupo === 'mensal' && s.motivos.includes(ctx.motivo) && cabe(s) && (temPreco(s) || ctx.regime === 'mei')) lista.push(itemDoServico(s, t, ctx));
  }
  if (comKit) {
    for (const chave of ctx.kit!.servicos) {
      const s = ativos.find((x) => x.chave === chave);
      if (s && cabe(s)) lista.push(itemDoServico(s, t, ctx));
    }
  } else {
    for (const s of ativos) {
      if (s.grupo === 'pontual' && s.motivos.includes(ctx.motivo) && cabe(s) && (temPreco(s) || ctx.regime === 'mei')) lista.push(itemDoServico(s, t, ctx));
    }
  }
  for (const s of ativos) {
    if (!s.motivos_opcional.includes(ctx.motivo) || !cabe(s) || !temPreco(s)) continue;
    if (lista.some((i) => i.servico === s.chave)) continue;
    if (s.chave === 'conselho' && !ctx.kit) continue;
    lista.push(itemDoServico(s, t, ctx, true));
  }
  return lista;
}

export function itemLivre(grupo: GrupoServico): ItemProposta {
  return {
    id: novoId(), servico: '', grupo, natureza: 'honorario', descricao: '', detalhe: '', quantidade: 1, unitario: 0,
    tabela: 0, valor: 0, referencia: 0, obs: '', opcional: false, processo_tipo: null, processo_orgao: null,
  };
}

/** Troca a quantidade mantendo o valor unitário (tabela e referência acompanham). */
export function comQuantidade(i: ItemProposta, quantidade: number): ItemProposta {
  const antes = i.quantidade || 1;
  const q = Math.max(1, quantidade || 1);
  return { ...i, quantidade: q, valor: centavos(i.unitario * q), tabela: centavos((i.tabela / antes) * q), referencia: centavos((i.referencia / antes) * q) };
}

/** Troca o valor cobrado do item. Em item livre, a tabela acompanha. */
export function comValor(i: ItemProposta, valor: number): ItemProposta {
  const v = centavos(Math.max(0, valor));
  const livre = !i.servico;
  return { ...i, valor: v, unitario: centavos(v / (i.quantidade || 1)), tabela: livre ? v : i.tabela, referencia: livre ? v : i.referencia };
}

export function somarItens(itens: ItemProposta[]): TotaisProposta {
  const r = { mensal_tabela: 0, mensal: 0, mensal_referencia: 0, pontual_tabela: 0, pontual: 0, pontual_referencia: 0, pontual_repasse: 0, opcionais: 0 };
  for (const i of itens) {
    if (i.opcional) { r.opcionais += i.valor; continue; }
    if (i.grupo === 'mensal') { r.mensal_tabela += i.tabela; r.mensal += i.valor; r.mensal_referencia += i.referencia; }
    else {
      r.pontual_tabela += i.tabela; r.pontual += i.valor; r.pontual_referencia += i.referencia;
      if (i.natureza === 'repasse') r.pontual_repasse += i.valor;
    }
  }
  const c = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, centavos(v)])) as typeof r;
  return {
    ...c,
    primeiro_mes: centavos(c.mensal + c.pontual),
    desconto_mensal: centavos(Math.max(0, c.mensal_tabela - c.mensal)),
    desconto_pontual: centavos(Math.max(0, c.pontual_tabela - c.pontual)),
    abaixo_mensal: centavos(Math.max(0, c.mensal_referencia - c.mensal)),
    abaixo_pontual: centavos(Math.max(0, c.pontual_referencia - c.pontual)),
  };
}

/**
 * Fecha o total de um grupo em um valor combinado, distribuindo a diferença
 * pelos honorários na proporção de cada um. Taxas de terceiros não mudam.
 * Devolve nulo quando não há onde distribuir ou o valor não cobre as taxas.
 */
export function fecharEm(itens: ItemProposta[], grupo: GrupoServico, alvo: number): ItemProposta[] | null {
  const conta = (i: ItemProposta) => i.grupo === grupo && !i.opcional;
  const fixos = itens.filter((i) => conta(i) && i.natureza === 'repasse').reduce((s, i) => s + i.valor, 0);
  const ajustaveis = itens.filter((i) => conta(i) && i.natureza === 'honorario');
  const disponivel = centavos(alvo - fixos);
  if (ajustaveis.length === 0 || disponivel < 0) return null;
  let base = ajustaveis.filter((i) => i.valor > 0);
  let peso = (i: ItemProposta) => i.valor;
  if (base.length === 0) {
    // Tudo zerado (ex.: MEI sem tabela): distribui pela tabela cheia; se nem isso houver, em partes iguais.
    base = ajustaveis.filter((i) => i.tabela > 0);
    peso = (i) => i.tabela;
    if (base.length === 0) { base = ajustaveis; peso = () => 1; }
  }
  const soma = base.reduce((s, i) => s + peso(i), 0);
  let resto = disponivel;
  const novos = new Map<string, number>();
  base.forEach((i, k) => {
    const v = k === base.length - 1 ? centavos(resto) : centavos((disponivel * peso(i)) / soma);
    resto = centavos(resto - v);
    novos.set(i.id, v);
  });
  return itens.map((i) => (novos.has(i.id) ? comValor(i, novos.get(i.id)!) : i));
}

const essencial = (i: ItemProposta) =>
  [i.servico, i.grupo, i.natureza, i.descricao, i.detalhe, i.quantidade, i.valor, i.tabela, i.referencia, i.opcional, i.obs].join('|');

/** Os itens foram mexidos à mão desde que a tabela os montou? */
export function itensAlterados(itens: ItemProposta[], t: TabelaComercial, ctx: ContextoProposta): boolean {
  const base = montarItens(t, ctx);
  return base.length !== itens.length || base.some((b, k) => essencial(b) !== essencial(itens[k]));
}

/**
 * Refaz os itens da tabela quando muda o regime, o kit, o motivo ou o número
 * de funcionários, sem perder o que não é da tabela: itens livres e serviços
 * acrescentados à mão continuam, com o preço do novo regime.
 */
export function reaplicarTabela(itens: ItemProposta[], t: TabelaComercial, antes: ContextoProposta, depois: ContextoProposta): ItemProposta[] {
  const novos = montarItens(t, depois);
  const daTabelaAntes = new Set(montarItens(t, antes).map((i) => i.servico));
  const extras = itens
    .filter((i) => !i.servico || (!daTabelaAntes.has(i.servico) && !novos.some((n) => n.servico === i.servico)))
    .map((i) => {
      const s = i.servico ? t.servicos.find((x) => x.chave === i.servico) : null;
      return s ? { ...itemDoServico(s, t, depois, i.opcional), id: i.id } : i;
    });
  return [...novos, ...extras];
}

/** Resumo curto dos valores para mensagem (WhatsApp e e-mail). `negrito` usa os asteriscos do WhatsApp. */
export function resumoValores(
  p: { mensal: number; mensal_tabela: number; pontual: number; pontual_tabela: number; motivo: MotivoProposta },
  opcoes: { negrito?: boolean; desconto?: boolean } = {},
): string {
  const b = (s: string) => (opcoes.negrito ? `*${s}*` : s);
  const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const de = (tabela: number, valor: number) => (opcoes.desconto && tabela - valor >= 0.01 ? ` (de ${real(tabela)})` : '');
  const unico = { abertura: 'Abertura da empresa', alteracao: 'Alteração contratual', encerramento: 'Encerramento da empresa', avulso: 'Serviços', transferencia: 'Valores de entrada', reajuste: 'Valores de entrada' }[p.motivo];
  const linhas: string[] = [];
  if (p.mensal > 0) linhas.push(`${b('Honorário mensal:')} ${real(p.mensal)}${de(p.mensal_tabela, p.mensal)}`);
  if (p.pontual > 0) linhas.push(`${b(`${unico} (uma vez):`)} ${real(p.pontual)}${de(p.pontual_tabela, p.pontual)}`);
  return linhas.join('\n');
}

/** Avisos que a tela mostra ao montar a proposta. */
export function avisosDaProposta(ctx: ContextoProposta, itens: ItemProposta[], totais: TotaisProposta, anoAtual: number): { tom: 'alerta' | 'info'; texto: string }[] {
  const avisos: { tom: 'alerta' | 'info'; texto: string }[] = [];
  const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  if (ctx.regime === 'mei' && itens.some((i) => i.servico && !i.opcional && i.valor === 0 && i.tabela === 0)) {
    avisos.push({ tom: 'info', texto: 'A tabela ainda não tem preços para MEI. Digite os valores ou cadastre-os em Tabelas.' });
  }
  if (totais.abaixo_mensal > 0) avisos.push({ tom: 'alerta', texto: `Honorário mensal ${real(totais.abaixo_mensal)} abaixo do valor praticado (${real(totais.mensal_referencia)}).` });
  if (totais.abaixo_pontual > 0) avisos.push({ tom: 'alerta', texto: `Valores de uma vez ${real(totais.abaixo_pontual)} abaixo do praticado (${real(totais.pontual_referencia)}).` });
  if (ctx.kit && kitValePara(ctx.motivo)) {
    if (ctx.kit.conferir) avisos.push({ tom: 'alerta', texto: `Kit ${ctx.kit.nome}: ${ctx.kit.conferir}` });
    if (ctx.kit.ano_referencia && ctx.kit.ano_referencia < anoAtual) {
      avisos.push({ tom: 'alerta', texto: `As taxas do kit ${ctx.kit.nome} são de ${ctx.kit.ano_referencia}. Confirme os valores de ${anoAtual} no conselho e na Prefeitura.` });
    }
  }
  const fechado = itens.some((i) => i.servico === 'departamento_pessoal' && !i.opcional);
  if (ctx.regime === 'real' && fechado && ctx.funcionarios > 30) {
    avisos.push({ tom: 'info', texto: 'No Lucro Real o Departamento Pessoal é um valor fechado, com 30 funcionários como referência. Confira se ele cobre este cliente.' });
  }
  return avisos;
}

/** Validade padrão da proposta, em dias. */
export const DIAS_VALIDADE = 15;
