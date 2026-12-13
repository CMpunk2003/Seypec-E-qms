-- Validation logic, ported piece by piece from the Excel register (columns J,K,N,O,P,Z:AJ).

-- PIECE 1: density at 15 C, bilinear interpolation of Table 53B (Excel K, Z:AI).
-- Returns NULL when the reading is outside the filled table ("Not in table").
create or replace function fn_density15(p_temp numeric, p_dens numeric)
returns numeric language plpgsql stable as $$
declare
  t_min numeric; t_max numeric; t0 numeric; t1 numeric;
  ft numeric; fd numeric; d0 int; i0 int; i1 int;
  r0 numeric[]; r1 numeric[];
  v00 numeric; v10 numeric; v01 numeric; v11 numeric;
begin
  if p_temp is null or p_dens is null then return null; end if;
  select min(temp_c), max(temp_c) into t_min, t_max from density_grid;
  if p_temp < t_min or p_temp > t_max or p_dens < 700 or p_dens > 1010 then return null; end if;

  select max(temp_c) into t0 from density_grid where temp_c <= p_temp;
  if p_temp = t0 then
    ft := 0; t1 := t0;
  else
    select min(temp_c) into t1 from density_grid where temp_c > p_temp;
    ft := (p_temp - t0) / (t1 - t0);
  end if;

  d0 := floor(p_dens);
  fd := p_dens - d0;
  i0 := d0 - 699;
  i1 := case when fd = 0 then i0 else i0 + 1 end;

  select rho15 into r0 from density_grid where temp_c = t0;
  select rho15 into r1 from density_grid where temp_c = t1;
  v00 := r0[i0]; v10 := r1[i0]; v01 := r0[i1]; v11 := r1[i1];
  if v00 is null or v10 is null or v01 is null or v11 is null then return null; end if;

  return round((1 - fd) * ((1 - ft) * v00 + ft * v10) + fd * ((1 - ft) * v01 + ft * v11), 1);
end $$;

-- PIECE 2: result + review reason (Excel O and N). Order of checks is identical to the sheet.
create or replace function fn_assess(r qc_samples, p products)
returns table (result text, reason text) language plpgsql stable as $$
declare cond_needed boolean;
begin
  cond_needed := p.conductivity_min is not null and p.conductivity_max is not null;

  if r.sample_date is null or r.tank_no is null or r.product is null or r.visual is null
     or r.product_temp_c is null or r.density_g_cm3 is null or r.water_content is null
     or (cond_needed and r.conductivity_ps_m is null) then
    return query select 'Incomplete'::text, 'Incomplete entry'::text; return;
  end if;
  if p.density_min_15 is null or p.density_max_15 is null or p.visual_accepted is null or p.water_accepted is null then
    return query select 'Review sample'::text, 'Spec not set'::text; return;
  end if;
  if r.density_15 is null then
    return query select 'Review sample'::text, 'Density not in table'::text; return;
  end if;
  if r.density_15 < p.density_min_15 or r.density_15 > p.density_max_15 then
    return query select 'Review sample'::text, 'Density out of range'::text; return;
  end if;
  if position(lower(r.visual) in lower(p.visual_accepted)) = 0 then
    return query select 'Review sample'::text, ('Visual not ' || p.visual_accepted)::text; return;
  end if;
  if r.water_content <> p.water_accepted then
    return query select 'Review sample'::text,
      ('Water ' || lower(r.water_content) || case when r.water_removed_l is null then ': record litres removed' else '' end)::text;
    return;
  end if;
  if cond_needed and (r.conductivity_ps_m < p.conductivity_min or r.conductivity_ps_m > p.conductivity_max) then
    return query select 'Review sample'::text, 'Conductivity out of range'::text; return;
  end if;
  return query select 'Pass'::text, 'OK'::text;
end $$;

-- PIECE 3: trigger that fills every auto column on insert/update (Excel D, J, K, N, O, P).
create or replace function trg_qc_compute()
returns trigger language plpgsql as $$
declare p products; a record; interval_days int;
begin
  select tank_type into new.tank_type from tanks where tank_no = new.tank_no;
  new.density_kg_m3 := round(new.density_g_cm3 * 1000, 1);
  new.density_15    := fn_density15(new.product_temp_c, new.density_kg_m3);
  select * into p from products where name = new.product;
  select * into a from fn_assess(new, p);
  new.review_reason := a.reason;
  new.result := case a.reason when 'OK' then 'Pass' when 'Incomplete entry' then 'Incomplete' else 'Review sample' end;
  new.retest_required := (new.result = 'Review sample');
  if new.result = 'Pass' then
    select value::int into interval_days from settings
      where key = case when new.tank_type = 'Service tank' then 'qc_interval_service_days' else 'qc_interval_storage_days' end;
    new.next_qc := new.sample_date + coalesce(interval_days, 0);
  else
    new.next_qc := null;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger qc_samples_compute before insert or update on qc_samples
  for each row execute function trg_qc_compute();

-- PIECE 4: a Review sample automatically opens a draft non-conformance (once per sample).
create or replace function trg_qc_open_ncr()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.result = 'Review sample' and not exists (select 1 from nonconformances where qc_sample_id = new.id) then
    insert into nonconformances (source, qc_sample_id, tank_no, product, description, raised_by)
    values ('QC sample', new.id, new.tank_no, new.product,
            'Tank ' || new.tank_no || ' ' || new.product || ': ' || new.review_reason ||
            ' (density at 15 C ' || coalesce(new.density_15::text, 'n/a') || ' kg/m3)', new.sampled_by);
  end if;
  return new;
end $$;

create trigger qc_samples_ncr after insert or update of result on qc_samples
  for each row execute function trg_qc_open_ncr();

create or replace function trg_close_stamps()
returns trigger language plpgsql as $$
begin
  if new.status = 'Closed' and old.status is distinct from 'Closed' then new.closed_at := now();
  elsif new.status <> 'Closed' then new.closed_at := null; end if;
  return new;
end $$;
create trigger ncr_close_stamp before update on nonconformances for each row execute function trg_close_stamps();
create trigger mnt_close_stamp before update on maintenance_reports for each row execute function trg_close_stamps();

-- Home-screen view: latest sample per tank with due / overdue flags.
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
left join lateral (select * from qc_samples q where q.tank_no = t.tank_no
                   order by q.sample_date desc, q.sample_time desc nulls last, q.created_at desc limit 1) s on true
where t.active;
