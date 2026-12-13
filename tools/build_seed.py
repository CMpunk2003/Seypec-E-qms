"""Regenerate seed SQL from QMS_QC_Register_v2_8.xlsx (Tanks sheet + Table 53B density grid).
Usage: python tools/build_seed.py path/to/QMS_QC_Register_v2_8.xlsx"""
import sys, re, openpyxl
wb = openpyxl.load_workbook(sys.argv[1], data_only=True)

# Tanks
ws = wb['Tanks']; rows = []
for r in ws.iter_rows(min_row=5, values_only=True):
    if isinstance(r[0], (int, float)):
        prod = "'%s'" % r[2] if r[2] else 'null'
        rows.append("(%d,'%s',%s,'TANK-%02d')" % (r[0], r[1], prod, r[0]))
open('supabase/migrations/004_seed_tanks.sql', 'w').write(
    "insert into tanks (tank_no, tank_type, usual_product, barcode) values\n" + ",\n".join(rows) + ";\n")

# Density grid
ws = wb['Density table']
dens = [ws.cell(4, c).value for c in range(2, 400) if isinstance(ws.cell(4, c).value, (int, float))]
assert dens[0] == 700 and dens[-1] == 1010 and len(dens) == 311
out = []; r = 5
while isinstance(ws.cell(r, 1).value, (int, float)):
    vals = [ws.cell(r, c).value for c in range(2, 2 + 311)]
    assert all(isinstance(v, (int, float)) for v in vals), 'gap in table at row %d' % r
    out.append("(%s,'{%s}')" % (ws.cell(r, 1).value, ','.join('%.1f' % v for v in vals))); r += 1
open('supabase/migrations/006_seed_density_grid.sql', 'w').write(
    "-- Table 53B grid generated from QMS_QC_Register_v2_8.xlsx\ninsert into density_grid (temp_c, rho15) values\n" + ",\n".join(out) + ";\n")
print(len(rows), 'tanks;', len(out), 'grid rows')

# Offline density grid for the web app (integers = tenths of kg/m3, so the app and SQL agree exactly)
import json
rows = []; r = 5
while isinstance(ws.cell(r, 1).value, (int, float)):
    rows.append([int(round(ws.cell(r, c).value * 10)) for c in range(2, 2 + 311)]); r += 1
json.dump({'tmin': 15, 'step': 0.5, 'd0': 700, 'unit': 'tenths of kg/m3 at 15 C', 'rows': rows},
          open('web/public/density-grid.json', 'w'), separators=(',', ':'))
