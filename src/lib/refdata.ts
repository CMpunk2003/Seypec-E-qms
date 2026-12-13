'use client';
import { sb } from './supabase';
import type { Grid } from './density';
import type { RefData } from './types';

const REF_KEY = 'seypec_ref_v1';

/** Reference data (specs, tanks, lists, equipment). Falls back to the last copy when offline. */
export async function loadRef(): Promise<RefData> {
  try {
    const s = sb();
    const [p, t, v, w, e] = await Promise.all([
      s.from('products').select('*').order('name'),
      s.from('tanks').select('tank_no,tank_type,usual_product,barcode').eq('active', true).order('tank_no'),
      s.from('visual_options').select('value').order('sort'),
      s.from('water_options').select('value').order('sort'),
      s.from('equipment').select('equipment_id,kind,cal_due').eq('active', true),
    ]);
    const err = p.error || t.error || v.error || w.error || e.error;
    if (err) throw err;
    const ref: RefData = {
      products: p.data ?? [], tanks: t.data ?? [], visual: (v.data ?? []).map((x) => x.value),
      water: (w.data ?? []).map((x) => x.value), equipment: e.data ?? [],
    };
    try { localStorage.setItem(REF_KEY, JSON.stringify(ref)); } catch {}
    return ref;
  } catch (err) {
    const cached = typeof localStorage !== 'undefined' ? localStorage.getItem(REF_KEY) : null;
    if (cached) return JSON.parse(cached) as RefData;
    throw err;
  }
}

let gridPromise: Promise<Grid> | null = null;
export function loadGrid(): Promise<Grid> {
  gridPromise ??= fetch('/density-grid.json').then((r) => {
    if (!r.ok) throw new Error('density table unavailable');
    return r.json() as Promise<Grid>;
  }).catch((e) => { gridPromise = null; throw e; });
  return gridPromise;
}
