// Checks that the app's density engine gives exactly the same answer as the database function.
// Usage: node --experimental-strip-types scripts/parity.mts expected.csv   (t,rho,expected per line; empty expected = not in table)
import { readFileSync } from 'node:fs';
import { density15 } from '../src/lib/density.ts';
const grid = JSON.parse(readFileSync(new URL('../public/density-grid.json', import.meta.url), 'utf8'));
const lines = readFileSync(process.argv[2] ?? 'expected.csv', 'utf8').trim().split('\n');
let bad = 0;
for (const l of lines) {
  const [t, r, e] = l.split(',');
  const got = density15(+t, +r, grid), exp = e === '' ? null : +e;
  if (got !== exp) { bad++; if (bad <= 10) console.log('MISMATCH', t, r, 'app', got, 'db', exp); }
}
console.log(`${lines.length} points compared, ${bad} mismatches`);
