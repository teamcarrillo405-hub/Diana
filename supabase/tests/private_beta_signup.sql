-- Run against an isolated empty beta schema only. Roll back all test rows.
begin;
do $$
begin
  if exists (select from diana_beta.seats) then
    raise exception 'Use an empty test roster only';
  end if;
  if has_function_privilege('anon', 'diana_beta.before_user_created(jsonb)', 'execute')
    or has_function_privilege('authenticated', 'diana_beta.before_user_created(jsonb)', 'execute')
    or has_table_privilege('authenticated', 'diana_beta.seats', 'select')
    or has_table_privilege('supabase_auth_admin', 'diana_beta.seats', 'insert') then
    raise exception 'Unexpected enrollment privilege';
  end if;
end;
$$;

insert into diana_beta.seats(slot, email_sha256, expires_at)
select n, sha256(convert_to('seat' || n || '@example.test','UTF8')), now() + interval '1 day'
from generate_series(1,10) n;
do $$
begin
  begin
    insert into diana_beta.seats values (11, sha256('outside'::bytea), now(), null);
    raise exception 'Roster accepted an eleventh seat';
  exception when check_violation then null;
  end;
  begin
    update diana_beta.seats set email_sha256 = sha256('seat1@example.test'::bytea) where slot = 2;
    raise exception 'Duplicate email accepted';
  exception when unique_violation then null;
  end;
end;
$$;
update diana_beta.seats set expires_at = now() - interval '1 hour' where slot = 10;
set local role supabase_auth_admin;
do $$
declare
  candidate jsonb;
  result jsonb;
begin
  foreach candidate in array array[
    '{}'::jsonb,
    '{"user":{"email":"seat1@example.test","user_metadata":{"provider":"email"}}}',
    '{"user":{"email":"seat1@example.test","app_metadata":{"provider":"google"}}}',
    '{"user":{"email":"seat1@example.test","app_metadata":{"provider":"email"},"is_anonymous":true}}',
    '{"user":{"email":"seat10@example.test","app_metadata":{"provider":"email"}}}',
    '{"user":{"email":"other@example.test","app_metadata":{"provider":"email"}}}'
  ] loop
    result := diana_beta.before_user_created(candidate);
    if result #>> '{error,http_code}' is distinct from '403' then
      raise exception 'Expected an invitation denial';
    end if;
  end loop;
end;
$$;
reset role;
update diana_beta.seats set expires_at = now() + interval '1 hour' where slot = 10;
set local role supabase_auth_admin;
do $$
declare
  candidate jsonb;
begin
  for n in 1..10 loop
    candidate := jsonb_build_object('user', jsonb_build_object(
      'email', ' SEAT' || n || '@example.test ', 'app_metadata', jsonb_build_object('provider','email')));
    if diana_beta.before_user_created(candidate) is distinct from '{}'::jsonb then
      raise exception 'Valid reservation denied';
    end if;
    if diana_beta.before_user_created(candidate) #>> '{error,http_code}' is distinct from '403' then
      raise exception 'Reservation was reusable';
    end if;
  end loop;
  if (select count(*) from diana_beta.seats where email_sha256 is null and claimed_at is not null) <> 10 then
    raise exception 'Incomplete claims';
  end if;
end;
$$;
reset role;

-- The signup form and the Auth trigger must agree. A seat alone cannot turn on AI.
do $teen$
declare
  student uuid := gen_random_uuid();
  metadata jsonb := jsonb_build_object('date_of_birth', (current_date - interval '15 years')::date);
begin
  begin
    insert into auth.users (id, email, raw_user_meta_data)
    values (student, 'beta-teen@example.invalid', metadata);
    raise exception 'Teen signup omitted guardian permission';
  exception when raise_exception then
    if sqlerrm not like 'Parent or guardian permission attestation required%' then raise; end if;
  end;

  insert into auth.users (id, email, raw_user_meta_data)
  values (student, 'beta-teen@example.invalid', metadata || jsonb_build_object(
    'teen_guardian_permission_attested', true,
    'teen_guardian_permission_policy_version', 'teen_openai_beta_v1',
    'teen_guardian_permission_source', 'signup_attestation'
  ));
  if not exists (select from public.profiles where user_id = student
    and age_bracket = '13_to_17' and teen_guardian_permission_attested_at is not null
    and consent_ai = false and consent_ai_at is null) then
    raise exception 'Teen signup must start with coaching off';
  end if;

  update public.profiles set consent_ai = true where user_id = student;
  if not exists (select from public.profiles where user_id = student and consent_ai and consent_ai_at is not null) then
    raise exception 'Explicit coaching opt-in did not take effect';
  end if;
  update public.profiles set teen_guardian_permission_withdrawn_at = now() where user_id = student;
  update public.profiles set consent_ai = true where user_id = student;
  if not exists (select from public.profiles where user_id = student and consent_ai = false and consent_ai_at is null) then
    raise exception 'Stale coaching choice overrode a withdrawal';
  end if;
end;
$teen$;
rollback;
