-- =====================================================================
-- PortalMPC — 0038 — Monitoramento de atividade no portal
-- =====================================================================
-- O que cada pessoa faz DENTRO do portal: sessões (login, logout, abas),
-- minutos ativos / ociosos / em segundo plano, telas abertas, cliques em
-- botões e links, erros de tela e tentativas de login que falharam.
-- As alterações de dados continuam em audit_logs (0004) e entram no mesmo
-- painel.
--
-- Quem vê: SÓ o administrador geral (profiles.role = 'admin', is_admin()).
-- Não existe permissão no catálogo para isso — não dá para conceder a
-- outra pessoa pela tela de Usuários.
-- Quem grava: cada pessoa, só sobre ela mesma, pelas RPCs atividade_*
-- (SECURITY DEFINER com auth.uid()). As tabelas não aceitam escrita direta.
-- Não se grava o que a pessoa digita: só a tela, o rótulo do botão/link
-- clicado e o estado (ativo/ocioso/segundo plano) minuto a minuto.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.atividade_sessoes (
  id               uuid primary key default gen_random_uuid(),
  usuario_id       uuid not null references public.profiles (id) on delete cascade,
  inicio           timestamptz not null default now(),
  ultimo_pulso     timestamptz not null default now(),
  fim              timestamptz,
  motivo_fim       text check (motivo_fim in ('logout', 'inatividade')),
  login            boolean not null default false,   -- a sessão começou num login (e não numa aba nova)
  ip               text,
  user_agent       text,
  navegador        text,
  sistema          text,
  dispositivo      text,                              -- computador | celular | tablet
  tela             text,                              -- resolução, ex.: 1920x1080
  segundos_ativos  integer not null default 0,
  segundos_ociosos integer not null default 0,
  segundos_fundo   integer not null default 0,
  paginas          integer not null default 0,
  rota_atual       text,
  estado_atual     smallint not null default 3        -- 1 segundo plano · 2 ocioso · 3 ativo
);
comment on table public.atividade_sessoes is
  'Uma linha por aba do portal aberta. Sem pulso há 3 min = encerrada (fechou a aba ou o computador dormiu).';
create index if not exists atividade_sessoes_usuario_idx on public.atividade_sessoes (usuario_id, inicio desc);
create index if not exists atividade_sessoes_abertas_idx on public.atividade_sessoes (ultimo_pulso desc) where fim is null;

create table if not exists public.atividade_minutos (
  usuario_id uuid not null references public.profiles (id) on delete cascade,
  minuto     timestamptz not null,
  estado     smallint not null check (estado between 1 and 3),  -- o maior estado do minuto entre as abas
  rota       text,
  sessao_id  uuid,
  primary key (usuario_id, minuto)
);
comment on table public.atividade_minutos is
  'Linha do tempo minuto a minuto por pessoa (várias abas não contam em dobro): 3 ativo, 2 ocioso, 1 segundo plano.';
create index if not exists atividade_minutos_minuto_idx on public.atividade_minutos (minuto);

create table if not exists public.atividade_eventos (
  id         bigint generated always as identity primary key,
  usuario_id uuid references public.profiles (id) on delete cascade,
  sessao_id  uuid references public.atividade_sessoes (id) on delete set null,
  tipo       text not null check (tipo in ('login', 'logout', 'abriu', 'pagina', 'clique', 'erro', 'login_falhou')),
  rota       text,
  rotulo     text,
  ip         text,
  detalhe    jsonb,
  criado_em  timestamptz not null default now()
);
comment on table public.atividade_eventos is
  'Eventos de uso do portal: login/logout, aba aberta, tela visitada, clique em botão/link, erro de tela, login que falhou.';
create index if not exists atividade_eventos_usuario_idx on public.atividade_eventos (usuario_id, criado_em desc);
create index if not exists atividade_eventos_criado_idx on public.atividade_eventos (criado_em desc);
create index if not exists atividade_eventos_tipo_idx on public.atividade_eventos (tipo, criado_em desc);

create table if not exists public.monitoramento_config (
  id         boolean primary key default true check (id),
  expediente jsonb not null default '{"inicio": "08:00", "fim": "18:00", "dias": [1, 2, 3, 4, 5]}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.monitoramento_config (id) values (true) on conflict (id) do nothing;

alter table public.atividade_sessoes enable row level security;
alter table public.atividade_minutos enable row level security;
alter table public.atividade_eventos enable row level security;
alter table public.monitoramento_config enable row level security;

do $$
declare t text;
begin
  foreach t in array array['atividade_sessoes', 'atividade_minutos', 'atividade_eventos', 'monitoramento_config'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_admin_le') then
      execute format('create policy %I on public.%I for select to authenticated using (public.is_admin())', t || '_admin_le', t);
    end if;
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2. Ajudantes
-- ---------------------------------------------------------------------
-- IP de quem chamou a RPC, a partir dos cabeçalhos que o PostgREST repassa.
create or replace function public.atividade_ip()
returns text
language plpgsql stable set search_path = ''
as $$
declare h json;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  if h is null then return null; end if;
  return nullif(left(btrim(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), h ->> 'x-real-ip', '')), 64), '');
exception when others then
  return null;
