'use client';

import { memo, useCallback, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';

import { ArrowRightToLine, CalendarRange, Plus, Settings2, Trash2 } from 'lucide-react';

import { CampoNumero, Interruptor, Segmentos } from '@/components/comercial/Pecas';
import { Botao, Campo, Modal, Popover, Selecao, cn } from '@/components/ui';
import { MESES, MESES_LONGOS, centavos, lerNumero, paraCampo, porcento, reais } from '@/lib/comercial/comum';
import { LINHAS_EXTRAS, LINHAS_MODELO, baseLegalDaLinha, novaLinha, totalDaLinha, type ResultadoPlanejamento } from '@/lib/comercial/planejamento';
import { ANO_CBS } from '@/lib/comercial/simulador';
import type { LinhaPlanejamento } from '@/types/comercial';

const GRUPOS = [
  { tipo: 'receita' as const, rotulo: 'Receita' },
  { tipo: 'custo' as const, rotulo: 'Custos' },
  { tipo: 'despesa' as const, rotulo: 'Despesas' },
];
const ENCARGOS = [
  { valor: 'nenhum' as const, rotulo: 'Nenhum' },
  { valor: 'folha' as const, rotulo: 'Salários', dica: 'FGTS, INSS patronal, RAT e terceiros' },
  { valor: 'autonomo' as const, rotulo: 'Autônomo', dica: 'INSS patronal de 20%' },
  { valor: 'prolabore' as const, rotulo: 'Pró-labore', dica: 'INSS patronal de 20%' },
];

/** Linhas na ordem em que aparecem: receita, custos e despesas. */
export const emOrdem = (linhas: LinhaPlanejamento[]) => GRUPOS.flatMap((g) => linhas.filter((l) => l.tipo === g.tipo));

const inteiro = (v: number) => (Math.abs(v) < 0.005 ? '–' : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }));

interface AcoesGrade {
  valor: (id: string, mes: number, v: number) => void;
  colar: (id: string, mes: number, texto: string) => void;
  repetir: (id: string, mes: number) => void;
  mover: (id: string, mes: number, dLinha: number, dMes: number) => void;
  ajustar: (id: string) => void;
}

function Celula({ linha, mes, disabled, acoes }: { linha: LinhaPlanejamento; mes: number; disabled: boolean; acoes: AcoesGrade }) {
  const valor = linha.valores[mes];
  // Só guarda o texto enquanto a pessoa digita; fora disso mostra o número formatado.
  const [texto, setTexto] = useState<string | null>(null);

  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    const campo = e.currentTarget;
    const noInicio = campo.selectionStart === 0 && campo.selectionEnd === campo.selectionStart;
    const noFim = campo.selectionStart === campo.value.length && campo.selectionEnd === campo.selectionStart;
    const tudo = campo.selectionStart === 0 && campo.selectionEnd === campo.value.length;
    const ir = (l: number, m: number) => { e.preventDefault(); acoes.mover(linha.id, mes, l, m); };
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); acoes.repetir(linha.id, mes); }
    else if (e.key === 'Enter') ir(e.shiftKey ? -1 : 1, 0);
    else if (e.key === 'ArrowDown') ir(1, 0);
    else if (e.key === 'ArrowUp') ir(-1, 0);
    else if (e.key === 'ArrowRight' && (noFim || tudo)) ir(0, 1);
    else if (e.key === 'ArrowLeft' && (noInicio || tudo)) ir(0, -1);
    else if (e.key === 'Escape') { setTexto(null); campo.blur(); }
  }

  function aoColar(e: ClipboardEvent<HTMLInputElement>) {
    const colado = e.clipboardData.getData('text');
    if (!/[\t\n]/.test(colado.trim())) return;
    e.preventDefault();
    setTexto(null);
    acoes.colar(linha.id, mes, colado);
  }

  return (
    <td className="group/cel relative border-l border-borda p-0">
      <input
        data-linha={linha.id}
        data-mes={mes}
        inputMode="decimal"
        autoComplete="off"
        disabled={disabled}
        aria-label={`${linha.rotulo || 'Linha'}, ${MESES_LONGOS[mes]}`}
        value={texto ?? (valor ? paraCampo(valor) : '')}
        placeholder="–"
        onFocus={(e) => { const alvo = e.currentTarget; setTexto(valor ? paraCampo(valor) : ''); requestAnimationFrame(() => alvo.select()); }}
        onBlur={() => setTexto(null)}
        onChange={(e) => { setTexto(e.target.value); acoes.valor(linha.id, mes, lerNumero(e.target.value) ?? 0); }}
        onKeyDown={aoTeclar}
        onPaste={aoColar}
        className="h-9 w-full min-w-[92px] bg-transparent px-2 text-right text-[13px] tabular-nums text-texto outline-none! placeholder:text-texto-fraco/60 hover:bg-marca-50/50 focus:bg-white focus:ring-2 focus:ring-inset focus:ring-marca-500 disabled:cursor-default"
      />
      {!disabled && valor !== 0 && mes < 11 && (
        <button
          type="button" tabIndex={-1}
          onMouseDown={(e) => { e.preventDefault(); acoes.repetir(linha.id, mes); }}
          title={`Repetir ${reais(valor)} até dezembro (Ctrl+Enter)`} aria-label="Repetir até dezembro"
          className="absolute left-0.5 top-1/2 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded bg-white text-marca-700 shadow ring-1 ring-borda hover:bg-marca-50 group-focus-within/cel:flex"
        >
          <ArrowRightToLine className="h-3.5 w-3.5" />
        </button>
      )}
    </td>
  );
}

