import React, { useState } from 'react';

export interface IntervalSeriesPoint {
  label: string;
  value: number;
  low?: number;
  high?: number;
  isPrediction?: boolean;
  secondaryValue?: number;
}

export const TimeSeriesIntervalChart: React.FC<{
  points: IntervalSeriesPoint[];
  yLabel: string;
  primaryName: string;
  secondaryName?: string;
  thresholdValue?: number;
  thresholdLabel?: string;
  height?: number;
}> = ({
  points,
  yLabel,
  primaryName,
  secondaryName,
  thresholdValue,
  thresholdLabel,
  height = 240,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="notice-box">
        No time-series observations available yet for plotting.
      </div>
    );
  }

  const width = 760;
  const padL = 52;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const pw = width - padL - padR;
  const ph = height - padT - padB;

  const allVals = points.flatMap((p) => [
    p.value,
    p.low ?? p.value,
    p.high ?? p.value,
    p.secondaryValue ?? p.value,
    thresholdValue ?? 0,
  ]);
  const maxY = Math.max(2, ...allVals) * 1.15;
  const xFor = (i: number) =>
    points.length === 1 ? padL + pw / 2 : padL + (i / (points.length - 1)) * pw;
  const yFor = (v: number) => padT + ph - (Math.max(0, v) / maxY) * ph;

  const histPoints = points
    .map((p, idx) => ({ ...p, idx }))
    .filter((p) => !p.isPrediction);
  const predPoints = points
    .map((p, idx) => ({ ...p, idx }))
    .filter((p) => p.isPrediction);

  // Stitch last historical point onto prediction path so lines connect seamlessly
  const stitchedPred =
    histPoints.length > 0 && predPoints.length > 0
      ? [histPoints[histPoints.length - 1], ...predPoints]
      : predPoints;

  const bandPoints = points.filter((p) => p.low !== undefined && p.high !== undefined);
  const bandPolygon =
    bandPoints.length > 1
      ? [
          ...points.map((p, i) => `${xFor(i)},${yFor(p.high ?? p.value)}`),
          ...points
            .slice()
            .reverse()
            .map((p, ri) => {
              const i = points.length - 1 - ri;
              return `${xFor(i)},${yFor(p.low ?? p.value)}`;
            }),
        ].join(' ')
      : '';

  const buildPath = (arr: Array<{ idx: number; value: number }>) =>
    arr
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(p.idx).toFixed(1)} ${yFor(p.value).toFixed(1)}`)
      .join(' ');

  const secPath =
    secondaryName && points.some((p) => p.secondaryValue !== undefined)
      ? points
          .map(
            (p, i) =>
              `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.secondaryValue ?? 0).toFixed(1)}`
          )
          .join(' ')
      : '';

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label={`${primaryName} interactive time series`}
      >
        {/* Horizontal Grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padT + ph * (1 - frac);
          const val = maxY * frac;
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={padL + pw}
                y2={y}
                stroke="rgba(148,163,184,0.14)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fill="#7e8fa4"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {val.toFixed(val >= 10 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {/* Y Label */}
        <text
          x={14}
          y={padT + ph / 2}
          transform={`rotate(-90 14 ${padT + ph / 2})`}
          textAnchor="middle"
          fill="#9baabd"
          fontSize="11"
        >
          {yLabel}
        </text>

        {/* Threshold Line */}
        {thresholdValue !== undefined && (
          <g>
            <line
              x1={padL}
              y1={yFor(thresholdValue)}
              x2={padL + pw}
              y2={yFor(thresholdValue)}
              stroke="#f4b860"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
            {thresholdLabel && (
              <text
                x={padL + pw - 4}
                y={Math.max(padT + 12, yFor(thresholdValue) - 5)}
                textAnchor="end"
                fill="#f4b860"
                fontSize="11"
              >
                {thresholdLabel}
              </text>
            )}
          </g>
        )}

        {/* Shaded 90% Prediction Interval */}
        {bandPolygon && (
          <polygon
            points={bandPolygon}
            fill="rgba(167, 139, 250, 0.18)"
            stroke="rgba(167, 139, 250, 0.35)"
            strokeWidth={1}
          />
        )}

        {/* Secondary Series */}
        {secPath && (
          <path
            d={secPath}
            fill="none"
            stroke="#36d6c4"
            strokeWidth={2}
            strokeDasharray="4 3"
          />
        )}

        {/* Historical Curve */}
        {histPoints.length > 0 && (
          <path
            d={buildPath(histPoints)}
            fill="none"
            stroke="#4ca6ff"
            strokeWidth={2.4}
          />
        )}

        {/* Forecast Curve */}
        {stitchedPred.length > 0 && (
          <path
            d={buildPath(stitchedPred)}
            fill="none"
            stroke="#a78bfa"
            strokeWidth={2.4}
            strokeDasharray="5 4"
          />
        )}

        {/* Interactive Points & X Ticks */}
        {points.map((p, i) => {
          const cx = xFor(i);
          const cy = yFor(p.value);
          const showTick =
            points.length <= 10 || i === 0 || i === points.length - 1 || i % Math.ceil(points.length / 6) === 0;
          const color = p.isPrediction ? '#a78bfa' : '#4ca6ff';
          return (
            <g key={i}>
              {showTick && (
                <text
                  x={cx}
                  y={padT + ph + 18}
                  textAnchor="middle"
                  fill="#7e8fa4"
                  fontSize="10.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {p.label}
                </text>
              )}
              <circle
                cx={cx}
                cy={cy}
                r={hoverIdx === i ? 5.5 : 3.5}
                fill={color}
                stroke="#080d16"
                strokeWidth={1.5}
              />
              <rect
                x={cx - Math.max(12, pw / (points.length * 2))}
                y={padT}
                width={Math.max(24, pw / points.length)}
                height={ph}
                fill="transparent"
                style={{ cursor: 'crosshair' }}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            </g>
          );
        })}

        {hoverIdx !== null && (
          <line
            x1={xFor(hoverIdx)}
            y1={padT}
            x2={xFor(hoverIdx)}
            y2={padT + ph}
            stroke="rgba(241, 245, 249, 0.25)"
            strokeWidth={1}
          />
        )}
      </svg>

      {/* Legend & Hover Readout */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginTop: 6,
          fontSize: 12,
          color: 'var(--text-secondary)',
        }}
      >
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <span>
            <span style={{ color: '#4ca6ff' }}>●</span> {primaryName}
          </span>
          {predPoints.length > 0 && (
            <span>
              <span style={{ color: '#a78bfa' }}>●</span> Forecast + 90% Conformal Band
            </span>
          )}
          {secondaryName && (
            <span>
              <span style={{ color: '#36d6c4' }}>●</span> {secondaryName}
            </span>
          )}
        </div>
        {hovered && (
          <div className="mono-num" style={{ color: 'var(--text-primary)' }}>
            {hovered.label}: {hovered.value.toFixed(2)}
            {hovered.low !== undefined && hovered.high !== undefined
              ? ` [${hovered.low.toFixed(1)}–${hovered.high.toFixed(1)}]`
              : ''}
            {hovered.secondaryValue !== undefined
              ? ` · ${secondaryName}: ${hovered.secondaryValue.toFixed(2)}`
              : ''}
          </div>
        )}
      </div>
    </div>
  );
};

export const HorizontalBarChart: React.FC<{
  items: Array<{
    label: string;
    value: number;
    displayValue?: string;
    highlight?: boolean;
    tone?: 'accent' | 'secondary' | 'pred' | 'warn' | 'err';
  }>;
  unit?: string;
}> = ({ items, unit = '' }) => {
  const maxVal = Math.max(0.01, ...items.map((x) => x.value));
  const colorFor = (item: (typeof items)[number]) => {
    if (item.tone === 'err') return 'var(--status-err)';
    if (item.tone === 'warn') return 'var(--status-warn)';
    if (item.tone === 'pred') return 'var(--accent-prediction)';
    if (item.tone === 'secondary') return 'var(--accent-secondary)';
    return item.highlight ? 'var(--accent)' : 'rgba(148, 163, 184, 0.35)';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.map((item, idx) => {
        const pct = Math.max(2, Math.min(100, (item.value / maxVal) * 100));
        return (
          <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: 12.5,
              }}
            >
              <span
                style={{
                  color: item.highlight ? 'var(--accent)' : 'var(--text-primary)',
                  fontWeight: item.highlight ? 600 : 400,
                }}
              >
                {item.label}
              </span>
              <span className="mono-num" style={{ color: 'var(--text-secondary)' }}>
                {item.displayValue ?? `${item.value.toFixed(2)}${unit}`}
              </span>
            </div>
            <div
              style={{
                height: 8,
                borderRadius: 4,
                background: 'var(--bg-input)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  background: colorFor(item),
                  borderRadius: 4,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
