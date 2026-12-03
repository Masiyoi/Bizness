import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { T } from '../../constants';
import { authH } from '../../utils';
interface Subscriber {
  id:         number;
  email:      string;
  full_name?: string | null;
  created_at: string;
}
interface Props {
  showToast: (msg: string, type?: 'ok' | 'err') => void;
}
const PAGE_SIZE = 25;
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
};
export function AdminSubscribers({ showToast }: Props) {
  const [subs,    setSubs]    = useState<Subscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [query,   setQuery]   = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const load = async () => {
    setLoading(true); setError('');
    try {
      const res = await axios.get('/api/admin/subscribers', authH());
      const list = Array.isArray(res.data) ? res.data : (res.data?.subscribers ?? []);
      setSubs(list);
    } catch (err: any) {
      setError(err?.response?.data?.msg || 'Could not load subscribers.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);
  // Reset pagination whenever the search changes
  useEffect(() => { setVisible(PAGE_SIZE); }, [query]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return subs;
    return subs.filter(s =>
      s.email.toLowerCase().includes(q) || (s.full_name ?? '').toLowerCase().includes(q)
    );
  }, [subs, query]);
  const joinedThisMonth = useMemo(() => {
    const now = new Date();
    return subs.filter(s => {
      const d = new Date(s.created_at);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }).length;
  }, [subs]);
  const copyEmails = async () => {
    try {
      await navigator.clipboard.writeText(filtered.map(s => s.email).join(', '));
      showToast(`✓ Copied ${filtered.length} email${filtered.length !== 1 ? 's' : ''}`);
    } catch {
      showToast('Copy failed', 'err');
    }
  };
  const exportCsv = () => {
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Email', 'Name', 'Subscribed'].map(esc).join(','),
      ...filtered.map(s => [s.email, s.full_name ?? '', fmtDate(s.created_at)].map(esc).join(',')),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `plugwalk-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const shown = filtered.slice(0, visible);
  return (
    <div>
      {/* ── Header ── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 22 }}>
        <div>
          <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontWeight: 700, fontSize: 28, color: T.black }}>
            Subscribers
          </h1>
          <p style={{ fontFamily: 'Jost, sans-serif', fontSize: 13, color: T.grey1, marginTop: 4 }}>
            People who joined your newsletter from the store footer.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={load} disabled={loading}>↺ Refresh</button>
          <button className="btn btn-secondary" onClick={copyEmails} disabled={!filtered.length}>Copy emails</button>
          <button className="btn btn-primary" onClick={exportCsv} disabled={!filtered.length}>Export CSV</button>
        </div>
      </div>
      {/* ── Summary ── */}
      <div className="kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 220px))', gap: 12, marginBottom: 20 }}>
        <div className="kpi" style={{ background: T.black, color: T.white }}>
          <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 12, opacity: 0.7 }}>Total subscribers</div>
          <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 30, fontWeight: 700, marginTop: 4 }}>{subs.length}</div>
        </div>
        <div className="kpi" style={{ background: T.white, border: `1px solid ${T.grey3}` }}>
          <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 12, color: T.grey1 }}>Joined this month</div>
          <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 30, fontWeight: 700, color: T.black, marginTop: 4 }}>{joinedThisMonth}</div>
        </div>
      </div>
      {/* ── Search ── */}
      <input
        type="search"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Search by email or name"
        style={{
          width: '100%', maxWidth: 360, marginBottom: 16,
          background: T.white, border: `1.5px solid ${T.grey3}`, borderRadius: 8,
          padding: '10px 14px', fontFamily: 'Jost, sans-serif', fontSize: 14, color: T.black, outline: 'none',
        }}
      />
      {/* ── States ── */}
      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
          <div className="spinner" />
        </div>
      )}
      {!loading && error && (
        <div className="panel" style={{ borderColor: '#FECACA', background: '#FEF2F2', color: '#991B1B', fontFamily: 'Jost, sans-serif', fontSize: 13 }}>
          {error}
        </div>
      )}
      {!loading && !error && subs.length === 0 && (
        <div className="panel" style={{ textAlign: 'center', fontFamily: 'Jost, sans-serif', color: T.grey1, fontSize: 14, padding: '40px 20px' }}>
          No subscribers yet. They'll show up here as soon as someone joins from the footer.
        </div>
      )}
      {!loading && !error && subs.length > 0 && filtered.length === 0 && (
        <div className="panel" style={{ textAlign: 'center', fontFamily: 'Jost, sans-serif', color: T.grey1, fontSize: 14 }}>
          No subscribers match "{query}".
        </div>
      )}
      {/* ── List ── */}
      {!loading && !error && shown.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {shown.map(s => (
            <div key={s.id} className="row" style={{ justifyContent: 'space-between' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 14, fontWeight: 600, color: T.black, wordBreak: 'break-all' }}>
                  {s.email}
                </div>
                {s.full_name && (
                  <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 12, color: T.grey1, marginTop: 2 }}>
                    {s.full_name}
                  </div>
                )}
              </div>
              <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 12, color: T.grey1, whiteSpace: 'nowrap' }}>
                {fmtDate(s.created_at)}
              </div>
            </div>
          ))}
          {filtered.length > visible && (
            <button
              className="btn btn-secondary"
              style={{ alignSelf: 'center', marginTop: 8 }}
              onClick={() => setVisible(v => v + PAGE_SIZE)}
            >
              Show more ({filtered.length - visible} left)
            </button>
          )}
        </div>
      )}
    </div>
  );
}