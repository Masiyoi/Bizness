import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import lottie, { type AnimationItem } from 'lottie-web';
import { T } from './constants';
import mpesaLogo from '../../assets/M-PESA_LOGO-01.svg';
import pesapalLogo from '../../assets/pesapal1.png';
import airtelLogo from '../../assets/Airtel_logo.svg';
import mastercardLogo from '../../assets/MasterCard-Logo.svg';
import visaLogo from '../../assets/Visa.png';
type Step = 'items' | 'details' | 'payment' | 'waiting' | 'success' | 'failed';
type Zone = 'pickup' | 'cbd' | 'environs' | 'county';
type Method = 'payhero' | 'pesapal';
interface Line { key: string; product_id: number; variant_id: number | null; name: string; variant: string; image: string; price: number; quantity: number; max: number; }
const ZONES: { value: Zone; label: string; sub: string; fee: number }[] = [
  { value: 'pickup',   label: 'Collected in store', sub: 'Customer takes it now',        fee: 0   },
  { value: 'cbd',      label: 'Nairobi CBD',        sub: 'Delivery within the CBD',      fee: 100 },
  { value: 'environs', label: 'Nairobi Environs',   sub: 'Outside CBD, in Nairobi',      fee: 350 },
  { value: 'county',   label: 'Other Counties',     sub: 'Mombasa, Kisumu, Nakuru & more', fee: 400 },
];
const COUNTIES = ['Baringo','Bomet','Bungoma','Busia','Elgeyo Marakwet','Embu','Garissa','Homa Bay','Isiolo','Kajiado','Kakamega','Kericho','Kiambu','Kilifi','Kirinyaga','Kisii','Kisumu','Kitui','Kwale','Laikipia','Lamu','Machakos','Makueni','Mandera','Marsabit','Meru','Migori','Mombasa',"Murang'a",'Nairobi','Nakuru','Nandi','Narok','Nyamira','Nyandarua','Nyeri','Samburu','Siaya','Taita Taveta','Tana River','Tharaka Nithi','Trans Nzoia','Turkana','Uasin Gishu','Vihiga','Wajir','West Pokot'];
const PENDING = 'pos_pending';
const money = (n: number) => `KSh ${Math.ceil(n).toLocaleString()}`;
const phoneOk = (v: string) => /^(\+?254|0)[17]\d{8}$/.test(v.replace(/\s/g, ''));
const priceOf = (p: any) =>
  p.sale_price && Number(p.sale_price) < Number(p.price) && (!p.sale_ends_at || new Date(p.sale_ends_at) > new Date())
    ? Number(p.sale_price) : Number(p.price);
