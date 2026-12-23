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
  expires_at timestamptz not null,
  claimed_at timestamptz,
  check ((email_sha256 is null) = (claimed_at is not null))
);
alter table diana_beta.seats enable row level security;
revoke all on diana_beta.seats from public, anon, authenticated, service_role, supabase_auth_admin;
grant select, update (claimed_at, email_sha256) on diana_beta.seats to supabase_auth_admin;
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
begin
  -- Auth supplies app_metadata. Never grant entry from user_metadata.
  if event #>> '{user,app_metadata,provider}' = 'email'
    and coalesce(event #>> '{user,is_anonymous}', 'false') = 'false'
    and address ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    -- A single conditional UPDATE makes simultaneous attempts mutually exclusive.
    update diana_beta.seats
       set claimed_at = now(), email_sha256 = null
     where email_sha256 = sha256(convert_to(address, 'UTF8'))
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
