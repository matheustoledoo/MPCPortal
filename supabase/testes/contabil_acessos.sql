-- Teste de acessos do Contábil (RLS e RPCs), rodado em 10/12/2026.
-- Executa como dois usuários reais (simulando o JWT) e termina com RAISE EXCEPTION,
-- que desfaz tudo — nenhuma alteração fica no banco. A mensagem do erro é o resultado.
-- Ajuste os ids de `membro` (alguém com tela.contabil) e `admc` (usuário que vira
-- administrador do Contábil durante o teste) antes de rodar em outro ambiente.

do $$
declare
  membro uuid := 'e82f4724-a611-4cbe-8d04-2dbfdb8b34e9';   -- gestora da Legalização com a tela do Contábil
  admc   uuid := 'fdb01418-ce9b-4b7e-8685-9c805c2f64d9';   -- colaborador que vira administrador do Contábil no teste
  r text[] := '{}';
  j jsonb; n int; t text; ok boolean; v_emp uuid; v_leg uuid; v_linha uuid;
begin
  -- Preparação (como postgres): o usuário `admc` vira administrador do Contábil.
  insert into public.usuario_permissoes (usuario_id, chave) values (admc, 'tela.contabil'), (admc, 'dados.contabil.admin') on conflict do nothing;

  -- ================= Membro sem configuração (acesso padrão) =================
  perform set_config('request.jwt.claims', json_build_object('sub', membro, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.contabil_acesso_efetivo();
  r := r || format('padrao: admin=%s editar=%s criar=%s segredos=%s', j->>'admin', j->>'pode_editar', j->>'pode_criar', j->>'ver_segredos');
  select count(*) into n from jsonb_array_elements(public.contabil_minhas_abas());
  r := r || format('padrao: abas visiveis=%s (esperado 8, sem senhas)', n);
  begin perform public.contabil_planilha('senhas'); r := r || 'FALHA: padrao abriu senhas'::text; exception when others then r := r || 'ok: padrao não abre senhas'::text; end;
  select count(*) into n from public.contabil_empresas;  -- RLS: leitura direta bloqueada
  r := r || format('padrao: select direto em contabil_empresas=%s (esperado 0)', n);
  begin perform public.contabil_membros(); select jsonb_array_length(public.contabil_membros()) into n; r := r || format('padrao: membros=%s (esperado 0)', n); exception when others then r := r || 'ok: membros negado'::text; end;
  begin perform public.contabil_definir_acesso(membro, '{}'::jsonb); r := r || 'FALHA: membro definiu acesso'::text; exception when others then r := r || 'ok: membro não define acesso'::text; end;
  begin perform public.contabil_incluir_empresa('{"razao_social":"TESTE"}'::jsonb, null); r := r || 'FALHA: padrao incluiu empresa'::text; exception when others then r := r || 'ok: padrao não inclui empresa'::text; end;
  begin
    insert into public.contabil_colunas (aba_id, chave, rotulo) values ('fechamento', 'teste_x', 'Teste');
    r := r || 'FALHA: membro criou coluna'::text;
  exception when others then r := r || 'ok: membro não cria coluna (RLS)'::text; end;
  j := public.contabil_planilha('fechamento');
  r := r || format('padrao: fechamento linhas=%s colunas=%s', jsonb_array_length(j->'linhas'), jsonb_array_length(j->'colunas'));

  -- ================= Administrador do Contábil =================
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', admc, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := r || format('admc: sou_admin=%s', public.contabil_sou_admin());
  select jsonb_array_length(public.contabil_membros()) into n;
  r := r || format('admc: membros=%s', n);
  perform public.contabil_definir_acesso(membro, jsonb_build_object(
    'abas', jsonb_build_array('fechamento', 'faturamento', 'senhas'),
    'colunas_ocultas', jsonb_build_object('fechamento', jsonb_build_array('rbt12')),
    'colunas_leitura', jsonb_build_object('fechamento', jsonb_build_array('ecd')),
    'linhas_modo', 'responsavel', 'linhas_responsaveis', jsonb_build_array('LUZIA'),
    'pode_editar', true, 'pode_criar', false, 'pode_excluir', false, 'pode_exportar', false, 'ver_segredos', false));
  r := r || 'admc: definiu acesso do membro'::text;
  j := public.contabil_planilha('senhas');
  select count(*) into n from jsonb_array_elements(j->'linhas') x where x->'dados' ? 'senha';
  r := r || format('admc: senhas com valor=%s', n);

  -- ================= Membro restrito =================
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', membro, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.contabil_planilha('fechamento');
  select count(*) into n from jsonb_array_elements(j->'linhas') x where x->>'responsavel' is distinct from 'LUZIA';
  r := r || format('restrito: linhas=%s fora de LUZIA=%s (esperado 97 e 0)', jsonb_array_length(j->'linhas'), n);
  select count(*) into n from jsonb_array_elements(j->'colunas') c where c->>'chave' = 'rbt12';
  r := r || format('restrito: coluna rbt12 presente=%s (esperado 0)', n);
  select count(*) into n from jsonb_array_elements(j->'linhas') x where x->'dados' ? 'rbt12';
  r := r || format('restrito: linhas com rbt12 nos dados=%s (esperado 0)', n);
  select (c->>'somente_leitura')::boolean into ok from jsonb_array_elements(j->'colunas') c where c->>'chave' = 'ecd';
  r := r || format('restrito: ecd somente_leitura=%s', ok);
  select (x->>'id')::uuid into v_emp from jsonb_array_elements(j->'linhas') x limit 1;
  begin perform public.contabil_salvar('fechamento', 'empresa', v_emp, 'ecd', '"OK"'::jsonb); r := r || 'FALHA: salvou coluna só leitura'::text; exception when others then r := r || 'ok: não salva coluna só leitura'::text; end;
  begin perform public.contabil_salvar('fechamento', 'empresa', v_emp, 'rbt12', '1'::jsonb); r := r || 'FALHA: salvou coluna oculta'::text; exception when others then r := r || 'ok: não salva coluna oculta'::text; end;
  perform public.contabil_salvar('fechamento', 'empresa', v_emp, 'obs', '"teste de gravação"'::jsonb);
  r := r || 'ok: salvou coluna liberada'::text;
  perform public.contabil_definir_categoria(v_emp, 'suspensa');
  r := r || 'ok: mudou situação de empresa visível'::text;
  begin perform public.contabil_planilha('lucros_reinf'); r := r || 'FALHA: abriu aba não liberada'::text; exception when others then r := r || 'ok: não abre aba não liberada'::text; end;
  j := public.contabil_planilha('senhas');
  select count(*) into n from jsonb_array_elements(j->'linhas') x where x->'dados'->>'senha' is not null and x->'dados'->>'senha' <> '••••••';
  r := r || format('restrito: senhas em claro=%s (esperado 0)', n);
  select (x->>'linha_id')::uuid into v_linha from jsonb_array_elements(j->'linhas') x where x->'dados' ? 'senha' limit 1;
  if v_linha is not null then
    begin perform public.contabil_revelar('senhas', v_linha, 'senha'); r := r || 'FALHA: revelou senha'::text; exception when others then r := r || 'ok: não revela senha'::text; end;
  else r := r || 'info: nenhuma senha visível para LUZIA'::text; end if;

  -- ================= Pendência vinda da Legalização =================
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  insert into public.legalizacao_empresas (razao_social, cnpj) values ('EMPRESA TESTE CONTABIL LTDA', '11222333000181') returning id into v_leg;
  select count(*) into n from public.notificacoes where chave = 'contabil_pendencia:' || v_leg::text;
  r := r || format('pendência: notificações criadas=%s', n);
  perform set_config('request.jwt.claims', json_build_object('sub', admc, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.contabil_pendencias() p where p.id = v_leg;
  r := r || format('pendência: listada=%s', n);
  v_emp := public.contabil_incluir_empresa('{"codigo":"9999","categoria":"ativa","dados":{"prioridade":"P4"}}'::jsonb, v_leg);
  select count(*) into n from public.contabil_pendencias() p where p.id = v_leg;
  r := r || format('pendência: após incluir listada=%s (esperado 0)', n);
  execute 'reset role';
  select count(*) into n from public.notificacoes where chave = 'contabil_pendencia:' || v_leg::text and concluida_em is null;
  r := r || format('pendência: notificações abertas=%s (esperado 0)', n);
  select empresa_id = v_leg into ok from public.contabil_empresas where id = v_emp;
  r := r || format('pendência: ligada à Legalização=%s', ok);

  raise exception 'RESULTADO (tudo desfeito): %', array_to_string(r, E'\n');
end $$;
