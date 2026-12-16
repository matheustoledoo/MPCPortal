'use client';

import { useMemo, useState } from 'react';

import { AlertTriangle, ArrowRight, FileUp, Upload } from 'lucide-react';

import { useContabil } from '@/components/contabil/MesContabil';
import { Botao, Modal, Selecao, cn, useAvisos } from '@/components/ui';
import { lerEntrada, textoDoValor, valorDaCelula, type AbaContabil, type ColunaContabil, type LinhaContabil, type PlanilhaContabil, type ValorCelula } from '@/lib/contabil';
import { rotuloMes } from '@/lib/contabil-mes';
import { normalizarNome } from '@/lib/planilha/formulas';
import { lerArquivo, type AbaLida } from '@/lib/planilha/importacao';
import { criarClienteNavegador } from '@/lib/supabase/client';

type Modo = 'substituir' | 'completar';
type Celula = string | number | null;

const IDENTIFICADORES = ['cnpj', 'codigo', 'razao_social'] as const;
const so = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');

/** Colunas que a importação pode preencher (o banco confere de novo cada célula). */
function colunasImportaveis(colunas: ColunaContabil[]) {
  return colunas.filter(
    (c) => !c.somente_leitura && !['soma', 'prazo', 'referencia', 'acumulado', 'segredo'].includes(c.tipo) && !['cnpj', 'razao_social', 'categoria', 'codigo'].includes(c.campo_empresa ?? ''),
  );
}

/** Nomes que identificam uma coluna no cabeçalho do arquivo (inclui o formato da exportação: "Grupo — Coluna"). */
function nomes(c: ColunaContabil): string[] {
  const n = [c.rotulo, c.chave];
  if (c.grupo) n.unshift(`${c.grupo} — ${c.rotulo}`, `${c.grupo} - ${c.rotulo}`, `${c.grupo} ${c.rotulo}`);
  return n.map(normalizarNome);
}

function mapear(cabecalho: Celula[], colunas: ColunaContabil[]): string[] {
  const usados = new Set<string>();
  return cabecalho.map((h) => {
    const t = normalizarNome(String(h ?? ''));
    if (!t) return '';
    // Primeiro o nome completo (grupo + coluna), depois o rótulo sozinho.
    for (const nivel of [0, 1]) {
      const achou = colunas.find((c) => !usados.has(c.chave) && (nivel === 0 ? nomes(c).slice(0, c.grupo ? 3 : 0) : nomes(c)).includes(t));
      if (achou) {
        usados.add(achou.chave);
        return achou.chave;
      }
    }
    return '';
  });
}

function converter(c: ColunaContabil, v: Celula): ValorCelula {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  if (c.tipo === 'moeda' || c.tipo === 'numero') return typeof v === 'number' ? Math.round(v * 100) / 100 : lerEntrada(c, String(v));
  if (c.tipo === 'data') return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : lerEntrada(c, String(v));
  if (c.tipo === 'mes') {
    const s = String(v);
    if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
    const m = s.match(/^(\d{1,2})\/(\d{4})$/);
    return m ? `${m[2]}-${m[1].padStart(2, '0')}` : s;
  }
  return String(v).trim();
}

interface Mudanca {
  linha: LinhaContabil | null;
  rotulo: string;
  dados: Record<string, ValorCelula>;
  antes: Record<string, ValorCelula>;
}

/**
 * Importar planilha no Contábil: lê xlsx/xls/ods/csv no navegador, reconhece
 * o cabeçalho (inclusive o arquivo exportado pelo próprio portal), cruza as
 * empresas por CNPJ, código ou razão social e mostra a prévia antes de gravar
 * no mês escolhido. Nas abas de lista, cada linha do arquivo vira uma linha nova.
 */
