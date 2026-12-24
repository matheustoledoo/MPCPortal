-- =====================================================================
-- PortalMPC — 0044 — Comercial (fluxo e conexões com o portal)
-- ---------------------------------------------------------------------
-- O caminho da proposta e o que ela movimenta no resto do portal:
--   enviar    → histórico com cópia do que foi mandado, etapa do lead na
--               Prospecção, próximo retorno na agenda
--   contato   → encerra o retorno pendente e marca o próximo
--   aceitar   → lead vira cliente, administradores avisados
--   recusar   → motivo registrado (e lead perdido, se for o caso)
--   implantar → empresa na Legalização, processos no Controle Legalização,
--               Integração de clientes, Tarefas e honorário na Planilha ADM
-- `comercial_implantar` NÃO é security definer: cada gravação passa pela
-- RLS e pelas permissões que a pessoa já tem em cada módulo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Apoio (uso interno)
-- ---------------------------------------------------------------------
create or replace function public.comercial_valores_texto(p_mensal numeric, p_pontual numeric)
returns text language sql immutable set search_path = ''
as $$
  select coalesce(nullif(concat_ws(' + ',
    case when p_mensal > 0 then public.comercial_reais(p_mensal) || '/mês' end,
    case when p_pontual > 0 then public.comercial_reais(p_pontual) || ' pontual' end), ''), 'sem valor');
$$;
revoke all on function public.comercial_valores_texto(numeric, numeric) from public, anon;
grant execute on function public.comercial_valores_texto(numeric, numeric) to authenticated;

/** Valores para textos que saem do Comercial: proposta restrita não leva número. */
create or replace function public.comercial_valores_de(p public.comercial_propostas)
returns text language sql stable security definer set search_path = ''
as $$
  select case when p.restrita then 'valores restritos' else public.comercial_valores_texto(p.mensal, p.pontual) end;
$$;
revoke all on function public.comercial_valores_de(public.comercial_propostas) from public, anon, authenticated;

/** Trava a proposta e confere quem chamou. Só as funções abaixo usam. */
create or replace function public.comercial_proposta_para_acao(p_id uuid)
returns public.comercial_propostas
language plpgsql security definer set search_path = ''
as $$
declare
  p public.comercial_propostas;
begin
  if not (public.tem_permissao('tela.comercial') and public.tem_permissao('dados.comercial.editar')) then
    raise exception 'Você não tem permissão para alterar propostas.' using errcode = '42501';
  end if;
  select * into p from public.comercial_propostas where id = p_id for update;
  if not found or (p.restrita and not public.is_admin()) then
    raise exception 'Proposta não encontrada.' using errcode = '22023';
  end if;
  if p.excluida_em is not null then
    raise exception 'Restaure a proposta da lixeira antes de continuar.' using errcode = '22023';
  end if;
  return p;
end;
$$;

