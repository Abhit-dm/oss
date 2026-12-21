export type ChartPoint = { label: string; value: number };

const SERIES_COLORS = ["#4f7a4f", "#c98a2b", "#3d6fa3", "#a4493f", "#7d6aa8", "#8c8478"];

export function seriesColor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length] ?? SERIES_COLORS[0]!;
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 28, left: 36 };

/** Vertical bars, one per point. Shows roughly seven x-axis labels however many points there are. */
export function ColumnChart({ points, label }: { points: ChartPoint[]; label: string }) {
  const innerWidth = CHART_WIDTH - PAD.left - PAD.right;
  const innerHeight = CHART_HEIGHT - PAD.top - PAD.bottom;
  const max = Math.max(1, ...points.map((point) => point.value));
  const slot = points.length ? innerWidth / points.length : innerWidth;
  const barWidth = Math.max(4, slot * 0.6);
  const labelEvery = Math.max(1, Math.ceil(points.length / 7));

  return (
    <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} role="img" aria-label={label} className="oss-chart">
      {[0, 0.5, 1].map((step) => {
        const y = PAD.top + innerHeight - innerHeight * step;
        return (
          <g key={step}>
            <line x1={PAD.left} x2={CHART_WIDTH - PAD.right} y1={y} y2={y} className="oss-chart-grid" />
            <text x={PAD.left - 6} y={y + 4} textAnchor="end" className="oss-chart-axis">{Math.round(max * step)}</text>
          </g>
        );
      })}
      {points.map((point, index) => {
        const barHeight = (point.value / max) * innerHeight;
        const x = PAD.left + index * slot + (slot - barWidth) / 2;
        return (
          <g key={`${point.label}-${index}`}>
            <rect x={x} y={PAD.top + innerHeight - barHeight} width={barWidth} height={barHeight} rx={3} className="oss-chart-bar">
              <title>{`${point.label}: ${point.value}`}</title>
            </rect>
            {index % labelEvery === 0 && (
              <text x={x + barWidth / 2} y={CHART_HEIGHT - 8} textAnchor="middle" className="oss-chart-axis">{point.label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Ring chart with a legend. Each segment is one status or category. */
export function DonutChart({ segments, label, centerLabel }: { segments: ChartPoint[]; label: string; centerLabel?: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const arcs = segments.reduce<{ point: ChartPoint; length: number; offset: number }[]>((acc, point) => {
    const previous = acc[acc.length - 1];
    const offset = previous ? previous.offset + previous.length : 0;
    const length = total > 0 ? (point.value / total) * circumference : 0;
    return [...acc, { point, length, offset }];
  }, []);

  return (
    <div className="oss-donut">
      <svg viewBox="0 0 120 120" width={150} height={150} role="img" aria-label={label}>
        <circle cx={60} cy={60} r={radius} className="oss-chart-track" fill="none" strokeWidth={16} />
        {arcs.map(({ point, length, offset }, index) => (
          <circle
            key={point.label}
            cx={60}
            cy={60}
            r={radius}
            fill="none"
            stroke={seriesColor(index)}
            strokeWidth={16}
            strokeDasharray={`${length} ${circumference - length}`}
            strokeDashoffset={-offset}
            transform="rotate(-90 60 60)"
          >
            <title>{`${point.label}: ${point.value}`}</title>
          </circle>
        ))}
        <text x={60} y={66} textAnchor="middle" className="oss-donut-total">{centerLabel ?? total}</text>
      </svg>
      <ul className="oss-legend">
        {segments.length === 0 && <li className="oss-muted">Nothing recorded yet.</li>}
        {segments.map((segment, index) => (
          <li key={segment.label}>
            <span className="oss-swatch" style={{ background: seriesColor(index) }} aria-hidden="true" />
            <span>{segment.label}</span>
            <strong>{segment.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal bars for comparing a few counts, such as a pipeline. */
export function BarList({ rows }: { rows: ChartPoint[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="oss-bars">
      {rows.map((row) => (
        <div key={row.label} className="oss-bar-row">
          <span>{row.label}</span>
          <div className="oss-bar-track" aria-hidden="true">
            <div className="oss-bar-fill" style={{ width: `${(row.value / max) * 100}%` }} />
          </div>
          <strong>{row.value}</strong>
        </div>
      ))}
    </div>
  );
}