const LinhaGrade = memo(function LinhaGrade({ linha: l, reforma, cumulativo, receita, disabled, acoes }: { linha: LinhaPlanejamento; reforma: boolean; cumulativo: boolean; receita: number; disabled: boolean; acoes: AcoesGrade }) {
  const total = totalDaLinha(l);
  const credito = reforma ? l.credito_2027 : l.credito_ate_2026 && !cumulativo ? 100 : 0;
  const marcas = l.tipo === 'receita' ? [] : [
    ...(credito > 0 ? [credito < 100 ? `crédito de ${porcento(credito, 0)}` : 'dá crédito'] : []),
    ...(l.encargo !== 'nenhum' ? ['gera encargos'] : []),
    ...(!l.dedutivel ? ['não dedutível'] : []),
  ];
  return (
    <tr className="border-t border-borda hover:bg-superficie/60">
      <th scope="row" className="sticky left-0 z-10 w-40 min-w-40 sm:w-60 sm:min-w-60 bg-white p-0 text-left font-normal">
        <button type="button" onClick={() => acoes.ajustar(l.id)} title={baseLegalDaLinha(l) || 'Como esta linha entra na conta'} className="group/nome flex h-full min-h-9 w-full items-center gap-2 px-3 py-1 text-left">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-texto">{l.rotulo || 'Sem nome'}</span>
            {marcas.length > 0 && <span className="block truncate text-[10.5px] text-texto-fraco">{marcas.join(' · ')}</span>}
          </span>
          <Settings2 className="h-3.5 w-3.5 shrink-0 text-texto-fraco opacity-0 group-hover/nome:opacity-100 group-focus-visible/nome:opacity-100" />
        </button>
      </th>
      {MESES.map((_, m) => <Celula key={m} linha={l} mes={m} disabled={disabled} acoes={acoes} />)}
      <td className="border-l border-borda bg-superficie/60 px-2.5 text-right text-[13px] font-semibold tabular-nums text-texto">
        {total ? inteiro(total) : '–'}
        {receita > 0 && l.tipo !== 'receita' && total !== 0 && <span className="block text-[10.5px] font-normal text-texto-fraco">{porcento((total / receita) * 100)}</span>}
      </td>
    </tr>
  );
});

