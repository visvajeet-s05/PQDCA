import React from 'react';
import type { QueueROIConfig } from '../../core/queueRoi';
import type { TrackedEntitySnapshot } from '../../services/imageProcessor';
import type { TwinSelectionPayload } from '../../twin/DigitalTwinEngine';

export const SchematicFallback2D: React.FC<{
  entities: TrackedEntitySnapshot[];
  roiConfig: QueueROIConfig;
  activeCounters: number;
  maxCounters: number;
  recommendedCounters: number;
  compareRecommended: boolean;
  showLabels?: boolean;
  onSelect: (payload: TwinSelectionPayload) => void;
}> = ({
  entities,
  roiConfig,
  activeCounters,
  maxCounters,
  recommendedCounters,
  compareRecommended,
  showLabels = true,
  onSelect,
}) => {
  const w = 900;
  const h = 520;
  const pad = 40;
  const iw = w - pad * 2;
  const ih = h - pad * 2;

  const xOf = (nx: number) => pad + nx * iw;
  const yOf = (ny: number) => pad + ny * ih;

  const roleColor = (e: TrackedEntitySnapshot) => {
    if (e.role === 'unknown' || e.recoveredLowConf || e.score < 0.48) return '#f4b860';
    if (e.role === 'being_served') return '#4ca6ff';
    if (e.role === 'waiting') return '#36d6c4';
    if (e.role === 'entering') return '#38bdf8';
    if (e.role === 'exiting') return '#a78bfa';
    return '#64748b';
  };

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      style={{ width: '100%', height: '100%', background: '#080d16', display: 'block' }}
      role="img"
      aria-label="2D architectural schematic fallback of queue service hall"
    >
      {/* Hall Grid */}
      <rect
        x={pad}
        y={pad}
        width={iw}
        height={ih}
        rx={10}
        fill="#0d1421"
        stroke="rgba(148,163,184,0.22)"
      />

      {/* Waiting Zone ROI */}
      <g
        style={{ cursor: 'pointer' }}
        onClick={() =>
          onSelect({
            kind: 'waiting_zone',
            id: 'waiting-roi',
            title: 'Configured Queue Waiting ROI',
            details: {
              'Tracked Waiting': entities.filter((e) => e.role === 'waiting').length,
              Lanes: roiConfig.laneCount,
            },
          })
        }
      >
        <rect
          x={xOf(roiConfig.waitingArea.x)}
          y={yOf(roiConfig.waitingArea.y)}
          width={roiConfig.waitingArea.w * iw}
          height={roiConfig.waitingArea.h * ih}
          fill="rgba(54,214,196,0.08)"
          stroke="#36d6c4"
          strokeWidth={1.5}
          strokeDasharray="6 4"
        />
        <text
          x={xOf(roiConfig.waitingArea.x) + 10}
          y={yOf(roiConfig.waitingArea.y) + 20}
          fill="#36d6c4"
          fontSize="12"
          fontWeight={600}
        >
          Queue Waiting ROI ({roiConfig.laneCount} lanes)
        </text>
      </g>

      {/* Entrance & Exit Thresholds */}
      <line
        x1={xOf(roiConfig.entranceLine.x1)}
        y1={yOf(roiConfig.entranceLine.y1)}
        x2={xOf(roiConfig.entranceLine.x2)}
        y2={yOf(roiConfig.entranceLine.y2)}
        stroke="#34d399"
        strokeWidth={3}
      />
      <line
        x1={xOf(roiConfig.exitLine.x1)}
        y1={yOf(roiConfig.exitLine.y1)}
        x2={xOf(roiConfig.exitLine.x2)}
        y2={yOf(roiConfig.exitLine.y2)}
        stroke="#a78bfa"
        strokeWidth={3}
      />

      {/* Service Counters */}
      {Array.from({ length: Math.max(1, maxCounters) }, (_, i) => {
        const cx = xOf(roiConfig.serviceArea.x + roiConfig.serviceArea.w * 0.5);
        const cy1 = yOf(roiConfig.serviceArea.y) + 28;
        const cy2 = yOf(roiConfig.serviceArea.y + roiConfig.serviceArea.h) - 28;
        const cy =
          maxCounters === 1
            ? (cy1 + cy2) / 2
            : cy1 + ((cy2 - cy1) * i) / (maxCounters - 1);
        const isActive = i < activeCounters;
        const isProposed = compareRecommended && !isActive && i < recommendedCounters;
        return (
          <g
            key={i}
            style={{ cursor: 'pointer' }}
            onClick={() =>
              onSelect({
                kind: 'counter',
                id: `C${i + 1}`,
                title: `Service Counter C${i + 1}`,
                details: {
                  Status: isProposed
                    ? 'Recommended Activation'
                    : isActive
                      ? 'Active & Staffed'
                      : 'Inactive',
                },
              })
            }
          >
            <rect
              x={cx - 24}
              y={cy - 18}
              width={48}
              height={36}
              rx={6}
              fill={isProposed ? '#312352' : isActive ? '#172d44' : '#111c2b'}
              stroke={isProposed ? '#a78bfa' : isActive ? '#36d6c4' : '#334155'}
              strokeWidth={1.8}
            />
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fill="#f1f5f9"
              fontSize="12"
              fontFamily="JetBrains Mono, monospace"
            >
              C{i + 1}
            </text>
          </g>
        );
      })}

      {/* Tracked Anonymous Entities */}
      {entities.map((e) => (
        <g
          key={e.trackId}
          style={{ cursor: 'pointer' }}
          onClick={() =>
            onSelect({
              kind: 'person',
              id: `trk-${e.trackId}`,
              title: `Anonymous Track #${e.trackId}`,
              details: {
                Role: e.role,
                Score: `${Math.round(e.score * 100)}%`,
                'Low-Conf Recovered': e.recoveredLowConf ? 'Yes' : 'No',
              },
            })
          }
        >
          <circle
            cx={xOf(e.nx)}
            cy={yOf(e.ny)}
            r={9}
            fill={roleColor(e)}
            stroke="#080d16"
            strokeWidth={2}
          />
          {showLabels && (
            <text
              x={xOf(e.nx)}
              y={yOf(e.ny) - 13}
              textAnchor="middle"
              fill="#cbd5e1"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              #{e.trackId}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
};
