'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/components/Providers';
import { ScanField } from '@/components/ScanField';
import { assess } from '@/lib/assess';
import type { Grid } from '@/lib/density';
import { loadGrid, loadRef } from '@/lib/refdata';
import { saveSample } from '@/lib/queue';
import type { NewSample, RefData } from '@/lib/types';

const num = (s: string) => (s.trim() === '' || isNaN(+s) ? null : +s);

function SampleForm() {
  const { toast, refreshPending } = useApp();
  const qs = useSearchParams();
  const [ref, setRef] = useState<RefData | null>(null);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [f, setF] = useState({ tank: qs.get('tank') ?? '', product: '', visual: 'Bright and Clear', water: 'Nil', lit: '', temp: '', dens: '', amb: '', cond: '', ctemp: '', sid: '', hyd: '', thm: '' });
  const [busy, setBusy] = useState(false);
  const [tag, setTag] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    loadRef().then(setRef).catch((e) => setLoadErr(e.message));
    loadGrid().then(setGrid).catch(() => setLoadErr('Density table could not be loaded'));
  }, []);

  const tank = ref?.tanks.find((t) => t.tank_no === +f.tank);
  const prod = ref?.products.find((p) => p.name === f.product);
  const needsCond = prod?.conductivity_min != null && prod?.conductivity_max != null;
  const a = useMemo(() => assess({
    tank: f.tank ? +f.tank : null, product: f.product, visual: f.visual, water: f.water,
    waterRemoved: num(f.lit), temp: num(f.temp), densityG: num(f.dens), conductivity: num(f.cond),
  }, prod, grid), [f, prod, grid]);

  const pickTank = (n: string) => {
    const t = ref?.tanks.find((x) => x.tank_no === +n);
    setF((p) => ({ ...p, tank: n, product: t?.usual_product && ref?.products.some((x) => x.name.toLowerCase() === t.usual_product!.toLowerCase())
      ? ref.products.find((x) => x.name.toLowerCase() === t.usual_product!.toLowerCase())!.name : p.product }));
  };
  const scanTank = (code: string) => {
    const t = ref?.tanks.find((x) => x.barcode?.toLowerCase() === code.toLowerCase() || String(x.tank_no) === code);
    if (t) { pickTank(String(t.tank_no)); toast(`Tank ${t.tank_no} selected`); } else toast(`Unknown tank code ${code}`);
  };
  const known = (id: string) => !id || ref?.equipment.some((e) => e.equipment_id.toLowerCase() === id.toLowerCase());

  async function record() {
    if (a.block || !tank) return;
    if (!known(f.hyd) || !known(f.thm)) return toast('Equipment ID not found in the equipment list');
    const eq = (id: string) => ref?.equipment.find((e) => e.equipment_id.toLowerCase() === id.toLowerCase())?.equipment_id ?? null;
    const s: NewSample = {
      tank_no: tank.tank_no, product: f.product, visual: f.visual, water_content: f.water,
      product_temp_c: num(f.temp)!, density_g_cm3: num(f.dens)!, sample_time: new Date().toTimeString().slice(0, 8),
      water_removed_l: num(f.lit), ambient_temp_c: num(f.amb),
      conductivity_ps_m: needsCond ? num(f.cond) : null, conductivity_temp_c: needsCond ? num(f.ctemp) : null,
      sample_id: f.sid.trim() || null, hydrometer_id: eq(f.hyd), thermometer_id: eq(f.thm),
    };
    setBusy(true);
    try {
      const r = await saveSample(s); refreshPending();
      toast(r.kind === 'queued' ? 'No connection: saved on this device, will send when online'
        : `Recorded ${r.sample_id}: ${r.result}${r.next_qc ? `. Next sample due ${r.next_qc}` : '. Re-test required'}`);
      setF((p) => ({ ...p, visual: 'Bright and Clear', water: 'Nil', lit: '', temp: '', dens: '', amb: '', cond: '', ctemp: '', sid: '' }));
    } catch (e) { toast(`Not saved: ${(e as Error).message}`); }
    setBusy(false);
  }

  return (
    <>
      <div className="warn">In classified (Zone 1/2) areas use only an ATEX/IECEx-certified device.</div>
      {loadErr && <div className="warn">{loadErr}</div>}
      <div className="card">
        <h2>New sample</h2>
        <ScanField id="tscan" label="Scan tank tag" value={tag} onChange={setTag} onScan={(c) => { scanTank(c); setTag(''); }} placeholder="TANK-05" />
        <div className="row">
          <div><label htmlFor="tank">Tank</label>
            <select id="tank" value={f.tank} onChange={(e) => pickTank(e.target.value)}>
              <option value="">Select</option>
              {ref?.tanks.map((t) => <option key={t.tank_no} value={t.tank_no}>Tank {t.tank_no} ({t.tank_type === 'Service tank' ? 'service' : 'storage'})</option>)}
            </select></div>
          <div><label htmlFor="prod">Product</label>
            <select id="prod" value={f.product} onChange={(e) => set('product')(e.target.value)}>
              <option value="">Select</option>{ref?.products.map((p) => <option key={p.name}>{p.name}</option>)}
            </select></div>
        </div>
        <div className="chip c-none" style={{ marginTop: 10, display: 'inline-block' }}>
          {tank ? `${tank.tank_type === 'Service tank' ? 'Service tank, sample daily' : 'Storage tank, sample weekly'}. Usual: ${tank.usual_product ?? 'not set'}` : 'Choose a tank'}
        </div>
        <div className="row">
          <div><label htmlFor="vis">Visual</label>
            <select id="vis" value={f.visual} onChange={(e) => set('visual')(e.target.value)}>{ref?.visual.map((v) => <option key={v}>{v}</option>)}</select></div>
          <div><label htmlFor="wat">Water</label>
            <select id="wat" value={f.water} onChange={(e) => set('water')(e.target.value)}>{ref?.water.map((v) => <option key={v}>{v}</option>)}</select></div>
        </div>
        {prod && f.water !== prod.water_accepted && (<><label htmlFor="lit">Litres of water drained</label>
          <input id="lit" type="number" inputMode="decimal" min="0" value={f.lit} onChange={(e) => set('lit')(e.target.value)} /></>)}
        <div className="row">
          <div><label htmlFor="pt">Product temp (°C)</label><input id="pt" type="number" inputMode="decimal" step="0.1" value={f.temp} onChange={(e) => set('temp')(e.target.value)} /></div>
          <div><label htmlFor="dn">Density at product temp (g/cm³)</label><input id="dn" type="number" inputMode="decimal" step="0.0001" value={f.dens} onChange={(e) => set('dens')(e.target.value)} /></div>
        </div>
        <label htmlFor="amb">Ambient temp (°C, optional)</label>
        <input id="amb" type="number" inputMode="decimal" step="0.1" value={f.amb} onChange={(e) => set('amb')(e.target.value)} />
        {needsCond && (
          <div className="row">
            <div><label htmlFor="cd">Conductivity (pS/m)</label><input id="cd" type="number" inputMode="decimal" value={f.cond} onChange={(e) => set('cond')(e.target.value)} /></div>
            <div><label htmlFor="ct">Test temp (°C)</label><input id="ct" type="number" inputMode="decimal" step="0.1" value={f.ctemp} onChange={(e) => set('ctemp')(e.target.value)} /></div>
          </div>)}
        <div className="d15"><span>Density at 15 °C (ASTM 53B)</span><b>{a.d15 != null ? `${a.d15.toFixed(1)} kg/m³` : '–'}</b></div>
        <div className={`big ${a.kind}`} aria-live="polite"><strong>{a.status}</strong><span>{a.detail}</span></div>
        {(ref?.equipment.length ?? 0) > 0 && (
          <details><summary>Equipment (scan)</summary>
            <ScanField id="hyd" label="Hydrometer ID" value={f.hyd} onChange={set('hyd')} />
            <ScanField id="thm" label="Thermometer ID" value={f.thm} onChange={set('thm')} />
          </details>)}
        <ScanField id="sid" label="Sample ID (blank = assigned automatically)" value={f.sid} onChange={set('sid')} placeholder="Scan label or leave blank" />
        <button className="go" disabled={a.block || busy || !tank} onClick={record}>{busy ? 'Saving…' : 'Record sample'}</button>
      </div>
    </>
  );
}

export default function Page() { return <Suspense fallback={<div className="boot">Loading…</div>}><SampleForm /></Suspense>; }
