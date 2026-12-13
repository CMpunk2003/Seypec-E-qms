export type Product = {
  name: string;
  density_min_15: number | null;
  density_max_15: number | null;
  visual_accepted: string | null;
  water_accepted: string | null;
  conductivity_min: number | null;
  conductivity_max: number | null;
};
export type Tank = { tank_no: number; tank_type: 'Service tank' | 'Storage'; usual_product: string | null; barcode: string | null };
export type Equipment = { equipment_id: string; kind: string; cal_due: string | null };
export type RefData = {
  products: Product[];
  tanks: Tank[];
  visual: string[];
  water: string[];
  equipment: Equipment[];
};
export type Sample = {
  id: string;
  sample_id: string | null;
  sample_date: string;
  created_at: string;
  tank_no: number;
  tank_type: string | null;
  product: string;
  visual: string | null;
  water_content: string | null;
  water_removed_l: number | null;
  product_temp_c: number | null;
  density_g_cm3: number | null;
  density_kg_m3: number | null;
  density_15: number | null;
  conductivity_ps_m: number | null;
  result: string | null;
  review_reason: string | null;
  next_qc: string | null;
  voided_at: string | null;
  void_reason: string | null;
  sampled_by: string | null;
};
export type TankStatus = {
  tank_no: number; tank_type: string; usual_product: string | null;
  last_sample: string | null; last_product: string | null; last_density_15: number | null;
  last_result: string | null; next_qc: string | null; qc_status: string;
};
export type NewSample = {
  tank_no: number; product: string; visual: string; water_content: string;
  product_temp_c: number; density_g_cm3: number; sample_time: string;
  water_removed_l?: number | null; ambient_temp_c?: number | null;
  conductivity_ps_m?: number | null; conductivity_temp_c?: number | null;
  sample_id?: string | null; hydrometer_id?: string | null; thermometer_id?: string | null;
};
