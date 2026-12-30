'use client';

import { useState } from 'react';

import { Honorarios } from '@/app/(portal)/comercial/tabelas/Honorarios';
import { Kits } from '@/app/(portal)/comercial/tabelas/Kits';
import { Questionarios } from '@/app/(portal)/comercial/tabelas/Questionarios';
import { Textos } from '@/app/(portal)/comercial/tabelas/Textos';
import { AvisoCaixa, LinkBotao } from '@/components/comercial/Pecas';
import { CabecalhoPagina } from '@/components/layout/CabecalhoPagina';
import { cn } from '@/components/ui';
import type { TabelaComercial } from '@/lib/comercial/propostas';
import type { ModeloDiagnostico, PermissoesComercial, Proposta, TextoComercial } from '@/types/comercial';

const ABAS = [
  { chave: 'honorarios', rotulo: 'Honorários' }, { chave: 'kits', rotulo: 'Kits por profissão' }, { chave: 'textos', rotulo: 'Textos prontos' }, { chave: 'questionarios', rotulo: 'Questionários' },
] as const;
export type AbaTabelas = (typeof ABAS)[number]['chave'];

/** O que alimenta o Comercial. Cada aba grava no banco; quem não pode alterar só consulta. */
export function TabelasApp({ abaInicial, texto, tabela: t0, textos: x0, modelos: m0, pacotes, exemplo, permissoes, meuNome, ano }: {
  abaInicial: AbaTabelas; texto: string | null; tabela: TabelaComercial; textos: TextoComercial[]; modelos: ModeloDiagnostico[]; pacotes: { id: string; titulo: string }[]; exemplo: Proposta | null; permissoes: PermissoesComercial; meuNome: string; ano: number;
}) {
  const [aba, setAba] = useState<AbaTabelas>(abaInicial);
  const [tabela, setTabela] = useState(t0);
  const [textos, setTextos] = useState(x0);
  const [modelos, setModelos] = useState(m0);
  const revisar = textos.filter((t) => t.ativo && (t.sugestao || !t.corpo.trim())).length;

  function trocar(a: AbaTabelas) {
    setAba(a);
    window.history.replaceState(null, '', a === 'honorarios' ? '/comercial/tabelas' : `/comercial/tabelas?aba=${a}`);
  }

  return (
    <>
      <CabecalhoPagina titulo="Tabelas do Comercial" descricao="Preços, kits, textos e questionários que as propostas e os diagnósticos usam." acoes={permissoes.ferramentas ? <LinkBotao variante="secundario" href="/ferramentas/tabelas">Tabelas de impostos</LinkBotao> : undefined} />
      <div className="p-5 sm:p-7">
        {!permissoes.tabelas && <AvisoCaixa tom="neutro" className="mb-4">Você pode consultar. Para alterar, peça ao administrador a permissão “Alterar tabelas do Comercial”.</AvisoCaixa>}
        <div role="tablist" aria-label="Tabelas" className="mb-5 flex gap-1 overflow-x-auto border-b border-borda">
          {ABAS.map((a) => (
            <button key={a.chave} type="button" role="tab" aria-selected={aba === a.chave} onClick={() => trocar(a.chave)} className={cn('-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium', aba === a.chave ? 'border-marca-700 text-marca-800' : 'border-transparent text-texto-suave hover:text-texto')}>
              {a.rotulo}{a.chave === 'textos' && revisar > 0 && <span className="ml-1.5 rounded-full bg-alerta-suave px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-alerta" title="Textos para revisar ou preencher">{revisar}</span>}
            </button>
          ))}
        </div>
        {aba === 'honorarios' && <Honorarios tabela={tabela} permissoes={permissoes} aoMudar={setTabela} />}
        {aba === 'kits' && <Kits tabela={tabela} pacotes={pacotes} permissoes={permissoes} ano={ano} aoMudar={setTabela} />}
        {aba === 'textos' && <Textos textos={textos} permissoes={permissoes} exemplo={exemplo} meuNome={meuNome} abrir={texto} aoMudar={setTextos} />}
        {aba === 'questionarios' && <Questionarios modelos={modelos} permissoes={permissoes} rodape={textos.find((t) => t.chave === 'proposta_rodape' && t.ativo)?.corpo ?? ''} aoMudar={setModelos} />}
      </div>
    </>
  );
}
