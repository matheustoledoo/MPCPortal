-- =====================================================================
-- PortalMPC — 0036: Contábil como módulo integrado ao portal
--
--   1. Prazos de encerramento das baixadas (DEFIS/DASN-SIMEI, ECD, ECF)
--      calculados no banco e publicados na agenda central (calendário).
--   2. Contábil na busca global (Ctrl+K), respeitando o acesso de cada um.
--   3. Ficha 360 da empresa: todas as abas que a pessoa vê + histórico.
--   4. Resumo da carteira para o Início e para o menu.
--
-- Nada do que já existe é removido: as funções da agenda e da busca são
-- recriadas com o mesmo comportamento, só com o Contábil a mais.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Prazos de encerramento (mesma regra de src/lib/contabil.ts → calcularPrazo)
-- ---------------------------------------------------------------------

/** Último dia útil do mês (fins de semana e feriados nacionais/cadastrados). */
create or replace function public.contabil_ultimo_util(p_ano integer, p_mes integer)
returns date
language plpgsql stable set search_path = ''
as $$
declare
  v_data date := (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date;
  v_feriados date[] := array(select f.data from public.calendario_feriados(p_ano) f);
begin
  while not public.calendario_eh_util(v_data, v_feriados, false) loop
    v_data := v_data - 1;
  end loop;
  return v_data;
end;
$$;

/**
 * Prazos das declarações de encerramento de uma linha da aba Baixadas.
 *  - DEFIS (SN) / DASN-SIMEI (MEI): baixa de jan a abr → 30/06; depois, último dia do mês seguinte;
 *  - ECD (LP/LR): baixa de jan a mai → último dia útil de junho; depois, último dia útil do mês seguinte
 *    (IN RFB 2.003/2021, art. 5º, § 3º);
 *  - ECF (LP/LR): baixa de jan a abr → último dia útil de julho; depois, último dia útil do 3º mês seguinte
 *    (IN RFB 2.004/2021, art. 3º, § 2º).
 * `entregue` traz o que foi anotado na coluna de entrega (ex.: "ENTREGUE EM 27/04/2026", "NÃO É OBRIGADA").
 */
create or replace function public.contabil_prazos_baixada(p_dados jsonb)
returns table (chave text, rotulo text, data date, entregue text)
language plpgsql stable set search_path = ''
as $$
declare
  v_baixa date;
  v_trib text := upper(btrim(coalesce(p_dados ->> 'tributacao', '')));
  v_ano int;
  v_mes int;
  v_alvo date;
begin
  begin
    v_baixa := (p_dados ->> 'data_baixa')::date;
  exception when others then
    return;
  end;
  if v_baixa is null then return; end if;
  v_ano := extract(year from v_baixa)::int;
  v_mes := extract(month from v_baixa)::int;

  if v_trib in ('SN', 'MEI') then
    chave := 'defis';
    rotulo := case when v_trib = 'MEI' then 'DASN-SIMEI de encerramento' else 'DEFIS de encerramento' end;
    data := case when v_mes <= 4 then make_date(v_ano, 6, 30)
                 else (make_date(v_ano, v_mes, 1) + interval '2 month - 1 day')::date end;
    entregue := nullif(btrim(coalesce(p_dados ->> 'defis_entregue', '')), '');
    return next;
  end if;

  if v_trib in ('LP', 'LR') then
    chave := 'ecd';
    rotulo := 'ECD de encerramento';
    v_alvo := case when v_mes <= 5 then make_date(v_ano, 6, 1) else (make_date(v_ano, v_mes, 1) + interval '1 month')::date end;
    data := public.contabil_ultimo_util(extract(year from v_alvo)::int, extract(month from v_alvo)::int);
    entregue := nullif(btrim(coalesce(p_dados ->> 'ecd_entregue', '')), '');
    return next;

    chave := 'ecf';
    rotulo := 'ECF de encerramento';
    v_alvo := case when v_mes <= 4 then make_date(v_ano, 7, 1) else (make_date(v_ano, v_mes, 1) + interval '3 month')::date end;
    data := public.contabil_ultimo_util(extract(year from v_alvo)::int, extract(month from v_alvo)::int);
    entregue := nullif(btrim(coalesce(p_dados ->> 'ecf_entregue', '')), '');
    return next;
  end if;
end;
$$;

revoke all on function public.contabil_ultimo_util(integer, integer) from public, anon;
revoke all on function public.contabil_prazos_baixada(jsonb) from public, anon;
grant execute on function public.contabil_ultimo_util(integer, integer) to authenticated;
grant execute on function public.contabil_prazos_baixada(jsonb) to authenticated;

-- Rótulo do novo módulo na agenda (demais rótulos inalterados).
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
    else initcap(p_modulo)
  end;
$$;

/** Publica (ou atualiza) na agenda os prazos de encerramento de uma linha das Baixadas. */
create or replace function public.contabil_sinc_agenda_baixada(li public.contabil_linhas)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  p record;
  v_razao text := coalesce(nullif(btrim(li.dados ->> 'razao_social'), ''), 'Empresa baixada');
  v_resp uuid[];
  v_feitas text[] := '{}';
begin
  -- Quem é responsável pela empresa na matriz (nome) → perfil com esse nome, quando houver.
  select coalesce(array_agg(pr.id), '{}') into v_resp
  from public.contabil_empresas e
  join public.profiles pr on pr.ativo
   and public.texto_normalizado(pr.nome) like public.texto_normalizado(btrim(e.responsavel)) || '%'
  where e.id = li.contabil_empresa_id and nullif(btrim(e.responsavel), '') is not null;

  for p in select * from public.contabil_prazos_baixada(li.dados) loop
    v_feitas := v_feitas || p.chave;
    perform public.agenda_publicar(
      p_modulo => 'contabil', p_tabela => 'contabil_linhas', p_id => li.id::text, p_chave => p.chave,
      p_titulo => p.rotulo || ' — ' || v_razao,
      p_data => p.data,
      p_responsaveis => v_resp,
      p_status => case when p.entregue is not null then 'concluido' else 'pendente' end,
      p_link => '/contabil/obrigacoes',
      p_permissao => 'tela.contabil',
      p_descricao => 'Prazo calculado pela data da baixa (' || to_char((li.dados ->> 'data_baixa')::date, 'DD/MM/YYYY') || ')'
                     || coalesce('. Situação anotada: ' || p.entregue, '') || '. Confira no manual da declaração antes da entrega.',
      p_departamento => 'Contabilidade', p_categoria => 'Federal',
      p_empresa => v_razao, p_avisar => false, p_status_na_origem => true);
  end loop;

  -- Prazo que deixou de existir (data ou tributação mudou): sai da agenda.
  delete from public.calendario_eventos ev
   where ev.origem_tabela = 'contabil_linhas' and ev.origem_id = li.id::text
     and not (ev.origem_chave = any (v_feitas));
end;
$$;

create or replace function public.contabil_gatilho_agenda()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  begin
    if tg_op = 'DELETE' then
      if old.aba_id = 'baixadas' then
        perform public.agenda_remover('contabil_linhas', old.id::text, null);
      end if;
      return old;
    end if;
    if new.aba_id = 'baixadas' and (tg_op = 'INSERT' or new.dados is distinct from old.dados) then
      perform public.contabil_sinc_agenda_baixada(new);
    end if;
  exception when others then
    -- A agenda nunca pode impedir a gravação da planilha.
    raise warning 'contabil_gatilho_agenda: %', sqlerrm;
  end;
  return coalesce(new, old);
end;
$$;

revoke all on function public.contabil_sinc_agenda_baixada(public.contabil_linhas) from public, anon, authenticated;
revoke all on function public.contabil_gatilho_agenda() from public, anon, authenticated;

create or replace trigger trg_contabil_agenda
  after insert or update or delete on public.contabil_linhas
  for each row execute function public.contabil_gatilho_agenda();

-- Carga inicial dos prazos já existentes.
select public.contabil_sinc_agenda_baixada(li) from public.contabil_linhas li where li.aba_id = 'baixadas';

-- ---------------------------------------------------------------------
-- 2. Busca global: empresas do Contábil
-- ---------------------------------------------------------------------
create or replace function public.contabil_busca(p_termo text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb;
  v_termo text := btrim(coalesce(p_termo, ''));
  v_doc text := regexp_replace(upper(coalesce(p_termo, '')), '[^0-9A-Z]', '', 'g');
begin
  if length(v_termo) < 2 or not public.tem_permissao('tela.contabil') then
    return '[]'::jsonb;
  end if;
  v_acesso := public.contabil_acesso_efetivo();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.razao_social,
             'detalhe', concat_ws(' · ', nullif(e.codigo, ''), e.dados ->> 'tributacao', e.responsavel,
                                  case e.categoria when 'ativa' then null when 'demandas_mensais' then 'Demandas mensais'
                                       when 'nao_fazemos' then 'Não fazemos' else initcap(e.categoria) end)))
    from (select * from public.contabil_empresas e
          where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
            and (public.texto_normalizado(e.razao_social) like '%' || public.texto_normalizado(v_termo) || '%'
                 or (length(v_doc) >= 3 and coalesce(e.cnpj, '') like v_doc || '%')
                 or coalesce(e.codigo, '') = v_termo)
          order by case when e.razao_social ilike v_termo || '%' then 0 else 1 end, e.razao_social
          limit 6) e), '[]'::jsonb);
