-- =====================================================================
-- PortalMPC — 0039 — Contábil: preencher em lote
-- ---------------------------------------------------------------------
-- O mesmo valor ("OK", "ENCERRADO", "N/A", um texto qualquer…) em várias
-- empresas e várias colunas de uma vez, num mês. A tela chama uma vez
-- por mês do intervalo escolhido (jan a out = 10 chamadas), então cada
-- chamada é curta e o progresso aparece mês a mês.
--
-- Mesmas regras de contabil_salvar (0037): aba e coluna visíveis, coluna
-- editável para a pessoa, empresas dentro do acesso dela, mês travado
-- recusa as colunas por período, senha nunca entra em lote. As gravações
-- passam pela auditoria (gatilhos de contabil_valores/empresas/linhas).
-- Nada é apagado, a não ser que a pessoa escolha "deixar em branco".
-- Pode rodar mais de uma vez.
-- =====================================================================

/** Valor atual de uma célula (para "só preencher as vazias"). */
create or replace function public.contabil_valor_atual(p_aba public.contabil_abas, p_id uuid, p_coluna public.contabil_colunas, p_competencia text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_periodo text := case when p_coluna.escopo in ('mensal', 'trimestral', 'anual') then public.contabil_periodo(p_coluna.escopo, p_competencia) end;
  v_emp uuid;
  v jsonb;
begin
  if p_aba.tipo = 'matriz' then
    v_emp := p_id;
  else
    select coalesce(li.contabil_empresa_id, p_id) into v_emp from public.contabil_linhas li where li.id = p_id and li.aba_id = p_aba.id;
    v_emp := coalesce(v_emp, p_id);
  end if;
  if v_periodo is not null and p_aba.tipo in ('matriz', 'empresas') then
    select public.contabil_v(dados -> p_coluna.chave) into v from public.contabil_valores
     where aba_id = p_aba.id and contabil_empresa_id = v_emp and periodo = v_periodo;
  elsif p_aba.tipo = 'matriz' then
    if p_coluna.campo_empresa is not null then
      execute format('select to_jsonb(%I) from public.contabil_empresas where id = $1', p_coluna.campo_empresa) into v using p_id;
    else
      select public.contabil_v(dados -> p_coluna.chave) into v from public.contabil_empresas where id = p_id;
    end if;
  else
    select public.contabil_v(dados -> p_coluna.chave) into v from public.contabil_linhas
     where aba_id = p_aba.id and (id = p_id or contabil_empresa_id = p_id) limit 1;
  end if;
  return case when v is null or jsonb_typeof(v) = 'null' or nullif(btrim(v #>> '{}'), '') is null then null else v end;
end;
$$;
revoke all on function public.contabil_valor_atual(public.contabil_abas, uuid, public.contabil_colunas, text) from public, anon, authenticated;

/**
 * Preenche várias empresas (p_ids: ids das linhas da tela) e várias colunas
 * (p_valores: {coluna: valor}; null = deixar em branco) no mês p_competencia.
 * Colunas por período gravam no mês/trimestre/ano daquele mês; colunas fixas
 * (cadastro) gravam no cadastro — a tela manda essas só uma vez.
 * Devolve {alteradas, iguais, mantidas, sem_acesso, formulas, erros[]}:
 *   alteradas  = células que mudaram;
 *   iguais     = já tinham exatamente esse valor;
 *   mantidas   = já tinham outro valor e "só vazias" estava ligado;
 *   sem_acesso = linhas fora do acesso da pessoa (não gravadas);
 *   formulas   = alguma linha atingida tem fórmula (a tela recalcula).
 */
create or replace function public.contabil_preencher(
  p_aba text,
  p_competencia text,
  p_ids uuid[],
  p_valores jsonb,
  p_somente_vazias boolean default false
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_acesso jsonb := public.contabil_acesso_efetivo();
  v_aba public.contabil_abas;
  c public.contabil_colunas;
  k record;
  v_valor jsonb;
  v_periodo text;
  v_emps uuid[] := '{}';
  v_linhas uuid[] := '{}';
  v_alteradas int := 0;
  v_iguais int := 0;
  v_mantidas int := 0;
  v_sem_acesso int := 0;
  v_n int;
  v_m int;
  v_atual jsonb;
  v_formulas boolean := false;
  v_erros jsonb := '[]'::jsonb;
  v_id uuid;
begin
  perform public.contabil_competencia_ok(p_competencia);
  if p_ids is null or cardinality(p_ids) = 0 then
    return jsonb_build_object('alteradas', 0, 'iguais', 0, 'mantidas', 0, 'sem_acesso', 0, 'formulas', false, 'erros', '[]'::jsonb);
  end if;
  if cardinality(p_ids) > 3000 then
    raise exception 'Lote grande demais (até 3.000 linhas por vez).' using errcode = '22023';
  end if;
  if jsonb_typeof(p_valores) <> 'object' or (select count(*) from jsonb_object_keys(p_valores)) not between 1 and 60 then
    raise exception 'Escolha de 1 a 60 colunas.' using errcode = '22023';
  end if;

  select * into v_aba from public.contabil_abas where id = p_aba;
  if not found or not public.contabil_aba_visivel(v_aba, v_acesso) or v_aba.tipo not in ('matriz', 'empresas', 'lista') then
    raise exception 'Aba não encontrada ou sem acesso.' using errcode = '42501';
  end if;
  if not coalesce((v_acesso ->> 'pode_editar')::boolean, false) then
    raise exception 'Você não pode alterar esta planilha.' using errcode = '42501';
  end if;

  -- Linhas da tela → empresas (colunas por período) e linhas (cadastro), só as do acesso da pessoa.
  if v_aba.tipo in ('matriz', 'empresas') then
    select coalesce(array_agg(distinct e.id), '{}') into v_emps
      from unnest(p_ids) x
      left join public.contabil_linhas li on li.id = x and li.aba_id = p_aba
      join public.contabil_empresas e on e.id = coalesce(li.contabil_empresa_id, x)
     where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);
    select coalesce(array_agg(distinct x), '{}') into v_linhas
      from unnest(p_ids) x
      left join public.contabil_linhas li on li.id = x and li.aba_id = p_aba
      join public.contabil_empresas e on e.id = coalesce(li.contabil_empresa_id, x)
     where public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso);
  else
    select coalesce(array_agg(distinct li.id), '{}') into v_linhas
      from unnest(p_ids) x
      join public.contabil_linhas li on li.id = x and li.aba_id = p_aba
      left join public.contabil_empresas e on e.id = li.contabil_empresa_id
     where case when li.contabil_empresa_id is not null then public.contabil_empresa_visivel(e.responsavel, e.id, v_acesso)
                else coalesce((v_acesso ->> 'admin')::boolean, false) or v_acesso ->> 'linhas_modo' = 'todas' end;
  end if;
  v_sem_acesso := (select count(distinct x) from unnest(p_ids) x) - cardinality(v_linhas);

  for k in select * from jsonb_each(p_valores) loop
    select * into c from public.contabil_colunas_visiveis(p_aba, v_acesso) x where x.chave = k.key;
    if not found then
      v_erros := v_erros || jsonb_build_object('coluna', k.key, 'erro', 'Coluna não encontrada ou oculta para você.');
      continue;
    end if;
    if coalesce((v_acesso -> 'colunas_leitura' -> p_aba) ? c.chave, false) or c.tipo in ('soma', 'prazo', 'referencia', 'acumulado') then
      v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro', 'Coluna só para leitura.');
      continue;
    end if;
    if c.tipo = 'segredo' then
      v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro', 'Senhas não entram no preenchimento em lote.');
      continue;
    end if;
    v_valor := case when k.value is null or jsonb_typeof(k.value) = 'null' or nullif(btrim(k.value #>> '{}'), '') is null then null else k.value end;
    if v_valor is not null and jsonb_typeof(v_valor) not in ('string', 'number') then
      v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro', 'Valor inválido (fórmulas não entram no lote).');
      continue;
    end if;
    if length(coalesce(v_valor #>> '{}', '')) > 5000 then
      v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro', 'Texto muito longo (máximo de 5.000 caracteres).');
      continue;
    end if;

    if c.escopo in ('mensal', 'trimestral', 'anual') and v_aba.tipo in ('matriz', 'empresas') then
      -- Coluna por período: tudo de uma vez em contabil_valores.
      if public.contabil_mes_travado(p_competencia) then
        v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'erro',
          format('O mês %s/%s está travado: peça ao administrador do Contábil para destravar.', substr(p_competencia, 6, 2), left(p_competencia, 4)));
        continue;
      end if;
      v_periodo := public.contabil_periodo(c.escopo, p_competencia);

      select count(*) filter (where atual is not distinct from v_valor or (v_valor is null and atual is null)),
             count(*) filter (where p_somente_vazias and atual is not null and atual is distinct from v_valor)
        into v_m, v_n
        from (
          select case when nullif(btrim(coalesce(public.contabil_v(v.dados -> c.chave) #>> '{}', '')), '') is null then null
                      else public.contabil_v(v.dados -> c.chave) end as atual
            from unnest(v_emps) e
            left join public.contabil_valores v on v.aba_id = p_aba and v.contabil_empresa_id = e and v.periodo = v_periodo
        ) s;
      v_mantidas := v_mantidas + coalesce(v_n, 0);
      v_iguais := v_iguais + coalesce(v_m, 0);

      if v_valor is null then
        if not p_somente_vazias then
          update public.contabil_valores v set dados = v.dados - c.chave
           where v.aba_id = p_aba and v.periodo = v_periodo and v.contabil_empresa_id = any(v_emps) and v.dados ? c.chave;
          get diagnostics v_n = row_count;
          v_alteradas := v_alteradas + v_n;
        end if;
      else
        insert into public.contabil_valores as v (aba_id, contabil_empresa_id, periodo, dados)
        select p_aba, e, v_periodo, jsonb_build_object(c.chave, v_valor) from unnest(v_emps) e
        on conflict (aba_id, contabil_empresa_id, periodo) do update
          set dados = jsonb_set(v.dados, array[c.chave], v_valor)
          where v.dados -> c.chave is distinct from v_valor
            and (not p_somente_vazias or nullif(btrim(coalesce(public.contabil_v(v.dados -> c.chave) #>> '{}', '')), '') is null);
        get diagnostics v_n = row_count;
        v_alteradas := v_alteradas + v_n;
      end if;

      if not v_formulas then
        v_formulas := exists (
          select 1 from public.contabil_valores v, jsonb_each(v.dados) d
           where v.aba_id = p_aba and v.periodo = v_periodo and v.contabil_empresa_id = any(v_emps)
             and jsonb_typeof(d.value) = 'object' and d.value ? 'f');
      end if;
    else
      -- Coluna fixa (cadastro) ou aba de lista: célula a célula, pelas regras de contabil_salvar.
      foreach v_id in array v_linhas loop
        v_atual := public.contabil_valor_atual(v_aba, v_id, c, p_competencia);
        if v_atual is not distinct from v_valor or (v_atual is not null and v_valor is not null and v_atual #>> '{}' = v_valor #>> '{}') then
          v_iguais := v_iguais + 1;
          continue;
        end if;
        if p_somente_vazias and v_atual is not null then
          v_mantidas := v_mantidas + 1;
          continue;
        end if;
        begin
          perform public.contabil_salvar(p_aba, case when v_aba.tipo = 'matriz' then 'empresa' else 'linha' end, v_id, c.chave,
                                         coalesce(v_valor, 'null'::jsonb), p_competencia);
          v_alteradas := v_alteradas + 1;
        exception when others then
          v_erros := v_erros || jsonb_build_object('coluna', c.rotulo, 'id', v_id, 'erro', sqlerrm);
        end;
      end loop;
      if not v_formulas then
        v_formulas := exists (
          select 1 from public.contabil_empresas e, jsonb_each(e.dados) d
           where v_aba.tipo = 'matriz' and e.id = any(v_linhas) and jsonb_typeof(d.value) = 'object' and d.value ? 'f')
          or exists (
          select 1 from public.contabil_linhas li, jsonb_each(li.dados) d
           where li.aba_id = p_aba and (li.id = any(v_linhas) or li.contabil_empresa_id = any(v_linhas))
             and jsonb_typeof(d.value) = 'object' and d.value ? 'f');
      end if;
    end if;
  end loop;

  return jsonb_build_object('alteradas', v_alteradas, 'iguais', v_iguais, 'mantidas', v_mantidas,
                            'sem_acesso', greatest(v_sem_acesso, 0), 'formulas', v_formulas, 'erros', v_erros);
end;
$$;
revoke all on function public.contabil_preencher(text, text, uuid[], jsonb, boolean) from public, anon;
grant execute on function public.contabil_preencher(text, text, uuid[], jsonb, boolean) to authenticated;

comment on function public.contabil_preencher(text, text, uuid[], jsonb, boolean) is
  'Preenchimento em lote do Contábil (várias empresas × colunas num mês), com as regras de contabil_salvar.';
