-- Piece 2 database additions (from the HTML prototype): auto sample IDs, void-with-reason, tamper-evident audit trail.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- Sample IDs: SMP-YYMMDD-NN (a scanned barcode may be supplied instead) ----------
drop view if exists v_tank_qc_status;   -- depends on qc_samples.*; recreated below
alter table qc_samples drop column batch_sample_id;
alter table qc_samples
  add column sample_id   text unique,
  add column voided_at   timestamptz,
  add column voided_by   uuid references profiles(id),
  add column void_reason text;

create table sample_counters (day date primary key, n int not null default 0);
alter table sample_counters enable row level security;   -- no policies: only the trigger below touches it

create or replace function trg_qc_sample_id()
returns trigger language plpgsql security definer set search_path = public as $$
declare k int;
begin
  if coalesce(new.sample_id, '') = '' then
    insert into sample_counters as c (day, n) values (new.sample_date, 1)
      on conflict (day) do update set n = c.n + 1 returning n into k;
    new.sample_id := 'SMP-' || to_char(new.sample_date, 'YYMMDD') || '-' || lpad(k::text, 2, '0');
  end if;
  return new;
end $$;
create trigger qc_samples_sample_id before insert on qc_samples for each row execute function trg_qc_sample_id();

-- ---------- Records are never deleted or edited by operators: a wrong entry is voided with a reason ----------
alter table nonconformances drop constraint nonconformances_status_check;
alter table nonconformances add constraint nonconformances_status_check
  check (status in ('Open','Action in progress','Awaiting verification','Closed','Voided'));

create or replace function void_sample(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare s qc_samples;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required to void a sample'; end if;
  select * into s from qc_samples where id = p_id for update;
  if not found then raise exception 'Sample not found'; end if;
  if s.voided_at is not null then raise exception 'Sample is already voided'; end if;
  if not (app_role() in ('qa_officer','manager') or (s.sampled_by = auth.uid() and s.sample_date = current_date)) then
    raise exception 'You can only void your own samples from today; ask a QA officer';
  end if;
  update qc_samples set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason) where id = p_id;
  update nonconformances set status = 'Voided' where qc_sample_id = p_id and status = 'Open';
end $$;

drop policy qc_update on qc_samples;
create policy qc_update on qc_samples for update to authenticated
  using (app_role() in ('qa_officer','manager')) with check (app_role() in ('qa_officer','manager'));

-- tank status ignores voided samples
create or replace view v_tank_qc_status with (security_invoker = true) as
select t.tank_no, t.tank_type, t.usual_product, t.barcode,
       s.sample_date as last_sample, s.product as last_product, s.density_15 as last_density_15,
       s.result as last_result, s.next_qc,
       case when s.id is null then 'No sample yet'
            when s.retest_required then 'Re-test'
            when s.next_qc < current_date then 'Overdue'
            when s.next_qc = current_date then 'Due today'
            else 'OK' end as qc_status
from tanks t
left join lateral (select * from qc_samples q
                   where q.tank_no = t.tank_no and q.voided_at is null
                   order by q.sample_date desc, q.sample_time desc nulls last, q.created_at desc limit 1) s on true
where t.active;

-- ---------- Hash-chained audit trail (replaces the prototype's browser-side chain) ----------
create table audit_log (
  seq        bigint generated always as identity primary key,
  ts         timestamptz not null,
  actor      uuid,
  table_name text not null,
  row_id     uuid,
  action     text not null,
  old_data   jsonb,
  new_data   jsonb,
  prev_hash  text not null,
  hash       text not null
);
alter table audit_log enable row level security;
create policy audit_read on audit_log for select to authenticated using (app_role() in ('qa_officer','manager'));
revoke insert, update, delete, truncate on audit_log from anon, authenticated;

create or replace function audit_hash(p_prev text, p_ts timestamptz, p_table text, p_action text, p_old jsonb, p_new jsonb)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(digest(p_prev || to_char(p_ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || p_table || p_action
                       || coalesce(p_old::text, '') || coalesce(p_new::text, ''), 'sha256'), 'hex') $$;

create or replace function trg_audit()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare prev text; o jsonb; n jsonb; t timestamptz := clock_timestamp();
begin
  perform pg_advisory_xact_lock(7771001);
  select hash into prev from audit_log order by seq desc limit 1;
  prev := coalesce(prev, '0');
  if tg_op in ('UPDATE','DELETE') then o := to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then n := to_jsonb(new); end if;
  insert into audit_log (ts, actor, table_name, row_id, action, old_data, new_data, prev_hash, hash)
  values (t, auth.uid(), tg_table_name, coalesce(n->>'id', o->>'id')::uuid, tg_op, o, n, prev,
          audit_hash(prev, t, tg_table_name, tg_op, o, n));
  return null;
end $$;

create trigger qc_samples_audit          after insert or update or delete on qc_samples          for each row execute function trg_audit();
create trigger nonconformances_audit     after insert or update or delete on nonconformances     for each row execute function trg_audit();
create trigger maintenance_reports_audit after insert or update or delete on maintenance_reports for each row execute function trg_audit();

create or replace function verify_audit_chain()
returns table (ok boolean, entries bigint, broken_at bigint)
language plpgsql security definer set search_path = public, extensions as $$
declare r audit_log; prev text := '0'; n bigint := 0;
begin
  for r in select * from audit_log order by seq loop
    n := n + 1;
    if r.prev_hash <> prev or r.hash <> audit_hash(r.prev_hash, r.ts, r.table_name, r.action, r.old_data, r.new_data) then
      return query select false, n, r.seq; return;
    end if;
    prev := r.hash;
  end loop;
  return query select true, n, null::bigint;
end $$;
