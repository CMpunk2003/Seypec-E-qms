'use client';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { useApp } from '@/components/Providers';

interface LatestDipRow {
  tank_no: number;
  barcode: string | null;
  tank_type: string;
  usual_product: string | null;
  active: boolean;
  dip_id: string | null;
  product_dip_mm: number | null;
  water_dip_mm: number | null;
  dip_type: 'innage' | 'ullage' | null;
  notes: string | null;
  dipped_at: string | null;
  dipped_by_name: string | null;
}

export default function DipsPage() {
  const { session } = useApp();
  const [rows, setRows] = useState<LatestDipRow[] | null>(null);
  const [selected, setSelected] = useState<LatestDipRow | null>(null);
  const [productDip, setProductDip] = useState('');
  const [waterDip, setWaterDip] = useState('0');
  const [dipType, setDipType] = useState<'innage' | 'ullage'>('innage');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  async function loadDips() {
    const { data, error } = await sb()
      .from('latest_tank_dips')
      .select('*')
      .order('tank_no', { ascending: true });
    if (error) setErr(error.message);
    else setRows((data ?? []) as LatestDipRow[]);
  }

  useEffect(() => {
    loadDips();
  }, []);

  function openTank(t: LatestDipRow) {
    setSelected(t);
    setProductDip('');
    setWaterDip('0');
    setDipType(t.dip_type ?? 'innage');
    setNotes('');
    setErr('');
    setMsg('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !session?.user?.id) return;
    const pVal = parseFloat(productDip);
    const wVal = parseFloat(waterDip || '0');
    if (Number.isNaN(pVal) || pVal < 0) {
      setErr('Enter a valid product dip in mm.');
      return;
    }
    if (Number.isNaN(wVal) || wVal < 0) {
      setErr('Enter a valid water dip in mm.');
      return;
    }

    setSaving(true);
    setErr('');
    const { error } = await sb().from('tank_dips').insert({
      tank_no: selected.tank_no,
      product_dip_mm: pVal,
      water_dip_mm: wVal,
      dip_type: dipType,
      notes: notes.trim() || null,
      dipped_by: session.user.id,
    });
    setSaving(false);

    if (error) {
      setErr(error.message);
      return;
    }

    setMsg(`Tank ${selected.tank_no} dip saved (${pVal} mm).`);
    setSelected(null);
    await loadDips();
  }

  if (err && !rows) return <div className="warn">{err}</div>;
  if (!rows) return <div className="boot">Loading…</div>;

  return (
    <>
      <h2 style={{ margin: '6px 2px 10px' }}>Tank dips</h2>

      {msg && (
        <div className="card" style={{ borderLeft: '4px solid #16a34a', marginBottom: 10 }}>
          {msg}
        </div>
      )}

      {selected && (
        <form onSubmit={handleSave} className="card" style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <b>Log dip — Tank {selected.tank_no} ({selected.usual_product ?? 'Unassigned'})</b>
            <button type="button" className="mini sec" onClick={() => setSelected(null)}>Cancel</button>
          </div>

          <small style={{ display: 'block', marginBottom: 10, opacity: 0.85 }}>
            {selected.product_dip_mm !== null
              ? `Previous level: ${selected.product_dip_mm} mm (${selected.dip_type ?? 'innage'}) · Water: ${selected.water_dip_mm ?? 0} mm`
              : 'No previous dip recorded for this tank.'}
          </small>

          {err && <div className="warn" style={{ marginBottom: 8 }}>{err}</div>}

          <label style={{ display: 'block', marginBottom: 8 }}>
            <span>Measurement type</span>
            <select value={dipType} onChange={(e) => setDipType(e.target.value as 'innage' | 'ullage')}>
              <option value="innage">Innage (product depth)</option>
              <option value="ullage">Ullage (air space)</option>
            </select>
          </label>

          <label style={{ display: 'block', marginBottom: 8 }}>
            <span>Product dip (mm) *</span>
            <input
              type="number"
              step="0.1"
              min="0"
              required
              placeholder={selected.product_dip_mm !== null ? `Last: ${selected.product_dip_mm}` : 'e.g. 4250.5'}
              value={productDip}
              onChange={(e) => setProductDip(e.target.value)}
            />
          </label>

          <label style={{ display: 'block', marginBottom: 8 }}>
            <span>Water cut dip (mm)</span>
            <input
              type="number"
              step="0.1"
              min="0"
              value={waterDip}
              onChange={(e) => setWaterDip(e.target.value)}
            />
          </label>

          <label style={{ display: 'block', marginBottom: 10 }}>
            <span>Notes (optional)</span>
            <input
              type="text"
              placeholder="e.g. Before transfer, paste clean"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          <button type="submit" disabled={saving} style={{ width: '100%' }}>
            {saving ? 'Saving…' : `Save Tank ${selected.tank_no} Dip`}
          </button>
        </form>
      )}

      {rows.map((t) => (
        <button
          key={t.tank_no}
          type="button"
          className="tank"
          onClick={() => openTank(t)}
          style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
        >
          <span className="n">{t.tank_no}</span>
          <span>
            {t.tank_type === 'Service tank' ? 'Service' : 'Storage'} · {t.usual_product ?? 'not set'}
            <small style={{ display: 'block' }}>
              {t.product_dip_mm !== null
                ? `Last dip: ${t.product_dip_mm} mm (${t.dip_type ?? 'innage'}) · Water: ${t.water_dip_mm ?? 0} mm · ${new Date(t.dipped_at!).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                : 'No dip logged yet — tap to record'}
            </small>
          </span>
          <span className="chips">
            <span className={`chip ${t.product_dip_mm !== null ? 'c-pass' : 'c-none'}`}>
              {t.product_dip_mm !== null ? `${t.product_dip_mm} mm` : '—'}
            </span>
          </span>
        </button>
      ))}
    </>
  );
}
