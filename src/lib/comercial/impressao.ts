/**
 * Documentos do Comercial para imprimir ou salvar em PDF: proposta, contrato,
 * diagnóstico, questionário em branco, simulação e planejamento.
 *
 * Tudo é montado no navegador com o que a RLS já liberou para a pessoa. Texto
 * de usuário sempre passa por `esc`/`escBr`.
 */

import { ESTILO_RELATORIO, agoraBr, esc, escBr } from '@/lib/impressao';
import { formatarCnae } from './cnae';
import { dataCurta, hojeIso, mascararDocumento, pontos, porcento, reais, rotuloMotivo, rotuloRegime, SITUACOES_DIMENSAO } from './comum';
import { areasPrioritarias, calcularDiagnostico, notaMaxima, pontosFortes, prioridades } from './diagnostico';
import type { PremissasPlanejamento, ResultadoPlanejamento } from './planejamento';
import { totalDaLinha } from './planejamento';
import type { EntradaSimulador, FonteTabela, ResultadoSimulador } from './simulador';
import { ANO_CBS, atividadeDe } from './simulador';
import { VARIAVEIS, preencherTexto, semVariaveisVazias, valoresDaProposta } from './textos';
import type {
  CnaeProposta, Diagnostico, EstruturaDiagnostico, EventoProposta, ItemProposta, LinhaPlanejamento, MostrarProposta, MotivoProposta, Proposta, RegimeComercial, ResultadoDimensao, Simulacao,
} from '@/types/comercial';

const ESTILO = `
<style>
  body { font-size: 11px; line-height: 1.5; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  main { max-width: 186mm; margin: 0 auto; padding: 22px 6px 30px; }
  .topo { display: flex; justify-content: space-between; align-items: center; gap: 18px; border-bottom: 3px solid #9b1c24; padding-bottom: 12px; }
  .topo img { height: 46px; }
  .topo .doc { text-align: right; }
  .topo .doc b { display: block; font-size: 17px; color: #821a21; line-height: 1.2; }
  .topo .doc span { color: #475569; }
  .para { display: flex; justify-content: space-between; gap: 18px; margin: 16px 0 14px; padding: 12px 14px; background: #fdf4f4; border-radius: 8px; break-inside: avoid; }
  .para h1 { font-size: 16px; color: #0f172a; margin: 0 0 2px; }
  .para p { margin: 0; color: #475569; }
  .para .dir { text-align: right; white-space: nowrap; }
  h2.s { background: none; color: #821a21; font-size: 12.5px; letter-spacing: 0; text-transform: none; padding: 0 0 4px; margin: 20px 0 8px; border-bottom: 1px solid #f1d4d6; break-after: avoid; }
  h3 { font-size: 11.5px; margin: 12px 0 4px; color: #0f172a; break-after: avoid; }
  .txt { margin: 0 0 8px; color: #334155; }
  table.v { width: 100%; border-collapse: collapse; }
  table.v th { background: none; color: #475569; font-size: 9.5px; font-weight: 600; text-align: left; border-bottom: 1px solid #cbd5e1; padding: 4px 6px; text-transform: uppercase; letter-spacing: .4px; }
  table.v td { padding: 7px 6px; border-bottom: 1px solid #eef2f7; vertical-align: top; }
  table.v .n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; background: none; padding: 7px 6px; margin: 0; }
  table.v th.n { padding: 4px 6px; }
  table.v tr.t td { border-top: 2px solid #821a21; border-bottom: 0; font-weight: 700; font-size: 12.5px; color: #0f172a; }
  .de { color: #94a3b8; text-decoration: line-through; margin-right: 6px; font-weight: 400; }
  .esc { color: #475569; font-size: 10px; margin-top: 2px; white-space: pre-line; }
  .tag { display: inline-block; font-size: 9px; font-weight: 600; color: #475569; background: #f1f5f9; border-radius: 99px; padding: 1px 7px; margin-left: 6px; white-space: nowrap; }
  .caixas { display: flex; gap: 10px; margin: 16px 0 4px; }
  .caixas > div { flex: 1; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; break-inside: avoid; }
  @media screen and (max-width: 640px) { .caixas { flex-direction: column; } }
  .caixas .r { color: #475569; font-size: 10px; margin: 0; }
  .caixas b { display: block; font-size: 17px; color: #0f172a; font-variant-numeric: tabular-nums; line-height: 1.35; }
  .caixas .d { background: #821a21; border-color: #821a21; }
  .caixas .d .r, .caixas .d b, .caixas .d small { color: #fff; }
  .caixas small { color: #64748b; font-size: 9.5px; }
  .barra-h { height: 7px; background: #f1f5f9; border-radius: 99px; overflow: hidden; min-width: 90px; }
  .barra-h i { display: block; height: 100%; background: #d0525a; border-radius: 99px; }
  .barra-h i.b { background: #15803d; } .barra-h i.a { background: #d97706; } .barra-h i.c { background: #b91c1c; }
  .assina { display: flex; gap: 40px; margin-top: 54px; break-inside: avoid; }
  .assina div { flex: 1; border-top: 1px solid #0f172a; padding-top: 5px; text-align: center; color: #334155; }
  .rodape { margin-top: 26px; padding-top: 8px; border-top: 1px solid #e2e8f0; color: #64748b; font-size: 9.5px; text-align: center; white-space: pre-line; }
  .nota { color: #64748b; font-size: 9.5px; margin: 6px 0 0; }
  ul.l { margin: 4px 0 8px; padding-left: 16px; } ul.l li { margin: 2px 0; }
  .colunas { display: flex; gap: 22px; } .colunas > div { flex: 1; min-width: 0; }
  .pq { break-inside: avoid; padding: 6px 0; border-bottom: 1px solid #eef2f7; }
  .notas { display: inline-flex; gap: 5px; } .notas i { width: 17px; height: 17px; border: 1px solid #94a3b8; border-radius: 50%; font-style: normal; font-size: 9px; text-align: center; line-height: 15px; color: #475569; }
  .notas i.x { background: #821a21; border-color: #821a21; color: #fff; font-weight: 700; }
  table.g { width: 100%; border-collapse: collapse; font-size: 8.5px; }
  table.g th { background: #821a21; color: #fff; font-size: 8px; padding: 4px 3px; text-align: right; } table.g th:first-child { text-align: left; }
  table.g td { padding: 3px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; border-bottom: 1px solid #eef2f7; } table.g td:first-child { text-align: left; white-space: normal; }
  table.g tr.s td { font-weight: 700; background: #fdf4f4; }
  .contrato { font-size: 11.5px; line-height: 1.65; text-align: justify; white-space: pre-wrap; }
  mark.falta { background: #fef08a; color: #713f12; font-weight: 600; padding: 0 2px; }
  .faltam { margin-top: 14px; padding: 9px 12px; border: 1px solid #fcd34d; border-radius: 8px; background: #fffbeb; color: #78350f; font-size: 11.5px; }
  @media print { main { max-width: none; padding: 0; } .faltam { display: none; } }
</style>`;

