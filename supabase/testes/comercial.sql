-- Teste do Comercial (migrations 0043 e 0044).
-- Executa como usuários reais (simulando o JWT) e termina com RAISE
-- EXCEPTION, que desfaz tudo — nada fica no banco. A mensagem do erro é o
-- resultado. Os valores são inventados para o teste; nenhum preço real do
-- escritório aparece aqui. Ajuste os ids antes de rodar em outro ambiente:
--   leitor   = recebe, dentro do teste, só tela.comercial
--   vendedor = recebe, dentro do teste, Comercial + Prospecção
--   admin    = administrador geral
--
-- Resultado de 24/12/2026 (todas as linhas como esperado):
--   sem permissão vê: servicos=0 propostas=0 painel_total=0 · ok: sem permissão não cria · ok: leitor não cria · leitor altera tabela de preços: 0 linha(s)
--   proposta: codigo_ok=t status=rascunho mensal=350.50/600.00 referencia=400.00 pontual=700.00 autor=t · ok: situação só muda pelas funções
--   enviar: status=enviada versao=1 etapa=[Proposta enviada] etapa_do_lead=[Proposta enviada] atividade_proposta=1 retorno=3 com_atividade=t valor_lead=350.50 · cópia do envio guardada: 1
--   agenda: validade=1 retorno_pela_prospeccao=1 (sem repetir) · concluir na agenda: retorno_feito=t
--   contato: status=em_negociacao retorno=5 feito=f · contato adiantado: tipo=reuniao hoje=t concluida=t · retorno desmarcado: tipo=nota agendada=f retorno=nenhum
--   ok: retorno no passado recusado · ok: recusa exige motivo · mudança de valor no histórico: [Mensal de R$ 350,50 para R$ 330,50]
--   aceitar: etapa=[Cliente convertido] tipo_do_lead=ganha · admin avisado=1 · agenda limpa depois do aceite (itens=0) · ok: proposta encerrada não é alterada · nota interna depois do aceite: 1 linha
--   anexo depois do aceite: 1 · arquivo grava=t lê=t · ok: lixeira exige permissão · ok: empresa exige permissão da Legalização · ok: honorário é só do administrador
--   implantar: empresa SIMPLES processos=1 integracao=t tarefas=1 lead_com_empresa=t · processo ligado: t · integração ligada: t · tarefa ligada: t
--   ok: Planilha Contábil exige a permissão de lá · segunda implantação: empresas repetidas=0 integrações repetidas=0 · ok: carteira é só do administrador
--   faturamento do Contábil sem acesso: false · ok: implantada não reabre · sem lead: retorno_feito=t numero_seguinte=1 · reabrir: em_negociacao
--   diagnóstico: 6/12 = 50.00% nivel=N3 respondidas=3/4 situações=adequado,critico · histórico do lead com diagnóstico e simulação
--   vínculos do lead: propostas=1 diagnósticos=1 · busca: leads=1 propostas=1 empresas=1
--   honorário na ADM: 330.50 em jan/27 dia 10 histórico=1 · copiado para a proposta=f · matriz do Contábil: linhas=1 tributacao=SN inicio=2027-01 marcado=true
--   carteira do administrador encontra a empresa: 1 · painel: aceitas=1 mensal=330.50 reajustes=1 taxa=100.0 abaixo_do_praticado=1 a_implantar=0
--   ok: restrita só fica com administrador · arquivo da restrita: vendedor lê=f · ok: restrita invisível para o vendedor (vê 0) · ok: só administrador cria restrita · ok: nem em nome do administrador
--   lead excluído por quem não tem o Comercial: 1 · proposta continua=t lead=nenhum retorno=nenhum

