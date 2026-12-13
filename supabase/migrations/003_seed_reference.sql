insert into products (name, density_min_15, density_max_15, visual_accepted, water_accepted, conductivity_min, conductivity_max, source_note) values
 ('Gasoil',   820,  845, 'Yellowish',             'Nil', null, null, 'EN 590 range per v2_8 sheet (sheet cites EN228 - confirm; EN 228 is the petrol standard)'),
 ('MoGas',    720,  775, 'Bright and Clear',      'Nil', null, null, 'EN 228'),
 ('Fuel Oil', 810, 1010, 'Dark Brown or Opaque',  'Nil', null, null, 'Grade dependent ISO 8217'),
 ('Jet A1',   775,  840, 'Bright and Clear',      'Nil', 50,   600,  'D1655 / DEF STAN 91-091; confirm limits against SEYPEC procedure'),
 ('kerosene', 775,  840, 'Bright and Clear',      'Nil', null, null, 'Conductivity not assessed');

insert into settings (key, value, note) values
 ('qc_interval_service_days','1','PLACEHOLDER - replace with the interval in the SEYPEC QC procedure'),
 ('qc_interval_storage_days','7','PLACEHOLDER - replace with the interval in the SEYPEC QC procedure');

insert into visual_options (value, sort) values
 ('Bright and Clear',1),('Hazy',2),('Yellowish',3),('Blue',4),('Dark Brown',5),('Opaque',6),('Free water visible',7);
insert into water_options (value, sort) values ('Nil',1),('Present',2),('Traces',3);
