import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
interface Line { key: string; product_id: number; variant_id: number | null; label: string; price: number; quantity: number; max: number; }
const box: React.CSSProperties = { width: '100%', padding: 12, border: '1px solid #ddd', borderRadius: 8, marginBottom: 8, fontSize: 15 };
const btn: React.CSSProperties = { padding: '10px 14px', border: '1px solid #000', background: '#fff', cursor: 'pointer', borderRadius: 6 };
export default function StaffPOS() {
  const navigate = useNavigate();
  const [coupon, setCoupon]     = useState<string | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [search, setSearch]     = useState('');
  const [picked, setPicked]     = useState<any>(null);
  const [lines, setLines]       = useState<Line[]>([]);
  const [name, setName]         = useState('');
  const [phone, setPhone]       = useState('');
  const [busy, setBusy]         = useState(false);
  const [message, setMessage]   = useState('');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    axios.get('/api/staff/pos/me').then(r => setCoupon(r.data.coupon)).catch(() => {});
    axios.get('/api/products').then(r => setProducts(r.data)).catch(() => setMessage('Could not load products'));
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);
  const priceOf = (p: any) =>
    p.sale_price && Number(p.sale_price) < Number(p.price) && (!p.sale_ends_at || new Date(p.sale_ends_at) > new Date())
      ? Number(p.sale_price) : Number(p.price);
  const add = (p: any, v: any) => {
    const key = `${p.id}-${v?.id ?? 'x'}`;
    const max = Number(v ? v.stock : p.stock);
    const label = [p.name, v?.color, v?.size].filter(Boolean).join(' / ');
    setLines(prev => prev.some(l => l.key === key)
      ? prev.map(l => l.key === key ? { ...l, quantity: Math.min(l.quantity + 1, max) } : l)
      : [...prev, { key, product_id: p.id, variant_id: v?.id ?? null, label, price: priceOf(p), quantity: 1, max }]);
    setPicked(null);
    setSearch('');
  };
  const choose = async (p: any) => {
    try {
      const { data } = await axios.get(`/api/products/${p.id}`);
      if (data.variants?.length) setPicked(data);
      else if (Number(data.stock) > 0) add(data, null);
      else setMessage(`${data.name} is sold out`);
    } catch { setMessage('Could not load that product'); }
  };
  const change = (key: string, by: number) =>
    setLines(prev => prev
      .map(l => l.key === key ? { ...l, quantity: Math.min(l.quantity + by, l.max) } : l)
      .filter(l => l.quantity > 0));
  const finish = (text: string, clear = false) => {
    if (timer.current) clearInterval(timer.current);
    setBusy(false);
    setMessage(text);
    if (clear) { setLines([]); setName(''); setPhone(''); }
  };
  const pay = async () => {
    setBusy(true);
    setMessage('Sending prompt...');
    try {
      const { data } = await axios.post('/api/staff/pos/stk-push', { items: lines, customer_name: name, phone });
      setMessage('Ask the customer to enter their M-Pesa PIN...');
      let tries = 0;
      timer.current = setInterval(async () => {
        tries += 1;
        try {
          const r = await axios.get(`/api/payments/payhero/status/${data.checkoutRequestId}`);
          if (r.data.status === 'completed') return finish(`Paid. Order ${r.data.order_number ?? ''} recorded.`, true);
          if (r.data.status === 'cancelled' || r.data.status === 'failed') return finish(r.data.result_desc || 'Payment not completed.');
        } catch { /* keep checking */ }
        if (tries >= 30) finish('Not confirmed yet. Check the Orders tab before sending another prompt.');
      }, 3000);
    } catch (e: any) {
      finish(e.response?.data?.msg || 'Failed to send the prompt');
    }
  };
  const total = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const matches = search.trim()
    ? products.filter(p => p.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8)
    : [];
  return (
    <div style={{ maxWidth: 520, margin: '0 auto', padding: 16, fontFamily: "'DM Sans', sans-serif" }}>
      <button style={btn} onClick={() => navigate('/admin')}>&larr; Dashboard</button>
      <h2 style={{ margin: '16px 0 4px' }}>New sale</h2>
      <p style={{ marginBottom: 12 }}>Coupon: <strong>{coupon || 'none'}</strong></p>
      <fieldset disabled={busy} style={{ border: 'none', padding: 0 }}>
        <input style={box} placeholder="Search products..." value={search} onChange={e => { setSearch(e.target.value); setPicked(null); }} />
        {!picked && matches.map(p => (
          <button key={p.id} style={{ ...btn, width: '100%', textAlign: 'left', marginBottom: 4 }} onClick={() => choose(p)}>
            {p.name} - KSh {priceOf(p).toLocaleString()}
          </button>
        ))}
        {picked && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            {picked.variants.map((v: any) => (
              <button key={v.id} style={btn} disabled={Number(v.stock) < 1} onClick={() => add(picked, v)}>
                {[v.color, v.size].filter(Boolean).join(' / ')} ({v.stock})
              </button>
            ))}
          </div>
        )}
        {lines.map(l => (
          <div key={l.key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid #eee' }}>
            <span style={{ flex: 1 }}>{l.label}</span>
            <button style={btn} onClick={() => change(l.key, -1)}>-</button>
            <span>{l.quantity}</span>
            <button style={btn} onClick={() => change(l.key, 1)}>+</button>
            <span>KSh {(l.price * l.quantity).toLocaleString()}</span>
          </div>
        ))}
        <h3 style={{ margin: '12px 0' }}>Total: KSh {Math.ceil(total).toLocaleString()}</h3>
        <input style={box} placeholder="Customer name" value={name} onChange={e => setName(e.target.value)} />
        <input style={box} type="tel" placeholder="M-Pesa number (07... or 01...)" value={phone} onChange={e => setPhone(e.target.value)} />
        <button style={{ ...btn, width: '100%', background: '#16a34a', color: '#fff', border: 'none' }}
          disabled={!lines.length || !name.trim() || !phone.trim()} onClick={pay}>
          Send payment prompt
        </button>
      </fieldset>
      {message && <p style={{ marginTop: 12, fontWeight: 600 }}>{message}</p>}
    </div>
  );
}