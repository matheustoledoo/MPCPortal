/**
 * Consulta de CNPJ na base pública da Receita (BrasilAPI), a mesma já usada
 * em Ferramentas → Ganho de capital. Só roda quando a pessoa clica: o único
 * dado que sai do portal é o próprio CNPJ digitado.
 */

import { tituloPtBr } from '@/lib/normalizacao';
import type { CnaeProposta, RegimeComercial } from '@/types/comercial';

export interface DadosCnpj {
  cnpj: string;
  razao_social: string;
  nome_fantasia: string | null;
  situacao: string | null;
  ativa: boolean;
  cidade: string | null;
  uf: string | null;
  telefone: string | null;
  email: string | null;
  capital: number | null;
  abertura: string | null;
  regime: RegimeComercial | null;
  /** De onde veio o regime ("optante do Simples", "Lucro Real em 2024"…). */
  regime_fonte: string;
  cnaes: CnaeProposta[];
}

interface RespostaCnpj {
  razao_social?: string | null;
  nome_fantasia?: string | null;
  descricao_situacao_cadastral?: string | null;
  municipio?: string | null;
  uf?: string | null;
  ddd_telefone_1?: string | null;
  email?: string | null;
  capital_social?: number | string | null;
  data_inicio_atividade?: string | null;
  opcao_pelo_simples?: boolean | null;
  opcao_pelo_mei?: boolean | null;
  regime_tributario?: { ano?: number; forma_de_tributacao?: string }[] | null;
  cnae_fiscal?: number | string | null;
  cnae_fiscal_descricao?: string | null;
  cnaes_secundarios?: { codigo?: number | string; descricao?: string }[] | null;
}

const codigoCnae = (v: unknown) => String(v ?? '').replace(/\D/g, '').padStart(7, '0');

/** Transforma a resposta da consulta no que a proposta usa (função pura). */
export function lerRespostaCnpj(cnpj: string, r: RespostaCnpj): DadosCnpj {
  let regime: RegimeComercial | null = null;
  let regime_fonte = '';
  const ultimo = [...(r.regime_tributario ?? [])].filter((x) => x.ano && x.forma_de_tributacao).sort((a, b) => b.ano! - a.ano!)[0];
  if (r.opcao_pelo_mei === true) { regime = 'mei'; regime_fonte = 'optante do MEI'; }
  else if (r.opcao_pelo_simples === true) { regime = 'simples'; regime_fonte = 'optante do Simples Nacional'; }
  else if (ultimo) {
    const f = ultimo.forma_de_tributacao!.toUpperCase();
    if (f.includes('REAL')) regime = 'real';
    else if (f.includes('PRESUMIDO')) regime = 'presumido';
    if (regime) regime_fonte = `${regime === 'real' ? 'Lucro Real' : 'Lucro Presumido'} na escrituração de ${ultimo.ano}`;
  }
  const cnaes: CnaeProposta[] = [];
  const principal = codigoCnae(r.cnae_fiscal);
  if (Number(principal)) cnaes.push({ codigo: principal, descricao: r.cnae_fiscal_descricao ?? '', principal: true });
  for (const c of r.cnaes_secundarios ?? []) {
    const codigo = codigoCnae(c.codigo);
    if (Number(codigo) && !cnaes.some((x) => x.codigo === codigo)) cnaes.push({ codigo, descricao: c.descricao ?? '' });
  }
  const situacao = r.descricao_situacao_cadastral?.trim() || null;
  const capital = r.capital_social === null || r.capital_social === undefined ? null : Number(r.capital_social);
  return {
    cnpj,
    razao_social: r.razao_social?.trim() ?? '',
    nome_fantasia: r.nome_fantasia?.trim() || null,
    situacao,
    ativa: !situacao || situacao.toUpperCase() === 'ATIVA',
    cidade: r.municipio ? tituloPtBr(r.municipio) : null,
    uf: r.uf?.trim().toUpperCase().slice(0, 2) || null,
    telefone: r.ddd_telefone_1?.replace(/\D/g, '').slice(0, 11) || null,
    email: r.email?.trim().toLowerCase() || null,
    capital: capital !== null && Number.isFinite(capital) && capital > 0 ? capital : null,
    abertura: r.data_inicio_atividade ?? null,
    regime,
    regime_fonte,
    cnaes: cnaes.slice(0, 60),
  };
}

export async function consultarCnpj(cnpj: string): Promise<DadosCnpj> {
  let r: Response;
  try {
    r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${encodeURIComponent(cnpj)}`);
  } catch {
    throw new Error('Não consegui consultar a Receita agora. Preencha os dados à mão.');
  }
  if (r.status === 404 || r.status === 400) throw new Error('CNPJ não encontrado na Receita. Confira os números.');
  if (!r.ok) throw new Error('A consulta à Receita está fora do ar. Preencha os dados à mão.');
  return lerRespostaCnpj(cnpj, (await r.json()) as RespostaCnpj);
}
