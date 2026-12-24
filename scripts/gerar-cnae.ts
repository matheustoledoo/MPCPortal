/**
 * PortalMPC — lista oficial de CNAEs (subclasses da CNAE 2.3)
 * ===========================================================
 *
 * Baixa da API pública do IBGE e grava `public/dados/cnae.json`, usado pela
 * busca de CNAEs do Comercial. Além da descrição oficial, leva as atividades
 * que o IBGE lista em cada subclasse ("barbearia", "conserto de celular"…),
 * o que permite procurar com as palavras do cliente.
 *
 *   npm run gerar:cnae                 → baixa do IBGE
 *   npm run gerar:cnae -- arquivo.json → usa uma cópia já baixada
 */

import fs from 'node:fs';
import path from 'node:path';

const URL_IBGE = 'https://servicodados.ibge.gov.br/api/v2/cnae/subclasses';
const SAIDA = path.resolve(__dirname, '../public/dados/cnae.json');

interface Subclasse {
  id: string;
  descricao: string;
  atividades?: string[];
}

const SIGLAS = ['GLP', 'GNV', 'CD', 'CDS', 'DVD', 'DVDS', 'TV', 'UTI', 'PVC', 'VOIP', 'SCM', 'HIV', 'EPI', 'GPS', 'LED', 'MDF', 'TI', 'RH', 'SPA', 'CNC', 'ETE', 'ETA', 'QAV', 'FM', 'AM'];

/** A API devolve tudo em maiúsculas: vira frase, preservando as siglas. */
function frase(texto: string): string {
  const limpo = texto.replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
  const comSiglas = limpo.replace(/[\p{L}\d]+/gu, (p) => (SIGLAS.includes(p.toUpperCase()) ? p.toUpperCase() : p));
  return comSiglas.charAt(0).toLocaleUpperCase('pt-BR') + comSiglas.slice(1);
}

async function main() {
  const local = process.argv[2];
  const lista: Subclasse[] = local
    ? JSON.parse(fs.readFileSync(path.resolve(local), 'utf8'))
    : await (await fetch(URL_IBGE)).json();
  if (!Array.isArray(lista) || lista.length < 1200) throw new Error(`Lista inesperada do IBGE (${lista?.length ?? 0} itens).`);

  const itens = lista
    .map((s) => [s.id.padStart(7, '0'), frase(s.descricao), (s.atividades ?? []).map((a) => a.replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR')).join('|')])
    .sort((a, b) => a[0]!.localeCompare(b[0]!));
  fs.mkdirSync(path.dirname(SAIDA), { recursive: true });
  fs.writeFileSync(SAIDA, JSON.stringify({ fonte: URL_IBGE, gerado_em: new Date().toISOString().slice(0, 10), itens }));
  console.log(`${itens.length} subclasses → ${path.relative(process.cwd(), SAIDA)} (${Math.round(fs.statSync(SAIDA).size / 1024)} KB)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
