'use client';

import { useEffect, useMemo, useState } from 'react';

import { Check, Copy, Mail, MessageCircle } from 'lucide-react';

import { AvisoCaixa } from '@/components/comercial/Pecas';
import { copiarTexto } from '@/components/comercial/Pecas';
import { Botao, Selo, useAvisos } from '@/components/ui';
import { linkEmail, linkMensagem, preencherTexto, semVariaveisVazias } from '@/lib/comercial/textos';
import type { MomentoTexto, TextoComercial } from '@/types/comercial';

export type CanalMensagem = 'whatsapp' | 'email';

/**
 * Mensagem pronta para WhatsApp ou e-mail: escolhe o texto, preenche as
 * variáveis e deixa a pessoa ajustar antes de abrir a conversa.
 */
export function useMensagem({ textos, canal, momentos, valores }: { textos: TextoComercial[]; canal: CanalMensagem; momentos: MomentoTexto[]; valores: Record<string, string> }) {
  const opcoes = useMemo(
    () => textos.filter((t) => t.ativo && t.canal === canal && momentos.includes(t.momento) && t.corpo.trim()).sort((a, b) => momentos.indexOf(a.momento) - momentos.indexOf(b.momento) || a.ordem - b.ordem),
    // `momentos` costuma vir escrito na chamada: compara pelo conteúdo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [textos, canal, momentos.join()],
  );
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const atual = opcoes.find((o) => o.id === escolhido) ?? opcoes[0] ?? null;
  const chaveValores = JSON.stringify(valores);

  useEffect(() => {
    if (!atual) { setTexto(''); return; }
    setTexto(semVariaveisVazias(preencherTexto(atual.corpo, valores).texto));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atual?.id, chaveValores]);

  const faltando = atual ? preencherTexto(atual.corpo, valores).faltando : [];
  return { opcoes, atual, escolher: setEscolhido, texto, setTexto, faltando };
}

export function CampoMensagem({ m, canal, telefone, email, linhas = 9 }: { m: ReturnType<typeof useMensagem>; canal: CanalMensagem; telefone: string | null; email: string | null; linhas?: number }) {
  const { avisar } = useAvisos();
  const [copiado, setCopiado] = useState(false);
  const link = canal === 'whatsapp' ? linkMensagem(telefone, m.texto) : linkEmail(email, m.texto);

  return (
    <div className="space-y-2.5">
      {m.opcoes.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Texto pronto">
          {m.opcoes.map((o) => (
            <button key={o.id} type="button" role="radio" aria-checked={o.id === m.atual?.id} onClick={() => m.escolher(o.id)}
              className={`rounded-full border px-3 py-1 text-xs ${o.id === m.atual?.id ? 'border-marca-400 bg-marca-50 font-medium text-marca-800' : 'border-borda-forte bg-white text-texto-suave hover:border-marca-300'}`}>
              {o.titulo}
            </button>
          ))}
        </div>
      )}
      <div>
        <label className="mb-1.5 flex items-center gap-2 text-sm font-medium text-texto-suave">
          Mensagem {m.atual?.sugestao && <Selo className="text-[10px]">sugestão do portal — ajuste em Tabelas</Selo>}
        </label>
        <textarea
          value={m.texto}
          rows={linhas}
          onChange={(e) => m.setTexto(e.target.value)}
          aria-label="Mensagem"
          placeholder="Escreva a mensagem ou cadastre um texto pronto em Tabelas → Textos."
          className="w-full rounded-lg border border-borda-forte bg-white px-3 py-2 text-sm leading-relaxed text-texto placeholder:text-texto-fraco hover:border-marca-300 focus:border-marca-500"
        />
      </div>
      {m.faltando.length > 0 && <p className="text-xs text-texto-suave">Sem dados para {m.faltando.map((f) => `{{${f}}}`).join(', ')}: esse trecho saiu da mensagem.</p>}
      {!link && (
        <AvisoCaixa tom="alerta">
          {canal === 'whatsapp' ? 'O cliente está sem WhatsApp ou telefone válido. Copie a mensagem ou complete o cadastro em Editar.' : 'O cliente está sem e-mail. Copie a mensagem ou complete o cadastro em Editar.'}
        </AvisoCaixa>
      )}
      <div className="flex flex-wrap gap-2">
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-borda-forte bg-white px-3 text-xs font-medium text-texto hover:border-marca-300">
            {canal === 'whatsapp' ? <MessageCircle className="h-3.5 w-3.5 text-sucesso" /> : <Mail className="h-3.5 w-3.5 text-marca-600" />}
            {canal === 'whatsapp' ? 'Abrir conversa com a mensagem' : 'Abrir e-mail com a mensagem'}
          </a>
        )}
        <Botao type="button" variante="secundario" tamanho="sm" onClick={async () => { const ok = await copiarTexto(m.texto); setCopiado(ok); avisar(ok ? 'sucesso' : 'erro', ok ? 'Mensagem copiada.' : 'O navegador não deixou copiar. Selecione o texto e copie.'); }}>
          {copiado ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copiar mensagem
        </Botao>
      </div>
    </div>
  );
}
