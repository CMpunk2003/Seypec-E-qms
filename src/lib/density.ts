// ASTM D1250 / API 11.1 Table 53B lookup with bilinear interpolation.
// Mirrors fn_density15() in supabase/migrations/002_validation.sql and Excel column K.
// All arithmetic is on integers (tenths of kg/m3, hundredths of a degree) so the app and the database agree exactly.
export type Grid = { tmin: number; step: number; d0: number; rows: number[][] };

export function density15(tempC: number, kgm3: number, g: Grid): number | null {
  if (!Number.isFinite(tempC) || !Number.isFinite(kgm3)) return null;
  const t100 = Math.round(tempC * 100);           // DB stores temperature to 0.01
  const rho10 = Math.round(kgm3 * 10);            // DB stores density to 0.1 kg/m3
  const tmin100 = Math.round(g.tmin * 100), step100 = Math.round(g.step * 100);
  const tmax100 = tmin100 + (g.rows.length - 1) * step100;
  const cols = g.rows[0].length, dmax10 = (g.d0 + cols - 1) * 10;
  if (t100 < tmin100 || t100 > tmax100 || rho10 < g.d0 * 10 || rho10 > dmax10) return null;

  const i0 = Math.floor((t100 - tmin100) / step100);
  const fn = (t100 - tmin100) % step100;          // numerator of temperature fraction (denominator step100 = 50)
  const i1 = fn === 0 ? i0 : i0 + 1;
  const c0 = Math.floor(rho10 / 10) - g.d0;
  const fd = rho10 % 10;                          // numerator of density fraction (denominator 10)
  const c1 = fd === 0 ? c0 : c0 + 1;

  const v00 = g.rows[i0][c0], v10 = g.rows[i1][c0], v01 = g.rows[i0][c1], v11 = g.rows[i1][c1];
  const N = (10 - fd) * ((step100 - fn) * v00 + fn * v10) + fd * ((step100 - fn) * v01 + fn * v11);
  const D = 10 * step100;                         // result (tenths) = N / D, rounded half up
  const r10 = Math.floor((2 * N + D) / (2 * D));
  return r10 / 10;
}
