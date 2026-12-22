-- =====================================================================
-- PortalMPC — 0042 — Legislação e ajuda na busca global (Ctrl+K)
-- ---------------------------------------------------------------------
-- Mesma função da 0036, com um grupo a mais no fim ("legislacao"). A
-- função continua sem security definer: cada pessoa só encontra o que a
-- RLS de cada tabela já deixa ver (Legislação: quem tem tela.legislacao).
-- =====================================================================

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

  -- Legislação e ajuda: a RLS (função sem security definer) mostra só a quem tem a tela.
  v_resultado := v_resultado || jsonb_build_object('legislacao', coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'titulo', l.titulo,
             'detalhe', concat_ws(' · ', nullif(l.numero, ''), l.orgao, case l.situacao when 'revogada' then 'revogada' when 'alterada' then 'alterada' end)))
    from (select * from public.legislacao_normas l
          where l.excluida_em is null
            and l.texto_busca like '%' || public.texto_normalizado(v_termo) || '%'
          order by case when public.texto_normalizado(l.titulo) like '%' || public.texto_normalizado(v_termo) || '%' then 0 else 1 end,
                   l.fixada desc, l.updated_at desc
          limit 5) l), '[]'::jsonb));

  return v_resultado;
end;
$$;
