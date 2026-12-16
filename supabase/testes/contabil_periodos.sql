-- Teste do Contábil por mês (migration 0037), rodado em 16/12/2026.
-- Executa como usuários reais (simulando o JWT) e termina com RAISE EXCEPTION,
-- que desfaz tudo — nenhuma alteração fica no banco. A mensagem do erro é o resultado.
-- Ajuste os ids antes de rodar em outro ambiente:
--   membro = colaboradora do Contábil (não administradora)
--   outra  = outra colaboradora do Contábil (destino da substituição)
--   adm    = administrador geral

do $$
declare
  membro uuid := 'c8d3bd64-1707-4ff0-8f73-cf4ab2fba356';
  outra  uuid := 'b8d25495-64db-4a03-900d-b4d992b6b84d';
  adm    uuid := '4c15dc3c-e7e1-49d5-a87e-5df86d14512a';
  r text[] := '{}';
  j jsonb; n int; t text; v_emp uuid; v_qtd int;
begin
  select id into v_emp from public.contabil_empresas where responsavel_id = membro and categoria = 'ativa' order by razao_social limit 1;
  select count(*) into v_qtd from public.contabil_empresas where responsavel_id = membro;

  -- ================= Colaboradora (não admin) =================
  perform set_config('request.jwt.claims', json_build_object('sub', membro, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.contabil_valores;
  r := r || format('membro: leitura direta de contabil_valores=%s (esperado 0: só pelas RPCs)', n);
  begin perform public.contabil_travar_mes('2030-01', true, null); r := r || 'FALHA: membro travou mês'::text;
  exception when others then r := r || 'ok: membro não trava mês'::text; end;
  begin perform public.contabil_transferir_carteira(membro, jsonb_build_object(v_emp, outra), true); r := r || 'FALHA: membro substituiu funções'::text;
  exception when others then r := r || 'ok: membro não substitui funções'::text; end;
  -- Cada mês tem a própria planilha: gravar em 2030-01 não aparece em 2030-02.
  perform public.contabil_salvar('fechamento', 'empresa', v_emp, 'fechamento', to_jsonb('EM ANDAMENTO'::text), '2030-01');
  j := public.contabil_planilha('fechamento', '2030-01');
  select l->'dados'->>'fechamento' into t from jsonb_array_elements(j->'linhas') l where (l->>'id')::uuid = v_emp;
  r := r || format('membro: 2030-01 fechamento=%s (esperado EM ANDAMENTO)', t);
  j := public.contabil_planilha('fechamento', '2030-02');
  select count(*) into n from jsonb_array_elements(j->'linhas') l where (l->>'id')::uuid = v_emp and l->'dados' ? 'fechamento';
  r := r || format('membro: 2030-02 começa zerado=%s (esperado 0)', n);
  -- Fórmula: guarda {f, v} e devolve o valor + a fórmula.
  perform public.contabil_salvar('fechamento', 'empresa', v_emp, 'fechamento', jsonb_build_object('f', '=SE(1=1;"ENCERRADO";"")', 'v', 'ENCERRADO'), '2030-02');
  j := public.contabil_planilha('fechamento', '2030-02');
  select count(*) into n from jsonb_array_elements(j->'linhas') l
   where (l->>'id')::uuid = v_emp and l->'dados'->>'fechamento' = 'ENCERRADO' and l->'formulas' ? 'fechamento';
  r := r || format('membro: fórmula gravada com valor=%s (esperado 1)', n);

  -- ================= Admin trava o mês e substitui funções =================
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.contabil_travar_mes('2030-01', true, 'teste');
  j := public.contabil_planilha('fechamento', '2030-01');
  r := r || format('adm: 2030-01 travada=%s (esperado true)', j->>'travada');

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', membro, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin perform public.contabil_salvar('fechamento', 'empresa', v_emp, 'fechamento', to_jsonb('ENCERRADO'::text), '2030-01'); r := r || 'FALHA: gravou em mês travado'::text;
  exception when others then r := r || 'ok: mês travado recusa gravação'::text; end;

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.contabil_transferir_carteira(membro, (select jsonb_object_agg(id, outra) from public.contabil_empresas where responsavel_id = membro), true);
  r := r || format('adm: substituição total empresas=%s (esperado %s)', j->>'empresas', v_qtd);
  select count(*) into n from public.contabil_empresas where responsavel_id = membro;
  r := r || format('adm: restaram com a colaboradora=%s (esperado 0)', n);
  select count(*) into n from jsonb_array_elements(public.contabil_pessoas()) p where (p->>'id')::uuid = outra and (p->>'empresas')::int >= v_qtd;
  r := r || format('adm: destino recebeu a carteira=%s (esperado 1)', n);

  raise exception E'RESULTADO (tudo desfeito):\n%', array_to_string(r, E'\n');
end $$;
