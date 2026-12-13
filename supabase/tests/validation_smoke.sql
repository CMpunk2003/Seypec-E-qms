-- Smoke tests: run after migrations in a scratch database. Each row should say PASS.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','op@test'), ('00000000-0000-0000-0000-0000000000a2','qa@test');
update profiles set role='qa_officer' where id='00000000-0000-0000-0000-0000000000a2';

insert into qc_samples (sample_date,tank_no,product,visual,product_temp_c,density_g_cm3,water_content,comments) values
 ('2026-11-02',1,'MoGas','Bright and Clear',27,0.75,'Nil','pass-case'),
 ('2026-11-02',1,'MoGas','Hazy',27,0.75,'Nil','visual-fail'),
 ('2026-11-02',18,'Jet A1','Bright and Clear',25,0.80,'Nil','jet-missing-cond'),
 ('2026-11-02',18,'Jet A1','Bright and Clear',25,0.80,'Nil','jet-cond-ok'),
 ('2026-11-02',2,'Gasoil',null,25,0.83,'Nil','incomplete'),
 ('2026-11-02',2,'Gasoil','Yellowish',90,0.83,'Nil','temp-outside-table');
update qc_samples set conductivity_ps_m = 300 where comments='jet-cond-ok';

select 'pass-case' as test, case when result='Pass' and next_qc='2026-11-03' then 'PASS' else 'FAIL' end from qc_samples where comments='pass-case'
union all select 'visual-fail', case when result='Review sample' and review_reason='Visual not Bright and Clear' and retest_required then 'PASS' else 'FAIL' end from qc_samples where comments='visual-fail'
union all select 'jet needs conductivity', case when result='Incomplete' then 'PASS' else 'FAIL' end from qc_samples where comments='jet-missing-cond'
union all select 'jet conductivity ok', case when result='Pass' then 'PASS' else 'FAIL' end from qc_samples where comments='jet-cond-ok'
union all select 'incomplete entry', case when result='Incomplete' and next_qc is null then 'PASS' else 'FAIL' end from qc_samples where comments='incomplete'
union all select 'outside table', case when review_reason='Density not in table' then 'PASS' else 'FAIL' end from qc_samples where comments='temp-outside-table'
union all select 'NCR auto-opened once per review sample', case when (select count(*) from nonconformances where source='QC sample')=2 then 'PASS' else 'FAIL' end
union all select 'storage tank interval 7d', case when (select next_qc from qc_samples where comments='jet-cond-ok')='2026-11-09' then 'PASS' else 'FAIL' end;

-- re-saving a Review sample must not duplicate its NCR
update qc_samples set comments='visual-fail' where comments='visual-fail';
select 'no duplicate NCR on re-save', case when (select count(*) from nonconformances where source='QC sample')=2 then 'PASS' else 'FAIL' end;

-- closing an NCR requires owner + corrective action
savepoint s1;
do $$ begin
  update nonconformances set status='Closed' where id=(select id from nonconformances limit 1);
  raise exception 'should not close';
exception when check_violation then raise notice 'close-needs-action: PASS'; end $$;
rollback;