/** A planilha do planejamento: 12 meses, setas, Enter, colar do Excel e repetir valores. */
export function GradePlanejamento({ linhas, aoMudar, resultado, ano, cumulativo, disabled, aoPuxarContabil }: {
  linhas: LinhaPlanejamento[]; aoMudar: (f: (l: LinhaPlanejamento[]) => LinhaPlanejamento[]) => void; resultado: ResultadoPlanejamento | null; ano: number; cumulativo: boolean; disabled: boolean; aoPuxarContabil?: () => void;
}) {
  const grade = useRef<HTMLTableElement>(null);
  const botaoNova = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [ajuste, setAjuste] = useState<string | null>(null);
  const atuais = useRef(linhas);
  atuais.current = linhas;
  const reforma = ano >= ANO_CBS;

  const focar = useCallback((id: string, mes: number) => {
    grade.current?.querySelector<HTMLInputElement>(`input[data-linha="${CSS.escape(id)}"][data-mes="${mes}"]`)?.focus();
  }, []);

  const acoes = useRef<AcoesGrade>({
    valor: (id, mes, v) => aoMudar((ls) => ls.map((l) => (l.id === id ? { ...l, valores: l.valores.map((x, i) => (i === mes ? v : x)) } : l))),
    repetir: (id, mes) => aoMudar((ls) => ls.map((l) => (l.id === id ? { ...l, valores: l.valores.map((x, i) => (i > mes ? l.valores[mes] : x)) } : l))),
    colar: (id, mes, texto) => {
      const matriz = texto.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((x) => x.split('\t'));
      const ids = emOrdem(atuais.current).map((l) => l.id);
      const inicio = ids.indexOf(id);
      aoMudar((ls) => ls.map((l) => {
        const linhaColada = matriz[ids.indexOf(l.id) - inicio];
        if (ids.indexOf(l.id) < inicio || !linhaColada) return l;
        return { ...l, valores: l.valores.map((x, i) => { const v = linhaColada[i - mes]; return i >= mes && v !== undefined ? centavos(lerNumero(v) ?? 0) : x; }) };
      }));
    },
    mover: (id, mes, dLinha, dMes) => {
      const ids = emOrdem(atuais.current).map((l) => l.id);
      const destino = ids[ids.indexOf(id) + dLinha];
      const m = mes + dMes;
      if (destino && m >= 0 && m <= 11) focar(destino, m);
    },
    ajustar: (id) => setAjuste(id),
  }).current;

  const receita = resultado?.receita ?? 0;
  const faltam = [
    ...LINHAS_MODELO.filter((m) => !linhas.some((l) => l.chave === m.chave)),
    ...LINHAS_EXTRAS.filter((m) => !linhas.some((l) => l.rotulo === m.rotulo)).map((m) => ({ ...m, chave: '' })),
  ];

  function acrescentar(m?: (typeof faltam)[number]) {
    const nova = novaLinha(m ? { chave: m.chave, rotulo: m.rotulo, tipo: m.tipo, encargo: m.encargo, dedutivel: m.dedutivel, credito_ate_2026: m.credito_ate_2026, credito_2027: m.credito_2027 } : {});
    setMenu(false);
    aoMudar((ls) => [...ls, nova]);
    if (m) setTimeout(() => focar(nova.id, 0), 50);
    else setAjuste(nova.id);
  }

  const calculada = (rotulo: string, valores: number[] | undefined, detalhe: string, forte = false) => (
    <tr className={cn('border-t', forte ? 'border-borda-forte bg-marca-50/60' : 'border-borda bg-superficie/70')}>
      <th scope="row" className={cn('sticky left-0 z-10 w-40 min-w-40 sm:w-60 sm:min-w-60 px-3 py-2 text-left text-[13px]', forte ? 'bg-marca-50 font-semibold text-texto' : 'bg-superficie font-medium text-texto-suave')}>{rotulo}<span className="block text-[10.5px] font-normal text-texto-fraco">{detalhe}</span></th>
      {MESES.map((_, m) => { const v = valores?.[m] ?? 0; return <td key={m} className={cn('border-l border-borda px-2 text-right text-[13px] tabular-nums', forte ? 'font-semibold' : '', v < -0.004 ? 'text-erro' : 'text-texto-suave', forte && v >= -0.004 && 'text-texto')}>{inteiro(v)}</td>; })}
      <td className="border-l border-borda px-2.5 text-right text-[13px] font-semibold tabular-nums text-texto">{inteiro((valores ?? []).reduce((s, v) => s + v, 0))}</td>
    </tr>
  );

  const emAjuste = linhas.find((l) => l.id === ajuste);

  return (
    <>
      <div className="overflow-x-auto">
        <table ref={grade} className="w-full border-collapse">
          <thead>
            <tr className="bg-superficie">
              <th scope="col" className="sticky left-0 z-20 w-40 min-w-40 sm:w-60 sm:min-w-60 bg-superficie px-3 py-2 text-left text-xs font-semibold text-texto-suave">Descrição</th>
              {MESES.map((m) => <th key={m} scope="col" className="border-l border-borda px-2 py-2 text-right text-xs font-semibold text-texto-suave">{m}</th>)}
              <th scope="col" className="min-w-[104px] border-l border-borda px-2.5 py-2 text-right text-xs font-semibold text-texto-suave">{ano}</th>
            </tr>
          </thead>
          {GRUPOS.map((g) => (
            <tbody key={g.tipo}>
              <tr className="border-t border-borda-forte">
                <th scope="colgroup" colSpan={14} className="bg-white px-0 pb-0.5 pt-2 text-left">
                  <span className="sticky left-3 inline-flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-texto-fraco">
                    {g.rotulo}
                    {g.tipo === 'receita' && aoPuxarContabil && !disabled && <button type="button" onClick={aoPuxarContabil} className="inline-flex items-center gap-1 text-[11px] font-medium normal-case tracking-normal text-marca-700 hover:underline"><CalendarRange className="h-3 w-3" /> Puxar do Contábil</button>}
                  </span>
                </th>
              </tr>
              {linhas.filter((l) => l.tipo === g.tipo).map((l) => <LinhaGrade key={l.id} linha={l} reforma={reforma} cumulativo={cumulativo} receita={receita} disabled={disabled} acoes={acoes} />)}
            </tbody>
          ))}
          {resultado && (
            <tfoot>
              {calculada('Encargos da folha', resultado.meses.map((m) => m.encargos), 'FGTS, INSS patronal, RAT e terceiros')}
              {calculada(reforma ? 'CBS e IBS a pagar' : 'PIS e Cofins a pagar', resultado.meses.map((m) => m.aPagar), 'No Lucro Real, já com os créditos')}
              {resultado.meses.some((m) => m.local > 0) && calculada('ISS / ICMS', resultado.meses.map((m) => m.local), 'Sobre a receita')}
              {calculada('Lucro antes do IRPJ e da CSLL', resultado.meses.map((m) => m.lucroContabil), `Margem de ${porcento(resultado.margem)} no ano`, true)}
            </tfoot>
          )}
        </table>
      </div>
      {!disabled && (
        <div className="flex flex-wrap items-center gap-3 border-t border-borda px-3 py-2.5">
          <Botao ref={botaoNova} type="button" variante="fantasma" tamanho="sm" onClick={() => setMenu((v) => !v)}><Plus className="h-3.5 w-3.5" /> Acrescentar linha</Botao>
          <span className="text-xs text-texto-fraco">Setas e Enter mudam de célula. Cole direto do Excel. Ctrl+Enter repete o valor até dezembro.</span>
        </div>
      )}
      <Popover ancora={botaoNova} aberto={menu} aoFechar={() => setMenu(false)} largura={300}>
        <ul className="max-h-80 overflow-y-auto py-1">
          {faltam.map((m) => <li key={m.rotulo}><button type="button" onClick={() => acrescentar(m)} className="block w-full px-3 py-1.5 text-left hover:bg-superficie"><span className="block text-sm text-texto">{m.rotulo}</span><span className="block text-[11px] text-texto-fraco">{GRUPOS.find((g) => g.tipo === m.tipo)?.rotulo}</span></button></li>)}
          <li className="border-t border-borda"><button type="button" onClick={() => acrescentar()} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-marca-700 hover:bg-superficie"><Plus className="h-3.5 w-3.5" /> Linha com outro nome</button></li>
        </ul>
      </Popover>

      {emAjuste && (
        <AjusteLinha
          key={emAjuste.id} linha={emAjuste} reforma={reforma} cumulativo={cumulativo} disabled={disabled} aoFechar={() => { if (!emAjuste.rotulo.trim()) aoMudar((ls) => ls.map((l) => (l.id === emAjuste.id ? { ...l, rotulo: 'Nova linha' } : l))); setAjuste(null); }}
          aoMudar={(patch) => aoMudar((ls) => ls.map((l) => (l.id === emAjuste.id ? { ...l, ...patch } : l)))}
          aoExcluir={emAjuste.chave === 'faturamento' ? undefined : () => { aoMudar((ls) => ls.filter((l) => l.id !== emAjuste.id)); setAjuste(null); }}
        />
      )}
    </>
  );
}

