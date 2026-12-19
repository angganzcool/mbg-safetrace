import type { BatchEvent } from '../types';

const STAGE_LABELS: Record<string, string> = {
  COOKED: 'Masak',
  PACKED: 'Kemas',
  DISPATCHED: 'Kirim',
  RECEIVED: 'Terima',
  SERVED: 'Saji',
  NOTE: 'Catatan',
};

export function ComplianceGauge({ pct, size = 72 }: { pct: number; size?: number }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  // Keep a small visible warning arc even at 0% so it looks like an active alert rather than disabled gray
  const visualPct = pct <= 0 ? 8 : Math.max(8, Math.min(100, pct));
  const offset = circ - (visualPct / 100) * circ;

  const isGood = pct >= 80;
  const isWarn = pct >= 50 && pct < 80;

  const strokeColor = isGood ? '#059669' : isWarn ? '#d97706' : '#dc2626';
  const trackColor = isGood ? '#d1fae5' : isWarn ? '#fef3c7' : '#fee2e2';
  const textClass = isGood ? 'text-emerald-800' : isWarn ? 'text-amber-800' : 'text-red-700';

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.6s ease-out' }}
        />
      </svg>
      <div className="absolute flex flex-col items-center leading-none">
        <span className={`text-xs font-extrabold ${textClass}`}>{Math.round(pct)}%</span>
        <span className="mt-0.5 text-[9px] font-semibold text-slate-400">SOP</span>
      </div>
    </div>
  );
}

export function TemperatureChainChart({
  events,
  holdingType = 'hot',
}: {
  events: BatchEvent[];
  holdingType?: string | null;
}) {
  const points = events.filter((e) => e.temperature_c !== null && e.temperature_c !== undefined);

  if (points.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
        Belum ada data suhu tercatat pada batch ini.
      </div>
    );
  }

  const isCold = holdingType === 'cold';
  const width = 580;
  const height = 224;
  const padLeft = 58;
  const padRight = 38;
  const padTop = 34;
  const padBottom = 42;
  const minT = isCold ? -2 : 10;
  const maxT = isCold ? 20 : 95;
  const threshold = isCold ? 5 : 60;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const innerX = 32;

  const toX = (idx: number) =>
    points.length === 1
      ? padLeft + plotW / 2
      : padLeft + innerX + (idx / (points.length - 1)) * (plotW - innerX * 2);

  const toY = (temp: number) => {
    const clamped = Math.max(minT, Math.min(maxT, temp));
    return padTop + plotH - ((clamped - minT) / (maxT - minT)) * plotH;
  };

  const coords = points.map((p, i) => {
    const temp = Number(p.temperature_c);
    return {
      ...p,
      temp,
      x: toX(i),
      y: toY(temp),
      isUnsafe: isCold ? temp > threshold : temp < threshold,
    };
  });

  const polyPoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPoints =
    coords.length > 1
      ? `${coords[0].x},${padTop + plotH} ${polyPoints} ${coords[coords.length - 1].x},${padTop + plotH}`
      : '';
  const thresholdY = toY(threshold);
  const hasViolation = coords.some((c) => c.isUnsafe);
  const gridTicks = isCold ? [0, 5, 10, 15] : [20, 40, 60, 80];

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50/80 p-4 shadow-2xs">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-800">Kurva Suhu Rantai Pangan (°C)</span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
            {isCold ? 'Rantai Dingin' : 'Rantai Panas'}
          </span>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            hasViolation
              ? 'bg-red-50 text-red-700 ring-1 ring-red-200'
              : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
          }`}
        >
          Standar SOP {isCold ? '≤ 5°C' : '≥ 60°C'}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full overflow-visible">
        <defs>
          <linearGradient id="tempAreaSafe" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="tempAreaRisk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {/* Danger Zone Shading */}
        {!isCold ? (
          <rect
            x={padLeft}
            y={thresholdY}
            width={plotW}
            height={padTop + plotH - thresholdY}
            rx={6}
            fill="rgba(239, 68, 68, 0.06)"
          />
        ) : (
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={thresholdY - padTop}
            rx={6}
            fill="rgba(239, 68, 68, 0.06)"
          />
        )}

        {/* Horizontal Grid Lines */}
        {gridTicks.map((val) => {
          const y = toY(val);
          return (
            <g key={val}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 10}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {val}°C
              </text>
            </g>
          );
        })}

        {/* Threshold Reference Line */}
        <line
          x1={padLeft}
          y1={thresholdY}
          x2={width - padRight}
          y2={thresholdY}
          stroke="#f59e0b"
          strokeWidth="1.75"
          strokeDasharray="6 4"
        />

        {/* Soft Area Fill */}
        {coords.length > 1 && (
          <polygon
            points={areaPoints}
            fill={hasViolation ? 'url(#tempAreaRisk)' : 'url(#tempAreaSafe)'}
          />
        )}

        {/* Connecting Curve */}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={hasViolation ? '#0d9488' : '#059669'}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyPoints}
            className="animate-draw"
          />
        )}

        {/* Data Points & Pill Labels */}
        {coords.map((c) => {
          // Place pill cleanly above safe points, or below unsafe hot points so threshold line never crosses text
          const placeBelow = !isCold && c.isUnsafe;
          const pillY = placeBelow
            ? Math.min(padTop + plotH - 18, c.y + 12)
            : Math.max(6, c.y - 28);
          const labelText = `${c.temp.toFixed(1)}°C`;

          return (
            <g key={c.id}>
              <circle
                cx={c.x}
                cy={c.y}
                r={7}
                fill={c.isUnsafe ? '#dc2626' : '#059669'}
                stroke="#ffffff"
                strokeWidth="2.5"
              />
              <rect
                x={c.x - 24}
                y={pillY}
                width={48}
                height={18}
                rx={6}
                fill={c.isUnsafe ? '#fef2f2' : '#ecfdf5'}
                stroke={c.isUnsafe ? '#fecaca' : '#a7f3d0'}
                strokeWidth="1"
              />
              <text
                x={c.x}
                y={pillY + 12.5}
                textAnchor="middle"
                className={`font-mono text-[10px] font-bold ${
                  c.isUnsafe ? 'fill-red-700' : 'fill-emerald-800'
                }`}
              >
                {labelText}
              </text>

              {/* Dual-line Stage X-Axis Label */}
              <text
                x={c.x}
                y={height - 18}
                textAnchor="middle"
                className="fill-slate-700 text-[11px] font-bold"
              >
                {STAGE_LABELS[c.event_type] || c.event_type}
              </text>
              <text
                x={c.x}
                y={height - 5}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[9px]"
              >
                {c.event_type}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
