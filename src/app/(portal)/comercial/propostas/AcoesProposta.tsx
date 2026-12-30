'use client';

import { useMemo, useState } from 'react';

import { ArrowLeft, Check, FileDown, PartyPopper, Send } from 'lucide-react';

import { CampoMensagem, useMensagem, type CanalMensagem } from '@/components/comercial/EnvioMensagem';
import { AvisoCaixa, Interruptor, Segmentos } from '@/components/comercial/Pecas';
import { AreaTexto, Botao, Campo, Modal, cn, useAvisos } from '@/components/ui';
import { CampoOpcoes } from '@/components/ui/CampoOpcoes';
import { CANAIS_ENVIO, hojeIso, mensagemErro, reais, somarDiasUteis } from '@/lib/comercial/comum';
import { valoresDaProposta } from '@/lib/comercial/textos';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { MomentoTexto, PermissoesComercial, Proposta, TextoComercial } from '@/types/comercial';

export type AcaoProposta = 'enviar' | 'contato' | 'retorno' | 'aceitar' | 'recusar' | 'cancelar' | 'reabrir' | 'nota';

const CANAIS_CONTATO = [
  { valor: 'whatsapp', rotulo: 'WhatsApp' },
  { valor: 'ligacao', rotulo: 'Ligação' },
  { valor: 'email', rotulo: 'E-mail' },
  { valor: 'reuniao', rotulo: 'Reunião' },
  { valor: 'visita', rotulo: 'Visita' },
];

function CamposRetorno({ data, hora, aoMudar, rotulo = 'Retorno em' }: { data: string; hora: string; aoMudar: (data: string, hora: string) => void; rotulo?: string }) {
  const hoje = hojeIso();
  return (
    <div>
      <div className="grid grid-cols-[1fr_120px] gap-3">
        <Campo rotulo={rotulo} type="date" min={hoje} value={data} onChange={(e) => aoMudar(e.target.value, hora)} />
        <Campo rotulo="Hora" type="time" value={hora} disabled={!data} onChange={(e) => aoMudar(data, e.target.value)} />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {([['Amanhã', 1], ['3 dias', 3], ['1 semana', 7], ['15 dias', 15]] as const).map(([r, d]) => {
          const alvo = somarDiasUteis(hoje, d);
          return <button key={r} type="button" onClick={() => aoMudar(alvo, hora)} className={cn('rounded-full border px-2.5 py-0.5 text-xs', data === alvo ? 'border-marca-400 bg-marca-50 text-marca-800' : 'border-borda-forte text-texto-suave hover:border-marca-300')}>{r}</button>;
        })}
        {data && <button type="button" onClick={() => aoMudar('', '')} className="rounded-full px-2 py-0.5 text-xs text-texto-fraco hover:text-erro">Sem retorno</button>}
      </div>
    </div>
  );
}

/** Diálogos que mudam a situação da proposta. Tudo é gravado por funções do banco, que conferem a regra. */
export function DialogoAcao({
  acao, proposta: p, textos, permissoes, responsavel, aoFechar, aoConcluir, aoImprimir,
}: {
  acao: AcaoProposta;
  proposta: Proposta;
  textos: TextoComercial[];
  permissoes: PermissoesComercial;
  responsavel: string;
  aoFechar: () => void;
  aoConcluir: (acao: AcaoProposta, etapa: string | null) => void;
  aoImprimir: () => void;
}) {
  const comum = { p, textos, permissoes, responsavel, aoFechar, aoConcluir };
  if (acao === 'enviar') return <Enviar {...comum} aoImprimir={aoImprimir} />;
  if (acao === 'contato') return <Contato {...comum} />;
  if (acao === 'aceitar') return <Aceitar {...comum} />;
  if (acao === 'recusar') return <Recusar {...comum} />;
  return <Simples {...comum} acao={acao} />;
}

interface Comum {
  p: Proposta;
  textos: TextoComercial[];
  permissoes: PermissoesComercial;
  responsavel: string;
  aoFechar: () => void;
  aoConcluir: (acao: AcaoProposta, etapa: string | null) => void;
}

function useGravar(acao: AcaoProposta, aoConcluir: Comum['aoConcluir']) {
  const { avisar } = useAvisos();
  const [ocupado, setOcupado] = useState(false);
  async function gravar(funcao: string, args: Record<string, unknown>): Promise<boolean> {
    setOcupado(true);
    const { data, error } = await criarClienteNavegador().rpc(funcao, args);
    setOcupado(false);
    if (error) { avisar('erro', mensagemErro(error)); return false; }
    aoConcluir(acao, (data as { etapa?: string | null } | null)?.etapa ?? null);
    return true;
  }
  return { ocupado, gravar };
}

