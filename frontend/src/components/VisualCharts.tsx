import type { BatchEvent } from '../types';

export function ComplianceGauge({ pct, size = 76 }: { pct: number; size?: number }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.max(0, Math.min(100, pct)) / 100) * circ;
  const color = pct >= 80 ? '#059669' : pct >= 50 ? '#d97706' : '#dc2626';

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.9s ease-out' }}
        />
      </svg>
      <span className="absolute text-xs font-bold text-slate-800">{Math.round(pct)}%</span>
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
      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
        Belum ada data suhu tercatat pada batch ini.
      </div>
    );
  }

  const width = 520;
  const height = 180;
  const padX = 44;
  const padY = 24;
  const minT = 0;
  const maxT = 95;
  const threshold = holdingType === 'cold' ? 5 : 60;

  const toX = (idx: number) =>
    points.length === 1
      ? width / 2
      : padX + (idx / (points.length - 1)) * (width - padX * 2);
  const toY = (temp: number) => {
    const clamped = Math.max(minT, Math.min(maxT, temp));
    return height - padY - ((clamped - minT) / (maxT - minT)) * (height - padY * 2);
  };

  const polyPoints = points
    .map((p, i) => `${toX(i)},${toY(Number(p.temperature_c))}`)
    .join(' ');
  const thresholdY = toY(threshold);

  return (
    <div className="rounded-xl border border-slate-200 bg-gradient-to-b from-white to-slate-50 p-4">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-700">Kurva Suhu Rantai Pangan (°C)</span>
        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
          Batas Aman {holdingType === 'cold' ? '≤ 5°C' : '≥ 60°C'}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full overflow-visible">
        {/* Danger Zone Shading */}
        {holdingType !== 'cold' ? (
          <rect
            x={padX}
            y={thresholdY}
            width={width - padX * 2}
            height={height - padY - thresholdY}
            fill="rgba(239, 68, 68, 0.08)"
          />
        ) : (
          <rect
            x={padX}
            y={padY}
            width={width - padX * 2}
            height={thresholdY - padY}
            fill="rgba(239, 68, 68, 0.08)"
          />
        )}

        {/* Grid lines */}
        {[20, 40, 60, 80].map((val) => {
          const y = toY(val);
          return (
            <g key={val}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
              />
              <text x={8} y={y + 4} className="fill-slate-400 text-[10px]">
                {val}°C
              </text>
            </g>
          );
        })}

        {/* Safe Threshold Line */}
        <line
          x1={padX}
          y1={thresholdY}
          x2={width - padX}
          y2={thresholdY}
          stroke="#f59e0b"
          strokeWidth="1.5"
          strokeDasharray="6 4"
        />

        {/* Animated Polyline */}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#059669"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyPoints}
            className="animate-draw"
          />
        )}

        {/* Data points */}
        {points.map((p, i) => {
          const temp = Number(p.temperature_c);
          const x = toX(i);
          const y = toY(temp);
          const isUnsafe = holdingType === 'cold' ? temp > threshold : temp < threshold;
          const labelY = isUnsafe ? Math.min(height - padY - 6, y + 18) : y - 11;
          return (
            <g key={p.id}>
              <circle
                cx={x}
                cy={y}
                r={6}
                fill={isUnsafe ? '#dc2626' : '#059669'}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x={x}
                y={labelY}
                textAnchor="middle"
                stroke="#ffffff"
                strokeWidth="3.5"
                paintOrder="stroke"
                className={`text-[11px] font-bold ${isUnsafe ? 'fill-red-600' : 'fill-emerald-700'}`}
              >
                {temp.toFixed(1)}°C
              </text>
              <text
                x={x}
                y={height - 4}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-medium"
              >
                {p.event_type}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
