-- Teste do monitoramento de atividade (migration 0038), rodado em 17/12/2026.
-- Executa como usuários reais (simulando o JWT) e termina com RAISE EXCEPTION,
-- que desfaz tudo — nenhuma alteração fica no banco. A mensagem do erro é o resultado.
-- Ajuste os ids antes de rodar em outro ambiente:
--   membro = colaboradora (não administradora)
--   outra  = outra colaboradora (para testar sessão alheia)
--   adm    = administrador geral
--
-- Resultado de 17/12/2026 (todas as linhas como esperado):
--   membro: pulso={"ok": true}
--   membro: lê eventos direto=0 / lê minutos direto=0
--   ok: não insere direto / ok: colaboradora não lê o monitoramento / ok: colaboradora não lê registros
--   membro: pulso na sessão de outra pessoa={"nova": true}
--   ok: anon não inicia sessão
--   adm: resumo da colaboradora com 1 clique/1 tela/login=1
--   adm: online agora=1   adm: dia ... ip=200.1.2.3   adm: logins falhos=1

do $$
declare
  membro uuid := 'c8d3bd64-1707-4ff0-8f73-cf4ab2fba356';
  outra  uuid := 'b8d25495-64db-4a03-900d-b4d992b6b84d';
  adm    uuid := '4c15dc3c-e7e1-49d5-a87e-5df86d14512a';
  r text[] := '{}'; j jsonb; n int; s1 uuid; s2 uuid;
begin
  -- ================= Colaboradora (não admin) =================
  perform set_config('request.jwt.claims', json_build_object('sub', membro, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', '{"x-forwarded-for": "200.1.2.3, 10.0.0.1"}', true);
  execute 'set local role authenticated';
  s1 := public.atividade_iniciar('{"login": true, "rota": "/contabil", "navegador": "Chrome 131", "sistema": "Windows", "dispositivo": "computador"}');
  -- O tipo "hack" deve ser ignorado (só pagina/clique/erro entram pelo pulso).
  j := public.atividade_pulso(s1, 3::smallint, 30, '/contabil?mes=2026-12', '[{"tipo":"pagina","rota":"/contabil","rotulo":"Planilha Contábil"},{"tipo":"clique","rota":"/contabil","rotulo":"Exportar"},{"tipo":"hack","rota":"x"}]');
  r := r || format('membro: pulso=%s', j);
  select count(*) into n from public.atividade_eventos;
  r := r || format('membro: lê eventos direto=%s (esperado 0)', n);
  select count(*) into n from public.atividade_minutos;
  r := r || format('membro: lê minutos direto=%s (esperado 0)', n);
  begin insert into public.atividade_eventos (usuario_id, tipo) values (outra, 'login'); r := r || 'FALHA: inseriu direto'::text;
  exception when others then r := r || 'ok: não insere direto'::text; end;
  begin j := public.monitor_resumo(current_date, current_date); r := r || 'FALHA: leu resumo'::text;
  exception when others then r := r || 'ok: colaboradora não lê o monitoramento'::text; end;
  begin j := public.monitor_registros(current_date, current_date); r := r || 'FALHA: leu registros'::text;
  exception when others then r := r || 'ok: colaboradora não lê registros'::text; end;

  -- ================= Sessão de outra pessoa =================
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', outra, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  s2 := public.atividade_iniciar('{"rota": "/inicio"}');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', membro, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.atividade_pulso(s2, 3::smallint, 30, '/x', '[]');
  r := r || format('membro: pulso na sessão de outra pessoa=%s (esperado nova=true)', j);
  perform public.atividade_encerrar(s1, 'logout');

  -- ================= Anônimo (tela de login) =================
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  execute 'set local role anon';
  perform public.atividade_login_falhou('luzia.teste@exemplo.com', 'teste');
  perform public.atividade_login_falhou('nao é email', null);
  begin perform public.atividade_iniciar('{}'); r := r || 'FALHA: anon iniciou'::text;
  exception when others then r := r || 'ok: anon não inicia sessão'::text; end;

  -- ================= Administrador =================
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.monitor_resumo(current_date - 7, current_date);
  select count(*) into n from jsonb_array_elements(j->'pessoas') p where (p->>'id')::uuid = membro and (p->>'cliques')::int = 1 and (p->>'paginas')::int = 1 and (p->>'logins')::int >= 1;
  r := r || format('adm: resumo da colaboradora com 1 clique/1 tela/login=%s (esperado 1)', n);
  r := r || format('adm: minutos ativos da colaboradora=%s', (select p->>'ativos' from jsonb_array_elements(j->'pessoas') p where (p->>'id')::uuid = membro));
  j := public.monitor_agora();
  r := r || format('adm: online agora=%s (esperado 1: a outra; a colaboradora saiu)', jsonb_array_length(j));
  j := public.monitor_pessoa_dia(membro, (now() at time zone 'America/Sao_Paulo')::date);
  r := r || format('adm: dia minutos=%s sessoes=%s eventos=%s ip=%s', jsonb_array_length(j->'minutos'), jsonb_array_length(j->'sessoes'), jsonb_array_length(j->'eventos'), j->'sessoes'->0->>'ip');
  j := public.monitor_registros(current_date - 1, current_date, null, null, array['login_falhou'], null, null, 50);
  r := r || format('adm: logins falhos=%s email=%s', jsonb_array_length(j->'itens'), j->'itens'->0->'detalhe'->>'email');
  j := public.monitor_registros(current_date - 60, current_date, null, 'contabil', null, null, null, 20);
  r := r || format('adm: registros contabil=%s mais=%s', jsonb_array_length(j->'itens'), j->>'mais');
  j := public.monitor_alertas(current_date - 60, current_date);
  r := r || format('adm: alertas=%s', jsonb_array_length(j));
  j := public.monitor_pessoa_aparelhos(membro);
  r := r || format('adm: aparelhos=%s ips=%s', jsonb_array_length(j->'aparelhos'), jsonb_array_length(j->'ips'));
  select count(*) into n from public.atividade_eventos;
  r := r || format('adm: lê eventos direto=%s', n);
  raise exception E'RESULTADO (tudo desfeito):\n%', array_to_string(r, E'\n');
end $$;
