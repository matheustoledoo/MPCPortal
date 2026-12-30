'use client';

import { useRef, useState } from 'react';

import { ChevronDown, Plus, RotateCcw, Trash2 } from 'lucide-react';

import { CampoMoeda, CampoNumero } from '@/components/comercial/Pecas';
import { AreaTexto, Botao, Campo, Popover, Selo, cn, useAvisos } from '@/components/ui';
import { porcento, reais } from '@/lib/comercial/comum';
import { comQuantidade, comValor, fecharEm, itemDoServico, itemLivre, precoDe, somarItens, type ContextoProposta, type TabelaComercial } from '@/lib/comercial/propostas';
import type { GrupoServico, ItemProposta } from '@/types/comercial';

const TITULOS: Record<GrupoServico, { titulo: string; descricao: string; vazio: string }> = {
  mensal: { titulo: 'Honorário mensal', descricao: 'Soma no valor que o cliente paga todo mês.', vazio: 'Nenhum serviço mensal nesta proposta.' },
  pontual: { titulo: 'Valores de uma vez', descricao: 'Abertura, certificado e taxas. As taxas de terceiros ficam separadas da receita da casa.', vazio: 'Nenhum valor de uma vez nesta proposta.' },
};

/** Serviços e valores de um grupo, com tudo editável na própria linha. */
export function ItensProposta({
  grupo, itens, aoMudar, tabela, ctx, disabled,
}: {
  grupo: GrupoServico;
  itens: ItemProposta[];
  aoMudar: (itens: ItemProposta[]) => void;
  tabela: TabelaComercial;
  ctx: ContextoProposta;
  disabled?: boolean;
}) {
  const { avisar } = useAvisos();
  const ancora = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<number | null>(null);

  const doGrupo = itens.filter((i) => i.grupo === grupo);
  const t = somarItens(itens);
  const total = grupo === 'mensal' ? t.mensal : t.pontual;
  const cheio = grupo === 'mensal' ? t.mensal_tabela : t.pontual_tabela;
  const referencia = grupo === 'mensal' ? t.mensal_referencia : t.pontual_referencia;
  const desconto = cheio > 0 ? ((cheio - total) / cheio) * 100 : 0;

  const trocar = (id: string, novo: (i: ItemProposta) => ItemProposta) => aoMudar(itens.map((i) => (i.id === id ? novo(i) : i)));
  const usados = new Set(itens.map((i) => i.servico).filter(Boolean));
  const disponiveis = tabela.servicos.filter((s) => s.ativo && s.grupo === grupo && !usados.has(s.chave) && (s.chave !== 'conselho' || ctx.kit));

  function acrescentar(item: ItemProposta) {
    aoMudar([...itens, item]);
    setMenu(false);
    if (!item.servico) setAberto(item.id);
  }

  function fechar() {
    if (alvo === null) return;
    const novos = fecharEm(itens, grupo, alvo);
    if (!novos) {
      avisar('alerta', t.pontual_repasse > 0 && grupo === 'pontual' ? `O valor precisa cobrir as taxas de terceiros (${reais(t.pontual_repasse)}).` : 'Inclua um serviço antes de fechar o valor.');
      return;
    }
    aoMudar(novos);
    setAlvo(null);
  }

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-texto">{TITULOS[grupo].titulo}</h3>
          <p className="text-xs text-texto-suave">{TITULOS[grupo].descricao}</p>
        </div>
        {!disabled && (
          <>
            <Botao ref={ancora} type="button" variante="secundario" tamanho="sm" onClick={() => setMenu((v) => !v)}>
              <Plus className="h-3.5 w-3.5" /> Adicionar serviço
            </Botao>
            <Popover ancora={ancora} aberto={menu} aoFechar={() => setMenu(false)} largura={320} alinhamento="fim">
              <ul className="max-h-80 overflow-y-auto py-1">
                {disponiveis.map((s) => {
                  const previa = itemDoServico(s, tabela, ctx);
                  return (
                    <li key={s.id}>
                      <button type="button" onClick={() => acrescentar(previa)} className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left hover:bg-marca-50">
                        <span className="min-w-0">
                          <span className="block text-sm text-texto">{s.nome}</span>
                          {s.natureza === 'repasse' && <span className="text-[11px] text-texto-fraco">Taxa de terceiros</span>}
                        </span>
                        <span className="shrink-0 text-sm tabular-nums text-texto-suave">{previa.valor > 0 ? reais(previa.valor) : previa.tabela > 0 ? 'Sem custo' : '—'}</span>
                      </button>
                    </li>
                  );
                })}
                <li className={cn(disponiveis.length > 0 && 'border-t border-borda')}>
                  <button type="button" onClick={() => acrescentar(itemLivre(grupo))} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-marca-700 hover:bg-marca-50">
                    <Plus className="h-4 w-4" /> Outro item (descrição e valor livres)
                  </button>
                </li>
              </ul>
            </Popover>
          </>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-borda bg-white">
        {doGrupo.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-texto-fraco">{TITULOS[grupo].vazio}</p>
        ) : (
          <ul className="divide-y divide-borda">
            {doGrupo.map((i) => {
              const servico = i.servico ? tabela.servicos.find((s) => s.chave === i.servico) : null;
              const porFuncionario = servico ? precoDe(tabela, servico.id, ctx.regime)?.cobranca === 'por_funcionario' : false;
              const abaixo = i.referencia - i.valor >= 0.01;
              const expandido = aberto === i.id;
              return (
                <li key={i.id} className={cn('px-3 py-2.5', i.opcional && 'bg-superficie/70')}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
                    <button type="button" onClick={() => setAberto(expandido ? null : i.id)} className="shrink-0 rounded p-1 text-texto-fraco hover:bg-superficie hover:text-texto" aria-label={expandido ? 'Fechar detalhes' : 'Ver detalhes'} aria-expanded={expandido}>
                      <ChevronDown className={cn('h-4 w-4 transition-transform', !expandido && '-rotate-90')} />
                    </button>
                    <div className="min-w-0 flex-1 basis-48">
                      <p className={cn('truncate text-sm font-medium', i.descricao ? 'text-texto' : 'text-texto-fraco')}>{i.descricao || 'Item sem descrição'}</p>
                      <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-texto-suave">
                        {i.natureza === 'repasse' && <Selo className="text-[10px]">taxa de terceiros</Selo>}
                        {i.opcional && <Selo tom="info" className="text-[10px]">opcional, não soma</Selo>}
                        {i.obs && <span className="truncate">{i.obs}</span>}
                      </p>
                    </div>
                    {!porFuncionario && i.natureza === 'honorario' && (i.quantidade > 1 || expandido) && (
                      <div className="w-16 shrink-0"><CampoNumero compacto casas={0} sufixo="×" aria-label={`Quantidade de ${i.descricao}`} valor={i.quantidade} disabled={disabled} aoMudar={(v) => trocar(i.id, (x) => comQuantidade(x, v ?? 1))} /></div>
                    )}
                    <div className="w-24 shrink-0 text-right">
                      <p className="text-[10px] uppercase tracking-wide text-texto-fraco">Tabela</p>
                      <p className={cn('text-sm tabular-nums', i.tabela - i.valor >= 0.01 ? 'text-texto-fraco line-through' : 'text-texto-suave')}>{reais(i.tabela)}</p>
                    </div>
                    <div className="w-32 shrink-0">
                      <CampoMoeda compacto aria-label={`Valor cobrado de ${i.descricao || 'item'}`} valor={i.valor} disabled={disabled} aoMudar={(v) => trocar(i.id, (x) => comValor(x, v ?? 0))} />
                    </div>
                    {!disabled && (
                      <button type="button" onClick={() => aoMudar(itens.filter((x) => x.id !== i.id))} className="shrink-0 rounded p-1.5 text-texto-fraco hover:bg-erro-suave hover:text-erro" aria-label={`Remover ${i.descricao || 'item'}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {abaixo && !i.opcional && (
                    <p className="mt-1 flex flex-wrap items-center gap-2 pl-8 text-xs text-alerta">
                      {reais(i.referencia - i.valor)} abaixo do praticado ({reais(i.referencia)})
                      {!disabled && <button type="button" onClick={() => trocar(i.id, (x) => comValor(x, x.referencia))} className="inline-flex items-center gap-1 font-medium underline underline-offset-2"><RotateCcw className="h-3 w-3" /> voltar</button>}
                    </p>
                  )}
                  {expandido && (
                    <div className="mt-3 grid gap-3 pl-0 sm:grid-cols-2 sm:pl-8">
                      <Campo rotulo="Nome na proposta" value={i.descricao} maxLength={200} disabled={disabled} autoFocus={!i.descricao} onChange={(e) => trocar(i.id, (x) => ({ ...x, descricao: e.target.value }))} />
                      <Campo rotulo="Observação" value={i.obs} maxLength={300} disabled={disabled} onChange={(e) => trocar(i.id, (x) => ({ ...x, obs: e.target.value }))} />
                      <div className="sm:col-span-2">
                        <AreaTexto rotulo="O que está incluído (sai na proposta)" rows={3} value={i.detalhe} maxLength={4000} disabled={disabled} onChange={(e) => trocar(i.id, (x) => ({ ...x, detalhe: e.target.value }))} />
                      </div>
                      {!disabled && (
                        <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
                          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-marca-700" checked={i.opcional} onChange={(e) => trocar(i.id, (x) => ({ ...x, opcional: e.target.checked }))} /> Oferecer como opcional (não soma)</label>
                          {!i.servico && <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-marca-700" checked={i.natureza === 'repasse'} onChange={(e) => trocar(i.id, (x) => ({ ...x, natureza: e.target.checked ? 'repasse' : 'honorario' }))} /> É taxa de terceiros</label>}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {doGrupo.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borda bg-superficie px-3 py-2.5">
            {disabled ? <span /> : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-texto-suave">Fechar em</span>
                <CampoMoeda compacto className="w-32" aria-label={`Fechar ${TITULOS[grupo].titulo.toLowerCase()} em`} placeholder="0,00" valor={alvo} aoMudar={setAlvo} />
                <Botao type="button" variante="sutil" tamanho="sm" disabled={alvo === null} onClick={fechar}>Aplicar</Botao>
              </div>
            )}
            <div className="text-right">
              <p className="text-base font-semibold tabular-nums text-texto">
                {cheio - total >= 0.01 && <span className="mr-2 text-xs font-normal text-texto-fraco line-through">{reais(cheio)}</span>}
                {reais(total)}{grupo === 'mensal' && <span className="text-xs font-normal text-texto-suave"> por mês</span>}
              </p>
              <p className="text-[11px] text-texto-suave">
                {desconto >= 0.05 ? `${porcento(desconto)} de desconto sobre a tabela` : 'Valor de tabela'}
                {grupo === 'pontual' && t.pontual_repasse > 0 && ` · ${reais(t.pontual_repasse)} em taxas`}
                {referencia - total >= 0.01 && <span className="text-alerta"> · abaixo do praticado</span>}
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
