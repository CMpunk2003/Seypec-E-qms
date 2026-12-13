import { density15, type Grid } from './density';
import type { Product } from './types';

export type Input = {
  tank: number | null; product: string; visual: string; water: string;
  waterRemoved: number | null; temp: number | null; densityG: number | null; conductivity: number | null;
};
export type Assessment = {
  kind: 'wait' | 'pass' | 'rev';
  status: string;
  detail: string;            // friendly text for the operator
  reason: string | null;     // identical to the database review_reason
  d15: number | null;
  kg: number | null;
  block: boolean;            // true = cannot be recorded yet
};

const wait = (status: string, detail: string): Assessment => ({ kind: 'wait', status, detail, reason: null, d15: null, kg: null, block: true });

/** Port of the Excel register logic and of fn_assess() in the database. Same checks, same order. */
export function assess(i: Input, p: Product | undefined, grid: Grid | null): Assessment {
  if (!i.tank || !i.product || !i.visual || !i.water || i.temp == null || i.densityG == null)
    return wait('Enter data', 'Tank, product, temperature and density are required');
  // operator typo guards (client only): density is g/cm3, not kg/m3
  if (i.densityG < 0.5 || i.densityG > 1.2 || i.temp < 0 || i.temp > 90)
    return wait('Check entry', 'Density is in g/cm³ (e.g. 0.8400); temperature in °C');
  if (!p) return wait('Check entry', 'Product is not in the specification list');

  const needsCond = p.conductivity_min != null && p.conductivity_max != null;
  if (needsCond && i.conductivity == null) return wait('Incomplete', `${p.name} needs a conductivity reading`);

  const kg = Math.round(i.densityG * 10000) / 10;
  const rev = (reason: string, detail: string, d15: number | null): Assessment =>
    ({ kind: 'rev', status: 'Review sample', detail, reason, d15, kg, block: false });

  if (p.density_min_15 == null || p.density_max_15 == null || !p.visual_accepted || !p.water_accepted)
    return rev('Spec not set', 'Specification limits are not set for this product', null);
  const d15 = grid ? density15(i.temp, kg, grid) : null;
  if (!grid) return wait('Loading', 'Density table is still loading');
  if (d15 == null) return rev('Density not in table', 'Density not in table (15–80 °C, 700–1010 kg/m³): recheck readings', null);
  if (d15 < p.density_min_15 || d15 > p.density_max_15)
    return rev('Density out of range', `Density at 15 °C ${d15.toFixed(1)} is outside ${p.density_min_15}–${p.density_max_15} kg/m³`, d15);
  if (!p.visual_accepted.toLowerCase().includes(i.visual.toLowerCase()))
    return rev(`Visual not ${p.visual_accepted}`, `Visual must be ${p.visual_accepted}`, d15);
  if (i.water !== p.water_accepted) {
    const rec = i.waterRemoved == null;
    return rev(`Water ${i.water.toLowerCase()}${rec ? ': record litres removed' : ''}`,
      `Water ${i.water.toLowerCase()}${rec ? ': record litres drained' : ''}`, d15);
  }
  if (needsCond && (i.conductivity! < p.conductivity_min! || i.conductivity! > p.conductivity_max!))
    return rev('Conductivity out of range', `Conductivity outside ${p.conductivity_min}–${p.conductivity_max} pS/m`, d15);
  return { kind: 'pass', status: 'Pass', detail: 'All specifications met', reason: 'OK', d15, kg, block: false };
}