end;
$$;
revoke all on function public.atividade_ip() from public, anon, authenticated;

-- Fecha as abas que pararam de pulsar (fechou o navegador, desligou o computador).
create or replace function public.atividade_fechar_abandonadas(p_usuario uuid default null)
returns void
language sql security definer set search_path = ''
as $$
  update public.atividade_sessoes
     set fim = ultimo_pulso, motivo_fim = 'inatividade'
   where fim is null
     and ultimo_pulso < now() - interval '3 minutes'
     and (p_usuario is null or usuario_id = p_usuario);
$$;
revoke all on function public.atividade_fechar_abandonadas(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Coleta (cada pessoa sobre si mesma)
-- ---------------------------------------------------------------------
create or replace function public.atividade_iniciar(p_info jsonb default '{}'::jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_id    uuid;
  v_ip    text := public.atividade_ip();
  v_login boolean := coalesce((p_info ->> 'login')::boolean, false);
  v_rota  text := left(p_info ->> 'rota', 300);
begin
  if v_uid is null then raise exception 'Sem sessão.' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and ativo) then return null; end if;
  if jsonb_typeof(p_info) <> 'object' then p_info := '{}'::jsonb; end if;

  perform public.atividade_fechar_abandonadas(v_uid);

  insert into public.atividade_sessoes (usuario_id, login, ip, user_agent, navegador, sistema, dispositivo, tela, rota_atual)
  values (v_uid, v_login, v_ip, left(p_info ->> 'user_agent', 400), left(p_info ->> 'navegador', 40),
          left(p_info ->> 'sistema', 40), left(p_info ->> 'dispositivo', 20), left(p_info ->> 'tela', 20), v_rota)
  returning id into v_id;

  insert into public.atividade_eventos (usuario_id, sessao_id, tipo, rota, ip, detalhe)
  values (v_uid, v_id, case when v_login then 'login' else 'abriu' end, v_rota, v_ip,
          jsonb_strip_nulls(jsonb_build_object('navegador', left(p_info ->> 'navegador', 40), 'sistema', left(p_info ->> 'sistema', 40),
                                               'dispositivo', left(p_info ->> 'dispositivo', 20), 'tela', left(p_info ->> 'tela', 20))));

  -- Retenção: cliques ficam ~13 meses.
  if random() < 0.02 then
    delete from public.atividade_eventos where tipo = 'clique' and criado_em < now() - interval '400 days';
  end if;
  return v_id;
end;
$$;

create or replace function public.atividade_pulso(
  p_sessao   uuid,
  p_estado   smallint,
  p_segundos integer,
  p_rota     text,
  p_eventos  jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  s        public.atividade_sessoes;
  v_seg    integer := greatest(0, least(coalesce(p_segundos, 0), 120));
  v_estado smallint := case when p_estado in (1, 2, 3) then p_estado else 1 end;
  e        jsonb;
  v_em     timestamptz;
  v_pags   integer := 0;
  v_rota   text := left(p_rota, 300);
begin
  if v_uid is null then raise exception 'Sem sessão.' using errcode = '42501'; end if;
  select * into s from public.atividade_sessoes where id = p_sessao and usuario_id = v_uid for update;
  if not found or s.fim is not null then return jsonb_build_object('nova', true); end if;
  -- Computador dormiu / aba congelada por muito tempo: encerra e pede sessão nova.
  if s.ultimo_pulso < now() - interval '30 minutes' then
    update public.atividade_sessoes set fim = s.ultimo_pulso, motivo_fim = 'inatividade' where id = s.id;
    return jsonb_build_object('nova', true);
  end if;

  update public.atividade_sessoes
     set ultimo_pulso     = now(),
         segundos_ativos  = segundos_ativos  + case when v_estado = 3 then v_seg else 0 end,
         segundos_ociosos = segundos_ociosos + case when v_estado = 2 then v_seg else 0 end,
         segundos_fundo   = segundos_fundo   + case when v_estado = 1 then v_seg else 0 end,
         rota_atual       = coalesce(v_rota, rota_atual),
         estado_atual     = v_estado
   where id = s.id;

  insert into public.atividade_minutos as m (usuario_id, minuto, estado, rota, sessao_id)
  values (v_uid, date_trunc('minute', now()), v_estado, left(split_part(coalesce(v_rota, s.rota_atual, ''), '?', 1), 200), s.id)
  on conflict (usuario_id, minuto) do update
     set estado    = greatest(m.estado, excluded.estado),
         rota      = case when excluded.estado >= m.estado then excluded.rota else m.rota end,
         sessao_id = case when excluded.estado >= m.estado then excluded.sessao_id else m.sessao_id end;

  if jsonb_typeof(p_eventos) = 'array' then
    for e in select value from jsonb_array_elements(p_eventos) with ordinality as x(value, n) where n <= 60 loop
      continue when jsonb_typeof(e) <> 'object' or coalesce(e ->> 'tipo', '') not in ('pagina', 'clique', 'erro');
      begin
        v_em := (e ->> 'em')::timestamptz;
      exception when others then
        v_em := null;
      end;
      if v_em is null or v_em > now() or v_em < now() - interval '15 minutes' then v_em := now(); end if;
      insert into public.atividade_eventos (usuario_id, sessao_id, tipo, rota, rotulo, detalhe, criado_em)
      values (v_uid, s.id, e ->> 'tipo', left(e ->> 'rota', 300), left(e ->> 'rotulo', 160),
              case when jsonb_typeof(e -> 'detalhe') = 'object' and length((e -> 'detalhe')::text) <= 2000 then e -> 'detalhe' end,
              v_em);
      if e ->> 'tipo' = 'pagina' then v_pags := v_pags + 1; end if;
    end loop;
  end if;
  if v_pags > 0 then
    update public.atividade_sessoes set paginas = paginas + v_pags where id = s.id;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.atividade_encerrar(p_sessao uuid, p_motivo text default 'logout')
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then return; end if;
  update public.atividade_sessoes
     set fim = now(), motivo_fim = case when p_motivo = 'inatividade' then 'inatividade' else 'logout' end, ultimo_pulso = now()
   where id = p_sessao and usuario_id = v_uid and fim is null;
  if found and coalesce(p_motivo, 'logout') = 'logout' then
    insert into public.atividade_eventos (usuario_id, sessao_id, tipo, ip) values (v_uid, p_sessao, 'logout', public.atividade_ip());
  end if;
end;
$$;

-- Tentativa de login que falhou (chamada da tela de login, ainda sem sessão).
-- Limitada para não virar porta de spam: 30 por e-mail e 300 no total por hora.
create or replace function public.atividade_login_falhou(p_email text, p_user_agent text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(left(coalesce(p_email, ''), 160)));
  v_uid   uuid;
begin
  if v_email = '' or v_email !~ '^[^@\s]+@[^@\s]+$' then return; end if;
  if (select count(*) from public.atividade_eventos where tipo = 'login_falhou' and criado_em > now() - interval '1 hour') >= 300 then return; end if;
  if (select count(*) from public.atividade_eventos where tipo = 'login_falhou' and criado_em > now() - interval '1 hour' and detalhe ->> 'email' = v_email) >= 30 then return; end if;
  select id into v_uid from public.profiles where lower(email) = v_email limit 1;
  insert into public.atividade_eventos (usuario_id, tipo, ip, detalhe)
  values (v_uid, 'login_falhou', public.atividade_ip(),
          jsonb_strip_nulls(jsonb_build_object('email', v_email, 'conhecido', v_uid is not null, 'user_agent', left(p_user_agent, 300))));
end;
$$;

revoke all on function public.atividade_iniciar(jsonb) from public, anon;
revoke all on function public.atividade_pulso(uuid, smallint, integer, text, jsonb) from public, anon;
revoke all on function public.atividade_encerrar(uuid, text) from public, anon;
revoke all on function public.atividade_login_falhou(text, text) from public;
grant execute on function public.atividade_iniciar(jsonb) to authenticated;
grant execute on function public.atividade_pulso(uuid, smallint, integer, text, jsonb) to authenticated;
grant execute on function public.atividade_encerrar(uuid, text) to authenticated;
grant execute on function public.atividade_login_falhou(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Leitura (só administrador geral)
-- ---------------------------------------------------------------------
create or replace function public.monitor_exigir_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Somente o administrador geral acessa o monitoramento.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.monitor_exigir_admin() from public, anon;

-- Resumo do período: por pessoa, série diária, mapa de calor, telas, ações.
-- A gravação de profiles.ultimo_acesso a cada login não conta como "alteração de dados".
create or replace function public.monitor_resumo(p_de date, p_ate date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  tz    constant text := 'America/Sao_Paulo';
  v_ini timestamptz := (p_de::timestamp at time zone 'America/Sao_Paulo');
  v_fim timestamptz := ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo');
  r     jsonb;
begin
  perform public.monitor_exigir_admin();
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 366 then
    raise exception 'Período inválido (até 1 ano).' using errcode = '22023';
  end if;

  with
  mins as (
    select m.usuario_id, m.minuto, m.estado, m.rota, (m.minuto at time zone tz) as hl
      from public.atividade_minutos m
     where m.minuto >= v_ini and m.minuto < v_fim
  ),
  dias as (
    select usuario_id, hl::date as dia, min(hl) as primeira, max(hl) as ultima,
           count(*) filter (where estado = 3) as ativos, count(*) filter (where estado = 2) as ociosos,
           count(*) filter (where estado = 1) as fundo
      from mins group by 1, 2
  ),
  por_pessoa as (
    select usuario_id, sum(ativos) as ativos, sum(ociosos) as ociosos, sum(fundo) as fundo, count(*) as dias,
           avg(extract(epoch from primeira::time))::int as chegada_s, avg(extract(epoch from ultima::time))::int as saida_s
      from dias group by 1
  ),
  ev as (
    select usuario_id,
           count(*) filter (where tipo = 'login') as logins, count(*) filter (where tipo = 'pagina') as paginas,
           count(*) filter (where tipo = 'clique') as cliques, count(*) filter (where tipo = 'erro') as erros,
           count(*) filter (where tipo = 'login_falhou') as falhas
      from public.atividade_eventos
     where criado_em >= v_ini and criado_em < v_fim and usuario_id is not null
     group by 1
  ),
  ses as (
    select usuario_id, count(*) as sessoes from public.atividade_sessoes where inicio >= v_ini and inicio < v_fim group by 1
  ),
  ac as (
    select usuario_id,
           count(*) filter (where acao = 'INSERT') as criou,
           count(*) filter (where acao in ('UPDATE', 'ADMIN_UPDATE')) as editou,
           count(*) filter (where acao = 'DELETE') as excluiu,
           count(*) filter (where acao = 'EXPORT') as exportou,
           count(*) filter (where acao = 'IMPORT') as importou,
           count(*) filter (where acao = 'ADMIN_READ') as confidencial,
           count(*) as total
      from public.audit_logs
     where created_at >= v_ini and created_at < v_fim and usuario_id is not null
       and not (tabela = 'profiles' and acao::text = 'UPDATE' and coalesce(cardinality(campos_alterados), 0) > 0 and campos_alterados <@ array['ultimo_acesso', 'updated_at']::text[])
     group by 1
  ),
  msg as (select autor_id as usuario_id, count(*) as n from public.chat_mensagens where created_at >= v_ini and created_at < v_fim group by 1),
  pst as (select autor_id as usuario_id, count(*) as n from public.forum_posts where created_at >= v_ini and created_at < v_fim group by 1),
  tar as (select criado_por as usuario_id, count(*) as n from public.tarefas where created_at >= v_ini and created_at < v_fim group by 1),
  agora as (
    select distinct on (usuario_id) usuario_id, estado_atual, rota_atual, inicio, dispositivo
      from public.atividade_sessoes
     where fim is null and ultimo_pulso > now() - interval '2 minutes'
     order by usuario_id, estado_atual desc, ultimo_pulso desc
  ),
  visto as (select usuario_id, max(ultimo_pulso) as ultimo from public.atividade_sessoes group by 1)
  select jsonb_build_object(
    'de', p_de, 'ate', p_ate, 'gerado_em', now(),
    'expediente', (select expediente from public.monitoramento_config limit 1),
    'pessoas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'email', p.email, 'area', p.area, 'role', p.role, 'ativo', p.ativo, 'cargo', p.cargo,
        'ultimo_acesso', p.ultimo_acesso, 'ultimo_visto', v.ultimo,
        'online', a.usuario_id is not null, 'estado', a.estado_atual, 'rota', a.rota_atual, 'online_desde', a.inicio, 'dispositivo', a.dispositivo,
        'ativos', coalesce(pp.ativos, 0), 'ociosos', coalesce(pp.ociosos, 0), 'fundo', coalesce(pp.fundo, 0), 'dias', coalesce(pp.dias, 0),
        'chegada_s', pp.chegada_s, 'saida_s', pp.saida_s,
        'sessoes', coalesce(se.sessoes, 0), 'logins', coalesce(e.logins, 0), 'paginas', coalesce(e.paginas, 0),
        'cliques', coalesce(e.cliques, 0), 'erros', coalesce(e.erros, 0), 'falhas', coalesce(e.falhas, 0),
        'criou', coalesce(ac.criou, 0), 'editou', coalesce(ac.editou, 0), 'excluiu', coalesce(ac.excluiu, 0),
        'exportou', coalesce(ac.exportou, 0), 'importou', coalesce(ac.importou, 0), 'confidencial', coalesce(ac.confidencial, 0),
        'acoes', coalesce(ac.total, 0), 'mensagens', coalesce(msg.n, 0), 'posts', coalesce(pst.n, 0), 'tarefas', coalesce(tar.n, 0)
      ) order by p.nome)
      from public.profiles p
      left join por_pessoa pp on pp.usuario_id = p.id
      left join ev e on e.usuario_id = p.id
      left join ses se on se.usuario_id = p.id
      left join ac on ac.usuario_id = p.id
      left join msg on msg.usuario_id = p.id
      left join pst on pst.usuario_id = p.id
      left join tar on tar.usuario_id = p.id
      left join agora a on a.usuario_id = p.id
      left join visto v on v.usuario_id = p.id), '[]'::jsonb),
    'serie', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'd', dia, 'a', ativos, 'o', ociosos, 'f', fundo,
                                          'p', to_char(primeira, 'HH24:MI'), 'ul', to_char(ultima, 'HH24:MI')) order by dia)
      from dias), '[]'::jsonb),
    'calor', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'w', w, 'h', h, 'n', n))
      from (select usuario_id, extract(isodow from hl)::int as w, extract(hour from hl)::int as h, count(*) as n
              from mins where estado = 3 group by 1, 2, 3) x), '[]'::jsonb),
    'telas', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'r', rota, 'a', ativos, 'm', total))
      from (select usuario_id, coalesce(nullif(rota, ''), '/') as rota, count(*) filter (where estado = 3) as ativos, count(*) as total
              from mins group by 1, 2) x), '[]'::jsonb),
    'visitas', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'r', rota, 'n', n))
      from (select usuario_id, split_part(coalesce(rota, '/'), '?', 1) as rota, count(*) as n
              from public.atividade_eventos
             where tipo = 'pagina' and criado_em >= v_ini and criado_em < v_fim and usuario_id is not null
             group by 1, 2) x), '[]'::jsonb),
    'modulos', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 't', tabela, 'a', acao, 'n', n))
      from (select usuario_id, tabela, acao::text as acao, count(*) as n
              from public.audit_logs
             where created_at >= v_ini and created_at < v_fim and usuario_id is not null
               and not (tabela = 'profiles' and acao::text = 'UPDATE' and coalesce(cardinality(campos_alterados), 0) > 0 and campos_alterados <@ array['ultimo_acesso', 'updated_at']::text[])
             group by 1, 2, 3) x), '[]'::jsonb),
    -- Faixa do último dia do período em blocos de 15 min (96 por pessoa), para a miniatura dos cartões.
    'faixas', coalesce((
      select jsonb_agg(jsonb_build_object('u', usuario_id, 'b', b, 'e', e))
      from (select usuario_id, (extract(hour from hl) * 4 + floor(extract(minute from hl) / 15))::int as b, max(estado) as e
              from mins where hl::date = p_ate group by 1, 2) x), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;

-- Quem está no portal agora (pulso nos últimos 2 minutos).
create or replace function public.monitor_agora()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare r jsonb;
begin
  perform public.monitor_exigir_admin();
  select coalesce(jsonb_agg(x order by x ->> 'nome'), '[]'::jsonb) into r
    from (
      select jsonb_build_object(
               'usuario_id', s.usuario_id, 'nome', p.nome, 'area', p.area,
               'estado', max(s.estado_atual), 'abas', count(*),
               'rota', (array_agg(s.rota_atual order by s.estado_atual desc, s.ultimo_pulso desc))[1],
               'desde', min(s.inicio), 'ultimo_pulso', max(s.ultimo_pulso),
               'dispositivo', (array_agg(s.dispositivo order by s.ultimo_pulso desc))[1],
               'navegador', (array_agg(s.navegador order by s.ultimo_pulso desc))[1],
               'sistema', (array_agg(s.sistema order by s.ultimo_pulso desc))[1],
               'ip', (array_agg(s.ip order by s.ultimo_pulso desc))[1]) as x
        from public.atividade_sessoes s
        join public.profiles p on p.id = s.usuario_id
       where s.fim is null and s.ultimo_pulso > now() - interval '2 minutes'
       group by s.usuario_id, p.nome, p.area
    ) t;
  return r;
end;
$$;

-- O dia de uma pessoa: minuto a minuto, sessões, eventos e alterações de dados.
create or replace function public.monitor_pessoa_dia(p_usuario uuid, p_dia date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  tz    constant text := 'America/Sao_Paulo';
  v_ini timestamptz := (p_dia::timestamp at time zone 'America/Sao_Paulo');
  v_fim timestamptz := ((p_dia + 1)::timestamp at time zone 'America/Sao_Paulo');
  r     jsonb;
begin
  perform public.monitor_exigir_admin();
  select jsonb_build_object(
    'dia', p_dia,
    'minutos', coalesce((
      select jsonb_agg(jsonb_build_object('i', (extract(hour from (minuto at time zone tz)) * 60 + extract(minute from (minuto at time zone tz)))::int,
                                          'e', estado, 'r', rota) order by minuto)
        from public.atividade_minutos where usuario_id = p_usuario and minuto >= v_ini and minuto < v_fim), '[]'::jsonb),
    'sessoes', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'inicio', inicio,
                                          'fim', coalesce(fim, case when ultimo_pulso < now() - interval '3 minutes' then ultimo_pulso end),
                                          'aberta', fim is null and ultimo_pulso >= now() - interval '3 minutes',
                                          'motivo', coalesce(motivo_fim, case when fim is null and ultimo_pulso < now() - interval '3 minutes' then 'inatividade' end),
                                          'login', login, 'ip', ip, 'navegador', navegador, 'sistema', sistema, 'dispositivo', dispositivo, 'tela', tela,
                                          'ativos', segundos_ativos, 'ociosos', segundos_ociosos, 'fundo', segundos_fundo, 'paginas', paginas) order by inicio)
        from public.atividade_sessoes
       where usuario_id = p_usuario and inicio < v_fim and coalesce(fim, ultimo_pulso) >= v_ini), '[]'::jsonb),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'rota', rota, 'rotulo', rotulo, 'ip', ip, 'detalhe', detalhe, 'em', criado_em) order by criado_em)
        from (select * from public.atividade_eventos
               where usuario_id = p_usuario and criado_em >= v_ini and criado_em < v_fim
               order by criado_em limit 3000) e), '[]'::jsonb),
    'dados', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'acao', acao, 'tabela', tabela, 'registro_id', registro_id, 'campos', campos_alterados, 'em', created_at) order by created_at)
        from (select * from public.audit_logs
               where usuario_id = p_usuario and created_at >= v_ini and created_at < v_fim
               order by created_at limit 2000) a), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;