/** O mesmo documento da impressão, para mostrar dentro da tela. */
export const documentoNaTela = (corpo: string) =>
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${ESTILO_RELATORIO} html { background: #fff; } main { padding: 26px 22px 34px !important; }</style></head><body><main>${corpo.replace(/src="https?:\/\/[^"/]+\/logo-/g, 'src="/logo-')}</main></body></html>`;

const paisagem = '<style>@page { size: A4 landscape; } main { max-width: 273mm; }</style>';

/** Endereço completo: a janela de impressão não tem endereço próprio. */
const logo = () => `<img src="${esc(typeof window === 'undefined' ? '' : window.location.origin)}/logo-meta-plano.png" alt="Meta Plano Contábil">`;

const topo = (titulo: string, linhas: string[]) =>
  `<div class="topo">${logo()}<div class="doc"><b>${esc(titulo)}</b>${linhas.filter(Boolean).map((l) => `<span>${esc(l)}</span>`).join('<br>')}</div></div>`;

const paragrafos = (texto: string) =>
  texto.trim().split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p class="txt">${escBr(p.trim())}</p>`).join('');

/* -------------------------------------------------------------------------- */
/* Proposta                                                                    */
/* -------------------------------------------------------------------------- */

export interface DocumentoProposta {
  codigo: string;
  versao?: number;
  data: string;
  cliente_nome: string;
  cliente_cnpj?: string | null;
  contato?: string | null;
  cidade?: string | null;
  uf?: string | null;
  motivo: MotivoProposta;
  regime: RegimeComercial;
  itens: ItemProposta[];
  cnaes: CnaeProposta[];
  /** Já com as variáveis preenchidas. */
  apresentacao: string;
  condicoes: string;
  observacoes: string;
  validade: string | null;
  mostrar: MostrarProposta;
  responsavel?: string;
  rodape?: string;
  simulacao?: { titulo: string; ano: number; resultado: Record<string, unknown> } | null;
  diagnostico?: Pick<Diagnostico, 'estrutura' | 'respostas' | 'data' | 'nivel' | 'percentual' | 'pontos' | 'maximo'> | null;
}

interface ExtrasProposta {
  responsavel: string;
  rodape?: string;
  simulacao?: Simulacao | null;
  diagnostico?: Diagnostico | null;
}

/** Proposta do banco → documento, com as variáveis dos textos já preenchidas. */
export function documentoDaProposta(p: Proposta, o: ExtrasProposta): DocumentoProposta {
  const valores = valoresDaProposta(p, o.responsavel, 'proposta', hojeIso());
  const texto = (t: string) => semVariaveisVazias(preencherTexto(t, valores).texto);
  return {
    codigo: p.codigo, versao: p.versao, data: p.enviada_em ?? hojeIso(), cliente_nome: p.cliente_nome, cliente_cnpj: p.cliente_cnpj, contato: p.contato, cidade: p.cidade, uf: p.uf,
    motivo: p.motivo, regime: p.regime, itens: p.itens, cnaes: p.cnaes, apresentacao: texto(p.apresentacao), condicoes: texto(p.condicoes), observacoes: texto(p.observacoes),
    validade: p.validade, mostrar: p.mostrar, responsavel: o.responsavel, rodape: o.rodape,
    simulacao: o.simulacao ? { titulo: o.simulacao.titulo, ano: o.simulacao.ano, resultado: o.simulacao.resultado } : null,
    diagnostico: o.diagnostico ?? null,
  };
}

/** Versão enviada: usa a cópia guardada no momento do envio, não os valores de hoje. */
export function documentoDaVersao(p: Proposta, evento: EventoProposta, o: ExtrasProposta): DocumentoProposta {
  const d = evento.dados as Partial<Pick<Proposta, 'versao' | 'itens' | 'cnaes' | 'regime' | 'motivo' | 'validade' | 'apresentacao' | 'condicoes' | 'observacoes' | 'mensal' | 'mensal_tabela' | 'pontual' | 'pontual_tabela'>>;
  return documentoDaProposta({ ...p, ...d, enviada_em: evento.created_at }, o);
}

function linhasDeItens(itens: ItemProposta[], p: DocumentoProposta) {
  const comDesconto = p.mostrar.desconto !== false;
  const comEscopo = p.mostrar.escopo !== false;
  return itens
    .map((i) => {
      const riscado = comDesconto && i.tabela - i.valor >= 0.01 ? `<span class="de">${reais(i.tabela)}</span>` : '';
      const valor = i.valor > 0 ? reais(i.valor) : riscado ? 'Sem custo' : 'Incluído';
      const obs = i.obs ? `<div class="esc">${escBr(i.obs)}</div>` : '';
      const escopo = comEscopo && i.detalhe.trim() ? `<div class="esc">${escBr(i.detalhe.trim())}</div>` : '';
      return `<tr><td><b>${esc(i.descricao)}</b>${i.quantidade > 1 ? ` × ${esc(i.quantidade.toLocaleString('pt-BR'))}` : ''}${i.natureza === 'repasse' ? '<span class="tag">taxa de terceiros</span>' : ''}${escopo}${obs}</td><td class="n">${riscado}${valor}</td></tr>`;
    })
    .join('');
}

const TITULO_UNICO: Record<MotivoProposta, string> = {
  abertura: 'Abertura da empresa (pago uma vez)', transferencia: 'Valores de entrada (pagos uma vez)', alteracao: 'Alteração contratual (pago uma vez)',
  encerramento: 'Encerramento da empresa (pago uma vez)', avulso: 'Serviços (pagos uma vez)', reajuste: 'Valores de uma vez',
};

export function htmlProposta(p: DocumentoProposta): string {
  const conta = (g: ItemProposta['grupo'], opcional = false) => p.itens.filter((i) => i.grupo === g && i.opcional === opcional && i.descricao.trim());
  const soma = (l: ItemProposta[], k: 'valor' | 'tabela') => l.reduce((s, i) => s + i[k], 0);
  const mensais = conta('mensal');
  const unicos = conta('pontual');
  const opcionais = [...conta('mensal', true), ...conta('pontual', true)];
  const mensal = soma(mensais, 'valor');
  const unico = soma(unicos, 'valor');
  const taxas = soma(unicos.filter((i) => i.natureza === 'repasse'), 'valor');
  const comDesconto = p.mostrar.desconto !== false;
  const riscado = (l: ItemProposta[]) => (comDesconto && soma(l, 'tabela') - soma(l, 'valor') >= 0.01 ? `<span class="de">${reais(soma(l, 'tabela'))}</span>` : '');
  const local = [p.cidade, p.uf].filter(Boolean).join(' / ');
  const partes: string[] = [ESTILO];

  partes.push(topo('Proposta comercial', [`Nº ${p.codigo}${p.versao && p.versao > 1 ? ` · versão ${p.versao}` : ''}`, `Emitida em ${dataCurta(p.data)}`]));
  partes.push(`<div class="para"><div><h1>${esc(p.cliente_nome)}</h1><p>${[p.cliente_cnpj ? mascararDocumento(p.cliente_cnpj) : '', p.contato ? `A/C ${p.contato}` : '', local].filter(Boolean).map(esc).join(' · ')}</p></div>
    <div class="dir"><p>${esc(rotuloMotivo(p.motivo))}</p><p>${esc(rotuloRegime(p.regime))}</p></div></div>`);
  partes.push(paragrafos(p.apresentacao));

  if (mensais.length) {
    partes.push(`<h2 class="s">Honorário mensal</h2><table class="v"><thead><tr><th>Serviço</th><th class="n">Valor por mês</th></tr></thead><tbody>${linhasDeItens(mensais, p)}
      <tr class="t"><td>Total por mês</td><td class="n">${riscado(mensais)}${reais(mensal)}</td></tr></tbody></table>`);
  }
  if (unicos.length) {
    partes.push(`<h2 class="s">${esc(TITULO_UNICO[p.motivo])}</h2><table class="v"><thead><tr><th>Serviço ou taxa</th><th class="n">Valor</th></tr></thead><tbody>${linhasDeItens(unicos, p)}
      <tr class="t"><td>Total</td><td class="n">${riscado(unicos)}${reais(unico)}</td></tr></tbody></table>`);
  }
  if (mensais.length && unicos.length) {
    partes.push(`<div class="caixas">
      <div><p class="r">Por mês</p><b>${reais(mensal)}</b><small>honorário contábil</small></div>
      <div><p class="r">Uma única vez</p><b>${reais(unico)}</b><small>${taxas > 0 ? `inclui ${reais(taxas)} em taxas de terceiros` : 'serviços iniciais'}</small></div>
      <div class="d"><p class="r">Investimento no primeiro mês</p><b>${reais(mensal + unico)}</b><small>honorário + valores de uma vez</small></div></div>`);
  }
  if (opcionais.length) {
    partes.push(`<h2 class="s">Opcionais (não somados)</h2><table class="v"><tbody>${opcionais
      .map((i) => `<tr><td><b>${esc(i.descricao)}</b>${p.mostrar.escopo !== false && i.detalhe.trim() ? `<div class="esc">${escBr(i.detalhe.trim())}</div>` : ''}</td><td class="n">${reais(i.valor)}${i.grupo === 'mensal' ? ' por mês' : ''}</td></tr>`)
      .join('')}</tbody></table>`);
  }
  if (p.observacoes.trim()) partes.push(`<h2 class="s">Observações</h2>${paragrafos(p.observacoes)}`);

  if (p.mostrar.simulacao !== false && p.simulacao) partes.push(blocoSimulacao(p.simulacao));
  if (p.mostrar.diagnostico !== false && p.diagnostico) partes.push(blocoDiagnostico(p.diagnostico));

  if (p.mostrar.cnaes !== false && p.cnaes.length) {
    partes.push(`<h2 class="s">Atividades (CNAE)</h2><table class="v"><tbody>${p.cnaes
      .map((c) => `<tr><td style="white-space:nowrap;width:86px">${esc(formatarCnae(c.codigo))}</td><td>${esc(c.descricao)}${c.principal ? '<span class="tag">principal</span>' : ''}</td></tr>`)
      .join('')}</tbody></table>`);
  }
  if (p.condicoes.trim()) {
    const linhas = p.condicoes.trim().split(/\n+/).filter((l) => l.trim());
    partes.push(`<h2 class="s">Condições</h2>${linhas.length > 1 ? `<ul class="l">${linhas.map((l) => `<li>${esc(l.trim())}</li>`).join('')}</ul>` : paragrafos(p.condicoes)}`);
  }
  // As condições costumam citar a validade: não repete.
  if (p.validade && !p.condicoes.includes(dataCurta(p.validade))) partes.push(`<p class="txt"><b>Validade:</b> até ${dataCurta(p.validade)}.</p>`);
  if (p.mostrar.assinatura !== false) {
    partes.push(`<div class="assina"><div><b>Meta Plano Contábil</b><br>${esc(p.responsavel ?? '')}</div><div><b>${esc(p.cliente_nome)}</b><br>De acordo — data: ____/____/______</div></div>`);
  }
  if (p.rodape?.trim()) partes.push(`<div class="rodape">${esc(p.rodape.trim())}</div>`);
  return partes.join('\n');
}

interface CenarioSalvo { id: string; nome: string; subtitulo?: string; mensal: number; percentual: number; impedimento?: string | null; condicao?: string | null }

function blocoSimulacao(s: NonNullable<DocumentoProposta['simulacao']>): string {
  const r = s.resultado as { cenarios?: CenarioSalvo[]; melhor_id?: string; atual?: string | null; economia_anual?: number };
  const cenarios = (r.cenarios ?? []).filter((c) => !c.impedimento).sort((a, b) => a.mensal - b.mensal);
  if (!cenarios.length) return '';
  const topoV = Math.max(...cenarios.map((c) => c.mensal), 1);
  return `<h2 class="s">Quanto a empresa paga em cada regime (${s.ano})</h2><table class="v"><tbody>${cenarios
    .map((c) => `<tr><td style="width:44%"><b>${esc(c.nome)}</b>${c.id === r.melhor_id ? '<span class="tag">menor carga</span>' : ''}${c.subtitulo ? `<div class="esc">${esc(c.subtitulo)}</div>` : ''}${c.condicao ? `<div class="esc">${esc(c.condicao)}</div>` : ''}</td>
      <td style="vertical-align:middle"><div class="barra-h"><i class="${c.id === r.melhor_id ? 'b' : ''}" style="width:${Math.max(2, (c.mensal / topoV) * 100).toFixed(1)}%"></i></div></td>
      <td class="n">${reais(c.mensal)} por mês<div class="esc">${porcento(c.percentual)} do faturamento</div></td></tr>`)
    .join('')}</tbody></table>
    ${r.atual && (r.economia_anual ?? 0) > 0 ? `<p class="txt"><b>Economia estimada de ${reais(r.economia_anual)} por ano</b> em relação ao regime atual (${esc(r.atual)}).</p>` : ''}
    <p class="nota">Estimativa com os dados informados e as tabelas vigentes: inclui tributos da empresa, encargos da folha e INSS/IR do pró-labore. Não substitui a apuração.</p>`;
}

const classeSituacao = (d: ResultadoDimensao) => (d.situacao === 'critico' ? 'c' : d.situacao === 'atencao' ? 'a' : 'b');

function blocoDiagnostico(d: NonNullable<DocumentoProposta['diagnostico']>): string {
  const r = calcularDiagnostico(d.estrutura, d.respostas);
  if (!r.respondidas) return '';
  return `<h2 class="s">Diagnóstico de maturidade (${dataCurta(d.data)})</h2>
    <p class="txt">Resultado: <b>${r.pontos} de ${r.maximo} pontos (${porcento(r.percentual)})</b>${r.nivel ? ` — nível ${esc(r.nivel)}` : ''}. ${areasPrioritarias(r).length ? `Prioridades: ${esc(areasPrioritarias(r).slice(0, 3).map((x) => x.nome).join(', '))}.` : ''}</p>
    ${barrasDeAreas(r.dimensoes)}`;
}

const barrasDeAreas = (dimensoes: ResultadoDimensao[]) => `<table class="v"><tbody>${dimensoes
  .map((x) => `<tr><td style="width:38%">${esc(x.nome)}</td><td style="vertical-align:middle"><div class="barra-h"><i class="${classeSituacao(x)}" style="width:${Math.max(1, x.percentual)}%"></i></div></td><td class="n">${x.pontos}/${x.maximo}</td><td class="n" style="width:92px">${porcento(x.percentual)} · ${esc(SITUACOES_DIMENSAO[x.situacao].rotulo)}</td></tr>`)
  .join('')}</tbody></table>`;

/* -------------------------------------------------------------------------- */
/* Contrato                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * O texto é o modelo do próprio escritório, só com as variáveis preenchidas.
 * Variável sem valor aparece destacada: contrato com buraco não pode passar batido.
 */
export function htmlContrato(p: { titulo: string; codigo: string; texto: string; rodape?: string }): string {
  const faltam = new Set<string>();
  const corpo = esc(p.texto).replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, nome: string) => {
    const rotulo = VARIAVEIS.find((v) => v.nome === nome.toLowerCase())?.descricao ?? nome;
    faltam.add(rotulo);
    return `<mark class="falta">[preencher: ${esc(rotulo)}]</mark>`;
  });
  const aviso = faltam.size ? `<p class="faltam">Faltam dados neste contrato: ${[...faltam].map(esc).join(', ')}. Complete a proposta ou o modelo e gere de novo.</p>` : '';
  return `${ESTILO}${topo(p.titulo, [`Proposta ${p.codigo}`])}${aviso}<div class="contrato" style="margin-top:18px">${corpo}</div>${p.rodape?.trim() ? `<div class="rodape">${esc(p.rodape.trim())}</div>` : ''}`;
}

/* -------------------------------------------------------------------------- */
/* Diagnóstico                                                                 */
/* -------------------------------------------------------------------------- */

export function htmlDiagnostico(
  d: Pick<Diagnostico, 'cliente_nome' | 'segmento' | 'participantes' | 'data' | 'estrutura' | 'respostas' | 'comentarios' | 'reflexoes' | 'parecer' | 'plano'>,
  opcoes: { responsavel?: string; anterior?: { data: string; respostas: Record<string, number>; estrutura: EstruturaDiagnostico } | null; pessoas?: Record<string, string>; completo: boolean; rodape?: string },
): string {
  const e = d.estrutura;
  const r = calcularDiagnostico(e, d.respostas);
  const antes = opcoes.anterior ? calcularDiagnostico(opcoes.anterior.estrutura, opcoes.anterior.respostas) : null;
  const niveis = [...e.niveis].sort((a, b) => a.ate - b.ate);
  const fracas = areasPrioritarias(r);
  const fortes = pontosFortes(r);
  const urgentes = prioridades(e, d.respostas, 10);
  const partes: string[] = [ESTILO];
  partes.push(topo('Diagnóstico de maturidade empresarial', [dataCurta(d.data)]));
  partes.push(`<div class="para"><div><h1>${esc(d.cliente_nome)}</h1><p>${[d.segmento, d.participantes ? `Participantes: ${d.participantes}` : ''].filter(Boolean).map((x) => esc(x)).join(' · ')}</p></div>
    <div class="dir"><p>${esc(opcoes.responsavel ? `Conduzido por ${opcoes.responsavel}` : '')}</p></div></div>`);
  partes.push(`<div class="caixas"><div class="d"><p class="r">Pontuação</p><b>${r.pontos} de ${r.maximo}</b><small>${porcento(r.percentual)} de aproveitamento</small></div>
    <div><p class="r">Nível de maturidade</p><b>${esc(r.nivel ?? '—')}</b><small>${esc(r.caracteristica ?? '')}</small></div>
    ${antes ? `<div><p class="r">Diagnóstico anterior (${dataCurta(opcoes.anterior!.data)})</p><b>${porcento(antes.percentual)}</b><small>${r.percentual >= antes.percentual ? 'evolução de' : 'queda de'} ${pontos(Math.abs(r.percentual - antes.percentual))}</small></div>` : ''}</div>`);
  if (r.respondidas < r.perguntas) partes.push(`<p class="nota">Respondidas ${r.respondidas} de ${r.perguntas} perguntas. As demais contam como zero.</p>`);
  if (d.parecer.trim()) partes.push(`<h2 class="s">Parecer</h2>${paragrafos(d.parecer)}`);

  partes.push(`<h2 class="s">Aproveitamento por área</h2>${barrasDeAreas(r.dimensoes)}`);
  partes.push(`<div class="colunas"><div><h3>Áreas que pedem prioridade</h3>${fracas.length ? `<ul class="l">${fracas.map((x) => `<li><b>${esc(x.nome)}</b> — ${porcento(x.percentual)}</li>`).join('')}</ul>` : '<p class="txt">Nenhuma área abaixo do adequado.</p>'}</div>
    <div><h3>Pontos fortes</h3>${fortes.length ? `<ul class="l">${fortes.map((x) => `<li><b>${esc(x.nome)}</b> — ${porcento(x.percentual)}</li>`).join('')}</ul>` : '<p class="txt">Nenhuma área chegou ao nível adequado ainda.</p>'}</div></div>`);
  if (urgentes.length) {
    partes.push(`<h2 class="s">O que atacar primeiro</h2><table class="v"><thead><tr><th>Área</th><th>Ponto avaliado</th><th class="n">Nota</th></tr></thead><tbody>${urgentes
      .map((x) => `<tr><td style="width:22%">${esc(x.dimensao.curto || x.dimensao.nome)}</td><td>${esc(x.pergunta.texto)}</td><td class="n">${x.nota}</td></tr>`).join('')}</tbody></table>`);
  }
  if (d.plano.length) {
    partes.push(`<h2 class="s">Plano de ação</h2><table class="v"><thead><tr><th>Ação</th><th>Área</th><th>Responsável</th><th class="n">Prazo</th></tr></thead><tbody>${d.plano
      .map((a) => `<tr><td>${escBr(a.acao)}</td><td>${esc(e.dimensoes.find((x) => x.id === a.dimensao)?.curto ?? e.dimensoes.find((x) => x.id === a.dimensao)?.nome ?? '')}</td><td>${esc(a.responsavel_id ? opcoes.pessoas?.[a.responsavel_id] ?? '' : '')}</td><td class="n">${a.prazo ? dataCurta(a.prazo) : 'a definir'}</td></tr>`).join('')}</tbody></table>`);
  }
  const reflexoes = e.reflexoes.map((q, i) => ({ q, r: d.reflexoes[String(i)] ?? '' })).filter((x) => x.r.trim());
  if (reflexoes.length) partes.push(`<h2 class="s">Reflexões</h2>${reflexoes.map((x) => `<div class="pq"><b>${esc(x.q)}</b><div class="esc">${escBr(x.r)}</div></div>`).join('')}`);
  if (opcoes.completo) {
    const escala = [...e.escala].sort((a, b) => a.nota - b.nota);
    partes.push(`<h2 class="s">Respostas</h2><p class="nota">${escala.map((x) => `${x.nota} = ${esc(x.texto)}`).join(' · ')}</p>`);
    for (const dim of e.dimensoes) {
      partes.push(`<h3>${esc(dim.nome)}</h3>${dim.perguntas.map((q) => `<div class="pq"><table style="width:100%"><tr><td style="border:0;padding:0">${esc(q.texto)}${d.comentarios[q.id]?.trim() ? `<div class="esc">${escBr(d.comentarios[q.id])}</div>` : ''}</td><td style="border:0;padding:0;text-align:right;width:120px"><span class="notas">${escala.map((x) => `<i class="${d.respostas[q.id] === x.nota ? 'x' : ''}">${x.nota}</i>`).join('')}</span></td></tr></table></div>`).join('')}`);
    }
  }
  partes.push(`<h2 class="s">Níveis de maturidade</h2><table class="v"><tbody>${niveis
    .map((n, i) => `<tr><td style="width:26%"><b>${esc(n.nome)}</b>${n.nome === r.nivel ? '<span class="tag">atual</span>' : ''}</td><td class="n" style="width:90px;text-align:left">${i ? `acima de ${porcento(niveis[i - 1].ate, 0)}` : 'até'} ${i ? `até ${porcento(n.ate, 0)}` : porcento(n.ate, 0)}</td><td>${esc(n.caracteristica)}</td></tr>`).join('')}</tbody></table>`);
  if (opcoes.rodape?.trim()) partes.push(`<div class="rodape">${esc(opcoes.rodape.trim())}</div>`);
  return partes.join('\n');
}

/** Questionário em branco, para preencher à mão ou enviar ao cliente. */
export function htmlQuestionario(nome: string, e: EstruturaDiagnostico, rodape?: string): string {
  const escala = [...e.escala].sort((a, b) => a.nota - b.nota);
  let n = 0;
  return `${ESTILO}${topo('Diagnóstico de maturidade empresarial', [nome])}
    <div class="para"><div><p>Empresa: ______________________________________________</p><p style="margin-top:9px">Participantes: ________________________________________</p></div><div class="dir"><p>Data: ____/____/______</p></div></div>
    <p class="txt"><b>Como responder:</b> marque uma nota de 0 a ${notaMaxima(e)} em cada linha. ${escala.map((x) => `<b>${x.nota}</b> = ${esc(x.texto)}`).join(' · ')}</p>
    ${e.dimensoes.map((d) => `<h2 class="s">${esc(d.nome)}</h2>${d.objetivo ? `<p class="nota" style="margin:0 0 4px">${esc(d.objetivo)}</p>` : ''}${d.perguntas
      .map((q) => { n += 1; return `<div class="pq"><table style="width:100%"><tr><td style="border:0;padding:0">${n}. ${esc(q.texto)}</td><td style="border:0;padding:0;text-align:right;width:120px"><span class="notas">${escala.map((x) => `<i>${x.nota}</i>`).join('')}</span></td></tr></table></div>`; }).join('')}`).join('')}
    ${e.reflexoes.length ? `<h2 class="s">Para pensar</h2>${e.reflexoes.map((q) => `<div class="pq" style="padding-bottom:34px"><b>${esc(q)}</b></div>`).join('')}` : ''}
    ${rodape?.trim() ? `<div class="rodape">${esc(rodape.trim())}</div>` : ''}`;
}

/* -------------------------------------------------------------------------- */
/* Simulação                                                                   */
/* -------------------------------------------------------------------------- */

export function htmlSimulacao(p: {
  titulo: string; cliente?: string | null; e: EntradaSimulador; r: ResultadoSimulador; premissas: string[]; fontes: FonteTabela[]; observacoes?: string; responsavel?: string; rodape?: string;
}): string {
  const { e, r } = p;
  const visiveis = [...r.cenarios].sort((a, b) => Number(!!a.impedimento) - Number(!!b.impedimento) || a.mensal - b.mensal);
  const topoV = Math.max(...visiveis.map((c) => c.mensal), 1);
  const dado = (rotulo: string, valor: string) => `<tr><td class="k">${esc(rotulo)}</td><td>${esc(valor)}</td></tr>`;
  const melhor = r.melhor;
  return `${ESTILO}${topo('Simulação tributária', [`Regras de ${e.ano}`, agoraBr()])}
    <div class="para"><div><h1>${esc(p.cliente || p.titulo)}</h1><p>${esc(atividadeDe(e.atividade).rotulo)} · ${reais(e.faturamento)} por mês</p></div><div class="dir"><p>${esc(p.responsavel ? `Elaborada por ${p.responsavel}` : '')}</p></div></div>
    ${melhor ? `<div class="caixas"><div class="d"><p class="r">Menor carga</p><b>${esc(melhor.nome)}</b><small>${esc(melhor.subtitulo)}</small></div>
      <div><p class="r">Custo por mês</p><b>${reais(melhor.mensal)}</b><small>${porcento(melhor.percentual)} do faturamento</small></div>
      ${r.atual && r.economiaAnual > 0 ? `<div><p class="r">Economia por ano</p><b>${reais(r.economiaAnual)}</b><small>em relação a ${esc(r.atual.nome)}</small></div>` : `<div><p class="r">Custo por ano</p><b>${reais(melhor.anual)}</b><small>12 meses iguais</small></div>`}</div>` : ''}
    <h2 class="s">Comparação</h2><table class="v"><thead><tr><th>Regime</th><th></th><th class="n">Por mês</th><th class="n">% da receita</th><th class="n">Por ano</th></tr></thead><tbody>${visiveis
      .map((c) => `<tr><td style="width:34%"><b>${esc(c.nome)}</b>${c.id === melhor?.id ? '<span class="tag">menor carga</span>' : ''}<div class="esc">${esc(c.impedimento ?? c.condicao ?? c.subtitulo)}</div></td>
        <td style="vertical-align:middle">${c.impedimento ? '' : `<div class="barra-h"><i class="${c.id === melhor?.id ? 'b' : ''}" style="width:${Math.max(2, (c.mensal / topoV) * 100).toFixed(1)}%"></i></div>`}</td>
        <td class="n">${c.impedimento ? '—' : reais(c.mensal)}</td><td class="n">${c.impedimento ? '—' : porcento(c.percentual)}</td><td class="n">${c.impedimento ? '—' : reais(c.anual)}</td></tr>`).join('')}</tbody></table>
    <h2 class="s">De onde sai cada valor</h2><div>${visiveis.filter((c) => !c.impedimento).map((c) => `<div style="break-inside:avoid"><h3>${esc(c.nome)} — ${reais(c.mensal)}</h3><table class="v"><tbody>${c.linhas
      .map((l) => `<tr><td style="padding:3px 6px">${esc(l.rotulo)} <span class="fraco">${esc(l.detalhe)}</span></td><td class="n" style="padding:3px 6px">${reais(l.valor)}</td></tr>`).join('')}</tbody></table></div>`).join('')}</div>
    <h2 class="s">Dados usados</h2><table><tbody>
      ${dado('Atividade', atividadeDe(e.atividade).rotulo)}${dado('Faturamento mensal', reais(e.faturamento))}${dado('Receita dos últimos 12 meses', reais(r.rbt12))}
      ${dado('Sócios e pró-labore', `${e.socios} × ${reais(e.prolabore)}`)}${dado('Salários', reais(e.folha))}${dado('Outras despesas', `${reais(e.custos)}, sendo ${reais(e.compras)} com direito a crédito`)}
      ${dado('ISS / ICMS', `${porcento(e.iss)} / ${porcento(e.icms)}`)}</tbody></table>
    ${p.observacoes?.trim() ? `<h2 class="s">Observações</h2>${paragrafos(p.observacoes)}` : ''}
    <h2 class="s">Premissas</h2><ul class="l">${p.premissas.map((x) => `<li>${esc(x)}</li>`).join('')}${r.avisos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p class="nota">Tabelas: ${p.fontes.map((f) => `${esc(f.titulo)} (desde ${dataCurta(f.vigencia)})`).join('; ')}.</p>
    ${p.rodape?.trim() ? `<div class="rodape">${esc(p.rodape.trim())}</div>` : ''}`;
}

/* -------------------------------------------------------------------------- */
/* Planejamento                                                                */
/* -------------------------------------------------------------------------- */

const inteiro = (v: number) => (v === 0 ? '–' : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }));

export function htmlPlanejamento(p: {
  titulo: string; cliente: string; ano: number; linhas: LinhaPlanejamento[]; premissas: PremissasPlanejamento; r: ResultadoPlanejamento; parecer: string; notas: string[]; responsavel?: string; rodape?: string;
}): string {
  const { r } = p;
  const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const linha = (rotulo: string, v: number[], forte = false) => `<tr class="${forte ? 's' : ''}"><td>${esc(rotulo)}</td>${v.map((x) => `<td>${inteiro(x)}</td>`).join('')}<td>${inteiro(v.reduce((s, x) => s + x, 0))}</td></tr>`;
  const usadas = p.linhas.filter((l) => totalDaLinha(l) !== 0);
  const apurado = p.premissas.apuracao === 'anual' ? r.anual : r.trimestral;
  const topoV = Math.max(...r.regimes.filter((x) => !x.impedimento).map((x) => x.total), 1);
  return `${ESTILO}${paisagem}${topo('Planejamento Lucro Real', [`Ano de ${p.ano}`, agoraBr()])}
    <div class="para"><div><h1>${esc(p.cliente)}</h1><p>${esc(p.titulo)}</p></div><div class="dir"><p>${esc(p.responsavel ? `Elaborado por ${p.responsavel}` : '')}</p></div></div>
    <div class="caixas"><div><p class="r">Receita do ano</p><b>${reais(r.receita)}</b><small>margem de ${porcento(r.margem)} antes do IRPJ e da CSLL</small></div>
      ${r.melhor ? `<div class="d"><p class="r">Menor carga</p><b>${esc(r.melhor.nome)}</b><small>${reais(r.melhor.total)} no ano (${porcento(r.melhor.percentual)})</small></div>` : ''}
      <div><p class="r">Diferença para o segundo</p><b>${reais(r.economia)}</b><small>por ano</small></div></div>
    ${p.parecer.trim() ? `<h2 class="s">Parecer</h2>${paragrafos(p.parecer)}` : ''}
    <h2 class="s">Comparação dos regimes</h2><table class="v"><tbody>${r.regimes
      .map((x) => `<tr><td style="width:30%"><b>${esc(x.nome)}</b>${x.id === r.melhor?.id ? '<span class="tag">menor carga</span>' : ''}<div class="esc">${esc(x.impedimento ?? x.subtitulo)}</div></td><td style="vertical-align:middle">${x.impedimento ? '' : `<div class="barra-h"><i class="${x.id === r.melhor?.id ? 'b' : ''}" style="width:${((x.total / topoV) * 100).toFixed(1)}%"></i></div>`}</td><td class="n">${x.impedimento ? '—' : `${reais(x.total)}<div class="esc">${porcento(x.percentual)} da receita</div>`}</td><td class="n">${x.impedimento ? '—' : `${reais(x.lucroLiquido)}<div class="esc">sobra no ano</div>`}</td></tr>`).join('')}</tbody></table>
    <h2 class="s">Mês a mês (R$, sem centavos)</h2><table class="g"><thead><tr><th>Descrição</th>${meses.map((m) => `<th>${m}</th>`).join('')}<th>Total</th></tr></thead><tbody>
      ${usadas.map((l) => linha(l.rotulo, l.valores)).join('')}
      ${linha('Encargos da folha', r.meses.map((m) => m.encargos))}
      ${linha(p.ano >= ANO_CBS ? 'CBS e IBS a pagar (Lucro Real)' : 'PIS e Cofins a pagar (Lucro Real)', r.meses.map((m) => m.aPagar))}
      ${r.meses.some((m) => m.local > 0) ? linha('ISS / ICMS', r.meses.map((m) => m.local)) : ''}
      ${linha('Lucro antes do IRPJ e da CSLL', r.meses.map((m) => m.lucroContabil), true)}</tbody></table>
    <h2 class="s">Lucro Real — apuração ${p.premissas.apuracao === 'anual' ? 'anual' : 'trimestral'}</h2><table class="v"><thead><tr><th>Período</th><th class="n">Lucro</th><th class="n">Prejuízo usado</th><th class="n">IRPJ</th><th class="n">Adicional</th><th class="n">CSLL</th><th class="n">Total</th></tr></thead><tbody>${apurado.periodos
      .map((x) => `<tr><td>${esc(x.rotulo)}</td><td class="n">${reais(x.lucro)}</td><td class="n">${reais(x.compensado)}</td><td class="n">${reais(x.irpj)}</td><td class="n">${reais(x.adicional)}</td><td class="n">${reais(x.csll)}</td><td class="n">${reais(x.total)}</td></tr>`).join('')}
      <tr class="t"><td>Ano</td><td class="n"></td><td class="n"></td><td class="n">${reais(apurado.irpj)}</td><td class="n">${reais(apurado.adicional)}</td><td class="n">${reais(apurado.csll)}</td><td class="n">${reais(apurado.total)}</td></tr></tbody></table>
    <h2 class="s">Premissas</h2><ul class="l">${[...p.notas, ...r.avisos].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${p.rodape?.trim() ? `<div class="rodape">${esc(p.rodape.trim())}</div>` : ''}`;
}
