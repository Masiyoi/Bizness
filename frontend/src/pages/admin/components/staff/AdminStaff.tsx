import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { T, inp } from '../../constants';
import { authH } from '../../utils';
import { ConfirmDialog } from '../ConfirmDialog';
interface StaffMember {
  id: number;
  name: string | null;
  email: string;
  is_verified: boolean;
  created_at: string;
  packed_total: number;
  packed_today: number;
  last_packed_at: string | null;
  is_affiliate: boolean;
  coupon_code: string | null;
  pending_payout: number | null;
  total_earned: number | null;
}
interface Props {
  showToast: (msg: string, type?: 'ok' | 'err') => void;
}
const money = (v: number | null) => (v === null ? '—' : `KSh ${Number(v).toLocaleString()}`);
const label: React.CSSProperties = {
  fontFamily: 'Jost,sans-serif', fontSize: 9, fontWeight: 700, color: T.grey1,
  letterSpacing: '1.5px', textTransform: 'uppercase', marginBottom: 4,
};
const value: React.CSSProperties = {
  fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 20, color: T.black,
};
export function AdminStaff({ showToast }: Props) {
  const [staff,   setStaff]   = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [email,   setEmail]   = useState('');
  const [adding,  setAdding]  = useState(false);
  const [removeTarget, setRemoveTarget] = useState<StaffMember | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await axios.get('/api/admin/staff', authH());
      setStaff(res.data);
    } catch {
      showToast('Could not load staff', 'err');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  const handleAdd = async () => {
    const value = email.trim();
    if (!value) return;
    setAdding(true);
    try {
      const res = await axios.post('/api/admin/staff', { email: value }, authH());
      const d = res.data;
      const parts = ['✓ Staff added'];
      if (d.coupon_code) parts.push(`code ${d.coupon_code}`);
      parts.push(d.email_sent ? 'welcome email sent' : 'welcome email could not be sent');
      if (!d.is_verified) parts.push('their email is not verified yet');
      showToast(parts.join(' · '), d.email_sent ? 'ok' : 'err');
      setEmail('');
      load();
    } catch (e: any) {
      showToast(e?.response?.data?.msg || 'Could not add staff', 'err');
    } finally {
      setAdding(false);
    }
  };
  const handleRemove = async () => {
    if (!removeTarget) return;
    try {
      await axios.delete(`/api/admin/staff/${removeTarget.id}`, authH());
      showToast('Staff member removed');
      load();
    } catch (e: any) {
      showToast(e?.response?.data?.msg || 'Could not remove staff', 'err');
    } finally {
      setRemoveTarget(null);
    }
  };
  const packedToday   = staff.reduce((s, m) => s + m.packed_today, 0);
  const pendingPayout = staff.reduce((s, m) => s + (m.pending_payout || 0), 0);
  return (
    <div className="fade-up">
      {removeTarget && (
        <ConfirmDialog
          title="Remove staff member"
          message={`Remove ${removeTarget.name || removeTarget.email} from staff? They keep their customer account and their packing history stays on the orders.`}
          confirmLabel="Remove"
          confirmDanger
          onConfirm={handleRemove}
          onCancel={() => setRemoveTarget(null)}
        />
      )}
      <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 10, fontWeight: 700, color: T.grey1, letterSpacing: '2.5px', textTransform: 'uppercase', marginBottom: 6 }}>Team</div>
      <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 32, color: T.black, lineHeight: 1, marginBottom: 20 }}>
        Staff <span style={{ fontSize: 20, color: T.grey1 }}>({staff.length})</span>
      </h1>
      {/* Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12, marginBottom: 20 }}>
        {[
          { l: 'Staff members',           v: String(staff.length) },
          { l: 'Packed today (all staff)', v: String(packedToday) },
          { l: 'Pending payouts (all)',    v: money(pendingPayout) },
        ].map(k => (
          <div key={k.l} className="kpi" style={{ background: T.grey5, border: `1px solid ${T.grey3}` }}>
            <div style={label}>{k.l}</div>
            <div style={{ ...value, fontSize: 26 }}>{k.v}</div>
          </div>
        ))}
      </div>
      {/* Add staff */}
      <div className="panel" style={{ marginBottom: 20 }}>
        <div style={label}>Add staff by email</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleAdd(); }}
            placeholder="staff@example.com"
            style={{ ...inp, flex: 1, minWidth: 220 }}
          />
          <button className="btn btn-primary" onClick={handleAdd} disabled={adding || !email.trim()} style={{ padding: '10px 20px', fontSize: 13 }}>
            {adding ? 'Adding…' : '+ Add staff'}
          </button>
        </div>
        <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 11, color: T.grey1, marginTop: 8 }}>
          The person must already have an account. They get a welcome email with their own affiliate coupon code (10% commission) and appear in the Affiliate tab automatically.
        </div>
      </div>
      {/* List */}
      {loading && <p style={{ fontFamily: 'Jost,sans-serif', color: T.grey1, fontSize: 13 }}>Loading staff…</p>}
      {!loading && staff.length === 0 && (
        <div style={{ textAlign: 'center', padding: '50px 0', color: T.grey1, fontFamily: 'Jost,sans-serif', fontSize: 13 }}>
          No staff yet. Add someone above.
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {staff.map(m => (
          <div key={m.id} className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 18 }}>
            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
              <div style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 17, color: T.black }}>{m.name || 'Unnamed'}</div>
              <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 12, color: T.grey1, wordBreak: 'break-all' }}>{m.email}</div>
              {!m.is_verified && (
                <span style={{ display: 'inline-block', marginTop: 6, fontFamily: 'Jost,sans-serif', fontSize: 9, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: T.warnBg, color: T.warn, border: `1px solid ${T.warnBdr}` }}>Email not verified</span>
              )}
            </div>
            <div>
              <div style={label}>Packed (total)</div>
              <div style={value}>{m.packed_total}</div>
              <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 10, color: T.grey1 }}>{m.packed_today} today</div>
            </div>
            <div>
              <div style={label}>Last packed</div>
              <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 12, color: T.black }}>
                {m.last_packed_at ? new Date(m.last_packed_at).toLocaleString('en-KE') : '—'}
              </div>
            </div>
            <div>
              <div style={label}>Pending payout</div>
              <div style={{ ...value, color: m.pending_payout ? '#166534' : T.black }}>{money(m.pending_payout)}</div>
              <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 10, color: T.grey1 }}>
                {m.is_affiliate ? `Code ${m.coupon_code} · earned ${money(m.total_earned)}` : 'Not an affiliate'}
              </div>
            </div>
            <button className="btn btn-secondary" onClick={() => setRemoveTarget(m)} style={{ marginLeft: 'auto', color: '#B91C1C' }}>
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}