end;
$$;

revoke all on function public.contabil_busca(text) from public, anon;
grant execute on function public.contabil_busca(text) to authenticated;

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

  return v_resultado;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Ficha 360 da empresa
-- ---------------------------------------------------------------------
/**
 * Tudo o que a pessoa pode ver de uma empresa do Contábil, numa chamada:
 * a linha da matriz, a linha de cada aba por empresa e as linhas das listas
 * (transferidas, baixadas, patrimônios) — cada uma já filtrada pelas regras
 * de acesso — e o histórico de alterações (só das colunas que ela vê; senhas
 * nunca aparecem no histórico).
 */
create or replace function public.contabil_ficha(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  e public.contabil_empresas;
  a public.contabil_abas;
  v_abas jsonb := '[]'::jsonb;
  v_colunas jsonb;
  v_linhas jsonb;
  v_ids text[];
  v_hist jsonb;
  v_rotulos jsonb := '{}'::jsonb;
  v_leg jsonb;
  v_segredos text[];
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then
    raise exception 'Você não tem acesso ao Contábil.' using errcode = '42501';
  end if;
  select * into e from public.contabil_empresas where id = p_id;
  if not found or not public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso) then
    raise exception 'Empresa não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  v_ids := array[e.id::text];

  for a in select * from public.contabil_abas x where x.tipo <> 'referencia' and public.contabil_aba_visivel(x, v_acesso) order by x.ordem loop
    -- Senhas nunca saem pela ficha (nem para quem pode vê-las): ficam só na planilha, com registro de quem revelou.
    v_segredos := coalesce(array(select c.chave from public.contabil_colunas c where c.aba_id = a.id and c.tipo = 'segredo'), '{}');
    select coalesce(jsonb_agg(jsonb_build_object('chave', c.chave, 'rotulo', c.rotulo, 'tipo', c.tipo, 'grupo', c.grupo,
                                                 'campo_empresa', c.campo_empresa, 'referencia', c.referencia, 'formula', c.formula)
                              order by c.ordem) filter (where c.tipo <> 'segredo'), '[]'::jsonb),
           v_rotulos || jsonb_build_object(a.id, coalesce(jsonb_object_agg(c.chave, c.rotulo) filter (where c.tipo <> 'segredo'), '{}'::jsonb))
      into v_colunas, v_rotulos
    from public.contabil_colunas_visiveis(a.id, v_acesso) c;

    if a.tipo = 'matriz' then
      v_linhas := jsonb_build_array(jsonb_build_object('id', e.id, 'dados', public.contabil_filtrar_dados(e.dados, a.id, v_acesso) - v_segredos, 'notas', e.notas, 'updated_at', e.updated_at));
    else
      select coalesce(jsonb_agg(jsonb_build_object('id', li.id,
               'dados', (public.contabil_filtrar_dados(li.dados, a.id, v_acesso) - v_segredos)
                        || case when a.tipo = 'empresas' then coalesce((
                             select jsonb_object_agg(c.chave, e.dados -> c.referencia)
                             from public.contabil_colunas_visiveis(a.id, v_acesso) c
                             where c.tipo = 'referencia' and c.referencia is not null and e.dados ? c.referencia), '{}'::jsonb)
                           else '{}'::jsonb end,
               'notas', li.notas, 'updated_at', li.updated_at) order by li.ordem), '[]'::jsonb),
             v_ids || coalesce(array_agg(li.id::text), '{}')
        into v_linhas, v_ids
      from public.contabil_linhas li
      where li.aba_id = a.id
        and (li.contabil_empresa_id = e.id
             or (li.contabil_empresa_id is null and e.cnpj is not null
                 and regexp_replace(upper(coalesce(li.dados ->> 'cnpj', '')), '[^0-9A-Z]', '', 'g') = e.cnpj));
    end if;
    v_abas := v_abas || jsonb_build_object('aba', jsonb_build_object('id', a.id, 'nome', a.nome, 'tipo', a.tipo),
                                           'colunas', v_colunas, 'linhas', v_linhas);
  end loop;

  -- Histórico: quem mudou o quê, só nas colunas visíveis (valores de senha nunca saem).
  select coalesce(jsonb_agg(h order by h ->> 'quando' desc), '[]'::jsonb) into v_hist
  from (
    select jsonb_build_object(
             'quando', l.created_at, 'quem', coalesce(l.usuario_nome, l.usuario_email, 'Importação / sistema'), 'acao', l.acao,
             'aba', case when l.tabela = 'contabil_empresas' then (select id from public.contabil_abas where tipo = 'matriz' limit 1)
                         else l.dados_novos ->> 'aba_id' end,
             'mudancas', (
               select coalesce(jsonb_agg(jsonb_build_object('chave', k.key, 'antes', l.dados_anteriores -> 'dados' -> k.key, 'depois', l.dados_novos -> 'dados' -> k.key)), '[]'::jsonb)
               from (select key from jsonb_each(coalesce(l.dados_novos -> 'dados', '{}'::jsonb))
                     union select key from jsonb_each(coalesce(l.dados_anteriores -> 'dados', '{}'::jsonb))) k
               where (l.dados_anteriores -> 'dados' -> k.key) is distinct from (l.dados_novos -> 'dados' -> k.key)
             ),
             'campos', to_jsonb(l.campos_alterados)) h
    from public.audit_logs l
    where l.tabela in ('contabil_empresas', 'contabil_linhas') and l.registro_id = any (v_ids)
      and l.acao::text in ('INSERT', 'UPDATE')
    order by l.created_at desc
    limit 60
  ) x;

  -- Só as mudanças de colunas que a pessoa vê, com o rótulo; sem senhas.
  select coalesce(jsonb_agg(h || jsonb_build_object('mudancas', (
           select coalesce(jsonb_agg(m || jsonb_build_object('rotulo', v_rotulos -> (h ->> 'aba') ->> (m ->> 'chave'))), '[]'::jsonb)
           from jsonb_array_elements(h -> 'mudancas') m
           where (v_rotulos -> (h ->> 'aba')) ? (m ->> 'chave')))), '[]'::jsonb)
    into v_hist
  from jsonb_array_elements(v_hist) h;

  if e.empresa_id is not null and public.tem_permissao('tela.legalizacao') then
    select jsonb_build_object('id', l.id, 'razao_social', l.razao_social, 'cidade', l.cidade, 'tributacao', l.tributacao,
             'situacao', l.situacao, 'status', l.status, 'data_inicio', l.data_inicio, 'data_saida', l.data_saida,
             'alvara', l.alvara, 'avcb_clcb_validade', l.avcb_clcb_validade, 'vigilancia_sanitaria_validade', l.vigilancia_sanitaria_validade,
             'processos_abertos', l.processos_abertos, 'processo_proximo_prazo', l.processo_proximo_prazo,
             'socio', l.socio, 'seguimento', l.seguimento)
      into v_leg
    from public.legalizacao_empresas l where l.id = e.empresa_id;
  end if;

  return jsonb_build_object(
    'empresa', jsonb_build_object('id', e.id, 'codigo', e.codigo, 'razao_social', e.razao_social, 'cnpj', e.cnpj,
                                  'responsavel', e.responsavel, 'categoria', e.categoria, 'cor', e.cor,
                                  'legalizacao_id', e.empresa_id, 'created_at', e.created_at, 'updated_at', e.updated_at),
    'abas', v_abas, 'historico', v_hist, 'legalizacao', v_leg, 'acesso', v_acesso);