function Enviar({ p, textos, responsavel, aoFechar, aoConcluir, aoImprimir }: Comum & { aoImprimir: () => void }) {
  const { ocupado, gravar } = useGravar('enviar', aoConcluir);
  const [canal, setCanal] = useState(p.whatsapp || p.telefone ? 'whatsapp' : p.email ? 'email' : 'whatsapp');
  const [data, setData] = useState(somarDiasUteis(hojeIso(), 3));
  const [hora, setHora] = useState('');
  const [mover, setMover] = useState(true);
  const mensagem = canal === 'whatsapp' || canal === 'email';
  const valores = useMemo(() => valoresDaProposta(p, responsavel, canal === 'email' ? 'email' : 'whatsapp', hojeIso()), [p, responsavel, canal]);
  const m = useMensagem({ textos, canal: (mensagem ? canal : 'whatsapp') as CanalMensagem, momentos: ['envio'], valores });
  const semValor = p.mensal === 0 && p.pontual === 0;
  const vencida = Boolean(p.validade && p.validade < hojeIso());

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="lg"
      titulo={p.versao > 0 ? `Enviar de novo (versão ${p.versao + 1})` : 'Enviar proposta'}
      descricao="Registrar o envio guarda uma cópia do que foi mandado e marca o retorno na agenda."
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>
          <Botao carregando={ocupado} disabled={semValor} onClick={() => void gravar('comercial_proposta_enviar', { p_id: p.id, p_canal: canal, p_retorno: data || null, p_hora: hora || null, p_mover_lead: mover })}>
            <Send className="h-4 w-4" /> Registrar envio
          </Botao>
        </>
      }
    >
      <div className="space-y-5">
        {semValor && <AvisoCaixa tom="alerta">A proposta está sem valor. Inclua ao menos um serviço antes de enviar.</AvisoCaixa>}
        {vencida && <AvisoCaixa tom="alerta">A validade desta proposta já passou. Edite a data antes de enviar.</AvisoCaixa>}
        <Segmentos rotulo="Como vai enviar" opcoes={CANAIS_ENVIO} valor={canal} aoMudar={setCanal} />
        <ol className="space-y-4">
          <Passo n={1} titulo="Gere o PDF da proposta">
            <p className="mb-2 text-xs text-texto-suave">Na caixa de impressão, escolha “Salvar como PDF”.{mensagem && ' Depois anexe o arquivo na conversa.'}</p>
            <Botao type="button" variante="secundario" tamanho="sm" onClick={aoImprimir}><FileDown className="h-3.5 w-3.5" /> Abrir PDF da proposta</Botao>
          </Passo>
          {mensagem && (
            <Passo n={2} titulo={canal === 'whatsapp' ? 'Mande a mensagem no WhatsApp' : 'Mande o e-mail'}>
              <CampoMensagem m={m} canal={canal as CanalMensagem} telefone={p.whatsapp || p.telefone} email={p.email} />
            </Passo>
          )}
          <Passo n={mensagem ? 3 : 2} titulo="Marque o retorno">
            <CamposRetorno data={data} hora={hora} aoMudar={(d, h) => { setData(d); setHora(h); }} />
            {p.lead_id && <div className="mt-3"><Interruptor rotulo="Levar o lead para “Proposta enviada” no funil" dica="Só avança: um lead mais à frente não volta." ligado={mover} aoMudar={setMover} /></div>}
          </Passo>
        </ol>
      </div>
    </Modal>
  );
}

function Passo({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-marca-50 text-xs font-semibold text-marca-800 ring-1 ring-inset ring-marca-200">{n}</span>
      <div className="min-w-0 flex-1">
        <p className="mb-1.5 text-sm font-semibold text-texto">{titulo}</p>
        {children}
      </div>
    </li>
  );
}

