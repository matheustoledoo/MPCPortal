-- =====================================================================
-- 0040 — Meu perfil mais completo
-- ---------------------------------------------------------------------
-- Cada pessoa passa a cuidar, em /perfil, de: foto, telefone, WhatsApp,
-- ramal, aniversário (dia e mês), cargo, @apelido, bio e cor da capa.
--
-- Nada muda em quem pode alterar o quê:
--   * a política profiles_update_proprio (0010) já deixa a pessoa
--     editar a própria linha;
--   * o gatilho protect_profile_privileges (0013) continua impedindo que
--     ela mude a própria função, área ou situação.
-- Esta migration só acrescenta campos e regras de formato, para que um
-- valor inválido não entre nem por fora da tela.
--
-- O aniversário guarda só dia e mês ("MM-DD"): o perfil é visível para
-- a equipe, então o ano de nascimento não é pedido nem guardado.
-- =====================================================================

alter table public.profiles
  add column if not exists whatsapp    text,
  add column if not exists ramal       text,
  add column if not exists aniversario text;

comment on column public.profiles.whatsapp is 'WhatsApp de trabalho, só dígitos com DDD (opcional; pode ser igual ao telefone).';
comment on column public.profiles.ramal is 'Ramal interno, só dígitos.';
comment on column public.profiles.aniversario is 'Dia e mês do aniversário, "MM-DD" (sem o ano).';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_telefone_formato') then
    alter table public.profiles add constraint profiles_telefone_formato
      check (telefone is null or telefone ~ '^[0-9]{8,13}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_whatsapp_formato') then
    alter table public.profiles add constraint profiles_whatsapp_formato
      check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_ramal_formato') then
    alter table public.profiles add constraint profiles_ramal_formato
      check (ramal is null or ramal ~ '^[0-9]{1,8}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_aniversario_formato') then
    alter table public.profiles add constraint profiles_aniversario_formato
      check (aniversario is null or aniversario ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_cargo_tamanho') then
    alter table public.profiles add constraint profiles_cargo_tamanho
      check (cargo is null or length(cargo) <= 80);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_capa_cor_formato') then
    alter table public.profiles add constraint profiles_capa_cor_formato
      check (capa_cor is null or capa_cor ~ '^#[0-9a-fA-F]{6}$');
  end if;
  -- A foto tem de estar na pasta da própria pessoa (a única em que ela
  -- consegue gravar no bucket "portal"): ninguém aponta a foto de outro.
  if not exists (select 1 from pg_constraint where conname = 'profiles_avatar_propria_pasta') then
    alter table public.profiles add constraint profiles_avatar_propria_pasta
      check (avatar_path is null or avatar_path like 'avatares/' || id::text || '/%');
  end if;
end $$;