create or replace function public.comercial_evento(p_proposta uuid, p_tipo text, p_descricao text, p_dados jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.comercial_proposta_eventos (proposta_id, tipo, descricao, dados, criado_por, criado_por_nome)
  values (p_proposta, p_tipo, left(coalesce(p_descricao, ''), 4000), coalesce(p_dados, '{}'::jsonb), (select auth.uid()),
          (select nome from public.profiles where id = (select auth.uid())));
$$;

/**
 * Encerra o retorno que estava marcado (na Prospecção ou na própria proposta).
 * Se houve contato, a ação passa para o dia em que ele aconteceu: é dessa data
 * que sai o "último contato" do lead. Sem contato (retorno desmarcado, proposta
 * cancelada), a ação vira anotação e sai da agenda.
 */
create or replace function public.comercial_fechar_retorno(p public.comercial_propostas, p_resultado text, p_contato boolean default true, p_canal text default null)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_fechou boolean := false;
begin
  if p.atividade_id is not null then
    update public.prospeccao_atividades
       set concluida = true, concluida_em = now(), resultado = left(p_resultado, 1000),
           hora = case when data = public.hoje_brasil() then hora end, data = public.hoje_brasil(),
           agendada = p_contato,
           tipo = case when not p_contato then 'nota' when p_canal in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita') then p_canal else tipo end
     where id = p.atividade_id and not concluida;
    v_fechou := found;
  elsif p.retorno_em is not null and not p.retorno_feito then
    v_fechou := true;
  end if;
  update public.comercial_propostas
     set retorno_em = null, retorno_hora = null, retorno_feito = false, atividade_id = null
   where id = p.id;
  return v_fechou;
end;
$$;

/** Marca o próximo retorno. Com lead, vira ação agendada da Prospecção. */
create or replace function public.comercial_marcar_retorno(p public.comercial_propostas, p_data date, p_hora time, p_canal text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_atividade uuid;
begin
  if p_data is null then return; end if;
  if p_data < public.hoje_brasil() then
    raise exception 'A data do retorno já passou.' using errcode = '22023';
  end if;
  if p.lead_id is not null then
    insert into public.prospeccao_atividades (lead_id, tipo, descricao, data, hora, agendada, concluida, responsavel_id, valor)
    values (p.lead_id, case when p_canal in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita') then p_canal else 'whatsapp' end,
            'Retorno da proposta ' || p.codigo || ' (' || public.comercial_valores_de(p) || ').',
            p_data, p_hora, true, false,
            coalesce(p.responsavel_id, (select l.responsavel_id from public.prospeccao_leads l where l.id = p.lead_id)),
            case when not p.restrita then nullif(p.mensal, 0) end)
    returning id into v_atividade;
  end if;
  update public.comercial_propostas
     set retorno_em = p_data, retorno_hora = p_hora, retorno_feito = false, atividade_id = v_atividade
   where id = p.id;
end;
$$;

/** Leva o lead para a etapa pedida, sem nunca andar para trás no funil. */
create or replace function public.comercial_mover_lead(p_lead uuid, p_destino text, p_mensal numeric default null, p_motivo text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  l public.prospeccao_leads;
  a public.prospeccao_etapas;
  d public.prospeccao_etapas;
begin
  if p_lead is null then return null; end if;
  select * into l from public.prospeccao_leads where id = p_lead for update;
  if not found then return null; end if;
  select * into a from public.prospeccao_etapas where id = l.etapa_id;

  if p_destino = 'proposta' then
    select * into d from public.prospeccao_etapas e
     where e.ativo and e.tipo = 'aberta' and public.texto_normalizado(e.nome) like 'proposta%' order by e.ordem limit 1;
    if d.id is not null and (a.tipo <> 'aberta' or a.ordem >= d.ordem) then d := null; end if;
  elsif p_destino = 'negociacao' then
    select * into d from public.prospeccao_etapas e
     where e.ativo and e.tipo = 'aberta' order by (public.texto_normalizado(e.nome) like '%negocia%') desc, e.ordem limit 1;
    if a.tipo = 'aberta' then d := null; end if;
  elsif p_destino in ('ganha', 'perdida') then
    select * into d from public.prospeccao_etapas e where e.ativo and e.tipo = p_destino order by e.ordem limit 1;
    if a.tipo = p_destino then d := null; end if;
  end if;

  update public.prospeccao_leads
     set valor_estimado = coalesce(nullif(p_mensal, 0), valor_estimado),
         etapa_id = coalesce(d.id, etapa_id),
         ordem = case when d.id is not null then extract(epoch from now()) else ordem end,
         motivo_perda = case when p_destino = 'perdida' then p_motivo else motivo_perda end
   where id = l.id;
  return d.nome;
end;
$$;

do $$
begin
  revoke all on function public.comercial_proposta_para_acao(uuid) from public, anon, authenticated;
  revoke all on function public.comercial_evento(uuid, text, text, jsonb) from public, anon, authenticated;
  revoke all on function public.comercial_fechar_retorno(public.comercial_propostas, text, boolean, text) from public, anon, authenticated;
  revoke all on function public.comercial_marcar_retorno(public.comercial_propostas, date, time, text) from public, anon, authenticated;
  revoke all on function public.comercial_mover_lead(uuid, text, numeric, text) from public, anon, authenticated;
end $$;

-- ---------------------------------------------------------------------
-- 2. Caminho da proposta
-- ---------------------------------------------------------------------
/** Registra o envio: guarda a cópia, avança o lead e marca o retorno. */
create or replace function public.comercial_proposta_enviar(
  p_id uuid, p_canal text default 'whatsapp', p_retorno date default null, p_hora time default null, p_mover_lead boolean default true)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p public.comercial_propostas;
  v_etapa text;
  v_canal text := case p_canal when 'whatsapp' then 'WhatsApp' when 'email' then 'e-mail' when 'reuniao' then 'reunião'
                               when 'impresso' then 'impresso' else 'outro meio' end;
begin
  p := public.comercial_proposta_para_acao(p_id);
  if p.status not in ('rascunho', 'enviada', 'em_negociacao') then
    raise exception 'Reabra a proposta antes de enviar de novo.' using errcode = '22023';
  end if;
  if p.mensal = 0 and p.pontual = 0 then
    raise exception 'A proposta está sem valor. Inclua ao menos um serviço antes de enviar.' using errcode = '22023';
  end if;
  perform set_config('portal.comercial', '1', true);
  perform public.comercial_fechar_retorno(p, 'Proposta reenviada.');
  update public.comercial_propostas
     set versao = versao + 1, status = case when status = 'rascunho' then 'enviada' else status end,
         enviada_em = now(), canal_envio = coalesce(nullif(p_canal, ''), 'outro')
   where id = p.id returning * into p;

  perform public.comercial_evento(p.id, 'enviada',
    'Versão ' || p.versao || ' enviada por ' || v_canal || ' — ' || public.comercial_valores_texto(p.mensal, p.pontual) || '.',
    jsonb_build_object('versao', p.versao, 'canal', p.canal_envio, 'mensal', p.mensal, 'mensal_tabela', p.mensal_tabela,
      'pontual', p.pontual, 'pontual_tabela', p.pontual_tabela, 'itens', p.itens, 'cnaes', p.cnaes, 'regime', p.regime, 'motivo', p.motivo,
      'validade', p.validade, 'apresentacao', p.apresentacao, 'condicoes', p.condicoes, 'observacoes', p.observacoes));

  if p.lead_id is not null then
    insert into public.prospeccao_atividades (lead_id, tipo, descricao, data, concluida, responsavel_id, valor)
    values (p.lead_id, 'proposta',
            'Proposta ' || p.codigo || ' (versão ' || p.versao || ') enviada por ' || v_canal || ' — ' || public.comercial_valores_de(p) || '.',
            public.hoje_brasil(), true, p.responsavel_id, case when not p.restrita then coalesce(nullif(p.mensal, 0), nullif(p.pontual, 0)) end);
    v_etapa := public.comercial_mover_lead(p.lead_id, case when p_mover_lead then 'proposta' else '' end, case when not p.restrita then p.mensal end);
  end if;
  perform public.comercial_marcar_retorno(p, p_retorno, p_hora, p_canal);
  perform set_config('portal.comercial', '', true);
  return jsonb_build_object('ok', true, 'codigo', p.codigo, 'versao', p.versao, 'etapa', v_etapa);
end;
$$;

/** Conversa com o cliente: encerra o retorno pendente e marca o próximo. */
create or replace function public.comercial_proposta_contato(
  p_id uuid, p_canal text, p_resumo text, p_proximo date default null, p_hora time default null, p_negociando boolean default true)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p public.comercial_propostas;
  v_tinha_atividade boolean;
begin
  p := public.comercial_proposta_para_acao(p_id);
  if p.status not in ('rascunho', 'enviada', 'em_negociacao') then
    raise exception 'Esta proposta já foi encerrada.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_resumo, ''))) = 0 then
    raise exception 'Escreva o que foi conversado.' using errcode = '22023';
  end if;
  perform set_config('portal.comercial', '1', true);
  v_tinha_atividade := p.atividade_id is not null
    and exists (select 1 from public.prospeccao_atividades a where a.id = p.atividade_id and not a.concluida);
  perform public.comercial_fechar_retorno(p, p_resumo, true, p_canal);
  -- Sem ação pendente para concluir, o contato entra como registro novo do lead.
  if p.lead_id is not null and not v_tinha_atividade then
    insert into public.prospeccao_atividades (lead_id, tipo, descricao, data, concluida, responsavel_id)
    values (p.lead_id, case when p_canal in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita') then p_canal else 'nota' end,
            'Proposta ' || p.codigo || ': ' || left(btrim(p_resumo), 1500), public.hoje_brasil(), true, p.responsavel_id);
  end if;
  if p_negociando and p.status = 'enviada' then
    update public.comercial_propostas set status = 'em_negociacao' where id = p.id returning * into p;
  end if;
  perform public.comercial_evento(p.id, 'contato', btrim(p_resumo), jsonb_build_object('canal', p_canal, 'proximo', p_proximo, 'hora', p_hora));
  perform public.comercial_marcar_retorno(p, p_proximo, p_hora, p_canal);
  perform set_config('portal.comercial', '', true);
  return jsonb_build_object('ok', true);
end;
$$;

/** Marca, muda ou desmarca (data vazia) o próximo retorno. */
create or replace function public.comercial_proposta_retorno(p_id uuid, p_data date, p_hora time default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p public.comercial_propostas;
begin
  p := public.comercial_proposta_para_acao(p_id);
  if p.status not in ('enviada', 'em_negociacao') then
    raise exception 'O retorno é marcado depois que a proposta foi enviada.' using errcode = '22023';
  end if;
  perform set_config('portal.comercial', '1', true);
  if p_data is not null and p.atividade_id is not null
     and exists (select 1 from public.prospeccao_atividades a where a.id = p.atividade_id and not a.concluida) then
    if p_data < public.hoje_brasil() then
      raise exception 'A data do retorno já passou.' using errcode = '22023';
    end if;
    update public.prospeccao_atividades set data = p_data, hora = p_hora where id = p.atividade_id;
    update public.comercial_propostas set retorno_em = p_data, retorno_hora = p_hora, retorno_feito = false where id = p.id;
  else
    perform public.comercial_fechar_retorno(p, case when p_data is null then 'Retorno desmarcado.' else 'Remarcado.' end, false);
    perform public.comercial_marcar_retorno(p, p_data, p_hora, coalesce(p.canal_envio, 'whatsapp'));
  end if;
  perform public.comercial_evento(p.id, 'retorno',
    case when p_data is null then 'Retorno desmarcado.'
         else 'Retorno marcado para ' || to_char(p_data, 'DD/MM/YYYY') || coalesce(' às ' || to_char(p_hora, 'HH24:MI'), '') || '.' end);
  perform set_config('portal.comercial', '', true);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.comercial_proposta_nota(p_id uuid, p_texto text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  p public.comercial_propostas;
begin
  p := public.comercial_proposta_para_acao(p_id);
  if length(btrim(coalesce(p_texto, ''))) = 0 then
    raise exception 'Escreva a anotação.' using errcode = '22023';
  end if;
  perform public.comercial_evento(p.id, 'nota', btrim(p_texto));
end;
$$;

create or replace function public.comercial_proposta_aceitar(p_id uuid, p_observacao text default null, p_ganhar_lead boolean default true)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p public.comercial_propostas;
  v_etapa text;
  u record;
begin
  p := public.comercial_proposta_para_acao(p_id);
  if p.status not in ('rascunho', 'enviada', 'em_negociacao') then
    raise exception 'Esta proposta já foi encerrada.' using errcode = '22023';
  end if;
  if p.mensal = 0 and p.pontual = 0 then
    raise exception 'A proposta está sem valor. Inclua ao menos um serviço.' using errcode = '22023';
  end if;
  perform set_config('portal.comercial', '1', true);
  perform public.comercial_fechar_retorno(p, 'Proposta aceita.');
  update public.comercial_propostas set status = 'aceita', respondida_em = now(), motivo_recusa = null
   where id = p.id returning * into p;
  perform public.comercial_evento(p.id, 'aceita',
    concat_ws(' ', 'Proposta aceita — ' || public.comercial_valores_texto(p.mensal, p.pontual) || '.', nullif(btrim(coalesce(p_observacao, '')), '')),
    jsonb_build_object('mensal', p.mensal, 'pontual', p.pontual, 'itens', p.itens));
  if p.lead_id is not null then
    insert into public.prospeccao_atividades (lead_id, tipo, descricao, data, concluida, responsavel_id, valor, resultado)
    values (p.lead_id, 'proposta', 'Proposta ' || p.codigo || ' aceita — ' || public.comercial_valores_de(p) || '.',
            public.hoje_brasil(), true, p.responsavel_id, case when not p.restrita then coalesce(nullif(p.mensal, 0), nullif(p.pontual, 0)) end,
            nullif(btrim(coalesce(p_observacao, '')), ''));
    v_etapa := public.comercial_mover_lead(p.lead_id, case when p_ganhar_lead then 'ganha' else '' end, case when not p.restrita then p.mensal end);
  end if;
  -- Administradores e responsável ficam sabendo (quem aceitou não recebe).
  for u in
    select x.id from public.profiles x
     where x.ativo and (x.role = 'admin' or (x.id = p.responsavel_id and not p.restrita))
  loop
    perform public.notificar(u.id, 'sistema', 'proposta_aceita', 'Proposta aceita: ' || p.cliente_nome,
      p.codigo || ' — ' || public.comercial_valores_texto(p.mensal, p.pontual) || '. Falta implantar.',
      '/comercial/propostas/' || p.id::text, 'alta', (select auth.uid()), 'comercial_propostas', p.id::text, null,
      'comercial:aceita:' || p.id::text, '{}'::jsonb, true);
  end loop;
  perform set_config('portal.comercial', '', true);
  return jsonb_build_object('ok', true, 'etapa', v_etapa);
end;
$$;

create or replace function public.comercial_proposta_recusar(p_id uuid, p_motivo text, p_observacao text default null, p_perder_lead boolean default false)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p public.comercial_propostas;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_etapa text;
begin
  p := public.comercial_proposta_para_acao(p_id);
  if p.status not in ('rascunho', 'enviada', 'em_negociacao') then
    raise exception 'Esta proposta já foi encerrada.' using errcode = '22023';
  end if;
  if v_motivo is null then
    raise exception 'Informe o motivo da recusa.' using errcode = '22023';
  end if;
  perform set_config('portal.comercial', '1', true);
  perform public.comercial_fechar_retorno(p, 'Proposta recusada: ' || v_motivo);
  update public.comercial_propostas set status = 'recusada', respondida_em = now(), motivo_recusa = left(v_motivo, 200)
   where id = p.id returning * into p;
  perform public.comercial_evento(p.id, 'recusada',
    concat_ws(' ', 'Motivo: ' || v_motivo || '.', nullif(btrim(coalesce(p_observacao, '')), '')), jsonb_build_object('motivo', v_motivo));
  if p.lead_id is not null then
    insert into public.prospeccao_atividades (lead_id, tipo, descricao, data, concluida, responsavel_id, valor, resultado)
    values (p.lead_id, 'proposta', 'Proposta ' || p.codigo || ' recusada — ' || v_motivo || '.', public.hoje_brasil(), true, p.responsavel_id,
            case when not p.restrita then coalesce(nullif(p.mensal, 0), nullif(p.pontual, 0)) end, nullif(btrim(coalesce(p_observacao, '')), ''));
    if p_perder_lead then
      v_etapa := public.comercial_mover_lead(p.lead_id, 'perdida', null, v_motivo);
    end if;
  end if;
  perform set_config('portal.comercial', '', true);
  return jsonb_build_object('ok', true, 'etapa', v_etapa);
end;
$$;

/** Cancelar (sem resposta do cliente) ou reabrir uma proposta encerrada. */
create or replace function public.comercial_proposta_situacao(p_id uuid, p_acao text, p_observacao text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  p public.comercial_propostas;
  v_obs text := nullif(btrim(coalesce(p_observacao, '')), '');
  v_etapa text;
begin
  p := public.comercial_proposta_para_acao(p_id);
  perform set_config('portal.comercial', '1', true);
  if p_acao = 'cancelar' then
    if p.status not in ('rascunho', 'enviada', 'em_negociacao') then
      raise exception 'Esta proposta já foi encerrada.' using errcode = '22023';
    end if;
    perform public.comercial_fechar_retorno(p, 'Proposta cancelada.', false);
    update public.comercial_propostas set status = 'cancelada', respondida_em = null where id = p.id;
    perform public.comercial_evento(p.id, 'cancelada', concat_ws(' ', 'Proposta cancelada.', v_obs));
  elsif p_acao = 'reabrir' then
    if p.status not in ('aceita', 'recusada', 'cancelada') then
      raise exception 'Esta proposta já está aberta.' using errcode = '22023';
    end if;
    if p.implantacao <> '{}'::jsonb then
      raise exception 'Esta proposta já foi implantada. Crie uma nova proposta para o cliente.' using errcode = '22023';
    end if;
    update public.comercial_propostas
       set status = case when versao > 0 then 'em_negociacao' else 'rascunho' end, respondida_em = null, motivo_recusa = null
     where id = p.id;
    perform public.comercial_evento(p.id, 'reaberta', concat_ws(' ', 'Proposta reaberta.', v_obs));
    if p.status in ('aceita', 'recusada') then
      v_etapa := public.comercial_mover_lead(p.lead_id, 'negociacao');
    end if;
  else
    raise exception 'Ação desconhecida.' using errcode = '22023';
  end if;
  perform set_config('portal.comercial', '', true);
  return jsonb_build_object('ok', true, 'etapa', v_etapa);
end;
$$;

/** Chamada pela agenda (Calendário → Concluir) para propostas sem lead. */
create or replace function public.comercial_concluir_retorno(p_id uuid, p_concluir boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform set_config('portal.comercial', '1', true);
  update public.comercial_propostas set retorno_feito = p_concluir
   where id = p_id and retorno_em is not null and retorno_feito is distinct from p_concluir;
  if found then
    perform public.comercial_evento(p_id, 'retorno', case when p_concluir then 'Retorno concluído pela agenda.' else 'Retorno reaberto pela agenda.' end);
  end if;
  perform set_config('portal.comercial', '', true);
end;
$$;
revoke all on function public.comercial_concluir_retorno(uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Implantação: a proposta aceita vira trabalho nos outros módulos
-- ---------------------------------------------------------------------
/**
 * p_plano = {
 *   empresa_id: uuid                     → vincula empresa que já existe
 *   empresa: { razao_social, … }         → cadastra na Planilha Legalização
 *   contabil: { codigo, responsavel, categoria, inicio, atividade }  → inclui na matriz do Contábil
 *   processos: [{ tipo_servico, orgao, prazo, responsavel_id, proxima_acao, observacoes }]
 *   integracao: { …ficha }               → abre a Integração de clientes
 *   tarefas: [{ titulo, descricao, vencimento, responsaveis[], prioridade, categoria }]
 *   honorario: { valor, competencia, dia_vencimento }   (só administrador)
 * }
 * Pode ser chamada mais de uma vez: empresa, matriz e integração não se repetem.
 */
create or replace function public.comercial_implantar(p_id uuid, p_plano jsonb)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  p public.comercial_propostas;
  v_uid uuid := (select auth.uid());
  v_quem text := (select nome from public.profiles where id = (select auth.uid()));
  v_feito jsonb;
  v_processos jsonb;
  v_tarefas jsonb;
  v_empresa uuid;
  v_nome text;
  v_cnpj text;
  e jsonb := p_plano -> 'empresa';
  h jsonb := p_plano -> 'honorario';
  c jsonb := p_plano -> 'contabil';
  i jsonb;
  v_id uuid;
  v_txt text;
  v_valor numeric;
  v_comp date;
  v_rotulo text;
begin
  if not (public.tem_permissao('tela.comercial') and public.tem_permissao('dados.comercial.editar')) then
    raise exception 'Você não tem permissão para implantar propostas.' using errcode = '42501';
  end if;
  select * into p from public.comercial_propostas where id = p_id and excluida_em is null for update;
  if not found then
    raise exception 'Proposta não encontrada.' using errcode = '22023';
  end if;
  if p.status <> 'aceita' then
    raise exception 'Só uma proposta aceita pode ser implantada.' using errcode = '22023';
  end if;

  v_feito := p.implantacao;
  v_processos := coalesce(v_feito -> 'processos', '[]'::jsonb);
  v_tarefas := coalesce(v_feito -> 'tarefas', '[]'::jsonb);
  v_nome := p.cliente_nome;
  v_cnpj := p.cliente_cnpj;

  -- 1) Empresa: vincula a existente ou cadastra na Planilha Legalização.
  v_empresa := coalesce(nullif(p_plano ->> 'empresa_id', '')::uuid, p.empresa_id);
  if v_empresa is null and jsonb_typeof(e) = 'object' then
    if not public.tem_permissao('dados.legalizacao.criar') then
      raise exception 'Você não tem permissão para cadastrar empresas na Planilha Legalização.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(e ->> 'razao_social', ''))) = 0 then
      raise exception 'Informe a razão social da empresa.' using errcode = '22023';
    end if;
    insert into public.legalizacao_empresas (razao_social, nome_fantasia, cnpj, chave_identificacao, codigo, cidade, data_inicio, socio,
                                             seguimento, tributacao, tipo, responsavel_id, observacoes, origem)
    values (btrim(e ->> 'razao_social'), nullif(btrim(coalesce(e ->> 'nome_fantasia', '')), ''), nullif(e ->> 'cnpj', ''), '',
            nullif(btrim(coalesce(e ->> 'codigo', '')), ''), nullif(btrim(coalesce(e ->> 'cidade', '')), ''),
            nullif(e ->> 'data_inicio', '')::date, nullif(btrim(coalesce(e ->> 'socio', '')), ''),
            nullif(btrim(coalesce(e ->> 'seguimento', '')), ''), nullif(btrim(coalesce(e ->> 'tributacao', '')), ''),
            nullif(btrim(coalesce(e ->> 'tipo', '')), ''), nullif(e ->> 'responsavel_id', '')::uuid,
            concat_ws(' ', 'Cliente da proposta ' || p.codigo || '.', nullif(btrim(coalesce(e ->> 'observacoes', '')), '')), 'manual')
    returning id, razao_social, cnpj into v_empresa, v_nome, v_cnpj;
    v_feito := v_feito || jsonb_build_object('empresa_id', v_empresa, 'empresa_nome', v_nome, 'empresa_nova', true);
  elsif v_empresa is not null then
    -- Processos e tarefas levam o nome do cadastro, não o que foi escrito na proposta.
    select razao_social, cnpj into v_nome, v_cnpj from public.legalizacao_empresas where id = v_empresa;
    v_nome := coalesce(v_nome, p.cliente_nome);
    v_cnpj := coalesce(v_cnpj, p.cliente_cnpj);
    if v_feito ->> 'empresa_id' is distinct from v_empresa::text then
      v_feito := v_feito || jsonb_build_object('empresa_id', v_empresa, 'empresa_nome', v_nome, 'empresa_nova', false);
    end if;
  end if;

  -- Matriz do Contábil: a própria função de lá confere a permissão e puxa o cadastro.
  if jsonb_typeof(c) = 'object' then
    if v_empresa is null then
      raise exception 'Cadastre ou vincule a empresa antes de incluir na Planilha Contábil.' using errcode = '22023';
    end if;
    begin
      perform public.contabil_incluir_empresa(
        jsonb_build_object('codigo', c ->> 'codigo', 'responsavel', c ->> 'responsavel', 'categoria', coalesce(nullif(c ->> 'categoria', ''), 'ativa'),
          'dados', jsonb_strip_nulls(jsonb_build_object('prioridade', 'P4', 'inicio', nullif(c ->> 'inicio', ''), 'atividade', nullif(btrim(coalesce(c ->> 'atividade', '')), '')))),
        v_empresa);
    exception when unique_violation then
      null; -- A empresa já estava na matriz.
    end;
    v_feito := v_feito || jsonb_build_object('contabil', true);
  end if;

  -- 2) Processos no Controle Legalização.
  if jsonb_typeof(p_plano -> 'processos') = 'array' then
    for i in select * from jsonb_array_elements(p_plano -> 'processos') loop
      if not public.tem_permissao('dados.processos.criar') then
        raise exception 'Você não tem permissão para abrir processos no Controle Legalização.' using errcode = '42501';
      end if;
      insert into public.legalizacao_processos (empresa_id, empresa, cnpj, tipo_servico, orgao, prazo, responsavel_id, responsavel, proxima_acao, observacoes)
      values (v_empresa, v_nome, v_cnpj, nullif(btrim(coalesce(i ->> 'tipo_servico', '')), ''), nullif(btrim(coalesce(i ->> 'orgao', '')), ''),
              nullif(i ->> 'prazo', '')::date, nullif(i ->> 'responsavel_id', '')::uuid,
              (select nome from public.profiles where id = nullif(i ->> 'responsavel_id', '')::uuid),
              nullif(btrim(coalesce(i ->> 'proxima_acao', '')), ''),
              concat_ws(' ', 'Proposta ' || p.codigo || '.', nullif(btrim(coalesce(i ->> 'observacoes', '')), '')))
      returning id into v_id;
      v_processos := v_processos || jsonb_build_object('id', v_id, 'titulo', concat_ws(' · ', i ->> 'tipo_servico', i ->> 'orgao'));
    end loop;
  end if;

  -- 3) Integração de clientes (uma por proposta).
  if jsonb_typeof(p_plano -> 'integracao') = 'object' and not (v_feito ? 'integracao_id') then
    if not public.tem_permissao('tela.integracao') then
      raise exception 'Você não tem permissão para iniciar a Integração de clientes.' using errcode = '42501';
    end if;
    insert into public.integracoes (ficha, empresa_id, criado_por_nome)
    values (p_plano -> 'integracao', v_empresa, v_quem) returning id into v_txt;
    v_feito := v_feito || jsonb_build_object('integracao_id', v_txt);
  end if;

  -- 4) Tarefas para a equipe.
  if jsonb_typeof(p_plano -> 'tarefas') = 'array' then
    for i in select * from jsonb_array_elements(p_plano -> 'tarefas') loop
      if not public.tem_permissao('tela.tarefas') then
        raise exception 'Você não tem permissão para criar tarefas.' using errcode = '42501';
      end if;
      insert into public.tarefas (titulo, descricao, prioridade, categoria, vencimento, responsaveis, empresa_id, empresa)
      values (left(btrim(i ->> 'titulo'), 160), concat_ws(E'\n', nullif(btrim(coalesce(i ->> 'descricao', '')), ''), 'Proposta ' || p.codigo || ' (Comercial).'),
              coalesce(nullif(i ->> 'prioridade', ''), 'normal'), nullif(i ->> 'categoria', ''), nullif(i ->> 'vencimento', '')::date,
              case when jsonb_typeof(i -> 'responsaveis') = 'array' then array(select x::uuid from jsonb_array_elements_text(i -> 'responsaveis') x) else '{}'::uuid[] end,
              v_empresa, v_nome)
      returning id into v_id;
      v_tarefas := v_tarefas || jsonb_build_object('id', v_id, 'titulo', left(btrim(i ->> 'titulo'), 160));
    end loop;
  end if;

  -- 5) Honorário na Planilha ADM: só o administrador, e só quando pedido.
  if jsonb_typeof(h) = 'object' then
    if not public.is_admin() then
      raise exception 'Só o administrador grava honorários na Planilha ADM.' using errcode = '42501';
    end if;
    if v_empresa is null then
      raise exception 'Cadastre ou vincule a empresa antes de gravar o honorário.' using errcode = '22023';
    end if;
    v_valor := (h ->> 'valor')::numeric;
    v_comp := date_trunc('month', coalesce(nullif(h ->> 'competencia', '')::date, public.hoje_brasil()))::date;
    v_rotulo := (array['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'])[extract(month from v_comp)::integer]
                || '/' || to_char(v_comp, 'YY');
    if v_valor is null or v_valor < 0 then
      raise exception 'Informe o valor do honorário.' using errcode = '22023';
    end if;
    insert into public.legalizacao_dados_administrativos as d
      (empresa_id, valor_honorario, competencia_honorario, competencia_label, dia_vencimento, honorarios_historico)
    values (v_empresa, v_valor, v_comp, v_rotulo, nullif(h ->> 'dia_vencimento', '')::smallint,
            jsonb_build_array(jsonb_build_object('competencia', v_comp, 'label', v_rotulo, 'valor', v_valor)))
    on conflict (empresa_id) do update
      set valor_honorario = excluded.valor_honorario,
          competencia_honorario = excluded.competencia_honorario,
          competencia_label = excluded.competencia_label,
          dia_vencimento = coalesce(excluded.dia_vencimento, d.dia_vencimento),
          honorarios_historico = d.honorarios_historico || excluded.honorarios_historico;
    -- O valor não é copiado para cá: quem tem o Comercial não vê a Planilha ADM.
    v_feito := v_feito || jsonb_build_object('honorario', true, 'honorario_competencia', v_rotulo);
  end if;

  v_feito := v_feito || jsonb_build_object('em', now(), 'por', v_uid, 'por_nome', v_quem, 'processos', v_processos, 'tarefas', v_tarefas);
  perform set_config('portal.comercial', '1', true);
  update public.comercial_propostas set implantacao = v_feito, empresa_id = coalesce(v_empresa, empresa_id) where id = p.id;
  if v_empresa is not null then
    -- Os outros documentos do mesmo lead passam a aparecer também na empresa.
    if p.lead_id is not null then
      update public.prospeccao_leads set empresa_id = v_empresa where id = p.lead_id and empresa_id is null;
      update public.comercial_propostas set empresa_id = v_empresa where lead_id = p.lead_id and empresa_id is null and excluida_em is null;
      update public.comercial_diagnosticos set empresa_id = v_empresa where lead_id = p.lead_id and empresa_id is null and excluida_em is null;
      update public.comercial_simulacoes set empresa_id = v_empresa where lead_id = p.lead_id and empresa_id is null and excluida_em is null;
      update public.comercial_planejamentos set empresa_id = v_empresa where lead_id = p.lead_id and empresa_id is null and excluida_em is null;
    end if;
  end if;
  perform set_config('portal.comercial', '', true);
  return v_feito;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Leituras
-- ---------------------------------------------------------------------
/** O que já existe no Comercial para um lead e/ou uma empresa (a RLS filtra). */
create or replace function public.comercial_vinculos(p_lead uuid default null, p_empresa uuid default null)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'propostas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'codigo', p.codigo, 'titulo', p.cliente_nome, 'status', p.status,
        'mensal', p.mensal, 'pontual', p.pontual, 'validade', p.validade, 'motivo', p.motivo, 'regime', p.regime,
        'implantada', p.implantacao <> '{}'::jsonb, 'data', p.updated_at) order by p.created_at desc)
      from public.comercial_propostas p
      where p.excluida_em is null and ((p_lead is not null and p.lead_id = p_lead) or (p_empresa is not null and p.empresa_id = p_empresa))), '[]'::jsonb),
    'diagnosticos', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'titulo', d.cliente_nome, 'status', d.status, 'percentual', d.percentual,
        'nivel', d.nivel, 'pontos', d.pontos, 'maximo', d.maximo, 'data', d.data) order by d.data desc, d.created_at desc)
      from public.comercial_diagnosticos d
      where d.excluida_em is null and ((p_lead is not null and d.lead_id = p_lead) or (p_empresa is not null and d.empresa_id = p_empresa))), '[]'::jsonb),
    'simulacoes', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'titulo', s.titulo, 'ano', s.ano, 'melhor', s.resultado -> 'melhor',
        'data', s.updated_at) order by s.updated_at desc)
      from public.comercial_simulacoes s
      where s.excluida_em is null and ((p_lead is not null and s.lead_id = p_lead) or (p_empresa is not null and s.empresa_id = p_empresa))), '[]'::jsonb),
    'planejamentos', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'titulo', l.titulo, 'ano', l.ano, 'melhor', l.resultado -> 'melhor',
        'data', l.updated_at) order by l.updated_at desc)
      from public.comercial_planejamentos l
      where l.excluida_em is null and ((p_lead is not null and l.lead_id = p_lead) or (p_empresa is not null and l.empresa_id = p_empresa))), '[]'::jsonb));
