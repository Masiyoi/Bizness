import { useEffect, useState } from 'react';
import axios from 'axios';
import deleteIcon from '../../../../assets/delete.png';
import type { Product } from '../../types';
import { T } from '../../constants';
import { authH } from '../../utils';
type Binned = Product & { days_left: number };
export function BinView({ onBack, onRestored, showToast }: {
  onBack: () => void;
  onRestored: () => void;
  showToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [items, setItems] = useState<Binned[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const load = async () => {
    try {
      const res = await axios.get('/api/admin/product-bin', authH());
      setItems(res.data);
    } catch {
      showToast('Could not load the bin', 'err');
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const act = async (p: Binned, action: 'restore' | 'purge') => {
    if (action === 'purge' && !window.confirm(`Permanently delete "${p.name}"? This cannot be undone.`)) return;
    setBusy(p.id);
    try {
      if (action === 'restore') await axios.post(`/api/admin/products/${p.id}/restore`, {}, authH());
      else await axios.delete(`/api/admin/products/${p.id}/permanent`, authH());
      showToast(action === 'restore' ? 'Product restored' : 'Product permanently deleted');
      await load();
      if (action === 'restore') onRestored();
    } catch {
      showToast('Action failed', 'err');
    } finally { setBusy(null); }
  };
  const btn = { borderRadius: 7, padding: '8px 12px', cursor: 'pointer', fontSize: 11, fontWeight: 700 };
  return (
    <div className="fade-up" style={{ fontFamily: 'Jost,sans-serif', color: T.black }}>
      <button onClick={onBack} style={{ ...btn, background: T.grey5, border: `1px solid ${T.grey3}`, marginBottom: 16 }}>← Back to products</button>
      <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 32, marginBottom: 6 }}>Bin ({items.length})</h1>
      <p style={{ fontSize: 12, color: T.grey1, marginBottom: 20 }}>Products are permanently deleted 90 days after they are binned.</p>
      {loading && <p>Loading…</p>}
      {!loading && !items.length && <p style={{ color: T.grey1 }}>The bin is empty.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map(p => (
          <div key={p.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <img src={p.images?.[0] || p.image_url || ''} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover' }} />
            <div style={{ flex: 1, minWidth: 140 }}>
              <div style={{ fontWeight: 700 }}>{p.name}</div>
              <div style={{ fontSize: 11, color: T.grey1 }}>KSh {Number(p.price).toLocaleString()} · {p.days_left} day{p.days_left === 1 ? '' : 's'} left</div>
            </div>
            <button disabled={busy !== null} onClick={() => act(p, 'restore')} style={{ ...btn, background: T.black, color: T.white, border: 'none' }}>Restore</button>
            <button disabled={busy !== null} onClick={() => act(p, 'purge')} style={{ ...btn, background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA' }}><img src={deleteIcon} alt="" style={{ width: 14, height: 14, objectFit: 'contain', verticalAlign: 'middle', marginRight: 6 }} />Delete forever</button>
          </div>
        ))}
      </div>
    </div>
  );
}