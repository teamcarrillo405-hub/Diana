-- Opt in on a dedicated beta project through Auth > Before User Created.
-- Installing this migration alone does not change existing signups or accounts.
create schema diana_beta;
revoke all on schema diana_beta from public, anon, authenticated, service_role;
grant usage on schema diana_beta to supabase_auth_admin;

-- Only a database operator may reserve slots. Keep enrollment data outside
-- the Data API and discard the email fingerprint as soon as a slot is used.
create table diana_beta.seats (
  slot smallint primary key check (slot between 1 and 10),
  email_sha256 bytea unique check (octet_length(email_sha256) = 32),
  expires_at timestamptz not null check (isfinite(expires_at)),
  claimed_at timestamptz,
  approval text check (approval in ('adult', 'teen_with_family_permission')),
  check ((email_sha256 is null) = (claimed_at is not null)),
  check ((approval is null) = (claimed_at is not null))
);
alter table diana_beta.seats enable row level security;
revoke all on diana_beta.seats from public, anon, authenticated, service_role, supabase_auth_admin;
grant select, update (claimed_at, email_sha256, approval) on diana_beta.seats to supabase_auth_admin;
create policy auth_read_seats on diana_beta.seats
  for select to supabase_auth_admin using (true);
create policy auth_claim_once on diana_beta.seats
  for update to supabase_auth_admin
  using (claimed_at is null and expires_at > now())
  with check (claimed_at is not null and email_sha256 is null);

create function diana_beta.before_user_created(event jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  address text := lower(btrim(event #>> '{user,email}'));
  details jsonb := event #> '{user,user_metadata}';
  dob date;
  expected_approval text;
begin
  -- An operator records the reviewed age group when reserving the seat.
  -- A student cannot switch a teen reservation to adult on the signup form.
  if details->>'date_of_birth' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    begin
      dob := (details->>'date_of_birth')::date;
    exception when invalid_datetime_format or datetime_field_overflow then
      dob := null;
    end;
  end if;
  if dob <= current_date - interval '18 years' then
    expected_approval := 'adult';
  elsif dob <= current_date - interval '13 years'
    and details->'teen_guardian_permission_attested' = 'true'::jsonb
    and details->>'teen_guardian_permission_policy_version' = 'teen_openai_beta_v1'
    and details->>'teen_guardian_permission_source' = 'signup_attestation' then
    expected_approval := 'teen_with_family_permission';
  end if;
  -- Auth supplies app_metadata. Never grant entry from user_metadata.
  if event #>> '{user,app_metadata,provider}' = 'email'
    and coalesce(event #>> '{user,is_anonymous}', 'false') = 'false'
    and address ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    -- A single conditional UPDATE makes simultaneous attempts mutually exclusive.
    update diana_beta.seats
       set claimed_at = now(), email_sha256 = null, approval = null
     where email_sha256 = sha256(convert_to(address, 'UTF8'))
       and approval = expected_approval
       and expires_at > now() and claimed_at is null;
    if found then
      return '{}'::jsonb;
    end if;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Tutoring Academy is currently open by invitation only.'
  ));
end;
$$;
revoke all on function diana_beta.before_user_created(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function diana_beta.before_user_created(jsonb) to supabase_auth_admin;

-- Also protect direct profile updates. The existing age trigger records the
-- timestamp first. Renewing permission always requires a separate coaching choice.
create function diana_beta.separate_coaching_opt_in()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Older installations can have broader table grants. A student may not
  -- change the identity or birth date used at enrollment to skip review.
  if current_user in ('authenticated', 'anon') and (
    new.user_id is distinct from old.user_id
    or new.date_of_birth is distinct from old.date_of_birth
    or new.age_bracket is distinct from old.age_bracket
  ) then
    raise exception 'Enrollment details require operator review' using errcode = '42501';
  end if;
  -- A teen can withdraw immediately. Only an operator who reviewed renewed
  -- family permission can reopen the student's statement. Keep this check
  -- in the database so an old tab or a direct profile write cannot undo it.
  if old.age_bracket = '13_to_17' and current_user in ('authenticated', 'anon')
    and ((old.teen_guardian_permission_withdrawn_at is not null and new.teen_guardian_permission_withdrawn_at is null)
      or (old.teen_guardian_permission_attested_at is not null and new.teen_guardian_permission_attested_at is null)) then
    raise exception 'Guardian permission review required' using errcode = '42501';
  end if;
  if new.age_bracket = '13_to_17'
    and new.teen_guardian_permission_withdrawn_at is null
    and new.teen_guardian_permission_attested_at is not null
    and (old.teen_guardian_permission_withdrawn_at is not null
      or old.teen_guardian_permission_attested_at is null
      or old.teen_guardian_permission_policy_version is distinct from new.teen_guardian_permission_policy_version) then
    new.consent_ai := false;
    new.consent_ai_at := null;
  end if;
  return new;
end;
$$;
revoke all on function diana_beta.separate_coaching_opt_in() from public, anon, authenticated, service_role;
create trigger profiles_separate_coaching_opt_in
before update of user_id, date_of_birth, age_bracket,
  teen_guardian_permission_withdrawn_at, teen_guardian_permission_attested_at,
  teen_guardian_permission_policy_version on public.profiles
for each row execute function diana_beta.separate_coaching_opt_in();