$$;

/** Números do painel, sempre sobre os registros reais (a RLS esconde as restritas). */
create or replace function public.comercial_indicadores(p_inicio date, p_fim date)
returns jsonb
language sql stable set search_path = ''
as $$
  with props as (
    select p.*,
           (p.enviada_em at time zone 'America/Sao_Paulo')::date as dia_envio,
           (p.respondida_em at time zone 'America/Sao_Paulo')::date as dia_resposta,
           (p.created_at at time zone 'America/Sao_Paulo')::date as dia_criacao,
           p.status in ('enviada', 'em_negociacao') as esperando,
           p.status in ('enviada', 'em_negociacao') and p.validade < public.hoje_brasil() as vencida
    from public.comercial_propostas p
    where p.excluida_em is null and public.tem_permissao('tela.comercial')
  ),
  -- Reajuste de quem já é cliente não é venda nova: fica fora de aceites, conversão e honorário novo.
  novas as (select * from props where motivo <> 'reajuste'),
  resp as (select * from novas where dia_resposta between p_inicio and p_fim and status in ('aceita', 'recusada')),
  diag as (select * from public.comercial_diagnosticos d where d.excluida_em is null and public.tem_permissao('tela.comercial'))
  select jsonb_build_object(
    'total', (select count(*) from props),
    'periodo', (select jsonb_build_object(
        'criadas', (select count(*) from props where dia_criacao between p_inicio and p_fim),
        'enviadas', (select count(*) from novas where dia_envio between p_inicio and p_fim),
        'aceitas', count(*) filter (where status = 'aceita'),
        'recusadas', count(*) filter (where status = 'recusada'),
        'mensal', coalesce(sum(mensal) filter (where status = 'aceita'), 0),
        'reajustes', (select count(*) from props where status = 'aceita' and motivo = 'reajuste' and dia_resposta between p_inicio and p_fim),
        -- taxas de terceiros ficam de fora: não são receita da casa
        'pontual', coalesce(sum(pontual - pontual_repasse) filter (where status = 'aceita'), 0),
        'ticket', avg(mensal) filter (where status = 'aceita' and mensal > 0),
        'dias_resposta', avg(dia_resposta - dia_envio) filter (where dia_envio is not null),
        'taxa', case when count(*) > 0 then round(count(*) filter (where status = 'aceita') * 100.0 / count(*), 1) end) from resp),
    'abertas', (select jsonb_build_object(
        'rascunhos', count(*) filter (where status = 'rascunho'),
        'esperando', count(*) filter (where esperando),
        'mensal', coalesce(sum(mensal) filter (where esperando), 0),
        'pontual', coalesce(sum(pontual - pontual_repasse) filter (where esperando), 0),
        'vencidas', count(*) filter (where vencida),
        'vencendo', count(*) filter (where esperando and validade between public.hoje_brasil() and public.hoje_brasil() + 7),
        'sem_retorno', count(*) filter (where esperando and (retorno_em is null or retorno_feito)),
        'retorno_atrasado', count(*) filter (where esperando and not retorno_feito and retorno_em < public.hoje_brasil()),
        'retorno_hoje', count(*) filter (where esperando and not retorno_feito and retorno_em = public.hoje_brasil()),
        'abaixo_praticado', count(*) filter (where esperando and mensal < mensal_referencia),
        'a_implantar', count(*) filter (where status = 'aceita' and implantacao = '{}'::jsonb)) from props),
    'desconto', (select jsonb_build_object('tabela', coalesce(sum(mensal_tabela), 0), 'mensal', coalesce(sum(mensal), 0))
                 from props where dia_envio between p_inicio and p_fim and mensal_tabela > 0),
    'por_regime', (select coalesce(jsonb_agg(jsonb_build_object('chave', regime, 'total', n, 'aceitas', a, 'mensal', m) order by n desc), '[]'::jsonb)
                   from (select regime, count(*) n, count(*) filter (where status = 'aceita') a, coalesce(sum(mensal) filter (where status = 'aceita' and motivo <> 'reajuste'), 0) m
                         from props where dia_criacao between p_inicio and p_fim group by regime) x),
    'por_motivo', (select coalesce(jsonb_agg(jsonb_build_object('chave', motivo, 'total', n, 'aceitas', a) order by n desc), '[]'::jsonb)
                   from (select motivo, count(*) n, count(*) filter (where status = 'aceita') a from props where dia_criacao between p_inicio and p_fim group by motivo) x),
    'por_segmento', (select coalesce(jsonb_agg(jsonb_build_object('chave', segmento, 'total', n, 'aceitas', a, 'mensal', m) order by n desc), '[]'::jsonb)
                     from (select coalesce(segmento, 'Não informado') segmento, count(*) n, count(*) filter (where status = 'aceita') a,
                                  coalesce(sum(mensal) filter (where status = 'aceita' and motivo <> 'reajuste'), 0) m
                           from props where dia_criacao between p_inicio and p_fim group by 1 order by n desc limit 8) x),
    'por_responsavel', (select coalesce(jsonb_agg(jsonb_build_object('id', x.responsavel_id, 'nome', coalesce(f.nome, 'Sem responsável'), 'abertas', x.abertas,
                               'enviadas', x.enviadas, 'aceitas', x.aceitas, 'recusadas', x.recusadas, 'mensal', x.mensal) order by x.mensal desc, x.enviadas desc), '[]'::jsonb)
                        from (select responsavel_id, count(*) filter (where esperando) abertas,
                                     count(*) filter (where motivo <> 'reajuste' and dia_envio between p_inicio and p_fim) enviadas,
                                     count(*) filter (where status = 'aceita' and motivo <> 'reajuste' and dia_resposta between p_inicio and p_fim) aceitas,
                                     count(*) filter (where status = 'recusada' and motivo <> 'reajuste' and dia_resposta between p_inicio and p_fim) recusadas,
                                     coalesce(sum(mensal) filter (where status = 'aceita' and motivo <> 'reajuste' and dia_resposta between p_inicio and p_fim), 0) mensal
                              from props group by responsavel_id) x left join public.profiles f on f.id = x.responsavel_id),
    'motivos_recusa', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', motivo, 'total', n) order by n desc), '[]'::jsonb)
                       from (select coalesce(motivo_recusa, 'Não informado') motivo, count(*) n from resp where status = 'recusada' group by 1) x),
    'por_mes', (select coalesce(jsonb_agg(jsonb_build_object('mes', to_char(m, 'YYYY-MM'),
                  'enviadas', (select count(*) from novas where date_trunc('month', dia_envio::timestamp) = m),
                  'aceitas', (select count(*) from novas where status = 'aceita' and date_trunc('month', dia_resposta::timestamp) = m),
                  'recusadas', (select count(*) from novas where status = 'recusada' and date_trunc('month', dia_resposta::timestamp) = m),
                  'mensal', (select coalesce(sum(mensal), 0) from novas where status = 'aceita' and date_trunc('month', dia_resposta::timestamp) = m),
                  'pontual', (select coalesce(sum(pontual - pontual_repasse), 0) from props where status = 'aceita' and date_trunc('month', dia_resposta::timestamp) = m),
                  'meta', (select honorarios from public.comercial_metas t where t.mes = to_char(m, 'YYYY-MM')),
                  'meta_clientes', (select clientes from public.comercial_metas t where t.mes = to_char(m, 'YYYY-MM'))) order by m), '[]'::jsonb)
                from generate_series(date_trunc('month', public.hoje_brasil()::timestamp) - interval '5 months', date_trunc('month', public.hoje_brasil()::timestamp), interval '1 month') m),
    'agenda', (select coalesce(jsonb_agg(x order by x ->> 'data', x ->> 'hora'), '[]'::jsonb) from (
        select jsonb_build_object('id', id, 'codigo', codigo, 'cliente', cliente_nome, 'data', retorno_em, 'hora', retorno_hora, 'mensal', mensal,
                                  'pontual', pontual, 'contato', contato, 'responsavel_id', responsavel_id) x
        from props where esperando and not retorno_feito and retorno_em is not null order by retorno_em, retorno_hora nulls last limit 12) s),
    'vencendo', (select coalesce(jsonb_agg(x order by x ->> 'validade'), '[]'::jsonb) from (
        select jsonb_build_object('id', id, 'codigo', codigo, 'cliente', cliente_nome, 'validade', validade, 'mensal', mensal, 'pontual', pontual) x
        from props where esperando and validade <= public.hoje_brasil() + 7 order by validade limit 8) s),
    'implantar', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select jsonb_build_object('id', id, 'codigo', codigo, 'cliente', cliente_nome, 'mensal', mensal, 'pontual', pontual, 'aceita_em', dia_resposta) x
        from props where status = 'aceita' and implantacao = '{}'::jsonb order by respondida_em limit 8) s),
    'diagnosticos', (select jsonb_build_object('total', count(*), 'periodo', count(*) filter (where data between p_inicio and p_fim),
        'em_andamento', count(*) filter (where status = 'em_andamento'),
        'media', round(avg(percentual) filter (where status = 'concluido'), 1)) from diag),
    'simulacoes', (select count(*) from public.comercial_simulacoes s where s.excluida_em is null),
    'planejamentos', (select count(*) from public.comercial_planejamentos l where l.excluida_em is null),
    -- Sem acesso à Prospecção, a RLS devolve zero linhas e a lista vem vazia.
    'leads_sem_proposta', (select jsonb_build_object('total', count(*), 'lista', coalesce(jsonb_agg(jsonb_build_object('id', id, 'empresa', empresa,
        'contato', contato, 'etapa', etapa, 'segmento', segmento) order by data_entrada desc) filter (where n <= 6), '[]'::jsonb))
      from (select l.id, l.empresa, l.contato, l.segmento, l.data_entrada, e.nome etapa, row_number() over (order by l.data_entrada desc) n
            from public.prospeccao_leads l join public.prospeccao_etapas e on e.id = l.etapa_id
            where e.tipo = 'aberta' and not exists (select 1 from props p where p.lead_id = l.id)) q)
  );
