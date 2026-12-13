import { useEffect, useState } from 'react';
import axios from 'axios';
import { T } from '../../constants';
import { authH } from '../../utils';
interface QueueItem {
  id: number; order_number: string | null; customer_name: string | null;
  total: string | number; created_at: string;
}
interface Overview {
  toPack: number; packedToday: number; myPackedToday: number; myPackedTotal: number;
  queue: QueueItem[];
}
export function StaffOverview({ onGoToOrders }: { onGoToOrders: () => void }) {
  const [data, setData]   = useState<Overview | null>(null);
  const [error, setError] = useState(false);
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  useEffect(() => {
    let alive = true;
    const load = () =>
      axios.get('/api/staff/overview', authH())
        .then(r => { if (alive) { setData(r.data); setError(false); } })
        .catch(() => { if (alive) setError(true); });
    load();
    const t = setInterval(load, 60000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const kpis = data ? [
    { label: 'Waiting to pack',        value: data.toPack,        hot: data.toPack > 0 },
    { label: 'Packed today (team)',    value: data.packedToday,   hot: false },
    { label: 'Packed by me today',     value: data.myPackedToday, hot: false },
    { label: 'Packed by me (all time)', value: data.myPackedTotal, hot: false },
  ] : [];
  return (
    <div className="fade-up">
      <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 10, fontWeight: 700, color: T.grey1, letterSpacing: '2.5px', textTransform: 'uppercase', marginBottom: 6 }}>Staff</div>
      <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 32, color: T.black, lineHeight: 1, marginBottom: 22 }}>
        Welcome back, {user?.full_name?.split(' ')[0] || 'there'}
      </h1>
      {error && <p style={{ fontFamily: 'Jost,sans-serif', color: T.err, fontSize: 13 }}>Could not load your overview.</p>}
      {!data && !error && <p style={{ fontFamily: 'Jost,sans-serif', color: T.grey1, fontSize: 13 }}>Loading…</p>}
      {data && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, marginBottom: 26 }}>
            {kpis.map(k => (
              <div key={k.label} className="kpi" style={{ background: k.hot ? T.warnBg : T.grey5, border: `1px solid ${k.hot ? T.warnBdr : T.grey3}` }}>
                <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 10, fontWeight: 700, color: T.grey1, letterSpacing: '1.5px', textTransform: 'uppercase', marginBottom: 8 }}>{k.label}</div>
                <div style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 30, color: T.black }}>{k.value}</div>
              </div>
            ))}
          </div>
          <div className="panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 12, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color: T.black }}>Next to pack (oldest first)</div>
              <button className="btn btn-secondary" onClick={onGoToOrders}>Open orders →</button>
            </div>
            {data.queue.length === 0 && (
              <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 13, color: T.grey1, padding: '18px 0', textAlign: 'center' }}>Nothing waiting. All caught up ✓</div>
            )}
            {data.queue.map(q => (
              <div key={q.id} className="row" style={{ marginBottom: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 15 }}>Order #{q.order_number || q.id}</div>
                  <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 11, color: T.grey1 }}>
                    {q.customer_name || 'Customer'} · {new Date(q.created_at).toLocaleString('en-KE')}
                  </div>
                </div>
                <div style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 16 }}>KSh {Number(q.total).toLocaleString()}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}