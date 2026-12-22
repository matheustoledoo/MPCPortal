'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';

import { useRouter } from 'next/navigation';
import { AtSign, Cake, Camera, Copy, MessageCircle, Phone, PhoneForwarded, Save, Trash2 } from 'lucide-react';

import { EVENTO_FOTO_PERFIL, FotoPessoa } from '@/components/perfil/FotoPessoa';
import { Botao, Campo, Cartao, CabecalhoCartao, cn, useAvisos } from '@/components/ui';
import { CORES_CAPA, corDaPessoa, enviarImagem } from '@/lib/forum';
import { mascararTelefone } from '@/lib/mascaras';
import { formatarTelefone, normalizarTelefone } from '@/lib/normalizacao';
import { DIAS_NO_MES, MESES_ANIVERSARIO, rotuloAniversario } from '@/lib/perfil';
import { criarClienteNavegador } from '@/lib/supabase/client';
import type { Perfil } from '@/types/banco';

const MESES = MESES_ANIVERSARIO;
const LIMITE_FOTO = 10 * 1024 * 1024;

export function FormularioPerfil({ perfil }: { perfil: Perfil }) {
  const router = useRouter();
  const { avisar } = useAvisos();
  const supabase = useMemo(() => criarClienteNavegador(), []);
  const seletor = useRef<HTMLInputElement>(null);

  const [nome, setNome] = useState(perfil.nome);
  const [cargo, setCargo] = useState(perfil.cargo ?? '');
  const [apelido, setApelido] = useState(perfil.apelido ?? '');
  const [bio, setBio] = useState(perfil.bio ?? '');
  const [capa, setCapa] = useState(perfil.capa_cor ?? '');
  const [telefone, setTelefone] = useState(mascararTelefone(perfil.telefone ?? ''));
  const [whatsapp, setWhatsapp] = useState(mascararTelefone(perfil.whatsapp ?? ''));
  const [ramal, setRamal] = useState(perfil.ramal ?? '');
  const [mesNiver, setMesNiver] = useState(perfil.aniversario?.slice(0, 2) ?? '');
  const [diaNiver, setDiaNiver] = useState(perfil.aniversario?.slice(3, 5) ?? '');

  const [foto, setFoto] = useState<File | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [removerFoto, setRemoverFoto] = useState(false);
  const [caminhoFoto, setCaminhoFoto] = useState(perfil.avatar_path ?? null);

  const [salvando, setSalvando] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});

  useEffect(() => () => {
    if (previa) URL.revokeObjectURL(previa);
  }, [previa]);

  function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!arquivo.type.startsWith('image/')) {
      avisar('alerta', 'Escolha uma imagem (JPG, PNG, WebP ou GIF).');
      return;
    }
    if (arquivo.size > LIMITE_FOTO) {
      avisar('alerta', 'A foto pode ter até 10 MB.');
      return;
    }
    setFoto(arquivo);
    setPrevia(URL.createObjectURL(arquivo));
    setRemoverFoto(false);
  }

  function validar(): Record<string, string> {
    const e: Record<string, string> = {};
    if (nome.trim().length < 3) e.nome = 'Informe seu nome completo.';
    const ap = apelido.trim().toLowerCase().replace(/^@/, '');
    if (ap && !/^[a-z0-9._]{3,30}$/.test(ap)) e.apelido = 'De 3 a 30 letras minúsculas, números, ponto ou sublinhado.';
    const tel = normalizarTelefone(telefone);
    if (tel && (tel.length < 10 || tel.length > 11)) e.telefone = 'Telefone com DDD: 10 ou 11 dígitos.';
    const wa = normalizarTelefone(whatsapp);
    if (wa && (wa.length < 10 || wa.length > 11)) e.whatsapp = 'WhatsApp com DDD: 10 ou 11 dígitos.';
    if (ramal && !/^\d{1,8}$/.test(ramal)) e.ramal = 'Só números (até 8).';
    if (!!mesNiver !== !!diaNiver) e.aniversario = 'Escolha o dia e o mês.';
    if (mesNiver && diaNiver && Number(diaNiver) > DIAS_NO_MES[Number(mesNiver) - 1]) e.aniversario = `${MESES[Number(mesNiver) - 1]} não tem dia ${Number(diaNiver)}.`;
    if (cargo.length > 80) e.cargo = 'Até 80 caracteres.';
    if (bio.length > 280) e.bio = 'Até 280 caracteres.';
    return e;
  }

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();
    const e = validar();
    setErros(e);
    if (Object.keys(e).length) {
      avisar('alerta', 'Confira os campos destacados.');
      return;
    }

    setSalvando(true);
    try {
      const anterior = caminhoFoto;
      let avatar = removerFoto ? null : anterior;
      if (foto) avatar = await enviarImagem(supabase, perfil.id, 'avatares', foto);
      const ap = apelido.trim().toLowerCase().replace(/^@/, '');

      const { error } = await supabase
        .from('profiles')
        .update({
          nome: nome.trim(),
          cargo: cargo.trim() || null,
          ...(ap ? { apelido: ap } : {}),
          bio: bio.trim() || null,
          capa_cor: capa || null,
          telefone: normalizarTelefone(telefone),
          whatsapp: normalizarTelefone(whatsapp),
          ramal: ramal.trim() || null,
          aniversario: mesNiver && diaNiver ? `${mesNiver}-${diaNiver}` : null,
          avatar_path: avatar,
        })
        .eq('id', perfil.id);

      if (error) {
        // A foto nova já subiu: não deixa arquivo solto.
        if (foto && avatar) await supabase.storage.from('portal').remove([avatar]);
        if (error.code === '23505') {
          setErros({ apelido: 'Esse @apelido já é de outra pessoa.' });
          throw new Error('Esse @apelido já é de outra pessoa.');
        }
        throw new Error(error.message);
      }
      if ((foto || removerFoto) && anterior && anterior !== avatar) await supabase.storage.from('portal').remove([anterior]);

      setCaminhoFoto(avatar);
      setFoto(null);
      setPrevia(null);
      setRemoverFoto(false);
      window.dispatchEvent(new CustomEvent(EVENTO_FOTO_PERFIL, { detail: { id: perfil.id, caminho: avatar } }));
      avisar('sucesso', 'Perfil atualizado.');
      router.refresh();
    } catch (err) {
      avisar('erro', err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  }

  const pessoaFoto = { id: perfil.id, nome: nome || perfil.nome, avatar_path: caminhoFoto };
  const previaFoto = previa ?? (removerFoto ? null : undefined);
  const corCapa = capa || corDaPessoa(perfil.id);
  const niver = rotuloAniversario(mesNiver && diaNiver ? `${mesNiver}-${diaNiver}` : null);
  const waDigitos = normalizarTelefone(whatsapp);

  return (
    <form onSubmit={aoEnviar} className="space-y-4" noValidate>
      {/* Foto e identificação */}
      <Cartao className="overflow-hidden">
        <div className="h-20" style={{ background: corCapa }} />
        <div className="-mt-12 flex flex-wrap items-end gap-4 px-5">
          <button
            type="button"
            onClick={() => seletor.current?.click()}
            className="group relative rounded-full ring-4 ring-white"
            aria-label="Trocar foto"
            disabled={salvando}
          >
            <FotoPessoa pessoa={pessoaFoto} tamanho="lg" previa={previaFoto} />
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <Camera className="h-6 w-6" />
            </span>
          </button>
          <div className="flex flex-wrap gap-2 pb-1 text-sm">
            <Botao type="button" variante="secundario" tamanho="sm" onClick={() => seletor.current?.click()} disabled={salvando}>
              <Camera className="h-4 w-4" /> {caminhoFoto || foto ? 'Trocar foto' : 'Adicionar foto'}
            </Botao>
            {(caminhoFoto || foto) && !removerFoto && (
              <Botao
                type="button"
                variante="fantasma"
                tamanho="sm"
                onClick={() => {
                  setFoto(null);
                  setPrevia(null);
                  setRemoverFoto(!!caminhoFoto);
                }}
                disabled={salvando}
              >
                <Trash2 className="h-4 w-4" /> Tirar foto
              </Botao>
            )}
          </div>
          <input
            ref={seletor}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              escolherFoto(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        <p className="px-5 pt-2 text-xs text-texto-fraco">
          {foto ? 'Foto nova escolhida — clique em “Salvar alterações” para trocar.' : removerFoto ? 'A foto será tirada ao salvar.' : 'JPG, PNG ou WebP até 10 MB. A foto é reduzida antes de subir e aparece no topo, no menu e no Fórum.'}
        </p>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Campo rotulo="Nome completo" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} disabled={salvando} required />
          </div>
          <Campo rotulo="Cargo" value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ex.: Analista contábil" maxLength={80} erro={erros.cargo} disabled={salvando} />
          <div>
            <Campo
              rotulo="@apelido"
              value={apelido}
              onChange={(e) => setApelido(e.target.value.toLowerCase().replace(/\s/g, ''))}
              placeholder="seu.apelido"
              maxLength={31}
              erro={erros.apelido}
              disabled={salvando}
            />
            <p className="mt-1 flex items-center gap-1 text-[11px] text-texto-fraco">
              <AtSign className="h-3 w-3" /> Usado nas menções do Fórum.
            </p>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-texto-suave" htmlFor="perfil-bio">
              Sobre você
            </label>
            <textarea
              id="perfil-bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={280}
              rows={3}
              placeholder="Em que você trabalha, o que pode ajudar a equipe…"
              disabled={salvando}
              className={cn(
                'w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-marca-400 focus:ring-2 focus:ring-marca-100',
                erros.bio ? 'border-erro' : 'border-borda',
              )}
            />
            <p className="mt-0.5 text-right text-[11px] text-texto-fraco">{bio.length}/280</p>
          </div>
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-sm font-medium text-texto-suave">Cor da capa</p>
            <div className="flex flex-wrap items-center gap-2">
              {CORES_CAPA.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCapa(c)}
                  className={cn('h-7 w-7 rounded-full border-2 transition', capa === c ? 'border-texto ring-2 ring-marca-200' : 'border-white shadow-sm')}
                  style={{ background: c }}
                  aria-label={`Capa ${c}`}
                  aria-pressed={capa === c}
                />
              ))}
              {capa && (
                <button type="button" onClick={() => setCapa('')} className="text-xs text-texto-suave hover:underline">
                  usar a cor padrão
                </button>
              )}
            </div>
          </div>
        </div>
      </Cartao>

      {/* Contatos */}
      <Cartao>
        <CabecalhoCartao titulo="Contatos" descricao="Visíveis para a equipe do portal. Deixe em branco o que não quiser informar." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Campo
            rotulo="Telefone"
            value={telefone}
            onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
            placeholder="(11) 99999-9999"
            inputMode="tel"
            erro={erros.telefone}
            disabled={salvando}
          />
          <div>
            <Campo
              rotulo="WhatsApp"
              value={whatsapp}
              onChange={(e) => setWhatsapp(mascararTelefone(e.target.value))}
              placeholder="(11) 99999-9999"
              inputMode="tel"
              erro={erros.whatsapp}
              disabled={salvando}
            />
            <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px]">
              {telefone && whatsapp !== telefone && (
                <button type="button" onClick={() => setWhatsapp(telefone)} className="inline-flex items-center gap-1 font-medium text-marca-700 hover:underline">
                  <Copy className="h-3 w-3" /> Usar o mesmo do telefone
                </button>
              )}
              {waDigitos && waDigitos.length >= 10 && (
                <a href={`https://wa.me/55${waDigitos}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-texto-suave hover:text-texto hover:underline">
                  <MessageCircle className="h-3 w-3" /> Testar o link
                </a>
              )}
            </div>
          </div>
          <Campo
            rotulo="Ramal"
            value={ramal}
            onChange={(e) => setRamal(e.target.value.replace(/\D/g, '').slice(0, 8))}
            placeholder="Ex.: 204"
            inputMode="numeric"
            erro={erros.ramal}
            disabled={salvando}
          />
          <div>
            <p className="mb-1.5 text-sm font-medium text-texto-suave">Aniversário</p>
            <div className="flex gap-2">
              <select
                value={diaNiver}
                onChange={(e) => setDiaNiver(e.target.value)}
                className={cn('h-10 w-24 rounded-lg border bg-white px-2 text-sm', erros.aniversario ? 'border-erro' : 'border-borda')}
                aria-label="Dia do aniversário"
                disabled={salvando}
              >
                <option value="">Dia</option>
                {Array.from({ length: mesNiver ? DIAS_NO_MES[Number(mesNiver) - 1] : 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => (
                  <option key={d} value={d}>{Number(d)}</option>
                ))}
              </select>
              <select
                value={mesNiver}
                onChange={(e) => setMesNiver(e.target.value)}
                className={cn('h-10 min-w-0 flex-1 rounded-lg border bg-white px-2 text-sm', erros.aniversario ? 'border-erro' : 'border-borda')}
                aria-label="Mês do aniversário"
                disabled={salvando}
              >
                <option value="">Mês</option>
                {MESES.map((m, i) => (
                  <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>
                ))}
              </select>
            </div>
            {erros.aniversario ? (
              <p className="mt-1 text-xs text-erro">{erros.aniversario}</p>
            ) : (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-texto-fraco">
                <Cake className="h-3 w-3" /> Só dia e mês — o ano não é pedido.
              </p>
            )}
          </div>
        </div>

        {(telefone || whatsapp || ramal || niver) && (
          <div className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-borda px-5 py-3 text-xs text-texto-suave">
            <span className="font-medium text-texto">Como aparece:</span>
            {telefone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5" /> {formatarTelefone(telefone)}
              </span>
            )}
            {whatsapp && (
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="h-3.5 w-3.5" /> {formatarTelefone(whatsapp)}
              </span>
            )}
            {ramal && (
              <span className="inline-flex items-center gap-1">
                <PhoneForwarded className="h-3.5 w-3.5" /> ramal {ramal}
              </span>
            )}
            {niver && (
              <span className="inline-flex items-center gap-1">
                <Cake className="h-3.5 w-3.5" /> {niver}
              </span>
            )}
          </div>
        )}
      </Cartao>

      <div className="flex justify-end">
        <Botao type="submit" carregando={salvando}>
          <Save className="h-4 w-4" />
          Salvar alterações
        </Botao>
      </div>
    </form>
  );
}