$$;

/**
 * Faturamento mensal lançado no Contábil para uma empresa da Legalização.
 * Só responde a quem também enxerga essa coluna no Contábil.
 */
create or replace function public.comercial_faturamento(p_empresa uuid, p_ano integer)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb;
  v_aba public.contabil_abas;
  v_id uuid;
  v_meses jsonb;
  v_rbt numeric;
  v_qtd integer;
  v_ultimo text;
begin
  if not (public.tem_permissao('tela.comercial') and public.tem_permissao('tela.contabil')) then
    return jsonb_build_object('permitido', false);
  end if;
  v_acesso := public.contabil_acesso_efetivo();
  select * into v_aba from public.contabil_abas where id = 'faturamento';
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso)
     or not exists (select 1 from public.contabil_colunas_visiveis('faturamento', v_acesso) c where c.chave = 'faturamento') then
    return jsonb_build_object('permitido', false);
  end if;
  v_id := public.contabil_id_da_legalizacao(p_empresa);
  if v_id is null then
    return jsonb_build_object('permitido', true, 'encontrada', false);
  end if;
  select jsonb_agg(x.valor order by x.m) into v_meses
  from (select m, (select case when jsonb_typeof(public.contabil_v(v.dados -> 'faturamento')) = 'number' then public.contabil_v(v.dados -> 'faturamento') end
                   from public.contabil_valores v
                   where v.aba_id = 'faturamento' and v.contabil_empresa_id = v_id and v.periodo = p_ano::text || '-' || lpad(m::text, 2, '0')) as valor
        from generate_series(1, 12) m) x;
  -- Doze meses até o último mês lançado.
  select max(v.periodo) into v_ultimo from public.contabil_valores v
   where v.aba_id = 'faturamento' and v.contabil_empresa_id = v_id and jsonb_typeof(public.contabil_v(v.dados -> 'faturamento')) = 'number';
  if v_ultimo is not null then
    select sum(public.contabil_v(v.dados -> 'faturamento')::numeric), count(*) into v_rbt, v_qtd
    from public.contabil_valores v
    where v.aba_id = 'faturamento' and v.contabil_empresa_id = v_id
      and jsonb_typeof(public.contabil_v(v.dados -> 'faturamento')) = 'number'
      and v.periodo <= v_ultimo and v.periodo > to_char((v_ultimo || '-01')::date - interval '12 months', 'YYYY-MM');
  end if;
  return jsonb_build_object('permitido', true, 'encontrada', true, 'ano', p_ano, 'meses', v_meses,
    'acumulado12', v_rbt, 'meses_com_valor', coalesce(v_qtd, 0), 'ultimo', v_ultimo);
