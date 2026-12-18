import { WeatherHourlyPoint } from '../../lib/types';

interface ForecastTrendChartProps {
  hourly: WeatherHourlyPoint[];
}

export function ForecastTrendChart({ hourly }: ForecastTrendChartProps) {
  if (!hourly || hourly.length < 2) {
    return (
      <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
        Hourly forecast points are unavailable for charting.
      </div>
    );
  }

  const width = 640;
  const height = 210;
  const pad = { top: 20, right: 20, bottom: 32, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allTemps = hourly.flatMap((p) => [p.tempC, p.apparentTempC]);
  const rawMin = Math.min(...allTemps);
  const rawMax = Math.max(...allTemps);
  const minT = Math.floor(Math.min(rawMin, 0) - 2);
  const maxT = Math.ceil(Math.max(rawMax, minT + 5) + 2);
  const spanT = Math.max(1, maxT - minT);

  const xFor = (idx: number) => pad.left + (idx / (hourly.length - 1)) * plotW;
  const yForTemp = (temp: number) => pad.top + ((maxT - temp) / spanT) * plotH;

  const tempPath = hourly
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yForTemp(p.tempC).toFixed(1)}`)
    .join(' ');
  const apparentPath = hourly
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yForTemp(p.apparentTempC).toFixed(1)}`)
    .join(' ');

  const zeroY = minT <= 0 && maxT >= 0 ? yForTemp(0) : null;
  const tickStep = hourly.length > 48 ? 12 : 6;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h4 className="text-sm font-semibold text-slate-800">
          Next {hourly.length}h Temperature &amp; Precipitation Forecast (UTC)
        </h4>
        <div className="flex items-center space-x-4 text-xs text-slate-600">
          <span className="inline-flex items-center">
            <span className="w-3 h-0.5 bg-sky-600 mr-1.5" /> Air Temp (°C)
          </span>
          <span className="inline-flex items-center">
            <span className="w-3 h-0.5 bg-indigo-500 border-b border-dashed mr-1.5" /> Feels-Like (°C)
          </span>
          <span className="inline-flex items-center">
            <span className="w-2.5 h-2.5 bg-blue-200 mr-1.5 rounded-sm" /> Precip %
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible" role="img" aria-label="72-hour forecast trend chart">
        {/* Horizontal temperature grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const val = Math.round(maxT - frac * spanT);
          const y = pad.top + frac * plotH;
          return (
            <g key={frac}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={pad.left - 6} y={y + 3} textAnchor="end" fontSize="10" fill="#64748b">
                {val}°
              </text>
            </g>
          );
        })}

        {/* 0°C Freezing reference line */}
        {zeroY !== null && (
          <g>
            <line
              x1={pad.left}
              y1={zeroY}
              x2={width - pad.right}
              y2={zeroY}
              stroke="#ef4444"
              strokeWidth="1"
              strokeDasharray="4 3"
              opacity="0.7"
            />
            <text x={width - pad.right} y={zeroY - 4} textAnchor="end" fontSize="9" fill="#dc2626">
              0°C freezing
            </text>
          </g>
        )}

        {/* Precipitation probability bars */}
        {hourly.map((p, i) => {
          const barH = (Math.max(0, Math.min(100, p.precipProbPct)) / 100) * (plotH * 0.35);
          if (barH <= 0.5) return null;
          const barW = Math.max(2, plotW / hourly.length - 1);
          return (
            <rect
              key={p.time}
              x={xFor(i) - barW / 2}
              y={pad.top + plotH - barH}
              width={barW}
              height={barH}
              fill="#bfdbfe"
              opacity="0.75"
            />
          );
        })}

        {/* Temperature curves */}
        <path d={apparentPath} fill="none" stroke="#6366f1" strokeWidth="1.8" strokeDasharray="4 3" />
        <path d={tempPath} fill="none" stroke="#0284c7" strokeWidth="2.2" />

        {/* X-axis labels */}
        {hourly.map((p, i) => {
          if (i % tickStep !== 0 && i !== hourly.length - 1) return null;
          const label = `+${i}h`;
          return (
            <text key={p.time} x={xFor(i)} y={height - 8} textAnchor="middle" fontSize="10" fill="#64748b">
              {label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
