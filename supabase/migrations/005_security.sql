-- Row level security. Everyone signed in can read and log; QA officer / manager edit, close and verify.
create or replace function app_role() returns app_role
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

alter table profiles            enable row level security;
alter table products            enable row level security;
alter table tanks               enable row level security;
alter table settings            enable row level security;
alter table visual_options      enable row level security;
alter table water_options       enable row level security;
alter table equipment           enable row level security;
alter table density_grid        enable row level security;
alter table qc_samples          enable row level security;
alter table nonconformances     enable row level security;
alter table maintenance_reports enable row level security;

-- reference data: all signed-in users read; only QA officer / manager change it
do $$ declare t text; begin
  foreach t in array array['products','tanks','settings','visual_options','water_options','equipment','density_grid'] loop
    execute format('create policy %I on %I for select to authenticated using (true)', t||'_read', t);
    execute format('create policy %I on %I for all to authenticated using (app_role() in (''qa_officer'',''manager'')) with check (app_role() in (''qa_officer'',''manager''))', t||'_write', t);
  end loop; end $$;

create policy profiles_read on profiles for select to authenticated using (true);
create policy profiles_self_update on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = app_role());
create policy profiles_admin on profiles for all to authenticated
  using (app_role() = 'manager') with check (app_role() = 'manager');

-- QC samples: anyone logs; operators edit only their own sample on the same day; QA / manager edit any
create policy qc_read   on qc_samples for select to authenticated using (true);
create policy qc_insert on qc_samples for insert to authenticated with check (sampled_by = auth.uid());
create policy qc_update on qc_samples for update to authenticated
  using (app_role() in ('qa_officer','manager') or (sampled_by = auth.uid() and sample_date = current_date))
  with check (app_role() in ('qa_officer','manager') or sampled_by = auth.uid());
create policy qc_delete on qc_samples for delete to authenticated using (app_role() in ('qa_officer','manager'));

create policy ncr_read   on nonconformances for select to authenticated using (true);
create policy ncr_insert on nonconformances for insert to authenticated with check (raised_by = auth.uid());
create policy ncr_update on nonconformances for update to authenticated
  using (app_role() in ('qa_officer','manager')) with check (app_role() in ('qa_officer','manager'));

create policy mnt_read   on maintenance_reports for select to authenticated using (true);
create policy mnt_insert on maintenance_reports for insert to authenticated with check (reported_by = auth.uid());
create policy mnt_update on maintenance_reports for update to authenticated
  using (app_role() in ('qa_officer','manager') or reported_by = auth.uid())
  with check (app_role() in ('qa_officer','manager') or (reported_by = auth.uid() and status <> 'Closed'));

-- Private photo bucket (signed URLs in the app)
insert into storage.buckets (id, name, public) values ('photos','photos', false) on conflict do nothing;
create policy photos_read   on storage.objects for select to authenticated using (bucket_id = 'photos');
create policy photos_insert on storage.objects for insert to authenticated with check (bucket_id = 'photos');