-- Aparelhos, navegadores e IPs que a pessoa já usou.
create or replace function public.monitor_pessoa_aparelhos(p_usuario uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare r jsonb;
begin
  perform public.monitor_exigir_admin();
  select jsonb_build_object(
    'aparelhos', coalesce((
      select jsonb_agg(x order by x ->> 'ultimo' desc) from (
        select jsonb_build_object('dispositivo', dispositivo, 'navegador', navegador, 'sistema', sistema, 'tela', max(tela),
                                  'sessoes', count(*), 'primeiro', min(inicio), 'ultimo', max(ultimo_pulso)) as x
          from public.atividade_sessoes where usuario_id = p_usuario
         group by dispositivo, navegador, sistema) t), '[]'::jsonb),
    'ips', coalesce((
      select jsonb_agg(x order by x ->> 'ultimo' desc) from (
        select jsonb_build_object('ip', ip, 'vezes', count(*), 'primeiro', min(em), 'ultimo', max(em)) as x
          from (select ip, inicio as em from public.atividade_sessoes where usuario_id = p_usuario and ip is not null
                union all
                select ip, criado_em from public.atividade_eventos where usuario_id = p_usuario and tipo = 'login' and ip is not null) u
         group by ip) t), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;

-- Registro unificado: eventos de uso + alterações de dados (audit_logs), mais recente primeiro.
-- p_tipos: login, logout, abriu, pagina, clique, erro, login_falhou, criou, editou, excluiu, exportou, importou, confidencial.
create or replace function public.monitor_registros(
  p_de      date,
  p_ate     date,
  p_usuario uuid default null,
  p_area    text default null,
  p_tipos   text[] default null,
  p_busca   text default null,
  p_antes   timestamptz default null,
  p_limite  integer default 100
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_ini   timestamptz := (p_de::timestamp at time zone 'America/Sao_Paulo');
  v_fim   timestamptz := least(((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo'), coalesce(p_antes, 'infinity'::timestamptz));
  v_lim   integer := greatest(1, least(coalesce(p_limite, 100), 500));
  v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
  v_dados text[];
  r       jsonb;
begin
  perform public.monitor_exigir_admin();
  if p_ate - p_de > 366 then raise exception 'Período inválido (até 1 ano).' using errcode = '22023'; end if;
  v_dados := array(
    select a from unnest(coalesce(p_tipos, array['criou', 'editou', 'excluiu', 'exportou', 'importou', 'confidencial'])) t,
           lateral (select case t when 'criou' then 'INSERT' when 'editou' then 'UPDATE' when 'excluiu' then 'DELETE'
                                  when 'exportou' then 'EXPORT' when 'importou' then 'IMPORT' when 'confidencial' then 'ADMIN_READ' end as a) m
     where a is not null);
  if 'UPDATE' = any (v_dados) then v_dados := array_append(v_dados, 'ADMIN_UPDATE'); end if;

  with
  eventos as (
    select 'e' || e.id as chave, e.criado_em as em, e.usuario_id, e.tipo, e.rota, e.rotulo, e.ip, e.detalhe,
           null::text as acao, null::text as tabela, null::text as registro_id, null::text[] as campos, null::bigint as audit_id
      from public.atividade_eventos e
     where e.criado_em >= v_ini and e.criado_em < v_fim
       and (p_tipos is null or e.tipo = any (p_tipos))
       and (p_usuario is null or e.usuario_id = p_usuario)
     order by e.criado_em desc
     limit v_lim * 4
  ),
  dados as (
    select 'a' || a.id, a.created_at, a.usuario_id, 'dados'::text, null::text, null::text, null::text, null::jsonb,
           a.acao::text, a.tabela, a.registro_id, a.campos_alterados, a.id
      from public.audit_logs a
     where a.created_at >= v_ini and a.created_at < v_fim and a.usuario_id is not null
       and cardinality(v_dados) > 0 and a.acao::text = any (v_dados)
       and (p_usuario is null or a.usuario_id = p_usuario)
     order by a.created_at desc
     limit v_lim * 4
  ),
  tudo as (
    select u.*, p.nome, p.area::text as area
      from (select * from eventos union all select * from dados) u
      left join public.profiles p on p.id = u.usuario_id
     where (p_area is null or p.area::text = p_area)
       and (v_busca is null
            or coalesce(u.rotulo, '') ilike '%' || v_busca || '%'
            or coalesce(u.rota, '') ilike '%' || v_busca || '%'
            or coalesce(u.tabela, '') ilike '%' || v_busca || '%'
            or coalesce(p.nome, '') ilike '%' || v_busca || '%'
            or coalesce(u.detalhe ->> 'email', '') ilike '%' || v_busca || '%')
     order by u.em desc
     limit v_lim
  )
  select jsonb_build_object(
    'itens', coalesce(jsonb_agg(jsonb_build_object(
      'chave', chave, 'em', em, 'usuario_id', usuario_id, 'nome', nome, 'area', area, 'tipo', tipo, 'rota', rota,
      'rotulo', rotulo, 'ip', ip, 'detalhe', detalhe, 'acao', acao, 'tabela', tabela, 'registro_id', registro_id,
      'campos', campos, 'audit_id', audit_id) order by em desc), '[]'::jsonb),
    'mais', count(*) >= v_lim,
    'proximo', min(em)
  ) into r
  from tudo;
  return r;
end;
$$;

-- Alertas do período, calculados na hora.
create or replace function public.monitor_alertas(p_de date, p_ate date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  tz     constant text := 'America/Sao_Paulo';
  v_ini  timestamptz := (p_de::timestamp at time zone 'America/Sao_Paulo');
  v_fim  timestamptz := ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo');
  v_exp  jsonb := coalesce((select expediente from public.monitoramento_config limit 1), '{"inicio": "08:00", "fim": "18:00", "dias": [1, 2, 3, 4, 5]}'::jsonb);
  v_hi   time := coalesce((v_exp ->> 'inicio')::time, '08:00');
  v_hf   time := coalesce((v_exp ->> 'fim')::time, '18:00');
  v_dias int[] := coalesce(array(select jsonb_array_elements_text(v_exp -> 'dias')::int), array[1, 2, 3, 4, 5]);
  r      jsonb;
begin
  perform public.monitor_exigir_admin();
  if p_ate - p_de > 366 then raise exception 'Período inválido (até 1 ano).' using errcode = '22023'; end if;

  with
  falhas as (
    select 'login_falhou' as tipo,
           case when count(*) >= 5 then 'alta' else 'media' end as gravidade,
           max(usuario_id::text)::uuid as usuario_id, max(criado_em) as em,
           count(*) || ' tentativa(s) de login com senha errada' ||
             case when bool_or(coalesce((detalhe ->> 'conhecido')::boolean, false)) then '' else ' — e-mail que não é de nenhum usuário' end as titulo,
           jsonb_build_object('email', detalhe ->> 'email', 'tentativas', count(*),
                              'ips', to_jsonb(array_remove(array_agg(distinct ip), null)), 'dia', (criado_em at time zone tz)::date) as detalhe
      from public.atividade_eventos
     where tipo = 'login_falhou' and criado_em >= v_ini and criado_em < v_fim
     group by detalhe ->> 'email', (criado_em at time zone tz)::date
    having count(*) >= 2
  ),
  fora as (
    select 'fora_expediente', case when count(*) >= 60 then 'media' else 'baixa' end,
           usuario_id, max(minuto),
           count(*) || ' min ativos fora do expediente' ||
             case when not (extract(isodow from min(minuto at time zone tz))::int = any (v_dias)) then ' (dia sem expediente)' else '' end,
           jsonb_build_object('dia', (minuto at time zone tz)::date, 'minutos', count(*),
                              'de', to_char(min(minuto at time zone tz), 'HH24:MI'), 'ate', to_char(max(minuto at time zone tz), 'HH24:MI'))
      from public.atividade_minutos
     where minuto >= v_ini and minuto < v_fim and estado = 3
       and (not (extract(isodow from (minuto at time zone tz))::int = any (v_dias))
            or (minuto at time zone tz)::time < v_hi or (minuto at time zone tz)::time >= v_hf)
     group by usuario_id, (minuto at time zone tz)::date
    having count(*) >= 15
  ),
  novos as (
    select 'novo_aparelho', 'baixa', s.usuario_id, s.inicio,
           'Entrou de um aparelho novo: ' || concat_ws(' · ', s.dispositivo, s.navegador, s.sistema),
           jsonb_build_object('ip', s.ip, 'dispositivo', s.dispositivo, 'navegador', s.navegador, 'sistema', s.sistema)
      from public.atividade_sessoes s
     where s.inicio >= v_ini and s.inicio < v_fim
       and exists (select 1 from public.atividade_sessoes o where o.usuario_id = s.usuario_id and o.inicio < s.inicio)
       and not exists (select 1 from public.atividade_sessoes o
                        where o.usuario_id = s.usuario_id and o.inicio < s.inicio
                          and o.navegador is not distinct from s.navegador and o.sistema is not distinct from s.sistema
                          and o.dispositivo is not distinct from s.dispositivo)
  ),
  ips as (
    select 'novo_ip', 'baixa', s.usuario_id, min(s.inicio),
           'Entrou de um endereço de internet (IP) novo',
           jsonb_build_object('ip', s.ip)
      from public.atividade_sessoes s
     where s.inicio >= v_ini and s.inicio < v_fim and s.ip is not null
       and exists (select 1 from public.atividade_sessoes o where o.usuario_id = s.usuario_id and o.inicio < s.inicio and o.ip is not null)
       and not exists (select 1 from public.atividade_sessoes o where o.usuario_id = s.usuario_id and o.inicio < s.inicio and o.ip = s.ip)
     group by s.usuario_id, s.ip
  ),
  simultaneo as (
    select 'ips_simultaneos', 'alta', a.usuario_id, max(greatest(a.inicio, b.inicio)),
           'Sessões ao mesmo tempo em IPs diferentes (conta compartilhada?)',
           jsonb_build_object('ips', to_jsonb(array_agg(distinct a.ip) || array_agg(distinct b.ip)))
      from public.atividade_sessoes a
      join public.atividade_sessoes b
        on b.usuario_id = a.usuario_id and b.id > a.id and b.ip is distinct from a.ip and a.ip is not null and b.ip is not null
       and b.inicio < coalesce(a.fim, a.ultimo_pulso) and a.inicio < coalesce(b.fim, b.ultimo_pulso)
     where a.inicio >= v_ini and a.inicio < v_fim
     group by a.usuario_id, (a.inicio at time zone tz)::date
  ),
  exclusoes as (
    select 'exclusoes', case when count(*) >= 10 then 'alta' else 'media' end, usuario_id, max(created_at),
           count(*) || ' exclusão(ões) de dados no dia',
           jsonb_build_object('dia', (created_at at time zone tz)::date, 'tabelas', to_jsonb(array_agg(distinct tabela)), 'quantidade', count(*))
      from public.audit_logs
     where acao = 'DELETE' and usuario_id is not null and created_at >= v_ini and created_at < v_fim
     group by usuario_id, (created_at at time zone tz)::date
    having count(*) >= 3
  ),
  exportacoes as (
    select 'exportacao', 'media', usuario_id, created_at,
           'Exportou dados (' || tabela || ')',
           jsonb_build_object('tabela', tabela, 'contexto', contexto)
      from public.audit_logs
     where acao = 'EXPORT' and usuario_id is not null and created_at >= v_ini and created_at < v_fim
  ),
  confidencial as (
    select 'confidencial', 'media', usuario_id, max(created_at),
           count(*) || ' acesso(s) a dado confidencial (' || tabela || ')',
           jsonb_build_object('tabela', tabela, 'dia', (created_at at time zone tz)::date, 'quantidade', count(*))
      from public.audit_logs
     where acao = 'ADMIN_READ' and usuario_id is not null and created_at >= v_ini and created_at < v_fim
     group by usuario_id, tabela, (created_at at time zone tz)::date
  ),
  erros as (
    select 'erros', 'baixa', usuario_id, max(criado_em),
           count(*) || ' erro(s) de tela no portal',
           jsonb_build_object('dia', (criado_em at time zone tz)::date, 'exemplos', to_jsonb((array_agg(distinct left(rotulo, 120)))[1:3]))
      from public.atividade_eventos
     where tipo = 'erro' and criado_em >= v_ini and criado_em < v_fim
     group by usuario_id, (criado_em at time zone tz)::date
    having count(*) >= 3
  ),
  tudo as (
    select * from falhas union all select * from fora union all select * from novos union all select * from ips
    union all select * from simultaneo union all select * from exclusoes union all select * from exportacoes
    union all select * from confidencial union all select * from erros
  )
  select coalesce(jsonb_agg(jsonb_build_object('tipo', t.tipo, 'gravidade', t.gravidade, 'usuario_id', t.usuario_id, 'nome', p.nome,
                                               'area', p.area, 'em', t.em, 'titulo', t.titulo, 'detalhe', t.detalhe)
                            order by case t.gravidade when 'alta' then 0 when 'media' then 1 else 2 end, t.em desc), '[]'::jsonb)
    into r
    from tudo t left join public.profiles p on p.id = t.usuario_id;
  return r;
end;
$$;

create or replace function public.monitor_salvar_expediente(p_expediente jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.monitor_exigir_admin();
  if jsonb_typeof(p_expediente) <> 'object'
     or (p_expediente ->> 'inicio') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or (p_expediente ->> 'fim') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or (p_expediente ->> 'inicio')::time >= (p_expediente ->> 'fim')::time
     or jsonb_typeof(p_expediente -> 'dias') <> 'array' then
    raise exception 'Expediente inválido.' using errcode = '22023';
  end if;
  update public.monitoramento_config
     set expediente = jsonb_build_object('inicio', p_expediente ->> 'inicio', 'fim', p_expediente ->> 'fim',
                                         'dias', coalesce((select jsonb_agg(distinct d::int) from jsonb_array_elements_text(p_expediente -> 'dias') d
                                                            where d ~ '^[1-7]$'), '[]'::jsonb)),
         updated_at = now(), updated_by = (select auth.uid())
   where id;
end;
$$;

revoke all on function public.monitor_resumo(date, date) from public, anon;
revoke all on function public.monitor_agora() from public, anon;
revoke all on function public.monitor_pessoa_dia(uuid, date) from public, anon;
revoke all on function public.monitor_pessoa_aparelhos(uuid) from public, anon;
revoke all on function public.monitor_registros(date, date, uuid, text, text[], text, timestamptz, integer) from public, anon;
revoke all on function public.monitor_alertas(date, date) from public, anon;
revoke all on function public.monitor_salvar_expediente(jsonb) from public, anon;
grant execute on function public.monitor_resumo(date, date) to authenticated;
grant execute on function public.monitor_agora() to authenticated;
grant execute on function public.monitor_pessoa_dia(uuid, date) to authenticated;
grant execute on function public.monitor_pessoa_aparelhos(uuid) to authenticated;
grant execute on function public.monitor_registros(date, date, uuid, text, text[], text, timestamptz, integer) to authenticated;
grant execute on function public.monitor_alertas(date, date) to authenticated;
grant execute on function public.monitor_salvar_expediente(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Histórico: logins que o Supabase ainda guarda (sessões em auth.sessions).
--    O tempo de uso só existe a partir desta migration.
-- ---------------------------------------------------------------------
insert into public.atividade_eventos (usuario_id, tipo, ip, detalhe, criado_em)
select s.user_id, 'login', host(s.ip), jsonb_strip_nulls(jsonb_build_object('historico', true, 'user_agent', left(s.user_agent, 300))), s.created_at
  from auth.sessions s
  join public.profiles p on p.id = s.user_id
 where not exists (select 1 from public.atividade_eventos e
                    where e.usuario_id = s.user_id and e.tipo = 'login' and e.criado_em = s.created_at);