end;
$$;

/**
 * Carteira de clientes × tabela de honorários. Lê a Planilha ADM, então é
 * exclusiva do administrador geral (a tela também só abre para ele).
 */
create or replace function public.comercial_carteira()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Acesso restrito ao administrador.' using errcode = '42501';
  end if;
  return (
    with fat as (
      select ce.empresa_id, sum(public.contabil_v(v.dados -> 'faturamento')::numeric) as total, count(*) as meses, max(v.periodo) as ultimo
      from public.contabil_valores v
      join public.contabil_empresas ce on ce.id = v.contabil_empresa_id and ce.empresa_id is not null
      where v.aba_id = 'faturamento' and jsonb_typeof(public.contabil_v(v.dados -> 'faturamento')) = 'number'
        and v.periodo > to_char(public.hoje_brasil() - interval '12 months', 'YYYY-MM')
      group by ce.empresa_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'codigo', e.codigo, 'razao_social', e.razao_social, 'cnpj', e.cnpj, 'cidade', e.cidade, 'socio', e.socio, 'tipo', e.tipo,
      'tributacao', e.tributacao, 'desde', e.data_inicio,
      'honorario', d.valor_honorario, 'competencia', d.competencia_honorario, 'competencia_label', d.competencia_label,
      'faturamento', f.total, 'faturamento_meses', coalesce(f.meses, 0), 'faturamento_ultimo', f.ultimo,
      'proposta_id', x.id, 'proposta_codigo', x.codigo, 'proposta_status', x.status) order by e.razao_social), '[]'::jsonb)
    from public.legalizacao_empresas e
    left join public.legalizacao_dados_administrativos d on d.empresa_id = e.id
    left join fat f on f.empresa_id = e.id
    left join lateral (select p.id, p.codigo, p.status from public.comercial_propostas p
                       where p.empresa_id = e.id and p.excluida_em is null and p.status in ('rascunho', 'enviada', 'em_negociacao')
                       order by p.updated_at desc limit 1) x on true
    where e.situacao = 'ativa');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'comercial_proposta_enviar(uuid, text, date, time, boolean)', 'comercial_proposta_contato(uuid, text, text, date, time, boolean)',
    'comercial_proposta_retorno(uuid, date, time)', 'comercial_proposta_nota(uuid, text)', 'comercial_proposta_aceitar(uuid, text, boolean)',
    'comercial_proposta_recusar(uuid, text, text, boolean)', 'comercial_proposta_situacao(uuid, text, text)', 'comercial_implantar(uuid, jsonb)',
    'comercial_vinculos(uuid, uuid)', 'comercial_indicadores(date, date)', 'comercial_faturamento(uuid, integer)', 'comercial_carteira()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 5. Agenda: o retorno da proposta pode ser concluído pelo Calendário
