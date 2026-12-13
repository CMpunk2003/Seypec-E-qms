'use client';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/Providers';
import { sb } from '@/lib/supabase';
import type { Sample } from '@/lib/types';

const csvCell = (x: unknown) => `"${String(x ?? '').replace(/"/g, '""')}"`;

export default function Records() {
  const { toast, profile } = useApp();
  const [rows, setRows] = useState<Sample[] | null>(null);
  const [voiding, setVoiding] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const [integrity, setIntegrity] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await sb().from('qc_samples').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) toast(error.message); else setRows(data as Sample[]);
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  async function confirmVoid(id: string) {
    const { error } = await sb().rpc('void_sample', { p_id: id, p_reason: why });
    if (error) return toast(error.message);
    setVoiding(null); setWhy(''); toast('Entry voided; the original stays in the audit trail'); load();
  }
  async function check() {
    const { data, error } = await sb().rpc('verify_audit_chain');
    if (error) return toast(error.message);
    const r = data[0];
    setIntegrity(r.ok ? { ok: true, text: `Intact: ${r.entries} audit entries, each linked to the one before.` }
      : { ok: false, text: `Broken at audit entry ${r.broken_at}: data was changed outside the app.` });
  }
  function csv() {
    if (!rows) return;
    const H = ['Sample ID', 'Date', 'Tank', 'Type', 'Product', 'Visual', 'Water', 'Litres drained', 'Product temp C', 'Density g/cm3', 'Density kg/m3', 'Density 15C kg/m3', 'Conductivity pS/m', 'Result', 'Reason', 'Next QC', 'Voided', 'Void reason'];
    const body = rows.map((r) => [r.sample_id, r.sample_date, r.tank_no, r.tank_type, r.product, r.visual, r.water_content, r.water_removed_l, r.product_temp_c, r.density_g_cm3, r.density_kg_m3, r.density_15, r.conductivity_ps_m, r.result, r.review_reason, r.next_qc, r.voided_at ? 'Yes' : '', r.void_reason].map(csvCell).join(','));
    const url = URL.createObjectURL(new Blob([[H.map(csvCell).join(','), ...body].join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `SEYPEC_QC_${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  }
  const canCheck = profile?.role === 'qa_officer' || profile?.role === 'manager';

  return (
    <>
      <div className="card"><h2>Audit trail</h2>
        <div className="row">{canCheck && <button className="mini sec" onClick={check}>Check integrity</button>}<button className="mini sec" onClick={csv}>Download CSV</button></div>
        <p className="note" style={integrity ? { color: integrity.ok ? 'var(--pass)' : 'var(--rev)' } : undefined}>
          {integrity?.text ?? 'Every change is recorded in a chained audit log. Records are never deleted: a wrong entry is voided with a reason.'}</p>
      </div>
      <div className="card"><h2>Records ({rows?.length ?? 0})</h2>
        {rows?.length === 0 && <p className="note">No records yet. Record a sample on the Sample tab.</p>}
        {rows?.map((r) => {
          const v = !!r.voided_at;
          return (
            <div className="rec" key={r.id}>
              <div className="t"><b className={v ? 'void' : ''}>Tank {r.tank_no} · {r.product} · {r.density_15 ?? '–'}</b>
                <span className={`chip ${v ? 'c-none' : r.result === 'Pass' ? 'c-pass' : 'c-rev'}`}>{v ? 'Voided' : r.result}</span></div>
              <small>{new Date(r.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })} · {r.sample_id}</small>
              {!v && r.result !== 'Pass' && <small>{r.review_reason}</small>}
              {v && <small>Voided: {r.void_reason}</small>}
              {!v && (voiding === r.id
                ? <div style={{ marginTop: 6 }}><input placeholder="Reason for voiding" value={why} onChange={(e) => setWhy(e.target.value)} style={{ marginBottom: 8 }} />
                    <div className="row"><button className="mini go" onClick={() => confirmVoid(r.id)}>Confirm void</button><button className="mini sec" onClick={() => { setVoiding(null); setWhy(''); }}>Cancel</button></div></div>
                : <div style={{ marginTop: 6 }}><button className="mini sec" onClick={() => { setVoiding(r.id); setWhy(''); }}>Void entry</button></div>)}
            </div>);
        })}
      </div>
    </>
  );
}
