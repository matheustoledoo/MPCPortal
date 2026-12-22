-- Teste da Legislação e ajuda (migration 0041).
-- Executa como usuários reais (simulando o JWT) e termina com RAISE
-- EXCEPTION, que desfaz tudo — nada fica no banco. A mensagem do erro é o
-- resultado. Ajuste os ids antes de rodar em outro ambiente:
--   leitor = tem só tela.legislacao
--   editor = tem dados.legislacao.editar (sem excluir)
--   gestor = tem editar e excluir
-- O "sem tela" é o leitor depois de perder a permissão (dentro do teste).
--
-- Resultado de 22/12/2026 (todas as linhas como esperado):
--   editor insere: titulo=[TESTE — norma de verificação] numero=[123/2006] uf=SP assuntos={"simples nacional"} areas={Fiscal} autor=t busca_ok=t
--   ok: editor sem excluir recusado · ok: link não http recusado
--   editor delete físico: 0 linha(s) · arquivo: editor grava=t
--   leitor vê: 1 · ok: leitor não cadastra · leitor altera: 0 linha(s)
--   arquivo: leitor lê=t grava=f · ok: leitor salvou nos favoritos
--   leitura: visualizacoes=1 data_atualizacao_mantida=t
--   gestor lixeira: excluida_por_certo=(t) · ok: item na lixeira não é alterado
--   leitor/editor veem na lixeira: 0 · gestor restaura: 1
--   sem tela vê: 0 · arquivo lê=f · outras pastas intactas: conhecimento lê=t
--   auditoria: 3 registros (inserção + lixeira + restauração)

do $$
declare
  leitor uuid := 'b8d25495-64db-4a03-900d-b4d992b6b84d';
  editor uuid := 'b87df556-e41f-4c17-8a8a-3454b48feab1';
  gestor uuid := 'e82f4724-a611-4cbe-8d04-2dbfdb8b34e9';
  v_id uuid;
  r text[] := '{}';
  n int;
  t timestamptz;
  x record;
begin
  -- ================= Editor cadastra =================
  perform set_config('request.jwt.claims', json_build_object('sub', editor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.legislacao_normas (titulo, tipo, numero, esfera, uf, assuntos, areas, ementa, conteudo, link_oficial, anexos)
  values ('  TESTE — norma de verificação  ', 'lei_complementar', ' 123/2006 ', 'estadual', 'sp',
          array['  Simples Nacional ', 'simples nacional', ''], array['Fiscal', ' Fiscal'], 'Ementa de teste',
          'Texto de teste com a palavra tributação.', 'https://exemplo.gov.br/norma', '[]')
  returning id into v_id;
  select * into x from public.legislacao_normas where id = v_id;
  r := r || format('editor insere: titulo=[%s] numero=[%s] uf=%s assuntos=%s areas=%s autor=%s busca_ok=%s',
    x.titulo, x.numero, x.uf, x.assuntos, x.areas, x.criado_por_nome is not null, x.texto_busca like '%tributacao%');

  begin
    update public.legislacao_normas set excluida_em = now() where id = v_id;
    r := r || 'ERRO: editor mandou para a lixeira'::text;
  exception when insufficient_privilege then
    r := r || 'ok: editor sem excluir recusado'::text;
  end;

  begin
    insert into public.legislacao_normas (titulo, link_oficial) values ('TESTE link', 'javascript:alert(1)');
    r := r || 'ERRO: link javascript aceito'::text;
  exception when check_violation then
    r := r || 'ok: link não http recusado'::text;
  end;

  delete from public.legislacao_normas where id = v_id;
  get diagnostics n = row_count;
  r := r || format('editor delete físico: %s linha(s) (esperado 0)', n);
  r := r || format('arquivo: editor grava=%s', public.arquivo_acesso('legislacao/' || v_id || '/a.pdf', true));

  -- ================= Leitor =================
  perform set_config('request.jwt.claims', json_build_object('sub', leitor, 'role', 'authenticated')::text, true);
  select count(*) into n from public.legislacao_normas where id = v_id;
  r := r || format('leitor vê: %s', n);
  begin
    insert into public.legislacao_normas (titulo) values ('TESTE leitor');
    r := r || 'ERRO: leitor cadastrou'::text;
  exception when insufficient_privilege then
    r := r || 'ok: leitor não cadastra'::text;
  end;
  update public.legislacao_normas set conteudo = 'alterado' where id = v_id;
  get diagnostics n = row_count;
  r := r || format('leitor altera: %s linha(s) (esperado 0)', n);
  r := r || format('arquivo: leitor lê=%s grava=%s', public.arquivo_acesso('legislacao/' || v_id || '/a.pdf', false),
                   public.arquivo_acesso('legislacao/' || v_id || '/a.pdf', true));
  insert into public.legislacao_favoritos (norma_id) values (v_id);
  r := r || 'ok: leitor salvou nos favoritos'::text;
  select updated_at into t from public.legislacao_normas where id = v_id;
  perform public.legislacao_registrar_leitura(v_id);
  select visualizacoes, updated_at = t as data_igual into x from public.legislacao_normas where id = v_id;
  r := r || format('leitura: visualizacoes=%s data_atualizacao_mantida=%s', x.visualizacoes, x.data_igual);

  -- ================= Gestor: lixeira =================
  perform set_config('request.jwt.claims', json_build_object('sub', gestor, 'role', 'authenticated')::text, true);
  update public.legislacao_normas set excluida_em = now() where id = v_id;
  select excluida_por = gestor into x from public.legislacao_normas where id = v_id;
  r := r || format('gestor lixeira: excluida_por_certo=%s', x);
  begin
    update public.legislacao_normas set titulo = 'mudou na lixeira' where id = v_id;
    r := r || 'ERRO: alterou item na lixeira'::text;
  exception when invalid_parameter_value then
    r := r || 'ok: item na lixeira não é alterado'::text;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', leitor, 'role', 'authenticated')::text, true);
  select count(*) into n from public.legislacao_normas where id = v_id;
  r := r || format('leitor vê na lixeira: %s (esperado 0)', n);
  perform set_config('request.jwt.claims', json_build_object('sub', editor, 'role', 'authenticated')::text, true);
  select count(*) into n from public.legislacao_normas where id = v_id;
  r := r || format('editor vê na lixeira: %s (esperado 0)', n);

  perform set_config('request.jwt.claims', json_build_object('sub', gestor, 'role', 'authenticated')::text, true);
  update public.legislacao_normas set excluida_em = null where id = v_id;
  select count(*) into n from public.legislacao_normas where id = v_id and excluida_em is null;
  r := r || format('gestor restaura: %s', n);

  -- ================= Sem a tela =================
  execute 'reset role';
  delete from public.usuario_permissoes where usuario_id = leitor and chave = 'tela.legislacao';
  perform set_config('request.jwt.claims', json_build_object('sub', leitor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.legislacao_normas;
  r := r || format('sem tela vê: %s · arquivo lê=%s', n, public.arquivo_acesso('legislacao/' || v_id || '/a.pdf', false));
  r := r || format('outras pastas intactas: conhecimento lê=%s', public.arquivo_acesso('conhecimento/' || v_id || '/a.pdf', false));

  execute 'reset role';
  select count(*) into n from public.audit_logs where tabela = 'legislacao_normas' and registro_id = v_id::text;
  r := r || format('auditoria: %s registros (inserção + lixeira + restauração)', n);

  raise exception E'RESULTADO (desfeito):\n%', array_to_string(r, E'\n');
end $$;