--    (o restante das duas funções é idêntico ao que já existia)
-- ---------------------------------------------------------------------
create or replace function public.agenda_rotulo_modulo(p_modulo text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_modulo
    when 'calendario'  then 'Compromisso'
    when 'tarefas'     then 'Tarefa'
    when 'processos'   then 'Processo de legalização'
    when 'atribuicoes' then 'Atribuição'
    when 'integracao'  then 'Integração de cliente'
    when 'documentos'  then 'Validade de documento'
    when 'prospeccao'  then 'Prospecção'
    when 'contabil'    then 'Obrigação contábil'
    when 'comercial'   then 'Comercial'
    else initcap(p_modulo)
  end;
$$;

create or replace function public.agenda_concluir(p_evento text, p_concluir boolean default true)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  e public.calendario_eventos;
begin
  select * into e from public.calendario_eventos where id = p_evento;
  if not found then
    raise exception 'Evento não encontrado.' using errcode = '22023';
  end if;
  if not (public.is_active() and (e.responsavel_id = v_uid or v_uid = any (e.participantes) or e.created_by = v_uid
          or (not e.privado and e.permissao is not null and public.tem_permissao(e.permissao)))) then
    raise exception 'Você não tem acesso a este item.' using errcode = '42501';
  end if;

  if e.origem_tabela = 'tarefas' then
    update public.tarefas
       set status = case when p_concluir then 'concluido' else 'a_fazer' end
     where id = e.origem_id::uuid
       and (status = 'concluido') is distinct from p_concluir;
  elsif e.origem_tabela = 'prospeccao_atividades' then
    update public.prospeccao_atividades
       set concluida = p_concluir, concluida_em = case when p_concluir then now() end
     where id = e.origem_id::uuid;
  elsif e.origem_tabela = 'atribuicoes' and p_concluir then
    perform public.concluir_atribuicao(e.origem_id::uuid, null);
  elsif e.origem_tabela = 'comercial_propostas' and e.origem_chave = 'retorno' then
    perform public.comercial_concluir_retorno(e.origem_id::uuid, p_concluir);
  else
    raise exception 'Abra o item em "%" para alterar a situação.', public.agenda_rotulo_modulo(e.modulo)
      using errcode = '22023';
  end if;
  return jsonb_build_object('ok', true, 'modulo', e.modulo);
end;
$$;
revoke all on function public.agenda_concluir(text, boolean) from public, anon;
grant execute on function public.agenda_concluir(text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Busca global (Ctrl+K): leads, propostas, diagnósticos e CNAEs
--    (os grupos anteriores são os mesmos da 0042)
-- ---------------------------------------------------------------------
create or replace function public.busca_global(p_termo text)
returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  v_termo text := btrim(coalesce(p_termo, ''));
  v_digitos text := regexp_replace(coalesce(p_termo, ''), '\D', '', 'g');
  v_resultado jsonb := '{}'::jsonb;
begin
  if length(v_termo) < 2 then
    return v_resultado;
  end if;

  v_resultado := v_resultado || jsonb_build_object('empresas', coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.razao_social,
             'detalhe', concat_ws(' · ', e.cnpj, e.cidade, e.status)))
    from (select * from public.legalizacao_empresas e
          where e.razao_social ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(e.cnpj, '') like v_digitos || '%')
             or coalesce(e.codigo, '') = v_termo
          order by case when e.razao_social ilike v_termo || '%' then 0 else 1 end, e.razao_social
          limit 6) e), '[]'::jsonb));

  -- Contábil: a função própria aplica as regras de acesso da planilha.
  v_resultado := v_resultado || jsonb_build_object('contabil', public.contabil_busca(v_termo));

  v_resultado := v_resultado || jsonb_build_object('processos', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.empresa,
             'detalhe', concat_ws(' · ', p.tipo_servico, p.status, p.protocolo)))
    from (select * from public.legalizacao_processos p
          where p.empresa ilike '%' || v_termo || '%'
             or coalesce(p.protocolo, '') ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(p.cnpj, '') like v_digitos || '%')
          order by p.updated_at desc limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('posts', coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'titulo', left(f.texto, 120),
             'detalhe', (select a.nome from public.profiles a where a.id = f.autor_id)))
    from (select * from public.forum_posts f
          where f.busca @@ websearch_to_tsquery('portuguese', v_termo) or f.texto ilike '%' || v_termo || '%'
          order by f.created_at desc limit 5) f), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('pessoas', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.nome,
             'detalhe', concat_ws(' · ', '@' || p.apelido, p.cargo)))
    from (select * from public.profiles p
          where p.ativo and (p.nome ilike '%' || v_termo || '%' or coalesce(p.apelido, '') ilike '%' || v_termo || '%')
          order by p.nome limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('cidades', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.codigo_ibge, 'titulo', m.nome || ' / ' || m.uf,
             'detalhe', case when m.capital then 'Capital' else 'Município' end, 'uf', m.uf))
    from (select * from public.brasil_municipios m
          where m.nome_busca like public.normalizar_nome_local(v_termo) || '%'
          order by m.capital desc, length(m.nome), m.nome limit 5) m), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('agenda', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo,
             'detalhe', concat_ws(' · ', nullif(c.tipo, ''), to_char(c.data, 'DD/MM/YYYY'), c.departamento),
             'data', c.data))
    from (select * from public.calendario_eventos c
          where c.titulo ilike '%' || v_termo || '%' or coalesce(c.empresa, '') ilike '%' || v_termo || '%'
          order by c.data desc limit 5) c), '[]'::jsonb));

  -- Legislação e ajuda: a RLS (função sem security definer) mostra só a quem tem a tela.
  v_resultado := v_resultado || jsonb_build_object('legislacao', coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'titulo', l.titulo,
             'detalhe', concat_ws(' · ', nullif(l.numero, ''), l.orgao, case l.situacao when 'revogada' then 'revogada' when 'alterada' then 'alterada' end)))
    from (select * from public.legislacao_normas l
          where l.excluida_em is null
            and l.texto_busca like '%' || public.texto_normalizado(v_termo) || '%'
          order by case when public.texto_normalizado(l.titulo) like '%' || public.texto_normalizado(v_termo) || '%' then 0 else 1 end,
                   l.fixada desc, l.updated_at desc
          limit 5) l), '[]'::jsonb));

  -- Comercial: Prospecção, propostas, diagnósticos e pacotes de CNAE (tudo pela RLS).
  v_resultado := v_resultado || jsonb_build_object('leads', coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'titulo', l.empresa,
             'detalhe', concat_ws(' · ', (select e.nome from public.prospeccao_etapas e where e.id = l.etapa_id), l.contato, l.cidade)))
    from (select * from public.prospeccao_leads l
          where l.empresa ilike '%' || v_termo || '%' or coalesce(l.contato, '') ilike '%' || v_termo || '%'
             or (length(v_digitos) >= 3 and coalesce(l.cnpj, '') like v_digitos || '%')
          order by l.updated_at desc limit 5) l), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('propostas', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.codigo || ' — ' || p.cliente_nome,
             'detalhe', concat_ws(' · ', case when p.status = 'em_negociacao' then 'Em negociação' else initcap(p.status) end, public.comercial_valores_texto(p.mensal, p.pontual))))
    from (select * from public.comercial_propostas p
          where p.excluida_em is null and p.texto_busca like '%' || public.texto_normalizado(v_termo) || '%'
          order by case when public.texto_normalizado(p.cliente_nome) like '%' || public.texto_normalizado(v_termo) || '%' then 0 else 1 end, p.updated_at desc
          limit 5) p), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('diagnosticos', coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'titulo', d.cliente_nome,
             'detalhe', concat_ws(' · ', to_char(d.data, 'DD/MM/YYYY'), d.nivel, round(d.percentual) || '%')))
    from (select * from public.comercial_diagnosticos d
          where d.excluida_em is null and d.texto_busca like '%' || public.texto_normalizado(v_termo) || '%'
          order by d.data desc limit 5) d), '[]'::jsonb));

  v_resultado := v_resultado || jsonb_build_object('cnaes', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo, 'detalhe', jsonb_array_length(c.itens) || ' CNAEs'))
    from (select * from public.comercial_cnae_pacotes c
          where c.ativo and (c.texto_busca like '%' || public.texto_normalizado(v_termo) || '%'
                 or (length(v_digitos) >= 4 and c.texto_busca like '%' || v_digitos || '%'))
          order by case when public.texto_normalizado(c.titulo) like '%' || public.texto_normalizado(v_termo) || '%' then 0 else 1 end, c.ordem
          limit 5) c), '[]'::jsonb));

  return v_resultado;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Anexos da proposta (proposta assinada, contrato, documentos)
