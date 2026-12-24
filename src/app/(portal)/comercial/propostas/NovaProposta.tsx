'use client';

import { useEffect, useState } from 'react';

import { useRouter } from 'next/navigation';

import { EditorProposta, type AnexosVinculo } from '@/app/(portal)/comercial/propostas/EditorProposta';
import { carregarIbge } from '@/components/comercial/BuscaCnae';
import { Carregando, useAvisos } from '@/components/ui';
import { limparDocumento, mensagemErro } from '@/lib/comercial/comum';
import type { PessoaComercial } from '@/lib/comercial/dados';
import { linhaDoFormulario, type FormularioProposta } from '@/lib/comercial/formulario';
import { somarItens, type TabelaComercial } from '@/lib/comercial/propostas';
import { criarClienteNavegador } from '@/lib/supabase/client';
import { ordemEntre } from '@/lib/tarefas';
import type { PermissoesComercial, TextoComercial } from '@/types/comercial';

/** Grava a proposta nova e, se pedido, o lead na primeira etapa do funil. */
export function NovaProposta({ inicial: recebido, tabela, textos, orgaos, pessoas, permissoes, anexados, meuId, cnaesMarcados }: {
  inicial: FormularioProposta; tabela: TabelaComercial; textos: TextoComercial[]; orgaos: string[]; pessoas: PessoaComercial[]; permissoes: PermissoesComercial; anexados: AnexosVinculo; meuId: string; cnaesMarcados: string[];
}) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const [salvando, setSalvando] = useState(false);
  const [inicial, setInicial] = useState(cnaesMarcados.length ? null : recebido);

  useEffect(() => {
    if (inicial) return;
    let vivo = true;
    void carregarIbge().then((lista) => {
      const descricao = new Map(lista.map((x) => [x.codigo, x.descricao]));
      return cnaesMarcados.filter((c) => descricao.has(c)).map((c, k) => ({ codigo: c, descricao: descricao.get(c)!, principal: k === 0 }));
    }).catch(() => []).then((cnaes) => { if (vivo) setInicial({ ...recebido, cnaes }); });
    return () => { vivo = false; };
  }, [inicial, cnaesMarcados, recebido]);

  async function criarLead(f: FormularioProposta): Promise<string | null> {
    const s = criarClienteNavegador();
    const { data: etapas } = await s.from('prospeccao_etapas').select('id').eq('ativo', true).eq('tipo', 'aberta').order('ordem').limit(1);
    const etapa = (etapas?.[0] as { id: string } | undefined)?.id;
    if (!etapa) return null;
    const c = f.cliente;
    // Entra no topo da coluna, como o "Novo lead" da Prospecção.
    const { data: topo } = await s.from('prospeccao_leads').select('ordem').eq('etapa_id', etapa).order('ordem').limit(1);
    const { data, error } = await s
      .from('prospeccao_leads')
      .insert({
        empresa: c.nome.trim(), cnpj: limparDocumento(c.cnpj), segmento: c.segmento, contato: c.contato?.trim() || null, telefone: c.telefone, whatsapp: c.whatsapp, email: c.email?.trim().toLowerCase() || null,
        cidade: c.cidade?.trim() || null, uf: c.uf, etapa_id: etapa, responsavel_id: f.responsavel_id ?? meuId, valor_estimado: f.restrita ? null : somarItens(f.itens).mensal || null, observacoes: '',
        ordem: ordemEntre(undefined, (topo?.[0] as { ordem: number } | undefined)?.ordem), criado_por: meuId,
      })
      .select('id')
      .single();
    if (error || !data) { avisar('alerta', `A proposta foi criada sem o lead: ${mensagemErro(error)}`); return null; }
    return (data as { id: string }).id;
  }

  async function salvar(f: FormularioProposta, opcoes: { criarLead: boolean }) {
    setSalvando(true);
    const s = criarClienteNavegador();
    const lead = opcoes.criarLead ? await criarLead(f) : null;
    const linha = linhaDoFormulario(lead ? { ...f, cliente: { ...f.cliente, lead_id: lead } } : f, tabela.kits);
    const { data, error } = await s.from('comercial_propostas').insert(linha).select('id, codigo').single();
    if (error || !data) {
      setSalvando(false);
      avisar('erro', `Não foi possível criar a proposta: ${mensagemErro(error)}`);
      return;
    }
    const nova = data as { id: string; codigo: string };
    // Estudos feitos antes do cadastro passam a pertencer ao mesmo cliente.
    if (lead || f.cliente.empresa_id) {
      const dono = lead ? { lead_id: lead } : { empresa_id: f.cliente.empresa_id };
      await Promise.all([
        f.simulacao_id ? s.from('comercial_simulacoes').update(dono).eq('id', f.simulacao_id).is('lead_id', null).is('empresa_id', null) : null,
        f.diagnostico_id ? s.from('comercial_diagnosticos').update(dono).eq('id', f.diagnostico_id).is('lead_id', null).is('empresa_id', null) : null,
        f.planejamento_id ? s.from('comercial_planejamentos').update(dono).eq('id', f.planejamento_id).is('lead_id', null).is('empresa_id', null) : null,
      ]);
    }
    avisar('sucesso', `Proposta ${nova.codigo} criada. Confira a prévia e envie ao cliente.`);
    router.push(`/comercial/propostas/${nova.id}`);
  }

  if (!inicial) return <Carregando texto="Trazendo os CNAEs marcados…" />;
  return (
    <EditorProposta
      inicial={inicial} nova tabela={tabela} textos={textos} orgaos={orgaos} pessoas={pessoas} permissoes={permissoes} anexados={anexados} salvando={salvando}
      aoSalvar={(f, o) => void salvar(f, o)} aoCancelar={() => router.back()}
    />
  );
}
