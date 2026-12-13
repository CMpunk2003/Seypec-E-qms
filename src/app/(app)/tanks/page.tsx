'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import type { TankStatus } from '@/lib/types';

const CHIP: Record<string, string> = { OK: 'c-pass', 'Due today': 'c-amb', Overdue: 'c-amb', 'Re-test': 'c-rev', 'No sample yet': 'c-none' };

export default function Tanks() {
  const [rows, setRows] = useState<TankStatus[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    sb().from('v_tank_qc_status').select('*').order('tank_no').then(({ data, error }) => {
      if (error) setErr(error.message); else setRows(data as TankStatus[]);
    });
  }, []);
  if (err) return <div className="warn">{err}</div>;
  if (!rows) return <div className="boot">Loading…</div>;
  return (
    <>
      <h2 style={{ margin: '6px 2px 10px' }}>Tank status</h2>
      {rows.map((t) => (
        <Link key={t.tank_no} className="tank" href={`/sample?tank=${t.tank_no}`}>
          <span className="n">{t.tank_no}</span>
          <span>{t.tank_type === 'Service tank' ? 'Service' : 'Storage'}
            <small>{t.last_sample ? `${t.last_product} · ${t.last_density_15 ?? '–'} kg/m³ · due ${t.next_qc ?? 'now (re-test)'}` : `Usual: ${t.usual_product ?? 'not set'}`}</small></span>
          <span className="chips">
            {t.last_result && <span className={`chip ${t.last_result === 'Pass' ? 'c-pass' : 'c-rev'}`}>{t.last_result}</span>}
            {['Overdue', 'Due today', 'Re-test', 'No sample yet'].includes(t.qc_status) && <span className={`chip ${CHIP[t.qc_status]}`}>{t.qc_status}</span>}
          </span>
        </Link>
      ))}
    </>
  );
}