--    (as outras pastas seguem idênticas à 0041)
-- ---------------------------------------------------------------------
create or replace function public.arquivo_acesso(p_nome text, p_gravar boolean)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_partes text[] := string_to_array(p_nome, '/');
  v_id uuid;
begin
  if not public.is_active() or coalesce(array_length(v_partes, 1), 0) < 3 then
    return false;
  end if;
  begin
    v_id := v_partes[2]::uuid;
  exception when others then
    return false;
  end;
  return case v_partes[1]
    when 'chat' then public.chat_participa(v_id) and (not p_gravar or public.tem_permissao('tela.chat'))
    when 'tarefas' then public.tarefa_pode_ver(v_id)
    when 'conhecimento' then case when p_gravar then public.tem_permissao('dados.conhecimento.editar')
                                  else public.tem_permissao('tela.conhecimento') end
    when 'empresas' then case when p_gravar then public.can_write_legalizacao() else public.can_read_legalizacao() end
    when 'legislacao' then case when p_gravar then public.tem_permissao('dados.legislacao.editar')
                                else public.tem_permissao('tela.legislacao') end
    when 'comercial' then public.tem_permissao('tela.comercial')
                          and (not p_gravar or public.tem_permissao('dados.comercial.editar'))
                          and exists (select 1 from public.comercial_propostas p
                                      where p.id = v_id and (not p.restrita or public.is_admin())
                                        and (p.excluida_em is null or public.tem_permissao('dados.comercial.excluir')))
    else false
  end;
