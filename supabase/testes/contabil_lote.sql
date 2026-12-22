-- Teste do preenchimento em lote do Contábil (migration 0039).
-- Executa como usuários reais (simulando o JWT) num mês futuro sem dados
-- (2030) e termina com RAISE EXCEPTION, que desfaz tudo — nada fica no banco.
-- A mensagem do erro é o resultado. Ajuste os ids antes de rodar em outro
-- ambiente:
--   colab = colaboradora do Contábil com acesso só às empresas dela
--   adm   = administrador geral
--   fora  = pessoa ativa sem a tela do Contábil
--
-- Resultado de 22/12/2026 (todas as linhas como esperado):
--   colab 2030-01 OK: alteradas=6 sem_acesso=2 erros=0   (3 empresas dela × 2 colunas; 2 de outra pessoa ignoradas)
--   colab repete: alteradas=0 iguais=3
--   colab só vazias NA: alteradas=0 mantidas=3
--   colab 2030-02: alteradas=3
--   colab mês travado: alteradas=0 erro=O mês 03/2030 está travado…
--   colab apaga: alteradas=3
--   ok: colab senhas recusado (Aba não encontrada ou sem acesso.)
--   banco: conc_impostos em 2030-01 = 3 · conc_dre depois de apagar = 0 · empresas de outra pessoa tocadas = 0
--   auditoria: 12 registros
--   ok: sem tela recusado
--   adm fechamento: alteradas=5 sem_acesso=0
--   adm cadastro ie (só vazias): alteradas=0 mantidas=1

do $$
declare
  colab uuid := 'b8d25495-64db-4a03-900d-b4d992b6b84d';
  adm   uuid := '4c15dc3c-e7e1-49d5-a87e-5df86d14512a';
  fora  uuid;
  minhas uuid[];
  outras uuid[];
  r text[] := '{}';
  j jsonb;
  v_cad text;
  n int;
begin
  select array_agg(id) into minhas from (
    select e.id from public.contabil_empresas e, public.contabil_acessos a
     where a.usuario_id = colab and upper(btrim(e.responsavel)) = any(select upper(btrim(x)) from unnest(a.linhas_responsaveis) x)
     order by e.razao_social limit 3) s;
  select array_agg(id) into outras from (
    select e.id from public.contabil_empresas e, public.contabil_acessos a
     where a.usuario_id = colab and not (upper(btrim(coalesce(e.responsavel, ''))) = any(select upper(btrim(x)) from unnest(a.linhas_responsaveis) x))
     order by e.razao_social limit 2) s;
  select p.id into fora from public.profiles p
   where p.ativo and p.role <> 'admin'
     and not exists (select 1 from public.usuario_permissoes up where up.usuario_id = p.id and up.chave = 'tela.contabil')
   limit 1;
  select chave into v_cad from public.contabil_colunas
   where aba_id = 'fechamento' and coalesce(escopo, 'cadastro') = 'cadastro' and campo_empresa is null
     and tipo in ('texto', 'status', 'lista') and not oculta order by ordem limit 1;
  -- Mês de teste travado (2030-03), para conferir a recusa.
  insert into public.contabil_competencias (competencia, travada) values ('2030-03', true)
  on conflict (competencia) do update set travada = true;

  -- ================= Colaboradora =================
  perform set_config('request.jwt.claims', json_build_object('sub', colab, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.contabil_preencher('fechamento', '2030-01', minhas || outras, '{"conc_dre": "OK", "conc_impostos": "OK"}', false);
  r := r || format('colab 2030-01 OK: alteradas=%s sem_acesso=%s erros=%s', j ->> 'alteradas', j ->> 'sem_acesso', jsonb_array_length(j -> 'erros'));
  j := public.contabil_preencher('fechamento', '2030-01', minhas, '{"conc_dre": "OK"}', false);
  r := r || format('colab repete: alteradas=%s iguais=%s', j ->> 'alteradas', j ->> 'iguais');
  j := public.contabil_preencher('fechamento', '2030-01', minhas, '{"conc_dre": "NA"}', true);
  r := r || format('colab só vazias NA: alteradas=%s mantidas=%s', j ->> 'alteradas', j ->> 'mantidas');
  j := public.contabil_preencher('fechamento', '2030-02', minhas, '{"conc_dre": "OK"}', false);
  r := r || format('colab 2030-02: alteradas=%s', j ->> 'alteradas');
  j := public.contabil_preencher('fechamento', '2030-03', minhas, '{"conc_dre": "OK"}', false);
  r := r || format('colab mês travado: alteradas=%s erro=%s', j ->> 'alteradas', left(j -> 'erros' -> 0 ->> 'erro', 30));
  j := public.contabil_preencher('fechamento', '2030-01', minhas, '{"conc_dre": null}', false);
  r := r || format('colab apaga: alteradas=%s', j ->> 'alteradas');
  begin
    j := public.contabil_preencher('senhas', '2030-01', minhas, '{"x": "1"}', false);
    r := r || format('colab senhas: erros=%s', j -> 'erros');
  exception when others then r := r || ('ok: colab senhas recusado (' || left(sqlerrm, 40) || ')'); end;
  execute 'reset role';

  -- Conferência como dono do banco: o que ficou em 2030-01/02.
  select count(*) into n from public.contabil_valores where aba_id = 'fechamento' and periodo = '2030-01' and dados ? 'conc_impostos';
  r := r || format('banco: conc_impostos em 2030-01 = %s (esperado %s)', n, cardinality(minhas));
  select count(*) into n from public.contabil_valores where aba_id = 'fechamento' and periodo = '2030-01' and dados ? 'conc_dre';
  r := r || format('banco: conc_dre em 2030-01 depois de apagar = %s', n);
  select count(*) into n from public.contabil_valores where aba_id = 'fechamento' and periodo in ('2030-01', '2030-02') and contabil_empresa_id = any(outras);
  r := r || format('banco: empresas de outra pessoa tocadas = %s', n);
  select count(*) into n from public.audit_logs where tabela = 'contabil_valores' and created_at = now();
  r := r || format('auditoria: %s registros', n);

  -- ================= Sem a tela do Contábil =================
  if fora is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', fora, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      j := public.contabil_preencher('fechamento', '2030-01', minhas, '{"conc_dre": "OK"}', false);
      r := r || 'FALHA: sem tela gravou';
    exception when others then r := r || ('ok: sem tela recusado (' || left(sqlerrm, 40) || ')'); end;
    execute 'reset role';
  end if;

  -- ================= Administrador =================
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.contabil_preencher('fechamento', '2030-01', minhas || outras, '{"fechamento": "ENCERRADO"}', false);
  r := r || format('adm fechamento: alteradas=%s sem_acesso=%s', j ->> 'alteradas', j ->> 'sem_acesso');
  if v_cad is not null then
    j := public.contabil_preencher('fechamento', '2030-01', minhas[1:1], jsonb_build_object(v_cad, 'TESTE LOTE'), true);
    r := r || format('adm cadastro %s (só vazias): alteradas=%s mantidas=%s iguais=%s erros=%s', v_cad, j ->> 'alteradas', j ->> 'mantidas', j ->> 'iguais', jsonb_array_length(j -> 'erros'));
  end if;
  execute 'reset role';

  raise exception E'RESULTADO (desfeito):\n%', array_to_string(r, E'\n');
end $$;
