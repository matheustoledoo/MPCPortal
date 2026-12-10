'use client';

import { useEffect, useState } from 'react';

import { Building2, Info } from 'lucide-react';

import { Botao, Campo, Combo, Modal, Selecao, useAvisos } from '@/components/ui';
import { CATEGORIAS, formatarCnpjContabil, type CategoriaContabil } from '@/lib/contabil';
import { criarClienteNavegador } from '@/lib/supabase/client';

export interface EmpresaParaIncluir {
  /** Id na Legalização (quando vem de lá). */
  id: string | null;
  razao_social: string;
  cnpj: string | null;
  cidade?: string | null;
  tributacao?: string | null;
}

const PRIORIDADES = ['P1', 'P2', 'P3', 'P4', 'P0'];

/**
 * Inclui uma empresa na matriz do Contábil. Usado na própria planilha do
 * Contábil (alerta de pendências, "Nova empresa") e logo depois de cadastrar
 * uma empresa na Legalização. Quem fecha sem incluir deixa a empresa no
 * alerta de pendências do Contábil.
 */
export function DialogoIncluirContabil({
  empresa,
  aberto,
  aoFechar,
  aoIncluir,
  origem = 'contabil',
}: {
  /** null = cadastro manual (empresa que só existe no Contábil). */
  empresa: EmpresaParaIncluir | null;
  aberto: boolean;
  aoFechar: () => void;
  aoIncluir?: (id: string) => void;
  origem?: 'contabil' | 'legalizacao';
}) {
  const { avisar } = useAvisos();
  const [responsaveis, setResponsaveis] = useState<string[]>([]);
  const [razao, setRazao] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [codigo, setCodigo] = useState('');
  const [responsavel, setResponsavel] = useState<string | null>(null);
  const [prioridade, setPrioridade] = useState('P4');
  const [porte, setPorte] = useState('');
  const [atividade, setAtividade] = useState('');
  const [inicio, setInicio] = useState(new Date().toISOString().slice(0, 7));
  const [categoria, setCategoria] = useState<CategoriaContabil>('ativa');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setRazao(empresa?.razao_social ?? '');
    setCnpj(empresa?.cnpj ?? '');
    setCodigo('');
    setResponsavel(null);
    setPrioridade('P4');
    setPorte('');
    setAtividade('');
    setInicio(new Date().toISOString().slice(0, 7));
    setCategoria(empresa?.tributacao?.toUpperCase().includes('MEI') ? 'mei' : 'ativa');
    void criarClienteNavegador()
      .rpc('contabil_responsaveis')
      .then(({ data }) => setResponsaveis((data as string[] | null) ?? []));
  }, [aberto, empresa]);

  async function incluir() {
    if (!empresa && !razao.trim()) return avisar('alerta', 'Informe a razão social.');
    setSalvando(true);
    const { data, error } = await criarClienteNavegador().rpc('contabil_incluir_empresa', {
      p_dados: {
        razao_social: razao.trim() || null,
        cnpj: cnpj.replace(/[^0-9A-Za-z]/g, '') || null,
        codigo: codigo.trim() || null,
        responsavel,
        categoria,
        dados: { prioridade: categoria === 'nao_fazemos' ? 'NÃO FAZER' : prioridade, porte: porte || null, atividade: atividade.trim() || null, inicio: inicio || null },
      },
      p_legalizacao: empresa?.id ?? null,
    });
    setSalvando(false);
    if (error) return avisar('erro', error.message);
    avisar('sucesso', categoria === 'nao_fazemos' ? 'Registrado no Contábil como "não fazemos a contabilidade".' : 'Empresa incluída na matriz do Contábil.');
    aoIncluir?.(data as string);
    aoFechar();
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={empresa?.id ? 'Incluir também no Contábil?' : 'Nova empresa no Contábil'}
      descricao={
        empresa?.id
          ? 'A empresa está na Legalização e ainda não aparece na planilha do Contábil. Os dados de cadastro vêm de lá; complete o que é do Contábil.'
          : 'Cadastre uma empresa na matriz do Contábil. Se ela existir na Legalização com o mesmo CNPJ, os cadastros ficam ligados.'
      }
      largura="md"
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar} disabled={salvando}>
            {origem === 'legalizacao' ? 'Agora não' : 'Cancelar'}
          </Botao>
          <Botao onClick={() => void incluir()} carregando={salvando}>
            {categoria === 'nao_fazemos' ? 'Registrar' : 'Incluir no Contábil'}
          </Botao>
        </>
      }
    >
      <div className="space-y-4">
        {empresa?.id ? (
          <div className="flex items-start gap-3 rounded-lg border border-borda bg-superficie px-3 py-2.5">
            <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-marca-600" />
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-texto">{empresa.razao_social}</p>
              <p className="text-xs text-texto-suave">{[formatarCnpjContabil(empresa.cnpj), empresa.cidade, empresa.tributacao].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Campo rotulo="Razão social *" value={razao} maxLength={200} onChange={(e) => setRazao(e.target.value)} autoFocus /></div>
            <Campo rotulo="CNPJ" value={cnpj} maxLength={18} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0000-00" />
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Código no Contábil" value={codigo} maxLength={20} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: 712" />
          <Combo rotulo="Responsável" valor={responsavel} opcoes={responsaveis} aoMudar={setResponsavel} placeholder="Quem cuida da empresa" />
          <Selecao rotulo="Situação" value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaContabil)}>
            {CATEGORIAS.map((c) => (
              <option key={c.valor} value={c.valor}>{c.rotulo}</option>
            ))}
          </Selecao>
          <Selecao rotulo="Prioridade" value={prioridade} onChange={(e) => setPrioridade(e.target.value)} disabled={categoria === 'nao_fazemos'}>
            {PRIORIDADES.map((p) => (
              <option key={p} value={p}>{p}{p === 'P1' ? ' — crítica' : p === 'P2' ? ' — alta' : p === 'P3' ? ' — média' : p === 'P4' ? ' — baixa' : ''}</option>
            ))}
          </Selecao>
          <Selecao rotulo="Porte" value={porte} onChange={(e) => setPorte(e.target.value)}>
            <option value="">—</option>
            <option value="ME">ME</option>
            <option value="EPP">EPP</option>
            <option value="DEMAIS">DEMAIS</option>
          </Selecao>
          <Campo rotulo="Início no escritório" type="month" value={inicio} onChange={(e) => setInicio(e.target.value)} />
          <div className="sm:col-span-2"><Campo rotulo="Atividade" value={atividade} maxLength={120} onChange={(e) => setAtividade(e.target.value)} placeholder="Ex.: Serviços, Comércio e Serviços…" /></div>
        </div>
        {categoria === 'nao_fazemos' && (
          <p className="flex items-start gap-2 rounded-lg bg-alerta-suave px-3 py-2 text-xs text-texto">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-alerta" />
            A empresa entra na matriz marcada como “não fazemos a contabilidade” (laranja na legenda) e sai do alerta de pendências.
          </p>
        )}
      </div>
    </Modal>
  );
}
