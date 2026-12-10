-- Teste das RPCs do módulo Contábil (migration 0036), rodado em 10/12/2026.
-- Executa como usuários reais (simulando o JWT) e termina com RAISE EXCEPTION,
-- que desfaz tudo — nenhuma alteração fica no banco. A mensagem do erro é o resultado.
-- Ajuste os ids antes de rodar em outro ambiente:
--   sem    = alguém SEM a tela do Contábil
--   membro = alguém com a tela do Contábil (fica restrito à LUZIA e à matriz durante o teste)
--   adm    = administrador geral (só define o acesso do membro)

do $$
declare
  sem    uuid := 'fdb01418-ce9b-4b7e-8685-9c805c2f64d9';
  membro uuid := 'e82f4724-a611-4cbe-8d04-2dbfdb8b34e9';
  adm    uuid := '4c15dc3c-e7e1-49d5-a87e-5df86d14512a';
  r text[] := '{}';
  j jsonb; n int; v_luzia uuid; v_outra uuid; v_leg_outra uuid; v_id uuid;
begin
  select id into v_luzia from public.contabil_empresas where upper(trim(responsavel)) = 'LUZIA' limit 1;
  select id, empresa_id into v_outra, v_leg_outra from public.contabil_empresas
   where upper(trim(coalesce(responsavel, ''))) <> 'LUZIA' and empresa_id is not null limit 1;

  -- ================= Sem a tela do Contábil =================
  perform set_config('request.jwt.claims', json_build_object('sub', sem, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin j := public.contabil_ficha(v_luzia); r := r || format('FALHA? sem: ficha=%s', coalesce(left(j::text, 40), 'null')); exception when others then r := r || 'ok: sem tela não abre ficha'::text; end;
  j := public.contabil_resumo();
  r := r || format('sem: resumo=%s (esperado null)', coalesce(j::text, 'null'));
  j := public.contabil_busca('ltda');
  r := r || format('sem: busca=%s (esperado [] ou null)', coalesce(jsonb_array_length(j)::text, 'null'));
  r := r || format('sem: id_da_legalizacao=%s (esperado null)', coalesce(public.contabil_id_da_legalizacao(v_leg_outra)::text, 'null'));
  select count(*) into n from public.contabil_tabelas();
  r := r || format('sem: tabelas=%s (esperado 0 se também não tem Ferramentas)', n);

  -- ================= Admin geral restringe o membro =================
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.contabil_definir_acesso(membro, jsonb_build_object(
    'abas', jsonb_build_array('fechamento'),
    'colunas_ocultas', jsonb_build_object('fechamento', jsonb_build_array('rbt12')),
    'linhas_modo', 'responsavel', 'linhas_responsaveis', jsonb_build_array('LUZIA'),
    'pode_editar', false, 'pode_criar', false, 'pode_excluir', false, 'pode_exportar', false, 'ver_segredos', false));

  -- ================= Membro restrito =================
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', membro, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.contabil_ficha(v_luzia);
  r := r || format('membro: ficha LUZIA abas=%s (esperado 1)', jsonb_array_length(j->'abas'));
  select count(*) into n from jsonb_array_elements(j->'abas') a, jsonb_array_elements(a->'linhas') l where l->'dados' ? 'rbt12';
  r := r || format('membro: rbt12 na ficha=%s (esperado 0)', n);
  select count(*) into n from jsonb_array_elements(j->'abas') a, jsonb_array_elements(a->'colunas') c where c->>'chave' = 'rbt12';
  r := r || format('membro: coluna rbt12 listada=%s (esperado 0)', n);
  select count(*) into n from jsonb_array_elements(j->'historico') h, jsonb_array_elements(h->'mudancas') m where m->>'chave' = 'rbt12';
  r := r || format('membro: rbt12 no histórico=%s (esperado 0)', n);
  begin j := public.contabil_ficha(v_outra); r := r || format('FALHA? membro abriu ficha de outra carteira: %s', coalesce(left(j::text, 40), 'null')); exception when others then r := r || 'ok: membro não abre ficha fora da carteira'::text; end;
  v_id := public.contabil_id_da_legalizacao(v_leg_outra);
  r := r || format('membro: id_da_legalizacao fora da carteira=%s (esperado null)', coalesce(v_id::text, 'null'));
  select count(*) into n from jsonb_array_elements(coalesce(public.contabil_busca('a'), '[]'::jsonb)) x
   where not exists (select 1 from public.contabil_empresas e where e.id = (x->>'id')::uuid and upper(trim(e.responsavel)) = 'LUZIA');
  r := r || format('membro: resultados da busca fora da LUZIA=%s (esperado 0)', n);
  j := public.contabil_resumo();
  r := r || format('membro: resumo carteira=%s base=%s', j->>'carteira', j->>'base');

  raise exception E'RESULTADO (tudo desfeito):\n%', array_to_string(r, E'\n');
end $$;