function Contato({ p, textos, responsavel, aoFechar, aoConcluir }: Comum) {
  const { avisar } = useAvisos();
  const { ocupado, gravar } = useGravar('contato', aoConcluir);
  const [aba, setAba] = useState<'registrar' | 'mensagem'>('registrar');
  const [canal, setCanal] = useState('whatsapp');
  const [resumo, setResumo] = useState('');
  const [data, setData] = useState('');
  const [hora, setHora] = useState('');
  const [negociando, setNegociando] = useState(p.status !== 'rascunho');
  const valores = useMemo(() => valoresDaProposta(p, responsavel, 'whatsapp', hojeIso()), [p, responsavel]);
  const vencendo = Boolean(p.validade && p.validade <= somarDiasUteis(hojeIso(), 3));
  const momentos: MomentoTexto[] = vencendo ? ['validade', 'retorno', 'outro'] : ['retorno', 'validade', 'outro'];
  const m = useMensagem({ textos, canal: 'whatsapp', momentos, valores });

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="lg"
      titulo="Retorno ao cliente"
      descricao={`${p.codigo} · ${p.cliente_nome}`}
      rodape={
        aba === 'registrar' ? (
          <>
            <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>
            <Botao carregando={ocupado} onClick={() => {
              if (!resumo.trim()) { avisar('alerta', 'Escreva o que foi conversado.'); return; }
              void gravar('comercial_proposta_contato', { p_id: p.id, p_canal: canal, p_resumo: resumo.trim(), p_proximo: data || null, p_hora: hora || null, p_negociando: negociando });
            }}>
              <Check className="h-4 w-4" /> Registrar contato
            </Botao>
          </>
        ) : (
          <Botao onClick={() => { setCanal('whatsapp'); if (!resumo) setResumo(`Mensagem enviada: ${m.atual?.titulo ?? 'retorno'}.`); if (!data) setData(somarDiasUteis(hojeIso(), 3)); setAba('registrar'); }}>Já mandei, registrar</Botao>
        )
      }
    >
      <div className="space-y-4">
        <Segmentos opcoes={[{ valor: 'registrar', rotulo: 'Registrar conversa' }, { valor: 'mensagem', rotulo: 'Mandar mensagem pronta' }]} valor={aba} aoMudar={setAba} />
        {aba === 'mensagem' ? (
          <CampoMensagem m={m} canal="whatsapp" telefone={p.whatsapp || p.telefone} email={p.email} linhas={12} />
        ) : (
          <>
            <Segmentos rotulo="Canal" opcoes={CANAIS_CONTATO} valor={canal} aoMudar={setCanal} />
            <AreaTexto rotulo="O que foi conversado *" rows={4} maxLength={1500} value={resumo} autoFocus onChange={(e) => setResumo(e.target.value)} placeholder="Dúvidas, objeções, o que ficou combinado…" />
            <CamposRetorno rotulo="Próximo retorno" data={data} hora={hora} aoMudar={(d, h) => { setData(d); setHora(h); }} />
            {p.status === 'enviada' && <Interruptor rotulo="Marcar como em negociação" ligado={negociando} aoMudar={setNegociando} />}
            {p.lead_id && <p className="text-xs text-texto-fraco">O contato também entra no histórico do lead na Prospecção.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}

function Aceitar({ p, aoFechar, aoConcluir }: Comum) {
  const { ocupado, gravar } = useGravar('aceitar', aoConcluir);
  const [obs, setObs] = useState('');
  const [ganhar, setGanhar] = useState(true);
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="O cliente aceitou"
      descricao={`${p.codigo} · ${p.cliente_nome}`}
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
          <Botao carregando={ocupado} onClick={() => void gravar('comercial_proposta_aceitar', { p_id: p.id, p_observacao: obs.trim() || null, p_ganhar_lead: ganhar })}><PartyPopper className="h-4 w-4" /> Confirmar aceite</Botao>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg bg-superficie px-3 py-2.5"><p className="text-xs text-texto-suave">Honorário mensal</p><p className="text-lg font-semibold tabular-nums text-texto">{reais(p.mensal)}</p></div>
          <div className="rounded-lg bg-superficie px-3 py-2.5"><p className="text-xs text-texto-suave">Uma única vez</p><p className="text-lg font-semibold tabular-nums text-texto">{reais(p.pontual)}</p></div>
        </div>
        <AreaTexto rotulo="Observação" rows={3} maxLength={1500} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Como aceitou, data de início, condição combinada…" />
        {p.lead_id && <Interruptor rotulo="Marcar o lead como cliente convertido" dica="O lead vai para a etapa de ganho do funil, com o honorário fechado." ligado={ganhar} aoMudar={setGanhar} />}
        <p className="text-xs text-texto-suave">Os administradores são avisados. Em seguida você abre os processos, a integração e as tarefas em Implantar.</p>
      </div>
    </Modal>
  );
}

function Recusar({ p, textos, permissoes, responsavel, aoFechar, aoConcluir }: Comum) {
  const { avisar } = useAvisos();
  const { ocupado, gravar } = useGravar('recusar', aoConcluir);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [obs, setObs] = useState('');
  const [perder, setPerder] = useState(true);
  const [mostrarTexto, setMostrarTexto] = useState(false);
  const valores = useMemo(() => valoresDaProposta(p, responsavel, 'whatsapp', hojeIso()), [p, responsavel]);
  const m = useMensagem({ textos, canal: 'whatsapp', momentos: ['recusa'], valores });
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="O cliente recusou"
      descricao={`${p.codigo} · ${p.cliente_nome}`}
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}>Voltar</Botao>
          <Botao carregando={ocupado} onClick={() => {
            if (!motivo) { avisar('alerta', 'Escolha o motivo da recusa.'); return; }
            void gravar('comercial_proposta_recusar', { p_id: p.id, p_motivo: motivo, p_observacao: obs.trim() || null, p_perder_lead: Boolean(p.lead_id) && perder });
          }}>Registrar recusa</Botao>
        </>
      }
    >
      <div className="space-y-4">
        <CampoOpcoes grupo="lead_motivo_perda" rotulo="Motivo *" valor={motivo} aoMudar={setMotivo} podeGerenciar={permissoes.opcoes} autoFocus />
        <AreaTexto rotulo="O que ele disse" rows={3} maxLength={1500} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ajuda a melhorar as próximas propostas." />
        {p.lead_id && <Interruptor rotulo="Marcar o lead como oportunidade perdida" ligado={perder} aoMudar={setPerder} />}
        {m.opcoes.length > 0 && (
          mostrarTexto ? <CampoMensagem m={m} canal="whatsapp" telefone={p.whatsapp || p.telefone} email={p.email} linhas={6} />
            : <button type="button" onClick={() => setMostrarTexto(true)} className="text-xs font-medium text-marca-700 hover:underline">Mandar uma mensagem de agradecimento</button>
        )}
      </div>
    </Modal>
  );
}

