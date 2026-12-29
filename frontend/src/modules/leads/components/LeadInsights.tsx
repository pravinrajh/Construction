import { CrownOutlined, FilterOutlined, SyncOutlined } from '@ant-design/icons';
import { LEAD_SOURCE_LABELS, type LeadSource, type LeadSummary } from '@sipl/shared';

const SOURCE_COLORS = ['#0d4f86', '#1f8fe0', '#5bb8f5', '#f6a623', '#b8c3cc'];

const FUNNEL_COLORS = {
  total: '#0d3f66',
  active: '#1ab0c4',
  qualified: '#1f8fe0',
  won: '#f6a623',
  lost: '#e5484d',
};

function LeadFunnel({ summary }: { summary: LeadSummary }) {
  const rows = [
    { label: 'Total Leads', value: summary.total, color: FUNNEL_COLORS.total },
    { label: 'In Progress', value: summary.active, color: FUNNEL_COLORS.active },
    { label: 'Qualified', value: summary.qualified, color: FUNNEL_COLORS.qualified },
    { label: 'WIN', value: summary.won, color: FUNNEL_COLORS.won },
  ];
  return (
    <section className="panel">
      <header className="panel-head">
        <FilterOutlined className="panel-head-icon" />
        <div>
          <h2>Lead Funnel</h2>
          <small>Creation to conversion journey</small>
        </div>
      </header>
      <div className="funnel">
        <div className="funnel-shape">
          {rows.map((row, index) => (
            <span key={row.label} className="funnel-layer" style={{ width: `${100 - index * 18}%`, background: row.color }} />
          ))}
        </div>
        <ul className="legend">
          {rows.map((row) => (
            <li key={row.label}>
              <span className="legend-dot" style={{ background: row.color }} />
              {row.label}
              <strong>{row.value}</strong>
            </li>
          ))}
          <li>
            <span className="legend-dot" style={{ background: FUNNEL_COLORS.lost }} />
            LOSS
            <strong>{summary.lost}</strong>
          </li>
        </ul>
      </div>
    </section>
  );
}

function LeadsBySource({ summary }: { summary: LeadSummary }) {
  const entries = (Object.entries(summary.bySource) as [LeadSource, number][])
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  const top = entries.slice(0, 4).map(([source, count]) => ({ label: LEAD_SOURCE_LABELS[source], count }));
  const restCount = entries.slice(4).reduce((sum, [, count]) => sum + count, 0);
  const bars = restCount > 0 ? [...top, { label: 'Others', count: restCount }] : top;
  const max = Math.max(1, ...bars.map((bar) => bar.count));

  return (
    <section className="panel">
      <header className="panel-head">
        <SyncOutlined className="panel-head-icon" style={{ color: '#0a3a5c' }} />
        <h2>Leads by Source</h2>
      </header>
      {bars.length === 0 ? (
        <div className="panel-empty">No leads yet.</div>
      ) : (
        <>
          <div className="source-chart">
            {bars.map((bar, index) => (
              <div key={bar.label} className="source-bar">
                <strong>{bar.count}</strong>
                <span
                  style={{
                    height: `${(bar.count / max) * 100}px`,
                    background: SOURCE_COLORS[bar.label === 'Others' ? 4 : index],
                  }}
                />
              </div>
            ))}
          </div>
          <div className="source-labels">
            {bars.map((bar) => (
              <span key={bar.label} title={bar.label}>
                {bar.label}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function WinLossRatio({ summary }: { summary: LeadSummary }) {
  const closed = summary.won + summary.lost;
  const winShare = closed === 0 ? 0 : summary.won / closed;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const pct = (value: number) => `${Math.round(value * 100)}%`;

  return (
    <section className="panel">
      <header className="panel-head">
        <CrownOutlined className="panel-head-icon" />
        <h2>WIN / LOSS Ratio</h2>
      </header>
      <div className="ratio">
        <div className="ratio-donut">
          <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={`Win rate ${pct(winShare)}`}>
            <circle cx="70" cy="70" r={radius} fill="none" stroke={closed === 0 ? '#e4ebf2' : '#f6a623'} strokeWidth="16" />
            {closed > 0 ? (
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="#0d3f66"
                strokeWidth="16"
                strokeDasharray={`${winShare * circumference} ${circumference}`}
                transform="rotate(-90 70 70)"
              />
            ) : null}
          </svg>
          <div className="ratio-donut-center">
            <strong>{closed === 0 ? '—' : pct(winShare)}</strong>
            <span>Win Rate</span>
          </div>
        </div>
        <ul className="legend">
          <li>
            <span className="legend-square" style={{ background: '#0d3f66' }} />
            WIN – {summary.won} {closed > 0 ? `(${pct(winShare)})` : ''}
          </li>
          <li>
            <span className="legend-square" style={{ background: '#f6a623' }} />
            LOSS – {summary.lost} {closed > 0 ? `(${pct(1 - winShare)})` : ''}
          </li>
        </ul>
      </div>
    </section>
  );
}

export function LeadInsights({ summary }: { summary: LeadSummary }) {
  return (
    <div className="insight-grid">
      <LeadFunnel summary={summary} />
      <LeadsBySource summary={summary} />
      <WinLossRatio summary={summary} />
    </div>
  );
}
