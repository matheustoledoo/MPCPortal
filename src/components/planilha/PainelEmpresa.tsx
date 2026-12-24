'use client';

import { useEffect, useState } from 'react';

import Link from 'next/link';
import { Archive, CalendarDays, ClipboardList, Handshake, Lock, RotateCcw, Save, Sheet, X } from 'lucide-react';

import { BlocoComercial } from '@/components/comercial/BlocoComercial';
import { HistoricoEmpresa } from '@/components/planilha/HistoricoEmpresa';
import { AreaTexto, Botao, Campo, Selecao, Selo, cn, useAvisos } from '@/components/ui';
import { CampoOpcoes } from '@/components/ui/CampoOpcoes';
import { COLUNAS_ADMINISTRATIVAS, COLUNAS_GERAIS, type DefinicaoColuna } from '@/lib/colunas';
import { prepararValor, type LinhaEmpresa } from '@/lib/empresas';
import { formatarParaExibicao, mascararPorTipo } from '@/lib/mascaras';
import { cnpjValido, normalizarCnpj, normalizarData } from '@/lib/normalizacao';
import { textoDaCelula, type LinhaPlanilha, type ResultadoFormula } from '@/lib/planilha/valores';

/** Chave do estado do formulário para as colunas da equipe. */
const chaveExtra = (coluna: DefinicaoColuna) => `extra:${coluna.confidencial ? 'adm' : 'geral'}:${coluna.campo}`;

/** Telas ligadas à empresa que a pessoa pode abrir. */
export interface AtalhosEmpresa {
  processos?: boolean;
  integracao?: boolean;
  calendario?: boolean;
  /** Atalho para a Ficha 360 no Contábil (quem tem tela.contabil). */
  contabil?: boolean;
  /** Propostas, diagnósticos e simulações da empresa (quem tem tela.comercial). */
  comercial?: boolean;
  editarComercial?: boolean;
}

/**
 * Formulário lateral para criar ou editar uma empresa por completo.
 * Alternativa à edição célula a célula, mais confortável para cadastro novo.
 */