end;
$$;

revoke all on function public.contabil_ficha(uuid) from public, anon;
grant execute on function public.contabil_ficha(uuid) to authenticated;

/** Id do cadastro do Contábil ligado a uma empresa da Legalização (para o atalho "Ver no Contábil"). */
create or replace function public.contabil_id_da_legalizacao(p_legalizacao uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select e.id from public.contabil_empresas e
  where e.empresa_id = p_legalizacao
    and public.contabil_empresa_visivel(e.responsavel, e.id, public.contabil_acesso_efetivo())
  limit 1;
$$;
revoke all on function public.contabil_id_da_legalizacao(uuid) from public, anon;
grant execute on function public.contabil_id_da_legalizacao(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Resumo da carteira (Início)
-- Mesma classificação de src/lib/contabil-painel.ts → classificarFechamento.
-- ---------------------------------------------------------------------
create or replace function public.contabil_classe_fechamento(p text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when nullif(btrim(coalesce(p, '')), '') is null then 'vazio'
    when upper(btrim(p)) like 'ENCERRADO%' or upper(btrim(p)) like 'SEM MOVIMENTO%' then 'encerrado'
    when upper(btrim(p)) = 'PENDENTE' then 'pendente'
    when upper(btrim(p)) in ('NÃO FAZER', 'NAO FAZER', 'SUSPENSO', 'SUSPENSA', 'BAIXADO', 'BAIXADA', 'NA', 'N/A')
         or upper(btrim(p)) like 'TRANSFER%' then 'fora'
    else 'andamento'
  end;
$$;
revoke all on function public.contabil_classe_fechamento(text) from public, anon;
grant execute on function public.contabil_classe_fechamento(text) to authenticated;

create or replace function public.contabil_resumo()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_matriz public.contabil_abas;
  v_meses text[];
  v_comp text;
  v_res jsonb;
  v_ver_fech boolean;
begin
  if not coalesce((v_acesso ->> 'ativo')::boolean, false) then
    return null;
  end if;
  select * into v_matriz from public.contabil_abas where tipo = 'matriz' limit 1;
  if not public.contabil_aba_visivel(v_matriz, v_acesso) then
    return jsonb_build_object('carteira', null);
  end if;

  select coalesce(array_agg(c.chave order by c.chave), '{}') into v_meses
  from public.contabil_colunas_visiveis(v_matriz.id, v_acesso) c where c.chave ~ '^fech_\d{4}_\d{2}$';
  v_ver_fech := coalesce(array_length(v_meses, 1), 0) > 0;

  -- Competência em trabalho: a mais recente com alguma empresa encerrada, pendente ou em andamento.
  if v_ver_fech then
    select m into v_comp from unnest(v_meses) m
    where exists (select 1 from public.contabil_empresas e
                  where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
                    and public.contabil_classe_fechamento(e.dados ->> m) in ('encerrado', 'pendente', 'andamento'))
    order by m desc limit 1;
  end if;

  select jsonb_build_object(
           'carteira', count(*) filter (where e.categoria in ('ativa', 'demandas_mensais', 'mei')),
           'total', count(*),
           'competencia', v_comp,
           'encerradas', count(*) filter (where v_comp is not null and public.contabil_classe_fechamento(e.dados ->> v_comp) = 'encerrado'),
           'pendentes', count(*) filter (where v_comp is not null and public.contabil_classe_fechamento(e.dados ->> v_comp) = 'pendente'),
           'andamento', count(*) filter (where v_comp is not null and public.contabil_classe_fechamento(e.dados ->> v_comp) = 'andamento'),
           'base', count(*) filter (where v_comp is not null and (
                     public.contabil_classe_fechamento(e.dados ->> v_comp) in ('encerrado', 'pendente', 'andamento')
                     or (public.contabil_classe_fechamento(e.dados ->> v_comp) = 'vazio' and e.categoria in ('ativa', 'demandas_mensais', 'mei')
                         -- só os meses entre o início e a saída da empresa no escritório (AAAA-MM)
                         and coalesce(nullif(left(e.dados ->> 'inicio', 7), ''), '0000-00') <= replace(substr(v_comp, 6), '_', '-')
                         and coalesce(nullif(left(e.dados ->> 'saida', 7), ''), '9999-99') >= replace(substr(v_comp, 6), '_', '-')))))
    into v_res
  from public.contabil_empresas e
  where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);

  return v_res || jsonb_build_object(
    'prazos', (select coalesce(jsonb_agg(jsonb_build_object('titulo', ev.titulo, 'data', ev.data) order by ev.data), '[]'::jsonb)
               from (select ev.titulo, ev.data from public.calendario_eventos ev
                     where ev.modulo = 'contabil' and ev.status = 'pendente' and ev.data <= public.hoje_brasil() + 45
                     order by ev.data limit 5) ev));
end;
$$;
revoke all on function public.contabil_resumo() from public, anon;
grant execute on function public.contabil_resumo() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Tabelas legais que o Contábil usa (ganho de capital, limites do MEI e
--    do Simples) — leitura para quem tem a tela do Contábil mesmo sem a tela
--    de Ferramentas. Só estas chaves; a edição continua só do administrador.
-- ---------------------------------------------------------------------
create or replace function public.contabil_tabelas()
returns setof public.ferramentas_tabelas
language sql stable security definer set search_path = ''
as $$
  select t.* from public.ferramentas_tabelas t
  where (public.tem_permissao('tela.contabil') or public.tem_permissao('tela.ferramentas'))
    and t.chave in ('ganho_capital', 'mei', 'simples_nacional')
  order by t.chave, t.vigencia_inicio;
$$;
revoke all on function public.contabil_tabelas() from public, anon;
grant execute on function public.contabil_tabelas() to authenticated;