do $$
declare
  leitor   uuid := 'b8d25495-64db-4a03-900d-b4d992b6b84d';
  vendedor uuid := 'b87df556-e41f-4c17-8a8a-3454b48feab1';
  admin    uuid := '4c15dc3c-e7e1-49d5-a87e-5df86d14512a';
  r text[] := '{}';
  n int; n2 int;
  v_lead uuid; v_prop uuid; v_avulsa uuid; v_restrita uuid; v_diag uuid; v_emp uuid; v_lead2 uuid; v_prop2 uuid;
  v_etapa uuid; v_reajuste uuid;
  x record;
  j jsonb;
  v_itens jsonb := '[
    {"id":"a","servico":"fiscal","grupo":"mensal","natureza":"honorario","descricao":"Fiscal","quantidade":1,"unitario":300,"tabela":300,"valor":200,"referencia":200,"obs":"","opcional":false},
    {"id":"b","servico":"contabil","grupo":"mensal","natureza":"honorario","descricao":"Contábil","quantidade":1,"unitario":300,"tabela":300,"valor":150.5,"referencia":200,"obs":"","opcional":false},
    {"id":"c","servico":"abertura","grupo":"pontual","natureza":"honorario","descricao":"Abertura","quantidade":1,"unitario":1000,"tabela":1000,"valor":700,"referencia":700,"obs":"","opcional":false},
    {"id":"d","servico":"extra","grupo":"mensal","natureza":"honorario","descricao":"Opcional","quantidade":1,"unitario":99,"tabela":99,"valor":99,"referencia":99,"obs":"","opcional":true}]';
