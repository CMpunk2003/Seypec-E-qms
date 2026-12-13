'use client';
import { useEffect, useRef, useState } from 'react';

/* eslint-disable @typescript-eslint/no-explicit-any */
const FORMATS = ['code_128', 'code_39', 'qr_code', 'ean_13', 'ean_8', 'data_matrix', 'itf', 'codabar'];

/**
 * Text box that works with
 *  - hardware / Bluetooth scanners in keyboard mode (the scanner "types" the code then presses Enter), and
 *  - the phone camera where the browser supports BarcodeDetector (Chrome on Android).
 */
export function ScanField({ id, label, value, onChange, onScan, placeholder }: {
  id: string; label: string; value: string; onChange: (v: string) => void; onScan?: (v: string) => void; placeholder?: string;
}) {
  const [cam, setCam] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => setSupported(typeof window !== 'undefined' && 'BarcodeDetector' in window), []);
  const done = (v: string) => { const t = v.trim(); if (t) { onChange(t); onScan?.(t); } };
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="scan">
        <input id={id} value={value} placeholder={placeholder} autoComplete="off" autoCapitalize="characters"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done((e.target as HTMLInputElement).value); } }} />
        {supported && <button type="button" className="mini sec" aria-label={`Scan ${label} with camera`} onClick={() => setCam(true)}>Scan</button>}
      </div>
      {cam && <Camera onClose={() => setCam(false)} onCode={(c) => { setCam(false); done(c); }} />}
    </>
  );
}

function Camera({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false, tm: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream; await video.current.play();
        const det = new (window as any).BarcodeDetector({ formats: FORMATS });
        const tick = async () => {
          if (stop || !video.current) return;
          try { const r = await det.detect(video.current); if (r.length) return onCode(r[0].rawValue); } catch {}
          tm = setTimeout(tick, 200);
        };
        tick();
      } catch { setErr('Camera not available. Allow camera access, or type the code.'); }
    })();
    return () => { stop = true; clearTimeout(tm); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode]);
  return (
    <div className="cam" role="dialog" aria-label="Scan barcode">
      <video ref={video} playsInline muted />
      <p>{err || 'Point the camera at the barcode'}</p>
      <button type="button" className="go" onClick={onClose}>Cancel</button>
    </div>
  );
}