end;
$$;
revoke all on function public.arquivo_acesso(text, boolean) from public, anon;
grant execute on function public.arquivo_acesso(text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Tabela legal de 2027 usada pelo simulador e pelo planejamento
--    (chave nova: as calculadoras das Ferramentas não mudam)
-- ---------------------------------------------------------------------
insert into public.ferramentas_tabelas (chave, vigencia_inicio, titulo, dados, fonte, fonte_url, observacao, conferido_em)
select 'reforma_tributaria', date '2027-01-01', 'CBS, IBS e Simples Nacional em 2027–2028',
$json${
  "cbs": 10.4,
  "cbs_referencia": 10.5,
  "ibs": 0.1,
  "ibs_estadual": 0.05,
  "ibs_municipal": 0.05,
  "reducoes": { "padrao": 0, "profissoes_regulamentadas": 30, "saude": 60 },
  "simples_anexos": {
    "I": { "nome": "Comércio", "tributos": ["IRPJ", "CSLL", "CBS", "CPP", "ICMS", "IBS"], "faixas": [
      { "ate": 180000, "aliquota": 4, "deducao": 0, "reparticao": [5.5, 3.5, 15.33, 41.5, 34, 0.17] },
      { "ate": 360000, "aliquota": 7.3, "deducao": 5940, "reparticao": [5.5, 3.5, 15.33, 41.5, 34, 0.17] },
      { "ate": 720000, "aliquota": 9.5, "deducao": 13860, "reparticao": [5.5, 3.5, 15.33, 42, 33.5, 0.17] },
      { "ate": 1800000, "aliquota": 10.7, "deducao": 22500, "reparticao": [5.5, 3.5, 15.33, 42, 33.5, 0.17] },
      { "ate": 3600000, "aliquota": 14.3, "deducao": 87300, "reparticao": [5.5, 3.5, 15.33, 42, 33.5, 0.17] },
      { "ate": 4800000, "aliquota": 18.9, "deducao": 378000, "reparticao": [13.58, 10.06, 34.02, 42.34, 0, 0] } ] },
    "II": { "nome": "Indústria", "tributos": ["IRPJ", "CSLL", "CBS", "CPP", "IPI", "ICMS", "IBS"], "faixas": [
      { "ate": 180000, "aliquota": 4.5, "deducao": 0, "reparticao": [5.5, 3.5, 13.85, 37.5, 7.5, 32, 0.15] },
      { "ate": 360000, "aliquota": 7.8, "deducao": 5940, "reparticao": [5.5, 3.5, 13.85, 37.5, 7.5, 32, 0.15] },
      { "ate": 720000, "aliquota": 10, "deducao": 13860, "reparticao": [5.5, 3.5, 13.85, 37.5, 7.5, 32, 0.15] },
      { "ate": 1800000, "aliquota": 11.2, "deducao": 22500, "reparticao": [5.5, 3.5, 13.85, 37.5, 7.5, 32, 0.15] },
      { "ate": 3600000, "aliquota": 14.7, "deducao": 85500, "reparticao": [5.5, 3.5, 13.85, 37.5, 7.5, 32, 0.15] },
      { "ate": 4800000, "aliquota": 29.9, "deducao": 720000, "reparticao": [8.53, 7.53, 25.22, 23.59, 35.13, 0, 0] } ] },
    "III": { "nome": "Serviços e locação de bens móveis", "tributos": ["IRPJ", "CSLL", "CBS", "CPP", "ISS", "IBS"], "faixas": [
      { "ate": 180000, "aliquota": 6, "deducao": 0, "reparticao": [4, 3.5, 15.43, 43.4, 33.5, 0.17] },
      { "ate": 360000, "aliquota": 11.2, "deducao": 9360, "reparticao": [4, 3.5, 16.91, 43.4, 32, 0.19] },
      { "ate": 720000, "aliquota": 13.5, "deducao": 17640, "reparticao": [4, 3.5, 16.41, 43.4, 32.5, 0.19] },
      { "ate": 1800000, "aliquota": 16, "deducao": 35640, "reparticao": [4, 3.5, 16.41, 43.4, 32.5, 0.19] },
      { "ate": 3600000, "aliquota": 21, "deducao": 125640, "reparticao": [4, 3.5, 15.43, 43.4, 33.5, 0.17] },
      { "ate": 4800000, "aliquota": 32.9, "deducao": 648000, "reparticao": [35.09, 15.04, 19.29, 30.58, 0, 0] } ] },
    "IV": { "nome": "Serviços do § 5º-C (CPP fora do DAS)", "tributos": ["IRPJ", "CSLL", "CBS", "ISS", "IBS"], "faixas": [
      { "ate": 180000, "aliquota": 4.5, "deducao": 0, "reparticao": [18.8, 15.2, 21.26, 44.5, 0.24] },
      { "ate": 360000, "aliquota": 9, "deducao": 8100, "reparticao": [19.8, 15.2, 24.73, 40, 0.27] },
      { "ate": 720000, "aliquota": 10.2, "deducao": 12420, "reparticao": [20.8, 15.2, 23.74, 40, 0.26] },
      { "ate": 1800000, "aliquota": 14, "deducao": 39780, "reparticao": [17.8, 19.2, 22.75, 40, 0.25] },
      { "ate": 3600000, "aliquota": 22, "deducao": 183780, "reparticao": [18.8, 19.2, 21.76, 40, 0.24] },
      { "ate": 4800000, "aliquota": 32.9, "deducao": 828000, "reparticao": [53.71, 21.59, 24.7, 0, 0] } ] },
    "V": { "nome": "Serviços do § 5º-I (Fator R abaixo de 28%)", "tributos": ["IRPJ", "CSLL", "CBS", "CPP", "ISS", "IBS"], "faixas": [
      { "ate": 180000, "aliquota": 15.5, "deducao": 0, "reparticao": [25, 15, 16.96, 28.85, 14, 0.19] },
      { "ate": 360000, "aliquota": 18, "deducao": 4500, "reparticao": [23, 15, 16.96, 27.85, 17, 0.19] },
      { "ate": 720000, "aliquota": 19.5, "deducao": 9900, "reparticao": [24, 15, 17.95, 23.85, 19, 0.2] },
      { "ate": 1800000, "aliquota": 20.5, "deducao": 17100, "reparticao": [21, 15, 18.94, 23.85, 21, 0.21] },
      { "ate": 3600000, "aliquota": 23, "deducao": 62100, "reparticao": [23, 12.5, 16.96, 23.85, 23.5, 0.19] },
      { "ate": 4800000, "aliquota": 30.4, "deducao": 540000, "reparticao": [35.1, 15.54, 19.78, 29.58, 0, 0] } ] }
  }
}$json$::jsonb,
'Resolução do Senado Federal nº 61/2026, art. 1º (CBS de referência de 10,5%); LC 214/2025, arts. 127, 128 a 130, 344, 346, 347 e 519 (Anexos XVIII a XXII).',
'https://www2.camara.leg.br/legin/fed/ressen/2026/resolucao-61-10-dezembro-2026-800467-publicacaooriginal-182479-pl.html',
'Em 2027 e 2028 a CBS é a de referência menos 0,1 ponto (10,4%) e o IBS é de 0,1% (0,05% estadual + 0,05% municipal). PIS e Cofins deixam de existir em 1º/1/2027; ISS e ICMS continuam. Reduções de 30% e 60% dependem dos requisitos da lei: confirme o enquadramento.',
date '2026-12-23'
where not exists (select 1 from public.ferramentas_tabelas where chave = 'reforma_tributaria' and vigencia_inicio = date '2027-01-01');