export function ImportarContabil({ aba, planilha, aoFechar, aoImportar }: { aba: AbaContabil; planilha: PlanilhaContabil; aoFechar: () => void; aoImportar: () => void }) {
  const { mes, confirmar } = useContabil();
  const { avisar } = useAvisos();
  const [abasArquivo, setAbasArquivo] = useState<AbaLida[] | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState('');
  const [folha, setFolha] = useState(0);
  const [linhaCab, setLinhaCab] = useState(0);
  const [mapa, setMapa] = useState<string[]>([]);
  const [modo, setModo] = useState<Modo>('substituir');
  const [gravando, setGravando] = useState(false);
  const [progresso, setProgresso] = useState<string | null>(null);
  const lista = aba.tipo === 'lista';
  const destinos = useMemo(() => colunasImportaveis(planilha.colunas), [planilha.colunas]);
  const todas = planilha.colunas;
  const chaves = useMemo(() => todas.filter((c) => IDENTIFICADORES.includes(c.campo_empresa as 'cnpj')), [todas]);
  const alvos = useMemo(() => [...chaves, ...destinos], [chaves, destinos]);

  async function abrir(arquivo: File) {
    try {
      const lidas = await lerArquivo(arquivo);
      if (!lidas.length) return avisar('erro', 'O arquivo não tem planilhas.');
      setNomeArquivo(arquivo.name);
      setAbasArquivo(lidas);
      // Escolhe a folha com o mesmo nome da aba, se houver.
      const i = Math.max(0, lidas.findIndex((a) => normalizarNome(a.nome) === normalizarNome(aba.nome)));
      escolherFolha(lidas, i);
    } catch (e) {
      avisar('erro', `Não consegui ler o arquivo: ${(e as Error).message}`);
    }
  }

  function escolherFolha(lidas: AbaLida[], i: number) {
    setFolha(i);
    const linhas = lidas[i]?.linhas ?? [];
    // Cabeçalho = a linha (entre as 25 primeiras) que mais casa com nomes de coluna.
    let melhor = 0;
    let pontos = -1;
    for (let r = 0; r < Math.min(25, linhas.length); r++) {
      const p = mapear(linhas[r], alvos).filter(Boolean).length;
      if (p > pontos) {
        pontos = p;
        melhor = r;
      }
    }
    setLinhaCab(melhor);
    setMapa(mapear(linhas[melhor] ?? [], alvos));
  }

  const linhasArquivo = abasArquivo?.[folha]?.linhas ?? [];
  const cabecalho = linhasArquivo[linhaCab] ?? [];
  const corpo = linhasArquivo.slice(linhaCab + 1).filter((l) => l.some((v) => v !== null && String(v).trim() !== ''));

  const idx = (campo: string) => mapa.findIndex((m) => {
    const c = todas.find((x) => x.chave === m);
    return c?.campo_empresa === campo;
  });

  const previa = useMemo(() => {
    if (!abasArquivo) return null;
    const iCnpj = idx('cnpj');
    const iCod = idx('codigo');
    const iNome = idx('razao_social');
    const porCnpj = new Map<string, LinhaContabil>();
    const porCod = new Map<string, LinhaContabil>();
    const porNome = new Map<string, LinhaContabil>();
    for (const l of planilha.linhas) {
      if (l.cnpj) porCnpj.set(so(l.cnpj), l);
      if (l.codigo) porCod.set(String(l.codigo).trim(), l);
      if (l.razao_social) porNome.set(so(l.razao_social), l);
    }
    const mudancas: Mudanca[] = [];
    const semPar: string[] = [];
    let celulas = 0;
    for (const r of corpo) {
      const dados: Record<string, ValorCelula> = {};
      mapa.forEach((chave, i) => {
        const c = destinos.find((x) => x.chave === chave);
        if (!c) return;
        const v = converter(c, r[i]);
        if (v !== null) dados[chave] = v;
      });
      const rotulo = String((iNome >= 0 && r[iNome]) || (iCnpj >= 0 && r[iCnpj]) || (iCod >= 0 && r[iCod]) || '').trim();
      if (lista) {
        if (Object.keys(dados).length) {
          mudancas.push({ linha: null, rotulo: rotulo || Object.values(dados).slice(0, 2).join(' · '), dados, antes: {} });
          celulas += Object.keys(dados).length;
        }
        continue;
      }
      const alvo =
        (iCnpj >= 0 && so(r[iCnpj]).length >= 11 ? porCnpj.get(so(r[iCnpj])) : undefined) ??
        (iCod >= 0 && r[iCod] !== null ? porCod.get(String(r[iCod]).trim()) : undefined) ??
        (iNome >= 0 && r[iNome] ? porNome.get(so(r[iNome])) : undefined);
      if (!alvo) {
        if (rotulo) semPar.push(rotulo);
        continue;
      }
      const antes: Record<string, ValorCelula> = {};
      const final: Record<string, ValorCelula> = {};
      for (const [k, v] of Object.entries(dados)) {
        const c = destinos.find((x) => x.chave === k)!;
        const atual = valorDaCelula(alvo, c);
        const vazio = atual === null || atual === undefined || atual === '';
        if (modo === 'completar' && !vazio) continue;
        if (String(atual ?? '') === String(v)) continue;
        antes[k] = atual ?? null;
        final[k] = v;
      }
      if (Object.keys(final).length) {
        mudancas.push({ linha: alvo, rotulo: String(alvo.razao_social ?? rotulo), dados: final, antes });
        celulas += Object.keys(final).length;
      }
    }
    return { mudancas, semPar, celulas, mapeadas: mapa.filter((m) => destinos.some((c) => c.chave === m)).length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abasArquivo, folha, linhaCab, mapa, modo, planilha.linhas, destinos, lista]);

  async function gravar() {
    if (!previa || !previa.mudancas.length) return;
    const ok = await confirmar({
      titulo: 'Gravar a importação?',
      mensagem: lista
        ? `${previa.mudancas.length} linha(s) novas entram na aba ${aba.nome}, registradas em ${rotuloMes(mes)}.`
        : `${previa.celulas} célula(s) de ${previa.mudancas.length} empresa(s) serão gravadas na aba ${aba.nome}. As colunas por período vão para ${rotuloMes(mes)}. Fica tudo registrado na auditoria.`,
      rotuloConfirmar: 'Gravar',
    });
    if (!ok) return;
    setGravando(true);
    const supabase = criarClienteNavegador();
    let gravadas = 0;
    const erros: string[] = [];
    if (lista) {
      for (const [i, m] of previa.mudancas.entries()) {
        setProgresso(`${i + 1} de ${previa.mudancas.length}`);
        const { error } = await supabase.rpc('contabil_incluir_linha', { p_aba: aba.id, p_dados: m.dados, p_empresa: null, p_competencia: mes });
        if (error) erros.push(`${m.rotulo}: ${error.message}`);
        else gravadas++;
      }
    } else {
      const itens = previa.mudancas.map((m) => ({
        alvo: aba.tipo === 'matriz' ? 'empresa' : 'linha',
        id: aba.tipo === 'matriz' ? m.linha!.id : (m.linha!.linha_id ?? m.linha!.empresa_id ?? m.linha!.id),
        dados: m.dados,
      }));
      for (let i = 0; i < itens.length; i += 200) {
        setProgresso(`${Math.min(i + 200, itens.length)} de ${itens.length} empresas`);
        const { data, error } = await supabase.rpc('contabil_salvar_lote', { p_aba: aba.id, p_competencia: mes, p_itens: itens.slice(i, i + 200) });
        if (error) {
          erros.push(error.message);
          break;
        }
        const r = data as { gravadas: number; erros: { coluna: string; erro: string }[] };
        gravadas += r.gravadas;
        for (const e of r.erros) erros.push(`${e.coluna}: ${e.erro}`);
      }
    }
    setGravando(false);
    setProgresso(null);
    if (erros.length) avisar('alerta', `${gravadas} gravada(s); ${erros.length} recusada(s). Primeira: ${erros[0]}`);
    else avisar('sucesso', `Importação concluída: ${gravadas} ${lista ? 'linha(s)' : 'célula(s)'} gravada(s).`);
    aoImportar();
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={`Importar planilha — ${aba.nome}`}
      descricao={`Preenche a aba a partir de um arquivo Excel, LibreOffice ou CSV, no mês de ${rotuloMes(mes)}. Nada é gravado antes da sua confirmação.`}
      largura="xl"
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar} disabled={gravando}>Cancelar</Botao>
          <Botao onClick={() => void gravar()} carregando={gravando} disabled={!previa?.mudancas.length}>
            <Upload className="h-4 w-4" /> {progresso ? `Gravando ${progresso}…` : 'Gravar importação'}
          </Botao>
        </>
      }
    >
      {!abasArquivo ? (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-borda px-6 py-12 text-center hover:border-marca-300 hover:bg-marca-50/30">
          <FileUp className="h-8 w-8 text-marca-600" />
          <span className="text-sm font-medium text-texto">Escolha o arquivo (.xlsx, .xls, .ods ou .csv)</span>
          <span className="text-xs text-texto-suave">
            O arquivo é lido no seu navegador. Dica: exporte a aba em Excel, preencha e importe de volta — o portal reconhece as colunas sozinho.
          </span>
          <input type="file" accept=".xlsx,.xls,.ods,.csv,.txt" className="sr-only" onChange={(e) => e.target.files?.[0] && void abrir(e.target.files[0])} />
        </label>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <p className="text-sm text-texto"><strong>{nomeArquivo}</strong> · {corpo.length} linha(s) com dados</p>
            {abasArquivo.length > 1 && (
              <Selecao rotulo="Planilha do arquivo" value={folha} onChange={(e) => escolherFolha(abasArquivo, Number(e.target.value))} className="w-56">
                {abasArquivo.map((a, i) => <option key={a.nome + i} value={i}>{a.nome}</option>)}
              </Selecao>
            )}
            <Selecao rotulo="Linha do cabeçalho" value={linhaCab} onChange={(e) => { const r = Number(e.target.value); setLinhaCab(r); setMapa(mapear(linhasArquivo[r] ?? [], alvos)); }} className="w-40">
              {linhasArquivo.slice(0, 25).map((_, i) => <option key={i} value={i}>Linha {i + 1}</option>)}
            </Selecao>
            {!lista && (
              <Selecao rotulo="Quando já houver valor" value={modo} onChange={(e) => setModo(e.target.value as Modo)} className="w-64">
                <option value="substituir">Substituir pelo valor do arquivo</option>
                <option value="completar">Só preencher o que está vazio</option>
              </Selecao>
            )}
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-texto-fraco">Colunas do arquivo → colunas da aba</p>
            <div className="grid max-h-64 gap-1.5 overflow-y-auto rounded-lg border border-borda p-2 sm:grid-cols-2 lg:grid-cols-3">
              {cabecalho.map((h, i) =>
                String(h ?? '').trim() ? (
                  <label key={i} className="flex items-center gap-2 text-xs">
                    <span className="w-28 shrink-0 truncate text-texto-suave" title={String(h)}>{String(h)}</span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-texto-fraco" />
                    <select
                      value={mapa[i] ?? ''}
                      onChange={(e) => setMapa((m) => { const n = [...m]; n[i] = e.target.value; return n; })}
                      className={cn('h-7 min-w-0 flex-1 rounded-md border bg-white px-1.5 text-xs', mapa[i] ? 'border-marca-300' : 'border-borda text-texto-fraco')}
                    >
                      <option value="">Ignorar</option>
                      {chaves.map((c) => <option key={c.chave} value={c.chave}>🔑 {c.rotulo} (identifica)</option>)}
                      {destinos.map((c) => <option key={c.chave} value={c.chave}>{c.grupo ? `${c.grupo} › ` : ''}{c.rotulo}</option>)}
                    </select>
                  </label>
                ) : null,
              )}
            </div>
            {!lista && idx('cnpj') < 0 && idx('codigo') < 0 && idx('razao_social') < 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-alerta"><AlertTriangle className="h-3.5 w-3.5" /> Ligue ao menos uma coluna de CNPJ, código ou razão social para o portal achar as empresas.</p>
            )}
          </div>

          {previa && (
            <div className="space-y-2">
              <p className="text-sm text-texto">
                {lista ? (
                  <><strong>{previa.mudancas.length}</strong> linha(s) novas · {previa.mapeadas} coluna(s) ligadas</>
                ) : (
                  <><strong>{previa.mudancas.length}</strong> empresa(s) com mudança · <strong>{previa.celulas}</strong> célula(s) · {previa.semPar.length} linha(s) do arquivo sem empresa correspondente</>
                )}
              </p>
              {previa.mudancas.length > 0 && (
                <div className="max-h-72 overflow-auto rounded-lg border border-borda">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-superficie text-left text-texto-suave">
                      <tr><th className="px-3 py-1.5">{lista ? 'Linha' : 'Empresa'}</th><th className="px-3 py-1.5">Coluna</th>{!lista && <th className="px-3 py-1.5">Hoje</th>}<th className="px-3 py-1.5">Fica</th></tr>
                    </thead>
                    <tbody className="divide-y divide-borda">
                      {previa.mudancas.slice(0, 60).flatMap((m, i) =>
                        Object.entries(m.dados).map(([k, v], j) => {
                          const c = destinos.find((x) => x.chave === k)!;
                          return (
                            <tr key={`${i}-${k}`}>
                              <td className="max-w-56 truncate px-3 py-1 text-texto">{j === 0 ? m.rotulo : ''}</td>
                              <td className="px-3 py-1 text-texto-suave">{c.rotulo}</td>
                              {!lista && <td className="px-3 py-1 text-texto-fraco line-through">{textoDoValor(c, m.antes[k] ?? null)}</td>}
                              <td className="px-3 py-1 font-medium text-texto">{textoDoValor(c, v)}</td>
                            </tr>
                          );
                        }),
                      )}
                    </tbody>
                  </table>
                </div>
              )}
              {previa.mudancas.length > 60 && <p className="text-xs text-texto-suave">Mostrando as 60 primeiras; todas serão gravadas.</p>}
              {previa.semPar.length > 0 && (
                <details className="text-xs text-texto-suave">
                  <summary className="cursor-pointer">Linhas sem empresa correspondente na aba ({previa.semPar.length}) — não serão gravadas</summary>
                  <p className="mt-1">{previa.semPar.slice(0, 40).join(' · ')}{previa.semPar.length > 40 ? '…' : ''}</p>
                  <p className="mt-1">Empresas novas entram pelo botão “Nova empresa” (ligadas à Legalização).</p>
                </details>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