begin
  -- Permissões do teste (some com o rollback).
  delete from public.usuario_permissoes where usuario_id in (leitor, vendedor)
    and (chave like '%comercial%' or chave like '%prospeccao%' or chave like '%legalizacao%' or chave like '%processos%' or chave in ('tela.integracao', 'tela.tarefas', 'tela.contabil'));

  -- ================= Sem permissão =================
  perform set_config('request.jwt.claims', json_build_object('sub', leitor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.comercial_servicos;
  select count(*) into n2 from public.comercial_propostas;
  r := r || format('sem permissão vê: servicos=%s propostas=%s painel_total=%s', n, n2, public.comercial_indicadores(current_date - 30, current_date) ->> 'total');
  begin
    insert into public.comercial_propostas (cliente_nome) values ('TESTE invasor');
    r := r || 'ERRO: sem permissão criou proposta'::text;
  exception when insufficient_privilege then r := r || 'ok: sem permissão não cria'::text; end;

  -- ================= Só a tela =================
  execute 'reset role';
  insert into public.usuario_permissoes (usuario_id, chave) values (leitor, 'tela.comercial') on conflict do nothing;
  insert into public.usuario_permissoes (usuario_id, chave)
    select vendedor, c from unnest(array['tela.comercial', 'dados.comercial.editar', 'tela.prospeccao', 'dados.prospeccao.editar', 'tela.calendario']) c on conflict do nothing;
  insert into public.comercial_servicos (chave, nome) values ('teste_servico', 'TESTE') on conflict do nothing;
  execute 'set local role authenticated';
  begin
    insert into public.comercial_propostas (cliente_nome) values ('TESTE leitor');
    r := r || 'ERRO: leitor criou proposta'::text;
  exception when insufficient_privilege then r := r || 'ok: leitor não cria'::text; end;
  update public.comercial_servicos set nome = 'ALTERADO' where chave = 'teste_servico';
  get diagnostics n = row_count;
  r := r || format('leitor altera tabela de preços: %s linha(s) (esperado 0)', n);

  -- ================= Vendedor: lead e proposta =================
  perform set_config('request.jwt.claims', json_build_object('sub', vendedor, 'role', 'authenticated')::text, true);
  select id into v_etapa from public.prospeccao_etapas where tipo = 'aberta' and ativo order by ordem limit 1;
  insert into public.prospeccao_leads (empresa, contato, etapa_id, responsavel_id) values ('TESTE Clínica Verificação', 'Contato Teste', v_etapa, vendedor) returning id into v_lead;
  insert into public.comercial_propostas (cliente_nome, contato, lead_id, itens, validade, status, responsavel_id)
  values ('  TESTE Clínica Verificação ', 'Contato Teste', v_lead, v_itens, current_date + 15, 'aceita', vendedor) returning id into v_prop;
  select * into x from public.comercial_propostas where id = v_prop;
  r := r || format('proposta: codigo_ok=%s status=%s mensal=%s/%s referencia=%s pontual=%s nome=[%s] autor=%s',
    x.codigo ~ '^\d{4,}/\d{4}$', x.status, x.mensal, x.mensal_tabela, x.mensal_referencia, x.pontual, x.cliente_nome, x.criado_por = vendedor);
  begin
    update public.comercial_propostas set status = 'aceita' where id = v_prop;
    r := r || 'ERRO: situação mudou por fora'::text;
  exception when insufficient_privilege then r := r || 'ok: situação só muda pelas funções'::text; end;

  -- Envio com retorno
  j := public.comercial_proposta_enviar(v_prop, 'whatsapp', current_date + 3, '14:30');
  select * into x from public.comercial_propostas where id = v_prop;
  select count(*) into n from public.prospeccao_atividades where lead_id = v_lead and tipo = 'proposta';
  r := r || format('enviar: status=%s versao=%s etapa=[%s] etapa_do_lead=[%s] atividade_proposta=%s retorno=%s com_atividade=%s valor_lead=%s', x.status, x.versao, j ->> 'etapa',
    (select e.nome from public.prospeccao_leads l join public.prospeccao_etapas e on e.id = l.etapa_id where l.id = v_lead), n, x.retorno_em - current_date, x.atividade_id is not null,
    (select valor_estimado from public.prospeccao_leads where id = v_lead));
  select count(*) into n from public.comercial_proposta_eventos where proposta_id = v_prop and tipo = 'enviada' and jsonb_array_length(dados -> 'itens') = 4;
  r := r || format('cópia do envio guardada: %s', n);
  execute 'reset role';
  select count(*) into n from public.calendario_eventos where origem_tabela = 'comercial_propostas' and origem_id = v_prop::text;
  select count(*) into n2 from public.calendario_eventos where origem_tabela = 'prospeccao_atividades' and origem_id = (select atividade_id::text from public.comercial_propostas where id = v_prop);
  r := r || format('agenda: validade=%s retorno_pela_prospeccao=%s (sem repetir)', n, n2);
  execute 'set local role authenticated';

  -- Concluir pelo calendário reflete na proposta
  perform public.agenda_concluir((select id from public.calendario_eventos where origem_tabela = 'prospeccao_atividades' and data = current_date + 3 and responsavel_id = vendedor limit 1), true);
  r := r || format('concluir na agenda: retorno_feito=%s', (select retorno_feito from public.comercial_propostas where id = v_prop));

  -- Contato e novo retorno
  perform public.comercial_proposta_contato(v_prop, 'ligacao', 'Pediu prazo para decidir', current_date + 5, null, true);
  select * into x from public.comercial_propostas where id = v_prop;
  r := r || format('contato: status=%s retorno=%s feito=%s', x.status, x.retorno_em - current_date, x.retorno_feito);
  -- Contato antes do dia marcado: a ação passa para hoje, com o canal usado
  perform public.comercial_proposta_contato(v_prop, 'reuniao', 'TESTE antes do prazo', current_date + 6);
  select tipo, data = current_date as hoje, concluida into x from public.prospeccao_atividades where lead_id = v_lead and resultado = 'TESTE antes do prazo';
  r := r || format('contato adiantado: tipo=%s hoje=%s concluida=%s', x.tipo, x.hoje, x.concluida);
  perform public.comercial_proposta_retorno(v_prop, null);
  select tipo, agendada into x from public.prospeccao_atividades where lead_id = v_lead and resultado = 'Retorno desmarcado.';
  r := r || format('retorno desmarcado: tipo=%s agendada=%s retorno=%s', x.tipo, x.agendada, coalesce((select retorno_em::text from public.comercial_propostas where id = v_prop), 'nenhum'));
  perform public.comercial_proposta_retorno(v_prop, current_date + 5);
  begin
    perform public.comercial_proposta_contato(v_prop, 'ligacao', 'x', current_date - 1);
    r := r || 'ERRO: aceitou retorno no passado'::text;
  exception when sqlstate '22023' then r := r || 'ok: retorno no passado recusado'::text; end;
  begin
    perform public.comercial_proposta_recusar(v_prop, '  ');
    r := r || 'ERRO: recusou sem motivo'::text;
  exception when sqlstate '22023' then r := r || 'ok: recusa exige motivo'::text; end;

  -- Alterar valor depois do envio fica no histórico
  update public.comercial_propostas set itens = jsonb_set(itens, '{0,valor}', '180') where id = v_prop;
  r := r || format('mudança de valor no histórico: [%s]', (select descricao from public.comercial_proposta_eventos where proposta_id = v_prop and tipo = 'alterada' limit 1));

  -- Aceite
  j := public.comercial_proposta_aceitar(v_prop, 'Começa em janeiro');
  select e.tipo into x from public.prospeccao_leads l join public.prospeccao_etapas e on e.id = l.etapa_id where l.id = v_lead;
  r := r || format('aceitar: etapa=[%s] tipo_do_lead=%s', j ->> 'etapa', x.tipo);
  execute 'reset role';
  select count(*) into n from public.notificacoes where usuario_id = admin and tipo = 'proposta_aceita' and origem_id = v_prop::text;
  select count(*) into n2 from public.calendario_eventos where origem_tabela = 'comercial_propostas' and origem_id = v_prop::text;
  r := r || format('admin avisado=%s · agenda limpa depois do aceite (itens=%s)', n, n2);
  execute 'set local role authenticated';
  begin
    update public.comercial_propostas set condicoes = 'mudou' where id = v_prop;
    r := r || 'ERRO: proposta aceita foi alterada'::text;
  exception when sqlstate '22023' then r := r || 'ok: proposta encerrada não é alterada'::text; end;
  update public.comercial_propostas set nota_interna = 'pode' where id = v_prop;
  get diagnostics n = row_count;
  r := r || format('nota interna depois do aceite: %s linha', n);
  update public.comercial_propostas set anexos = '[{"caminho":"comercial/x/a.pdf","nome":"assinada.pdf"}]' where id = v_prop;
  r := r || format('anexo depois do aceite: %s · arquivo grava=%s lê=%s', (select jsonb_array_length(anexos) from public.comercial_propostas where id = v_prop),
    public.arquivo_acesso('comercial/' || v_prop || '/a.pdf', true), public.arquivo_acesso('comercial/' || v_prop || '/a.pdf', false));
  begin
    update public.comercial_propostas set excluida_em = now() where id = v_prop;
    r := r || 'ERRO: vendedor sem excluir usou a lixeira'::text;
  exception when insufficient_privilege then r := r || 'ok: lixeira exige permissão'::text; end;

  -- ================= Implantação =================
  begin
    perform public.comercial_implantar(v_prop, '{"empresa":{"razao_social":"TESTE Clínica Verificação LTDA"}}');
    r := r || 'ERRO: implantou sem permissão na Legalização'::text;
  exception when insufficient_privilege then r := r || 'ok: empresa exige permissão da Legalização'::text; end;
  begin
    perform public.comercial_implantar(v_prop, '{"honorario":{"valor":123}}');
    r := r || 'ERRO: não administrador gravou honorário'::text;
  exception when insufficient_privilege then r := r || 'ok: honorário é só do administrador'::text; end;
  execute 'reset role';
  insert into public.usuario_permissoes (usuario_id, chave)
    select vendedor, c from unnest(array['tela.legalizacao', 'dados.legalizacao.criar', 'tela.processos', 'dados.processos.criar', 'tela.integracao', 'tela.tarefas']) c on conflict do nothing;
  execute 'set local role authenticated';
  j := public.comercial_implantar(v_prop, jsonb_build_object(
    'empresa', jsonb_build_object('razao_social', 'TESTE Clínica Verificação LTDA', 'cidade', 'São Paulo', 'tributacao', 'SIMPLES', 'socio', 'Contato Teste'),
    'processos', jsonb_build_array(jsonb_build_object('tipo_servico', 'Abertura', 'orgao', 'Junta', 'prazo', current_date + 20, 'responsavel_id', vendedor)),
    'integracao', jsonb_build_object('empresa', 'TESTE Clínica Verificação LTDA', 'regime', 'Simples Nacional'),
    'tarefas', jsonb_build_array(jsonb_build_object('titulo', 'TESTE Enviar contrato', 'vencimento', current_date + 2, 'responsaveis', jsonb_build_array(vendedor)))));
  v_emp := (j ->> 'empresa_id')::uuid;
  r := r || format('implantar: empresa=%s processos=%s integracao=%s tarefas=%s lead_com_empresa=%s',
    (select razao_social || '/' || tributacao from public.legalizacao_empresas where id = v_emp), jsonb_array_length(j -> 'processos'), j ? 'integracao_id', jsonb_array_length(j -> 'tarefas'),
    (select empresa_id = v_emp from public.prospeccao_leads where id = v_lead));
  r := r || format('processo ligado: %s · integração ligada: %s · tarefa ligada: %s',
    (select empresa_id = v_emp and responsavel is not null from public.legalizacao_processos where id = (j -> 'processos' -> 0 ->> 'id')::uuid),
    (select empresa_id = v_emp from public.integracoes where id = j ->> 'integracao_id'),
    (select empresa_id = v_emp from public.tarefas where id = (j -> 'tarefas' -> 0 ->> 'id')::uuid));
  begin
    perform public.comercial_implantar(v_prop, '{"contabil":{}}');
    r := r || 'ERRO: incluiu no Contábil sem permissão de lá'::text;
  exception when insufficient_privilege then r := r || 'ok: Planilha Contábil exige a permissão de lá'::text; end;
  -- De novo: não repete empresa nem integração
  j := public.comercial_implantar(v_prop, '{"empresa":{"razao_social":"OUTRA"},"integracao":{"empresa":"OUTRA"}}');
  select count(*) into n from public.legalizacao_empresas where razao_social = 'OUTRA';
  select count(*) into n2 from public.integracoes where ficha ->> 'empresa' = 'OUTRA';
  r := r || format('segunda implantação: empresas repetidas=%s integrações repetidas=%s', n, n2);
  begin
    perform public.comercial_carteira();
    r := r || 'ERRO: vendedor viu a carteira'::text;
  exception when insufficient_privilege then r := r || 'ok: carteira é só do administrador'::text; end;
  r := r || format('faturamento do Contábil sem acesso: %s', public.comercial_faturamento(v_emp, 2026) ->> 'permitido');
  begin
    perform public.comercial_proposta_situacao(v_prop, 'reabrir');
    r := r || 'ERRO: reabriu proposta implantada'::text;
  exception when sqlstate '22023' then r := r || 'ok: implantada não reabre'::text; end;

  -- ================= Proposta sem lead: retorno próprio na agenda =================
  insert into public.comercial_propostas (cliente_nome, itens, responsavel_id) values ('TESTE Avulsa', v_itens, vendedor) returning id into v_avulsa;
  perform public.comercial_proposta_enviar(v_avulsa, 'email', current_date + 1);
  perform public.agenda_concluir((select id from public.calendario_eventos where origem_tabela = 'comercial_propostas' and origem_id = v_avulsa::text and origem_chave = 'retorno'), true);
  r := r || format('sem lead: retorno_feito=%s numero_seguinte=%s', (select retorno_feito from public.comercial_propostas where id = v_avulsa),
    (select numero from public.comercial_propostas where id = v_avulsa) - (select numero from public.comercial_propostas where id = v_prop));
  perform public.comercial_proposta_recusar(v_avulsa, 'Preço', 'Achou caro');
  perform public.comercial_proposta_situacao(v_avulsa, 'reabrir');
  r := r || format('reabrir: %s', (select status from public.comercial_propostas where id = v_avulsa));

  -- ================= Diagnóstico =================
  insert into public.comercial_diagnosticos (cliente_nome, lead_id, estrutura, respostas)
  values ('TESTE Diagnóstico', v_lead, '{"escala":[{"nota":0},{"nota":3}],"situacoes":{"critico_ate":40,"atencao_ate":70},
    "niveis":[{"ate":20,"nome":"N1"},{"ate":40,"nome":"N2"},{"ate":60,"nome":"N3"},{"ate":80,"nome":"N4"},{"ate":100,"nome":"N5"}],
    "dimensoes":[{"id":"1","nome":"A","perguntas":[{"id":"1.1"},{"id":"1.2"}]},{"id":"2","nome":"B","perguntas":[{"id":"2.1"},{"id":"2.2"}]}]}', '{"1.1":3,"1.2":2,"2.1":1}')
  returning id into v_diag;
  select * into x from public.comercial_diagnosticos where id = v_diag;
  r := r || format('diagnóstico: %s/%s = %s%% nivel=%s respondidas=%s/%s situações=%s,%s', x.pontos, x.maximo, x.percentual, x.nivel, x.respondidas, x.perguntas,
    x.resultado -> 'dimensoes' -> 0 ->> 'situacao', x.resultado -> 'dimensoes' -> 1 ->> 'situacao');
  update public.comercial_diagnosticos set status = 'concluido' where id = v_diag;
  update public.comercial_diagnosticos set parecer = 'texto' where id = v_diag;
  insert into public.comercial_simulacoes (titulo, lead_id, ano) values ('TESTE Simulação', v_lead, 2027);
  r := r || format('histórico do lead: %s', (select string_agg(descricao, ' | ' order by descricao) from public.prospeccao_atividades where lead_id = v_lead and tipo = 'nota' and (descricao like 'Diag%' or descricao like 'Simu%')));
  j := public.comercial_vinculos(v_lead, null);
  r := r || format('vínculos do lead: propostas=%s diagnósticos=%s', jsonb_array_length(j -> 'propostas'), jsonb_array_length(j -> 'diagnosticos'));
  j := public.busca_global('TESTE Clínica');
  r := r || format('busca: leads=%s propostas=%s empresas=%s', jsonb_array_length(j -> 'leads'), jsonb_array_length(j -> 'propostas'), jsonb_array_length(j -> 'empresas'));

  -- ================= Administrador: restrita, honorário, carteira =================
  perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
  insert into public.comercial_propostas (cliente_nome, motivo, restrita, itens, empresa_id) values ('TESTE Restrita', 'reajuste', true, v_itens, v_emp) returning id into v_restrita;
  perform public.comercial_implantar(v_prop, jsonb_build_object('honorario', jsonb_build_object('valor', 330.5, 'competencia', '2027-01-15', 'dia_vencimento', 10)));
  select * into x from public.legalizacao_dados_administrativos where empresa_id = v_emp;
  r := r || format('honorário na ADM: %s em %s dia %s histórico=%s · copiado para a proposta=%s', x.valor_honorario, x.competencia_label, x.dia_vencimento, jsonb_array_length(x.honorarios_historico),
    (select implantacao::text like '%330%' from public.comercial_propostas where id = v_prop));
  -- Matriz do Contábil: entra uma vez só, com os dados do cadastro
  j := public.comercial_implantar(v_prop, '{"contabil":{"codigo":"T-1","inicio":"2027-01"}}');
  j := public.comercial_implantar(v_prop, '{"contabil":{}}');
  select count(*) as linhas, max(codigo) as codigo, max(dados ->> 'tributacao') as tributacao, max(dados ->> 'inicio') as inicio into x from public.contabil_empresas where empresa_id = v_emp;
  r := r || format('matriz do Contábil: linhas=%s codigo=%s tributacao=%s inicio=%s marcado=%s', x.linhas, x.codigo, x.tributacao, x.inicio, j -> 'contabil');
  -- Reajuste aceito não conta como honorário novo; processos levam o nome do cadastro
  insert into public.comercial_propostas (cliente_nome, motivo, itens, empresa_id) values ('TESTE nome escrito na proposta', 'reajuste', v_itens, v_emp) returning id into v_reajuste;
  perform public.comercial_proposta_aceitar(v_reajuste);
  j := public.comercial_implantar(v_reajuste, '{"processos":[{"tipo_servico":"Alteração","orgao":"Junta"}]}');
  r := r || format('processo com o nome do cadastro: %s', (select empresa from public.legalizacao_processos where id = (j -> 'processos' -> 0 ->> 'id')::uuid));
  select count(*) into n from jsonb_array_elements(public.comercial_carteira()) c where c ->> 'id' = v_emp::text and (c ->> 'honorario')::numeric = 330.5 and c ->> 'proposta_id' = v_restrita::text;
  r := r || format('carteira do administrador encontra a empresa: %s', n);
  j := public.comercial_indicadores(current_date - 1, current_date + 1);
  r := r || format('painel: aceitas=%s mensal=%s reajustes=%s taxa=%s abaixo_do_praticado=%s a_implantar=%s', j -> 'periodo' ->> 'aceitas', j -> 'periodo' ->> 'mensal', j -> 'periodo' ->> 'reajustes', j -> 'periodo' ->> 'taxa',
    j -> 'abertas' ->> 'abaixo_praticado', j -> 'abertas' ->> 'a_implantar');

  begin
    update public.comercial_propostas set responsavel_id = vendedor where id = v_restrita;
    r := r || 'ERRO: restrita ficou com não administrador'::text;
  exception when sqlstate '22023' then r := r || 'ok: restrita só fica com administrador'::text; end;

  perform set_config('request.jwt.claims', json_build_object('sub', vendedor, 'role', 'authenticated')::text, true);
  r := r || format('arquivo da restrita: vendedor lê=%s', public.arquivo_acesso('comercial/' || v_restrita || '/a.pdf', false));
  select count(*) into n from public.comercial_propostas where id = v_restrita;
  begin
    perform public.comercial_proposta_enviar(v_restrita, 'email');
    r := r || 'ERRO: vendedor agiu na restrita'::text;
  exception when sqlstate '22023' then r := r || format('ok: restrita invisível para o vendedor (vê %s)', n); end;
  begin
    insert into public.comercial_propostas (cliente_nome, restrita) values ('TESTE', true);
    r := r || 'ERRO: vendedor criou restrita'::text;
  exception when sqlstate '22023' then r := r || 'ok: só administrador cria restrita'::text; end;
  begin
    insert into public.comercial_propostas (cliente_nome, restrita, responsavel_id) values ('TESTE', true, admin);
    r := r || 'ERRO: vendedor criou restrita para o administrador'::text;
  exception when insufficient_privilege then r := r || 'ok: nem em nome do administrador'::text; end;

  -- ================= Excluir o lead não trava nem apaga a proposta =================
  insert into public.prospeccao_leads (empresa, etapa_id) values ('TESTE Lead 2', v_etapa) returning id into v_lead2;
  insert into public.comercial_propostas (cliente_nome, lead_id, itens, responsavel_id) values ('TESTE Lead 2', v_lead2, v_itens, vendedor) returning id into v_prop2;
  perform public.comercial_proposta_enviar(v_prop2, 'whatsapp', current_date + 2);
  execute 'reset role';
  delete from public.usuario_permissoes where usuario_id = leitor and chave in ('tela.comercial');
  insert into public.usuario_permissoes (usuario_id, chave) select leitor, c from unnest(array['tela.prospeccao', 'dados.prospeccao.editar', 'dados.prospeccao.excluir']) c on conflict do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', leitor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  delete from public.prospeccao_leads where id = v_lead2;
  get diagnostics n = row_count;
  execute 'reset role';
  select * into x from public.comercial_propostas where id = v_prop2;
  r := r || format('lead excluído por quem não tem o Comercial: %s · proposta continua=%s lead=%s retorno=%s', n, x.id is not null, coalesce(x.lead_id::text, 'nenhum'), coalesce(x.retorno_em::text, 'nenhum'));

  raise exception E'RESULTADO (tudo desfeito):\n%', array_to_string(r, E'\n');
end $$;
