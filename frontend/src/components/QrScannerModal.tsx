import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Search, X } from 'lucide-react';

export function QrScannerModal({
  onDetected,
  onClose,
}: {
  onDetected: (qrCode: string) => void;
  onClose: () => void;
}) {
  const [manualCode, setManualCode] = useState('');
  const [camError, setCamError] = useState<string | null>(null);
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
      .catch(() => {
        setCamError(
          'Kamera tidak tersedia atau izin kamera ditolak. Anda tetap bisa memasukkan kode QR secara manual di bawah.'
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
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">Scan QR Batch Ompreng</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {camError ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {camError}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
              <div id="mbg-qr-reader" className="w-full" />
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2 border-t border-slate-100 pt-3">
            <label className="block text-xs font-semibold text-slate-600">
              Atau masukkan kode QR secara manual:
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
                Cari
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
