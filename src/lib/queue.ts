'use client';
import { sb } from './supabase';
import type { NewSample } from './types';

const KEY = 'seypec_pending_v1';
export type Pending = { localId: string; savedAt: string; sample: NewSample };
const read = (): Pending[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const write = (q: Pending[]) => localStorage.setItem(KEY, JSON.stringify(q));
export const pendingCount = () => read().length;

export type SaveOutcome =
  | { kind: 'saved'; sample_id: string | null; result: string | null; reason: string | null; next_qc: string | null }
  | { kind: 'queued' };

const isNetworkError = (m: string) => /fetch|network|failed to load|offline/i.test(m);

/** Saves online; if the network is down the sample is kept on the device and sent later. */
export async function saveSample(sample: NewSample): Promise<SaveOutcome> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return queue(sample);
  const { data, error } = await sb().from('qc_samples').insert(sample)
    .select('sample_id,result,review_reason,next_qc').single();
  if (error) {
    if (isNetworkError(error.message)) return queue(sample);
    throw new Error(error.message);
  }
  return { kind: 'saved', sample_id: data.sample_id, result: data.result, reason: data.review_reason, next_qc: data.next_qc };
}

function queue(sample: NewSample): SaveOutcome {
  write([...read(), { localId: crypto.randomUUID(), savedAt: new Date().toISOString(), sample }]);
  return { kind: 'queued' };
}

/** Sends queued samples in order. Stops at the first network failure; drops nothing silently. */
export async function flushQueue(): Promise<{ sent: number; failed: string[] }> {
  let sent = 0; const failed: string[] = [];
  for (const item of read()) {
    const { error } = await sb().from('qc_samples').insert(item.sample);
    if (!error) { write(read().filter((x) => x.localId !== item.localId)); sent++; continue; }
    if (isNetworkError(error.message)) break;
    failed.push(`Tank ${item.sample.tank_no}: ${error.message}`);   // stays queued so nothing is lost
  }
  return { sent, failed };
}