export function PainelEmpresa({
  aberto,
  empresa,
  podeVerAdministrativo,
  podeEditar,
  colunasEditaveis = [],
  colunasEquipe = [],
  resultadosFormula,
  atalhos = {},
  podeOpcoes = false,
  souAdmin = false,
  meuId = '',
  aoInativar,
  aoReativar,
  aoFechar,
  aoSalvar,
}: {
  aberto: boolean;
  /** null = cadastro de nova empresa */
  empresa: LinhaEmpresa | null;
  podeVerAdministrativo: boolean;
  podeEditar: boolean;
  /** Restrição pessoal de colunas. Vazio = sem restrição. */
  colunasEditaveis?: string[];
  /** Colunas criadas pela equipe (inclusive as de fórmula, só leitura). */
  colunasEquipe?: DefinicaoColuna[];
  resultadosFormula?: Record<string, ResultadoFormula>;
  atalhos?: AtalhosEmpresa;
  /** Pode criar e excluir opções das listas ("+ Adicionar outro"). */
  podeOpcoes?: boolean;
  souAdmin?: boolean;
  meuId?: string;
  aoInativar?: (empresa: LinhaEmpresa) => void;
  aoReativar?: (empresa: LinhaEmpresa) => void;
  aoFechar: () => void;
  aoSalvar: (
    gerais: Record<string, unknown>,
    administrativos: Record<string, unknown>,
  ) => Promise<void>;
}) {
  const { avisar } = useAvisos();
  const [valores, setValores] = useState<Record<string, string>>({});
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [aba, setAba] = useState<'gerais' | 'administrativos' | 'historico' | 'documentos' | 'comercial'>('gerais');

  useEffect(() => {
    if (!aberto) return;

    const iniciais: Record<string, string> = {};
    for (const coluna of COLUNAS_GERAIS) {
      const bruto = empresa ? (empresa as unknown as Record<string, unknown>)[coluna.campo] : null;
      iniciais[coluna.campo] =
        coluna.tipo === 'data' || coluna.tipo === 'cnpj'
          ? formatarParaExibicao(coluna.tipo, bruto)
          : bruto === null || bruto === undefined
            ? ''
            : String(bruto);
    }
    if (podeVerAdministrativo) {
      for (const coluna of COLUNAS_ADMINISTRATIVAS) {
        const bruto = empresa?.administrativo
          ? (empresa.administrativo as unknown as Record<string, unknown>)[coluna.campo]
          : null;
        iniciais[coluna.campo] =
          coluna.tipo === 'data'
            ? formatarParaExibicao('data', bruto)
            : bruto === null || bruto === undefined
              ? ''
              : String(bruto);
      }
    }
    for (const coluna of colunasEquipe) {
      if (coluna.tipo === 'formula' || (coluna.confidencial && !podeVerAdministrativo)) continue;
      const origem = coluna.confidencial ? empresa?.administrativo?.campos_extras : empresa?.campos_extras;
      const bruto = origem ? (origem as Record<string, unknown>)[coluna.campo] : null;
      iniciais[chaveExtra(coluna)] =
        coluna.tipo === 'data'
          ? formatarParaExibicao('data', bruto)
          : bruto === null || bruto === undefined
            ? ''
            : String(bruto);
    }
    setValores(iniciais);
    setErros({});
    setAba('gerais');
  }, [aberto, empresa, podeVerAdministrativo, colunasEquipe]);

  if (!aberto) return null;

  function definir(campo: string, valor: string, tipo: DefinicaoColuna['tipo']) {
    setValores((atuais) => ({ ...atuais, [campo]: mascararPorTipo(tipo, valor) }));
    setErros((atuais) => {
      const { [campo]: _removido, ...resto } = atuais;
      return resto;
    });
  }

  function validarTudo(): boolean {
    const novos: Record<string, string> = {};

    if (!valores.razao_social?.trim()) novos.razao_social = 'Informe a razão social.';

    const cnpj = valores.cnpj?.trim();
    if (cnpj) {
      const digitos = normalizarCnpj(cnpj);
      if (!digitos || digitos.length !== 14) novos.cnpj = 'CNPJ deve ter 14 dígitos.';
      else if (!cnpjValido(digitos)) novos.cnpj = 'CNPJ com dígito verificador inválido.';
    }

    for (const coluna of [...COLUNAS_GERAIS, ...COLUNAS_ADMINISTRATIVAS]) {
      const valor = valores[coluna.campo]?.trim();
      if (!valor) continue;
      if (coluna.tipo === 'data' && !normalizarData(valor)) {
        novos[coluna.campo] = 'Use dd/mm/aaaa.';
      }
      if (coluna.tipo === 'numero' && coluna.campo === 'dia_vencimento') {
        const n = Number(valor);
        if (!Number.isFinite(n) || n < 1 || n > 31) novos[coluna.campo] = 'Dia entre 1 e 31.';
      }
    }

    for (const coluna of colunasEquipe) {
      const valor = valores[chaveExtra(coluna)]?.trim();
      if (valor && coluna.tipo === 'data' && !normalizarData(valor)) {
        avisar('alerta', `${coluna.rotulo}: use dd/mm/aaaa.`);
        return false;
      }
    }

    setErros(novos);
    if (Object.keys(novos).length > 0) {
      const primeiro = Object.keys(novos)[0];
      setAba(COLUNAS_ADMINISTRATIVAS.some((c) => c.campo === primeiro) ? 'administrativos' : 'gerais');
      return false;
    }
    return true;
  }

  async function enviar() {
    if (!validarTudo()) {
      avisar('alerta', 'Revise os campos destacados antes de salvar.');
      return;
    }

    setSalvando(true);
    try {
      const gerais: Record<string, unknown> = {};
      for (const coluna of COLUNAS_GERAIS) {
        if (!coluna.editavel) continue;
        // Não enviar o que o usuário não pode mudar: o banco recusaria o
        // UPDATE inteiro e nada seria salvo.
        if (colunasEditaveis.length > 0 && !colunasEditaveis.includes(coluna.campo)) continue;
        gerais[coluna.campo] = prepararValor(coluna.campo, coluna.tipo, valores[coluna.campo] ?? '');
      }

      const administrativos: Record<string, unknown> = {};
      if (podeVerAdministrativo) {
        for (const coluna of COLUNAS_ADMINISTRATIVAS) {
          if (!coluna.editavel) continue;
          administrativos[coluna.campo] = prepararValor(
            coluna.campo,
            coluna.tipo,
            valores[coluna.campo] ?? '',
          );
        }
      }

      // Colunas da equipe: mescla com o que já existe (chaves de colunas
      // apagadas continuam guardadas).
      const extrasGerais = { ...(empresa?.campos_extras ?? {}) };
      const extrasAdm = { ...((empresa?.administrativo?.campos_extras as Record<string, unknown>) ?? {}) };
      let mexeuGerais = false;
      let mexeuAdm = false;
      for (const coluna of colunasEquipe) {
        if (coluna.tipo === 'formula') continue;
        if (coluna.confidencial && !podeVerAdministrativo) continue;
        if (!coluna.confidencial && colunasEditaveis.length > 0 && !colunasEditaveis.includes(coluna.campo)) continue;
        const valor = prepararValor(coluna.campo, coluna.tipo, valores[chaveExtra(coluna)] ?? '');
        const destino = coluna.confidencial ? extrasAdm : extrasGerais;
        if ((destino[coluna.campo] ?? null) === valor) continue;
        if (valor === null) delete destino[coluna.campo];
        else destino[coluna.campo] = valor;
        if (coluna.confidencial) mexeuAdm = true;
        else mexeuGerais = true;
      }
      if (mexeuGerais || !empresa) gerais.campos_extras = extrasGerais;
      if (mexeuAdm) administrativos.campos_extras = extrasAdm;

      await aoSalvar(gerais, administrativos);
    } catch (e) {
      avisar('erro', e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  }

  const colunasAba = aba === 'administrativos' ? COLUNAS_ADMINISTRATIVAS : COLUNAS_GERAIS;
  const abaDeDados = aba === 'gerais' || aba === 'administrativos';
  const inativa = empresa?.situacao === 'inativa';

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/30" onClick={aoFechar} aria-hidden />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={empresa ? 'Editar empresa' : 'Nova empresa'}
        className="animar-painel relative flex h-full w-full max-w-xl flex-col bg-superficie-elevada shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-borda px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-texto">
              {empresa ? empresa.razao_social : 'Nova empresa'}
            </h2>
            <p className="mt-0.5 text-xs text-texto-suave">
              {empresa
                ? `Atualizado em ${new Date(empresa.updated_at).toLocaleString('pt-BR')}`
                : 'Preencha os dados. Apenas a razão social é obrigatória.'}
            </p>
            {empresa && (
              <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Selo tom={inativa ? 'neutro' : 'sucesso'}>{inativa ? 'Inativa — fora da carteira' : 'Ativa na carteira'}</Selo>
                {inativa && empresa.data_saida && <span className="text-xs text-texto-suave">saiu em {empresa.data_saida.split('-').reverse().join('/')}{empresa.motivo_saida ? ` · ${empresa.motivo_saida}` : ''}</span>}
              </p>
            )}
          </div>
          <button
            onClick={aoFechar}
            className="rounded-lg p-1.5 text-texto-fraco transition-colors hover:bg-superficie hover:text-texto"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {empresa && (atalhos.processos || atalhos.integracao || atalhos.calendario || atalhos.contabil) && (
          <nav className="flex flex-wrap gap-2 border-b border-borda px-5 py-2.5" aria-label="Atalhos da empresa">
            {atalhos.processos && (
              <Link
                href={`/controle-legalizacao?empresa=${empresa.id}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-superficie px-3 py-1 text-xs font-medium text-texto-suave ring-1 ring-inset ring-borda hover:text-marca-800 hover:ring-marca-300"
              >
                <ClipboardList className="h-3.5 w-3.5" /> Processos
              </Link>
            )}
            {atalhos.integracao && (
              <Link
                href={`/integracao-clientes?empresa=${empresa.id}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-superficie px-3 py-1 text-xs font-medium text-texto-suave ring-1 ring-inset ring-borda hover:text-marca-800 hover:ring-marca-300"
              >
                <Handshake className="h-3.5 w-3.5" /> Integração do cliente
              </Link>
            )}
            {atalhos.calendario && (
              <Link
                href="/calendario?aba=lista"
                className="inline-flex items-center gap-1.5 rounded-full bg-superficie px-3 py-1 text-xs font-medium text-texto-suave ring-1 ring-inset ring-borda hover:text-marca-800 hover:ring-marca-300"
              >
                <CalendarDays className="h-3.5 w-3.5" /> Calendário
              </Link>
            )}
            {atalhos.contabil && (
              <Link
                href={`/contabil/empresas/legalizacao/${empresa.id}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-superficie px-3 py-1 text-xs font-medium text-texto-suave ring-1 ring-inset ring-borda hover:text-marca-800 hover:ring-marca-300"
              >
                <Sheet className="h-3.5 w-3.5" /> Contábil
              </Link>
            )}
          </nav>
        )}

        {(podeVerAdministrativo || empresa) && (
          <div className="flex gap-1 overflow-x-auto border-b border-borda px-5 pt-3">
            {(['gerais', ...(podeVerAdministrativo ? (['administrativos'] as const) : []), ...(empresa ? (['historico', 'documentos'] as const) : []), ...(empresa && atalhos.comercial ? (['comercial'] as const) : [])] as const).map((chave) => (
              <button
                key={chave}
                onClick={() => setAba(chave)}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded-t-lg border-b-2 px-3.5 py-2 text-sm font-medium transition-colors',
                  aba === chave
                    ? 'border-marca-600 text-marca-800'
                    : 'border-transparent text-texto-suave hover:text-texto',
                )}
              >
                {chave === 'gerais' ? 'Dados gerais' : chave === 'administrativos' ? 'Dados administrativos' : chave === 'historico' ? 'Histórico' : chave === 'documentos' ? 'Documentos' : 'Comercial'}
                {chave === 'administrativos' && <Lock className="h-3 w-3 text-alerta" />}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {aba === 'administrativos' && (
            <div className="rounded-lg border border-amber-200 bg-alerta-suave px-3.5 py-2.5 text-xs leading-relaxed text-alerta">
              <strong>Informação confidencial.</strong> Honorários e condições contratuais ficam em
              tabela separada, acessível apenas a administradores. Toda alteração é registrada na
              auditoria.
            </div>
          )}

          {empresa && aba === 'comercial' && <BlocoComercial empresa={empresa.id} podeEditar={Boolean(atalhos.editarComercial)} />}

          {empresa && !abaDeDados && aba !== 'comercial' && (
            <HistoricoEmpresa empresaId={empresa.id} modo={aba === 'documentos' ? 'documentos' : 'historico'} podeEditar={podeEditar} podeOpcoes={podeOpcoes} souAdmin={souAdmin} meuId={meuId} />
          )}

          {abaDeDados && colunasAba.map((coluna) => {
            // Fora das colunas atribuídas o campo aparece, mas travado — o
            // gatilho `aplicar_colunas_permitidas` recusaria a alteração.
            const foraDaAtribuicao =
              !coluna.confidencial &&
              colunasEditaveis.length > 0 &&
              !colunasEditaveis.includes(coluna.campo);
            const somenteLeitura = !coluna.editavel || !podeEditar || foraDaAtribuicao;

            if (coluna.tipo === 'longo') {
              return (
                <AreaTexto
                  key={coluna.campo}
                  rotulo={coluna.rotulo}
                  value={valores[coluna.campo] ?? ''}
                  onChange={(e) => definir(coluna.campo, e.target.value, coluna.tipo)}
                  erro={erros[coluna.campo]}
                  disabled={somenteLeitura || salvando}
                />
              );
            }

            if (coluna.tipo === 'booleano') {
              return (
                <label key={coluna.campo} className="flex items-center gap-2.5 py-1">
                  <input
                    type="checkbox"
                    checked={valores[coluna.campo] === 'true'}
                    onChange={(e) =>
                      setValores((v) => ({ ...v, [coluna.campo]: String(e.target.checked) }))
                    }
                    disabled={somenteLeitura || salvando}
                    className="h-4 w-4 rounded border-borda-forte text-marca-600"
                  />
                  <span className="text-sm font-medium text-texto-suave">{coluna.rotulo}</span>
                </label>
              );
            }

            if (coluna.grupoOpcoes) {
              // Lista do banco: quem pode gerenciar opções vê "+ Adicionar outro".
              return (
                <CampoOpcoes
                  key={coluna.campo}
                  grupo={coluna.grupoOpcoes}
                  rotulo={coluna.rotulo}
                  valor={valores[coluna.campo] || null}
                  aoMudar={(v) => definir(coluna.campo, v ?? '', coluna.tipo)}
                  podeGerenciar={podeOpcoes && !somenteLeitura}
                  erro={erros[coluna.campo]}
                  desabilitado={somenteLeitura || salvando}
                  dica={coluna.campo === 'status' ? 'INATIVO e BAIXADO tiram a empresa da carteira ativa.' : undefined}
                />
              );
            }

            if (coluna.opcoes) {
              return (
                <Selecao
                  key={coluna.campo}
                  rotulo={coluna.rotulo}
                  value={valores[coluna.campo] ?? ''}
                  onChange={(e) => definir(coluna.campo, e.target.value, coluna.tipo)}
                  erro={erros[coluna.campo]}
                  disabled={somenteLeitura || salvando}
                >
                  <option value="">— não informado —</option>
                  {coluna.opcoes.map((opcao) => (
                    <option key={opcao} value={opcao}>
                      {opcao}
                    </option>
                  ))}
                </Selecao>
              );
            }

            return (
              <Campo
                key={coluna.campo}
                rotulo={coluna.rotulo}
                value={valores[coluna.campo] ?? ''}
                onChange={(e) => definir(coluna.campo, e.target.value, coluna.tipo)}
                erro={erros[coluna.campo]}
                dica={coluna.origem}
                placeholder={
                  coluna.tipo === 'data' ? 'dd/mm/aaaa' : coluna.tipo === 'cnpj' ? '00.000.000/0000-00' : undefined
                }
                disabled={somenteLeitura || salvando}
              />
            );
          })}

          {abaDeDados && (() => {
            const daAba = colunasEquipe.filter((c) =>
              aba === 'gerais' ? !c.confidencial : c.confidencial && podeVerAdministrativo,
            );
            if (daAba.length === 0) return null;
            return (
              <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-texto-suave">Colunas da equipe</p>
                {daAba.map((coluna) => {
                  if (coluna.tipo === 'formula') {
                    const texto = empresa
                      ? textoDaCelula(empresa as unknown as LinhaPlanilha, coluna, resultadosFormula)
                      : '';
                    return (
                      <div key={coluna.campo}>
                        <p className="mb-1 text-sm font-medium text-texto-suave">{coluna.rotulo}</p>
                        <p className="rounded-lg border border-borda bg-white px-3 py-2 text-sm text-texto">
                          {texto || <span className="text-texto-fraco">calculado depois de salvar</span>}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-texto-fraco">{coluna.formula}</p>
                      </div>
                    );
                  }
                  const chave = chaveExtra(coluna);
                  const bloqueada =
                    !podeEditar ||
                    salvando ||
                    (!coluna.confidencial && colunasEditaveis.length > 0 && !colunasEditaveis.includes(coluna.campo));
                  if (coluna.tipo === 'longo') {
                    return (
                      <AreaTexto
                        key={chave}
                        rotulo={coluna.rotulo}
                        value={valores[chave] ?? ''}
                        onChange={(e) => definir(chave, e.target.value, coluna.tipo)}
                        disabled={bloqueada}
                      />
                    );
                  }
                  if (coluna.tipo === 'booleano') {
                    return (
                      <label key={chave} className="flex items-center gap-2.5 py-1">
                        <input
                          type="checkbox"
                          checked={valores[chave] === 'true'}
                          onChange={(e) => setValores((v) => ({ ...v, [chave]: String(e.target.checked) }))}
                          disabled={bloqueada}
                          className="h-4 w-4 rounded border-borda-forte text-marca-600"
                        />
                        <span className="text-sm font-medium text-texto-suave">{coluna.rotulo}</span>
                      </label>
                    );
                  }
                  return (
                    <div key={chave}>
                      <Campo
                        rotulo={coluna.rotulo}
                        value={valores[chave] ?? ''}
                        list={coluna.opcoes ? `opcoes-painel-${coluna.campo}` : undefined}
                        onChange={(e) => definir(chave, e.target.value, coluna.tipo)}
                        dica={coluna.descricao ?? undefined}
                        placeholder={coluna.tipo === 'data' ? 'dd/mm/aaaa' : undefined}
                        disabled={bloqueada}
                      />
                      {coluna.opcoes && (
                        <datalist id={`opcoes-painel-${coluna.campo}`}>
                          {coluna.opcoes.map((o) => (
                            <option key={o} value={o} />
                          ))}
                        </datalist>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {empresa && aba === 'gerais' && (
            <div className="space-y-2 rounded-lg border border-borda bg-superficie p-3.5 text-xs">
              <p className="font-semibold text-texto-suave">Rastreabilidade</p>
              <div className="flex flex-wrap gap-2">
                <Selo tom="marca">Origem: {empresa.origem.replace('_', ' ')}</Selo>
                {empresa.linha_origem_saude && <Selo>Planilha Saúde · linha {empresa.linha_origem_saude}</Selo>}
                {empresa.linha_origem_adm && <Selo>Adm.xlsx · linha {empresa.linha_origem_adm}</Selo>}
                <Selo tom={empresa.cnpj_valido ? 'sucesso' : 'erro'}>
                  CNPJ {empresa.cnpj_valido ? 'válido' : 'inválido'}
                </Selo>
              </div>
              {empresa.revisao_motivo && (
                <p className="text-texto-suave">
                  <strong>Revisão:</strong> {empresa.revisao_motivo}
                </p>
              )}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-borda bg-superficie px-5 py-3.5">
          {empresa && podeEditar && (inativa ? aoReativar : aoInativar) && (
            <Botao variante="fantasma" className="mr-auto" onClick={() => (inativa ? aoReativar?.(empresa) : aoInativar?.(empresa))} disabled={salvando}>
              {inativa ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
              {inativa ? 'Reativar empresa' : 'Inativar (saiu da carteira)'}
            </Botao>
          )}
          <Botao variante="secundario" onClick={aoFechar} disabled={salvando}>
            {abaDeDados ? 'Cancelar' : 'Fechar'}
          </Botao>
          {abaDeDados && (
            <Botao onClick={enviar} carregando={salvando} disabled={!podeEditar}>
              <Save className="h-4 w-4" />
              {empresa ? 'Salvar alterações' : 'Cadastrar empresa'}
            </Botao>
          )}
        </footer>
      </div>
    </div>
  );
}