const imgFor = (p: any, v: any): string => {
  const tagged = v?.color && Array.isArray(p.image_colors) ? p.image_colors.indexOf(v.color) : -1;
  return (tagged > -1 && p.images?.[tagged]) || p.image_url || p.images?.[0] || '';
};
const css = `
.pos-wrap{max-width:1100px;margin:0 auto;font-family:'Jost','DM Sans',sans-serif;color:${T.black}}
.pos-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:18px}
.pos-head h2{font-family:'Cormorant Garamond',serif;font-size:28px;font-weight:700}
.pos-tag{background:${T.black};color:#fff;border-radius:20px;padding:5px 12px;font-size:11px;font-weight:700;letter-spacing:1.5px}
.pos-steps{display:flex;gap:8px;margin-bottom:20px}
.pos-step{flex:1;display:flex;align-items:center;gap:8px;padding:10px 12px;border:1px solid ${T.grey3};border-radius:10px;font-size:12px;font-weight:600;color:${T.grey1};background:#fff}
.pos-step b{width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${T.grey4};font-size:11px;flex-shrink:0}
.pos-step.on{border-color:${T.black};color:${T.black}}
.pos-step.on b,.pos-step.done b{background:${T.black};color:#fff}
.pos-step.done{color:${T.black}}
@media(max-width:600px){.pos-step span{display:none}}
.pos-layout{display:grid;grid-template-columns:1fr 340px;gap:20px;align-items:start}
@media(max-width:900px){.pos-layout{grid-template-columns:1fr}}
.pos-card{background:#fff;border:1px solid ${T.grey3};border-radius:14px;padding:20px;margin-bottom:16px}
.pos-title{font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${T.grey1};margin-bottom:12px}
.pos-input{width:100%;padding:12px 14px;border:1.5px solid ${T.grey3};border-radius:10px;font-size:14px;font-family:inherit;outline:none;background:#fff}
.pos-input:focus{border-color:${T.black}}
.pos-label{display:block;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;margin:14px 0 6px}
.pos-err{color:#B91C1C;font-size:12px;margin-top:4px}
.pos-alert{background:#FEF2F2;border:1px solid #FECACA;color:#991B1B;border-radius:10px;padding:12px 14px;font-size:13px;margin-bottom:14px}
.pos-btn{width:100%;padding:15px;border:none;border-radius:10px;background:${T.black};color:#fff;font-family:inherit;font-size:12px;font-weight:700;letter-spacing:2.5px;text-transform:uppercase;cursor:pointer}
.pos-btn.green{background:#16a34a}
.pos-btn:disabled{opacity:.45;cursor:not-allowed}
.pos-ghost{width:100%;padding:13px;margin-top:8px;border:1px solid ${T.grey3};border-radius:10px;background:#fff;font-family:inherit;font-size:11px;font-weight:600;letter-spacing:2px;text-transform:uppercase;cursor:pointer}
.pos-link{background:none;border:none;cursor:pointer;font-family:inherit;font-size:12px;text-decoration:underline;color:${T.grey1}}
.pos-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin-top:12px}
.pos-prod{border:1px solid ${T.grey3};border-radius:12px;background:#fff;padding:0;cursor:pointer;text-align:left;overflow:hidden;font-family:inherit}
.pos-prod:hover{border-color:${T.black}}
.pos-prod img{width:100%;aspect-ratio:4/5;object-fit:cover;display:block;background:${T.grey4}}
.pos-prod .meta{padding:8px 10px;font-size:12px}
.pos-prod .nm{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pos-muted{color:${T.grey1};font-size:12px}
.pos-thumb{width:64px;height:64px;border-radius:8px;object-fit:cover;background:${T.grey4};flex-shrink:0}
.pos-line{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid ${T.grey4}}
.pos-line:last-child{border-bottom:none}
.pos-qty{display:flex;align-items:center;gap:8px}
.pos-qty button{width:30px;height:30px;border:1px solid ${T.grey3};background:#fff;border-radius:8px;cursor:pointer;font-size:16px}
.pos-chips{display:flex;flex-wrap:wrap;gap:8px}
.pos-chipbtn{padding:9px 14px;border:1.5px solid ${T.grey3};border-radius:8px;background:#fff;cursor:pointer;font-family:inherit;font-size:13px;font-weight:600}
.pos-chipbtn:hover:not(:disabled){border-color:${T.black}}
.pos-chipbtn:disabled{opacity:.4;cursor:not-allowed}
.pos-opt{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:13px 14px;margin-bottom:8px;border:1.5px solid ${T.grey3};border-radius:10px;background:#fff;cursor:pointer;font-family:inherit;text-align:left}
.pos-opt.sel{border-color:${T.black};background:${T.grey5}}
.pos-sumrow{display:flex;justify-content:space-between;gap:10px;font-size:13px;margin-bottom:8px}
.pos-total{display:flex;justify-content:space-between;font-size:20px;font-weight:800;border-top:1px solid ${T.grey3};padding-top:12px;margin-top:8px}
.pos-center{max-width:460px;margin:30px auto;text-align:center}
.pos-bar{height:4px;background:${T.grey3};border-radius:4px;overflow:hidden;margin:16px 0}
.pos-bar div{height:100%;background:${T.black};transition:width 1s linear}
@keyframes posCheckPop{0%{transform:scale(0)}70%{transform:scale(1.2)}100%{transform:scale(1)}}
.pos-check-pop{animation:posCheckPop 0.5s cubic-bezier(0.34,1.56,0.64,1) forwards}
`;
export default function StaffPOS() {
  const [step, setStep]         = useState<Step>('items');
  const [coupon, setCoupon]     = useState<string | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [search, setSearch]     = useState('');
  const [picked, setPicked]     = useState<any>(null);
  const [lines, setLines]       = useState<Line[]>([]);
  const [name, setName]         = useState('');
  const [phone, setPhone]       = useState('');
  const [zone, setZone]         = useState<Zone>('pickup');
  const [county, setCounty]     = useState('');
  const [notes, setNotes]       = useState('');
  const [method, setMethod]     = useState<Method>('payhero');
  const [mpesaPhone, setMpesaPhone] = useState('');
  const [errs, setErrs]         = useState<Record<string, string>>({});
  const [error, setError]       = useState('');
  const [busy, setBusy]         = useState(false);
  const [elapsed, setElapsed]   = useState(0);
  const [paidTotal, setPaidTotal] = useState(0);
  const [receipt, setReceipt]   = useState('');
  const [orderNo, setOrderNo]   = useState('');
  const [failMsg, setFailMsg]   = useState('');
  const [doneLines, setDoneLines] = useState<Line[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const successAnimRef = useRef<HTMLDivElement | null>(null);
  const successAnimInstance = useRef<AnimationItem | null>(null);
  useEffect(() => {
    if (step !== 'success' || !successAnimRef.current) return;
    successAnimInstance.current = lottie.loadAnimation({
      container: successAnimRef.current,
      renderer: 'svg',
      loop: true,
      autoplay: true,
      path: '/animations/Message%20Sent%20Successfully%20_%20Plane.json',
    });
    return () => {
      successAnimInstance.current?.destroy();
      successAnimInstance.current = null;
    };
  }, [step]);
  const poll = (kind: Method, id: string) => {
    if (timer.current) clearInterval(timer.current);
    const url = kind === 'pesapal' ? `/api/payments/pesapal/status/${id}` : `/api/payments/payhero/status/${id}`;
    let tries = 0;
    const stop = () => { if (timer.current) clearInterval(timer.current); localStorage.removeItem(PENDING); };
    timer.current = setInterval(async () => {
      tries += 1;
      setElapsed(tries * 3);
      try {
        const r = await axios.get(url, { headers: { 'X-Skip-Auth-Redirect': 'true' } });
        if (r.data.status === 'completed') {
          stop(); setReceipt(r.data.confirmation_code || ''); setOrderNo(r.data.order_number || ''); setStep('success'); return;
        }
        if (r.data.status === 'cancelled' || r.data.status === 'failed') {
          stop(); setFailMsg(r.data.result_desc || 'The payment was not completed.'); setStep('failed'); return;
        }
      } catch { /* keep checking */ }
      if (tries >= 30) { stop(); setFailMsg('Not confirmed yet. Check the Orders tab before sending another prompt.'); setStep('failed'); }
    }, 3000);
  };
  useEffect(() => {
    axios.get('/api/staff/pos/me').then(r => setCoupon(r.data.coupon)).catch(() => {});
    axios.get('/api/products').then(r => setProducts(r.data)).catch(e => setError('Could not load products (' + (e.response?.status ?? e.message) + ')'));
    if (window.location.hash.includes('?') || window.location.search) {
      window.history.replaceState({}, '', window.location.pathname + window.location.hash.split('?')[0]);
    }
    const raw = localStorage.getItem(PENDING);
    if (raw) {
      try {
        const p = JSON.parse(raw);
        setPaidTotal(Number(p.total) || 0); setName(p.name || ''); setMethod(p.method); setStep('waiting');
        poll(p.method, p.id);
      } catch { localStorage.removeItem(PENDING); }
    }
    return () => { if (timer.current) clearInterval(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const fee      = ZONES.find(z => z.value === zone)!.fee;
  const total    = subtotal + fee;
  const add = (p: any, v: any) => {
    const key = `${p.id}-${v?.id ?? 'x'}`;
    const max = Number(v ? v.stock : p.stock);
    setLines(prev => prev.some(l => l.key === key)
      ? prev.map(l => l.key === key ? { ...l, quantity: Math.min(l.quantity + 1, max) } : l)
      : [...prev, { key, product_id: p.id, variant_id: v?.id ?? null, name: p.name, variant: [v?.color, v?.size].filter(Boolean).join(' / '), image: imgFor(p, v), price: priceOf(p), quantity: 1, max }]);
    setPicked(null); setSearch(''); setError('');
  };
  const choose = async (p: any) => {
    try {
      const { data } = await axios.get(`/api/products/${p.id}?pos=1`);
      if (data.variants?.length) setPicked(data);
      else if (Number(data.stock) > 0) add(data, null);
      else setError(`${data.name} is sold out`);
    } catch { setError('Could not load that product'); }
  };
  const change = (key: string, by: number) =>
    setLines(prev => prev.map(l => l.key === key ? { ...l, quantity: Math.min(l.quantity + by, l.max) } : l).filter(l => l.quantity > 0));
  const goDetails = () => { if (lines.length) { setError(''); setStep('details'); } };
  const goPayment = () => {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = 'Customer name is required';
    if (!phoneOk(phone)) e.phone = 'Enter a valid Kenyan phone number';
    if (zone !== 'pickup' && !county) e.county = 'Select the delivery county';
    setErrs(e);
    if (Object.keys(e).length) return;
    setMpesaPhone(prev => prev || phone);
    setError(''); setStep('payment');
  };
  const pay = async () => {
    if (method === 'payhero' && !phoneOk(mpesaPhone)) { setError('Enter a valid Safaricom number for the M-Pesa prompt'); return; }
    setBusy(true); setError('');
    const body = {
      items: lines.map(l => ({ product_id: l.product_id, variant_id: l.variant_id, quantity: l.quantity })),
      customer_name: name.trim(), contact_phone: phone.trim(), delivery_zone: zone, county, notes, mpesa_phone: mpesaPhone,
    };
    try {
      setDoneLines(lines);
      if (method === 'pesapal') {
        const { data } = await axios.post('/api/staff/pos/pesapal', body);
        localStorage.setItem(PENDING, JSON.stringify({ id: data.orderTrackingId, method: 'pesapal', total: data.amount, name: name.trim() }));
        window.location.href = data.redirectUrl;
        return;
      }
      const { data } = await axios.post('/api/staff/pos/stk-push', body);
      setPaidTotal(data.amount); setElapsed(0); setStep('waiting');
      poll('payhero', data.checkoutRequestId);
    } catch (e: any) {
      setError(e.response?.data?.msg || 'Could not start the payment');
    } finally { setBusy(false); }
  };
  const reset = () => {
    setLines([]); setName(''); setPhone(''); setZone('pickup'); setCounty(''); setNotes('');
    setMpesaPhone(''); setReceipt(''); setOrderNo(''); setFailMsg(''); setErrs({}); setError(''); setStep('items');
  };
  const stepNo = { items: 0, details: 1, payment: 2 } as Record<string, number>;
  const inFlow = step === 'items' || step === 'details' || step === 'payment';
  const shown = search.trim()
    ? products.filter(p => p.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 12)
    : products.slice(0, 8);
  const summary = (
    <aside className="pos-card">
      <div className="pos-title">Order summary</div>
      {!lines.length && <p className="pos-muted">No items yet</p>}
      {lines.map(l => (
        <div key={l.key} className="pos-sumrow">
          <span>{l.quantity} x {l.name}{l.variant ? ` (${l.variant})` : ''}</span>
          <span>{money(l.price * l.quantity)}</span>
        </div>
      ))}
      <div className="pos-sumrow" style={{ marginTop: 12 }}><span className="pos-muted">Subtotal</span><span>{money(subtotal)}</span></div>
      <div className="pos-sumrow"><span className="pos-muted">Delivery</span><span>{fee === 0 ? 'FREE' : money(fee)}</span></div>
      <div className="pos-sumrow"><span className="pos-muted">Coupon</span><span>{coupon || 'none'}</span></div>
      <div className="pos-total"><span>Total</span><span>{money(total)}</span></div>
    </aside>
  );
  return (
    <div className="pos-wrap">
      <style>{css}</style>
      <div className="pos-head">
        <h2>New sale</h2>
        <span className="pos-tag">{coupon ? `COUPON ${coupon}` : 'NO COUPON'}</span>
      </div>
      {inFlow && (
        <div className="pos-steps">
          {['Items', 'Customer & delivery', 'Payment'].map((label, i) => (
            <div key={label} className={`pos-step${stepNo[step] === i ? ' on' : stepNo[step] > i ? ' done' : ''}`}>
              <b>{stepNo[step] > i ? '\u2713' : i + 1}</b><span>{label}</span>
            </div>
          ))}
        </div>
      )}
      {error && inFlow && <div className="pos-alert">{error}</div>}
      {step === 'items' && (
        <div className="pos-layout">
          <div>
            <div className="pos-card">
              <div className="pos-title">Add products</div>
              <input className="pos-input" placeholder="Search products..." value={search} onChange={e => { setSearch(e.target.value); setPicked(null); }} />
              {!picked && (
                <div className="pos-grid">
                  {shown.map(p => (
                    <button key={p.id} className="pos-prod" onClick={() => choose(p)}>
                      <img src={imgFor(p, null)} alt="" />
                      <div className="meta">
                        <div className="nm">{p.name}</div>
                        <div className="pos-muted">{Number(p.stock) === 0 ? 'Sold out' : money(priceOf(p))}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {picked && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
                    <img className="pos-thumb" src={imgFor(picked, null)} alt="" />
                    <div style={{ flex: 1 }}><strong>{picked.name}</strong><div className="pos-muted">{money(priceOf(picked))} - choose an option</div></div>
                    <button className="pos-link" onClick={() => setPicked(null)}>Cancel</button>
                  </div>
                  <div className="pos-chips">
                    {picked.variants.map((v: any) => (
                      <button key={v.id} className="pos-chipbtn" disabled={Number(v.stock) < 1} onClick={() => add(picked, v)}>
                        {[v.color, v.size].filter(Boolean).join(' / ')} <span className="pos-muted">{Number(v.stock) < 1 ? 'sold out' : `${v.stock} left`}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="pos-card">
              <div className="pos-title">Cart ({lines.length})</div>
              {!lines.length && <p className="pos-muted">Search above and tap a product to add it.</p>}
              {lines.map(l => (
                <div key={l.key} className="pos-line">
                  <img className="pos-thumb" src={l.image} alt="" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{l.name}</div>
                    <div className="pos-muted">{l.variant || 'Standard'} - {money(l.price)} each</div>
                  </div>
                  <div className="pos-qty">
                    <button onClick={() => change(l.key, -1)}>-</button><span>{l.quantity}</span><button onClick={() => change(l.key, 1)}>+</button>
                  </div>
                  <strong style={{ minWidth: 80, textAlign: 'right' }}>{money(l.price * l.quantity)}</strong>
                </div>
              ))}
            </div>
          </div>
          <div>{summary}<button className="pos-btn" disabled={!lines.length} onClick={goDetails}>Continue</button></div>
        </div>
      )}
      {step === 'details' && (
        <div className="pos-layout">
          <div className="pos-card">
            <div className="pos-title">Customer & delivery</div>
            <label className="pos-label" style={{ marginTop: 0 }}>Full name *</label>
            <input className="pos-input" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Amina Wanjiku" />
            {errs.name && <div className="pos-err">{errs.name}</div>}
            <label className="pos-label">Phone number *</label>
            <input className="pos-input" type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="0712 345 678" />
            {errs.phone && <div className="pos-err">{errs.phone}</div>}
            <label className="pos-label">Delivery method *</label>
            {ZONES.map(z => (
              <button key={z.value} className={`pos-opt${zone === z.value ? ' sel' : ''}`} onClick={() => setZone(z.value)}>
                <span><strong>{z.label}</strong><br /><span className="pos-muted">{z.sub}</span></span>
                <strong>{z.fee === 0 ? 'FREE' : money(z.fee)}</strong>
              </button>
            ))}
            {zone !== 'pickup' && (
              <>
                <label className="pos-label">County *</label>
                <select className="pos-input" value={county} onChange={e => setCounty(e.target.value)}>
                  <option value="">Select county</option>
                  {COUNTIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                {errs.county && <div className="pos-err">{errs.county}</div>}
                <label className="pos-label">Delivery notes</label>
                <textarea className="pos-input" rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Landmark, building, best time to deliver..." />
              </>
            )}
            <label className="pos-label">Coupon code</label>
            <input className="pos-input" value={coupon || 'none'} readOnly style={{ background: T.grey5 }} />
          </div>
          <div>{summary}<button className="pos-btn" onClick={goPayment}>Continue to payment</button><button className="pos-ghost" onClick={() => setStep('items')}>Back</button></div>
        </div>
      )}
      {step === 'payment' && (
        <div className="pos-layout">
          <div className="pos-card">
            <div className="pos-title">Payment method</div>
            <button className={`pos-opt${method === 'payhero' ? ' sel' : ''}`} onClick={() => setMethod('payhero')}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img src={mpesaLogo} alt="M-Pesa" style={{ height: 22 }} />
                <span><strong>Pay with M-Pesa</strong><br /><span className="pos-muted">Prompt goes to the customer's phone</span></span>
              </span>
            </button>
            <button className={`pos-opt${method === 'pesapal' ? ' sel' : ''}`} onClick={() => setMethod('pesapal')}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img src={pesapalLogo} alt="Pesapal" style={{ height: 22 }} />
                <span>
                  <strong>Pay with Pesapal</strong><br />
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                    <img src={mpesaLogo} alt="" style={{ height: 13 }} /><img src={airtelLogo} alt="" style={{ height: 13 }} />
                    <img src={mastercardLogo} alt="" style={{ height: 15 }} /><img src={visaLogo} alt="" style={{ height: 11 }} />
                  </span>
                </span>
              </span>
            </button>
            {method === 'payhero' && (
              <>
                <label className="pos-label">M-Pesa phone number</label>
                <input className="pos-input" type="tel" value={mpesaPhone} onChange={e => setMpesaPhone(e.target.value)} placeholder="07XX XXX XXX" />
              </>
            )}
            {method === 'pesapal' && <p className="pos-muted" style={{ marginTop: 10 }}>The customer pays on this device by card or mobile money. You come back here when it finishes.</p>}
          </div>
          <div>
            {summary}
            <button className="pos-btn green" disabled={busy} onClick={pay}>
              {busy ? 'Please wait...' : method === 'pesapal' ? `Continue with Pesapal - ${money(total)}` : `Send M-Pesa prompt - ${money(total)}`}
            </button>
            <button className="pos-ghost" disabled={busy} onClick={() => setStep('details')}>Back</button>
          </div>
        </div>
      )}
      {step === 'waiting' && (
        <div className="pos-card pos-center">
          <div className="pos-title">{method === 'pesapal' ? 'Confirming payment' : 'Waiting for customer'}</div>
          <h3>{money(paidTotal)}</h3>
          <p className="pos-muted" style={{ marginTop: 8 }}>
            {method === 'pesapal' ? 'Checking with Pesapal...' : `Ask ${name || 'the customer'} to enter their M-Pesa PIN.`}
          </p>
          <div className="pos-bar"><div style={{ width: `${Math.min((elapsed / 90) * 100, 100)}%` }} /></div>
        </div>
      )}
      {step === 'success' && (
        <div className="pos-card pos-center" style={{ textAlign: 'left' }}>
          <div ref={successAnimRef} className="pos-check-pop" style={{ width: 160, height: 160, margin: '0 auto 8px' }} />
          <div className="pos-title" style={{ textAlign: 'center' }}>Payment received</div>
          <h3 style={{ textAlign: 'center', marginBottom: 14 }}>{money(paidTotal)}</h3>
          {doneLines.map(l => (
            <div key={l.key} className="pos-line">
              <img className="pos-thumb" src={l.image} alt="" />
              <div style={{ flex: 1 }}><strong>{l.name}</strong><div className="pos-muted">{l.variant || 'Standard'} x {l.quantity}</div></div>
              <span>{money(l.price * l.quantity)}</span>
            </div>
          ))}
          {orderNo && <div className="pos-sumrow" style={{ marginTop: 12 }}><span className="pos-muted">Order number</span><strong>{orderNo}</strong></div>}
          {receipt && <div className="pos-sumrow"><span className="pos-muted">Receipt</span><strong>{receipt}</strong></div>}
          <button className="pos-btn" style={{ marginTop: 16 }} onClick={reset}>Start a new sale</button>
        </div>
      )}
      {step === 'failed' && (
        <div className="pos-card pos-center">
          <div className="pos-title" style={{ color: '#B91C1C' }}>Payment not completed</div>
          <p style={{ margin: '10px 0 18px' }}>{failMsg}</p>
          <button className="pos-btn" onClick={() => setStep('payment')}>Try again</button>
          <button className="pos-ghost" onClick={reset}>Cancel sale</button>
        </div>
      )}
    </div>
  );
}