function AjusteLinha({ linha: l, reforma, cumulativo, disabled, aoMudar, aoExcluir, aoFechar }: { linha: LinhaPlanejamento; reforma: boolean; cumulativo: boolean; disabled: boolean; aoMudar: (p: Partial<LinhaPlanejamento>) => void; aoExcluir?: () => void; aoFechar: () => void }) {
  const base = baseLegalDaLinha(l);
  return (
    <Modal
      aberto aoFechar={aoFechar} titulo={l.rotulo || 'Nova linha'} descricao="Como esta linha entra na conta."
      rodape={<>{aoExcluir && !disabled && <Botao variante="fantasma" className="mr-auto text-erro" onClick={aoExcluir}><Trash2 className="h-4 w-4" /> Remover linha</Botao>}<Botao onClick={aoFechar}>Pronto</Botao></>}
    >
      <div className="space-y-4">
        {!l.chave && <Campo rotulo="Nome da linha" value={l.rotulo} maxLength={120} autoFocus={!l.rotulo} disabled={disabled} onChange={(e) => aoMudar({ rotulo: e.target.value })} />}
        {l.chave !== 'faturamento' && (
          <Selecao rotulo="Tipo" value={l.tipo} disabled={disabled || Boolean(l.chave)} onChange={(e) => aoMudar({ tipo: e.target.value as LinhaPlanejamento['tipo'] })}>
            <option value="receita">Receita</option><option value="custo">Custo</option><option value="despesa">Despesa</option>
          </Selecao>
        )}
        {l.tipo !== 'receita' && (
          <>
            <Segmentos rotulo="Encargos que ela gera" tamanho="sm" opcoes={ENCARGOS} valor={l.encargo} disabled={disabled} aoMudar={(v) => aoMudar({ encargo: v })} />
            <Interruptor rotulo="Reduz o Lucro Real (dedutível)" dica="Desligada, entra como adição." ligado={l.dedutivel} disabled={disabled} aoMudar={(v) => aoMudar({ dedutivel: v })} />
            {reforma ? (
              <CampoNumero rotulo="Crédito de CBS e IBS" sufixo="% do cheio" casas={0} valor={l.credito_2027} disabled={disabled} aoMudar={(v) => aoMudar({ credito_2027: Math.min(100, Math.max(0, v ?? 0)) })} dica="100% quando o fornecedor cobra a alíquota cheia; menos quando ele tem redução; 0% quando não há crédito." />
            ) : (
              <Interruptor rotulo="Dá crédito de PIS e Cofins" dica={cumulativo ? 'Sem efeito para serviço de saúde: o regime é cumulativo.' : 'Só no Lucro Real.'} ligado={l.credito_ate_2026} disabled={disabled} aoMudar={(v) => aoMudar({ credito_ate_2026: v })} />
            )}
          </>
        )}
        {base && <p className="rounded-lg bg-superficie px-3 py-2 text-xs leading-relaxed text-texto-suave">{base}</p>}
        <Campo rotulo="Observação" value={l.obs} maxLength={400} disabled={disabled} onChange={(e) => aoMudar({ obs: e.target.value })} />
      </div>
    </Modal>
  );
}