const SIMPLES = {
  retorno: { titulo: 'Marcar retorno', texto: '', botao: 'Salvar retorno' },
  nota: { titulo: 'Anotação', texto: '', botao: 'Salvar anotação' },
  cancelar: { titulo: 'Cancelar proposta', texto: 'Use quando a proposta perdeu o sentido sem uma resposta do cliente. Ela sai das pendências e pode ser reaberta depois.', botao: 'Cancelar proposta' },
  reabrir: { titulo: 'Reabrir proposta', texto: 'A proposta volta a ficar em aberto e pode ser alterada e enviada de novo.', botao: 'Reabrir' },
} as const;

function Simples({ p, acao, aoFechar, aoConcluir }: Comum & { acao: keyof typeof SIMPLES }) {
  const { avisar } = useAvisos();
  const { ocupado, gravar } = useGravar(acao, aoConcluir);
  const [obs, setObs] = useState('');
  const [data, setData] = useState(p.retorno_em && p.retorno_em >= hojeIso() ? p.retorno_em : acao === 'retorno' ? somarDiasUteis(hojeIso(), 1) : '');
  const [hora, setHora] = useState(p.retorno_hora?.slice(0, 5) ?? '');
  const t = SIMPLES[acao];
  function confirmar() {
    if (acao === 'retorno') void gravar('comercial_proposta_retorno', { p_id: p.id, p_data: data || null, p_hora: data && hora ? hora : null });
    else if (acao === 'nota') {
      if (!obs.trim()) { avisar('alerta', 'Escreva a anotação.'); return; }
      void gravar('comercial_proposta_nota', { p_id: p.id, p_texto: obs.trim() });
    } else void gravar('comercial_proposta_situacao', { p_id: p.id, p_acao: acao, p_observacao: obs.trim() || null });
  }
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={t.titulo}
      descricao={`${p.codigo} · ${p.cliente_nome}`}
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}><ArrowLeft className="h-4 w-4" /> Voltar</Botao>
          <Botao variante={acao === 'cancelar' ? 'perigo' : 'primario'} carregando={ocupado} onClick={confirmar}>{t.botao}</Botao>
        </>
      }
    >
      <div className="space-y-4">
        {t.texto && <p className="text-sm text-texto-suave">{t.texto}</p>}
        {acao === 'retorno' ? <CamposRetorno data={data} hora={hora} aoMudar={(d, h) => { setData(d); setHora(h); }} />
          : <AreaTexto rotulo={acao === 'nota' ? 'Anotação *' : 'Motivo (opcional)'} rows={3} maxLength={1500} autoFocus value={obs} onChange={(e) => setObs(e.target.value)} />}
      </div>
    </Modal>
  );
}
