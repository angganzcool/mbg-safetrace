import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, QrCode, Search, X } from 'lucide-react';

export interface DemoQrChip {
  qr_code: string;
  label: string;
  risky?: boolean;
}

export function QrScannerModal({
  onDetected,
  onClose,
  demoBatches = [],
}: {
  onDetected: (qrCode: string) => void;
  onClose: () => void;
  demoBatches?: DemoQrChip[];
}) {
  const [manualCode, setManualCode] = useState('');
  const [camError, setCamError] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);

  useEffect(() => {
    const readerId = 'mbg-qr-reader';
    const scanner = new Html5Qrcode(readerId);
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          if (handledRef.current) return;
          handledRef.current = true;
          const clean = decodedText.trim();
          scanner
            .stop()
            .catch(() => {})
            .finally(() => onDetected(clean));
        },
        () => {
          // Ignore per-frame decode misses
        }
      )
      .then(() => setInitializing(false))
      .catch(() => {
        setInitializing(false);
        setCamError(
          'Kamera tidak terdeteksi di perangkat ini. Gunakan tombol pilih cepat di bawah atau ketik kode QR ompreng.'
        );
      });

    return () => {
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, [onDetected]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetected(manualCode.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs">
      <div className="animate-fade-up w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Pemindai QR Batch Ompreng</h2>
              <p className="text-[11px] text-slate-500">Arahkan kamera ke stiker QR wadah MBG</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {camError ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-900 px-4 py-7 text-center text-white">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-emerald-400">
                <QrCode className="h-6 w-6" />
              </div>
              <p className="text-xs font-semibold text-slate-200">Mode Presentasi Desktop</p>
              <p className="max-w-xs text-[11px] text-slate-400">{camError}</p>
            </div>
          ) : (
            <div className="relative min-h-[210px] overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
              {initializing && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
                  Mengaktifkan kamera pemindai...
                </div>
              )}
              <div id="mbg-qr-reader" className="w-full" />
            </div>
          )}

          {demoBatches.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Simulasi Scan Cepat (1-Klik Presentasi)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {demoBatches.slice(0, 4).map((b) => (
                  <button
                    key={b.qr_code}
                    type="button"
                    onClick={() => onDetected(b.qr_code)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold transition ${
                      b.risky
                        ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {b.qr_code}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2 border-t border-slate-100 pt-3">
            <label className="block text-xs font-semibold text-slate-600">
              Atau ketik kode QR secara manual:
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="mis. MBG-JKT02-001"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Search className="h-3.5 w-3.5" />
                Buka
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
