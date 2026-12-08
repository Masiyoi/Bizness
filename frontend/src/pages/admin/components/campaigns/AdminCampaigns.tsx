import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { T, lbl, inp } from '../../constants';
import { authH } from '../../utils';
import { ConfirmDialog } from '../ConfirmDialog';

interface Props {
  showToast: (msg: string, type?: 'ok' | 'err') => void;
  products:  any[];
}
interface Picked   { id: number; salePrice: string; }
interface Campaign {
  id: number; subject: string; recipient_count: number;
  sent_count: number; status: string; created_at: string;
}

const MAX_PRODUCTS = 8;
const MAX_MEDIA    = 6;

interface MediaItem {
  key: string; type: 'image' | 'video'; url: string;
  caption: string; link: string; name: string;
}
interface UploadState { key: string; name: string; pct: number; }

// Small admin-side thumbnail from the Cloudinary URL
const mediaThumb = (m: MediaItem): string => {
  if (m.type === 'video') {
    return m.url
      .replace('/video/upload/', '/video/upload/so_1,w_160,h_200,c_fill,f_jpg/')
      .replace(/\.[a-zA-Z0-9]+$/, '.jpg');
  }
  if (/\.gif$/i.test(m.url)) return m.url;
  return m.url.replace('/image/upload/', '/image/upload/w_160,h_200,c_fill,f_auto/');
};

// Direct browser -> Cloudinary upload with progress (uses a signature from our server)
const cloudUpload = (
  file: File, sig: any, kind: 'image' | 'video', onProgress: (pct: number) => void,
): Promise<any> =>
  new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('api_key', sig.apiKey);
    fd.append('timestamp', String(sig.timestamp));
    fd.append('folder', sig.folder);
    fd.append('signature', sig.signature);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${sig.cloudName}/${kind}/upload`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data?.error?.message || 'Upload failed'));
      } catch {
        reject(new Error('Upload failed'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(fd);
  });

const pickUrl = (v: any): string =>
  !v ? '' : typeof v === 'string' ? v : v.url || v.secure_url || v.image_url || '';
const pName  = (p: any): string => p.name || p.title || `Product ${p.id}`;
const pPrice = (p: any): number => Number(p.price ?? 0);
const pImg   = (p: any): string =>
  pickUrl(p.image) || pickUrl(p.image_url) || pickUrl(p.thumbnail) ||
  (Array.isArray(p.images) ? pickUrl(p.images[0]) : '');
const money  = (n: number) => 'KSh ' + n.toLocaleString('en-KE');

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const field: React.CSSProperties = { marginBottom: 14 };

export function AdminCampaigns({ showToast, products }: Props) {
  const [subject,     setSubject]     = useState('');
  const [eyebrow,     setEyebrow]     = useState('New drop');
  const [heading,     setHeading]     = useState('');
  const [intro,       setIntro]       = useState('');
  const [offerText,   setOfferText]   = useState('');
  const [offerCode,   setOfferCode]   = useState('');
  const [buttonLabel, setButtonLabel] = useState('Shop now');
  const [buttonUrl,   setButtonUrl]   = useState('');
  const [picked,      setPicked]      = useState<Picked[]>([]);
  const [search,      setSearch]      = useState('');
  const [testTo,      setTestTo]      = useState('');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewErr,  setPreviewErr]  = useState('');
  const [audience,    setAudience]    = useState<number | null>(null);
  const [history,     setHistory]     = useState<Campaign[]>([]);
  const [busy,        setBusy]        = useState<'' | 'test' | 'send'>('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [media,   setMedia]   = useState<MediaItem[]>([]);
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadFiles = async (files: FileList | null) => {
    const list = files ? Array.from(files) : [];
    if (fileRef.current) fileRef.current.value = '';
    if (!list.length) return;
    if (media.length + uploads.length + list.length > MAX_MEDIA) {
      showToast(`Max ${MAX_MEDIA} images/videos per email`, 'err');
      return;
    }
    for (const f of list) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      try {
        const kind: 'image' | 'video' | null =
          f.type.startsWith('video/') ? 'video' : f.type.startsWith('image/') ? 'image' : null;
        if (!kind) throw new Error(`${f.name}: only images and videos are supported`);
        if (kind === 'image' && f.size > 10 * 1024 * 1024) throw new Error(`${f.name}: images must be under 10 MB`);
        if (kind === 'video' && f.size > 100 * 1024 * 1024) throw new Error(`${f.name}: videos must be under 100 MB`);
        setUploads(u => [...u, { key, name: f.name, pct: 0 }]);
        const sig = (await axios.get('/api/admin/campaigns/upload-signature', authH())).data;
        const data = await cloudUpload(f, sig, kind, pct =>
          setUploads(u => u.map(x => (x.key === key ? { ...x, pct } : x))));
        setMedia(m => [...m, { key, type: kind, url: data.secure_url, caption: '', link: '', name: f.name }]);
      } catch (err: any) {
        showToast(err?.message || err?.response?.data?.msg || 'Upload failed', 'err');
      } finally {
        setUploads(u => u.filter(x => x.key !== key));
      }
    }
  };
  const updateMedia = (key: string, patch: Partial<MediaItem>) =>
    setMedia(m => m.map(x => (x.key === key ? { ...x, ...patch } : x)));
  const removeMedia = (key: string) => setMedia(m => m.filter(x => x.key !== key));
  const moveMedia = (key: string, dir: -1 | 1) =>
    setMedia(m => {
      const i = m.findIndex(x => x.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= m.length) return m;
      const c = [...m];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  const payload = useMemo(() => ({
    subject, eyebrow, heading, intro, offerText, offerCode, buttonLabel, buttonUrl,
    items: picked.map(p => ({ id: p.id, salePrice: p.salePrice ? Number(p.salePrice) : null })),
    media: media.map(m => ({ type: m.type, url: m.url, caption: m.caption, link: m.link })),
  }), [subject, eyebrow, heading, intro, offerText, offerCode, buttonLabel, buttonUrl, picked, media]);

  const loadMeta = async () => {
    try {
      const [a, h] = await Promise.all([
        axios.get('/api/admin/campaigns/audience', authH()),
        axios.get('/api/admin/campaigns', authH()),
      ]);
      setAudience(a.data?.count ?? 0);
      setHistory(Array.isArray(h.data) ? h.data : []);
    } catch { /* non-fatal: the form still works */ }
  };
  useEffect(() => { loadMeta(); }, []);

  // Live preview (debounced) – rendered by the server with the real template
  useEffect(() => {
    if (!heading.trim()) { setPreviewHtml(''); setPreviewErr(''); return; }
    const t = setTimeout(async () => {
      try {
        const res = await axios.post('/api/admin/campaigns/preview', payload, authH());
        setPreviewHtml(res.data?.html || '');
        setPreviewErr('');
      } catch (err: any) {
        setPreviewErr(err?.response?.data?.msg || 'Preview failed.');
      }
    }, 700);
    return () => clearTimeout(t);
  }, [payload]);

  const available = useMemo(() => {
    const q   = search.trim().toLowerCase();
    const ids = new Set(picked.map(p => p.id));
    return (products || [])
      .filter((p: any) => !ids.has(p.id) && (!q || pName(p).toLowerCase().includes(q)))
      .slice(0, 12);
  }, [products, picked, search]);

  const byId = useMemo(
    () => new Map<number, any>((products || []).map((p: any): [number, any] => [p.id, p])),
    [products],
  );

  const addProduct = (id: number) => {
    if (picked.length >= MAX_PRODUCTS) { showToast(`Max ${MAX_PRODUCTS} products per email`, 'err'); return; }
    setPicked(prev => [...prev, { id, salePrice: '' }]);
  };
  const removeProduct = (id: number) => setPicked(prev => prev.filter(p => p.id !== id));
  const setSale = (id: number, v: string) =>
    setPicked(prev => prev.map(p => (p.id === id ? { ...p, salePrice: v.replace(/[^0-9]/g, '') } : p)));

  const canSend = subject.trim() !== '' && heading.trim() !== '' && uploads.length === 0;

  const sendTest = async () => {
    if (!canSend) { showToast('Add a subject and heading first', 'err'); return; }
    if (!testTo.includes('@')) { showToast('Enter an email for the test', 'err'); return; }
    setBusy('test');
    try {
      const res = await axios.post('/api/admin/campaigns/test', { ...payload, to: testTo.trim() }, authH());
      showToast('✓ ' + (res.data?.msg || 'Test sent'));
    } catch (err: any) {
      showToast(err?.response?.data?.msg || 'Test failed', 'err');
    } finally { setBusy(''); }
  };

  const sendAll = async () => {
    setConfirmOpen(false);
    setBusy('send');
    try {
      const res = await axios.post('/api/admin/campaigns/send', payload, authH());
      showToast('✓ ' + (res.data?.msg || 'Sending'));
      setTimeout(loadMeta, 1500);
    } catch (err: any) {
      showToast(err?.response?.data?.msg || 'Send failed', 'err');
    } finally { setBusy(''); }
  };

  const statusColor = (s: string) =>
    s === 'sent' ? T.ok : s === 'sending' ? T.warn : T.err;

  return (
    <div>
      {confirmOpen && (
        <ConfirmDialog
          title="Send campaign"
          message={`Send "${subject}" to ${audience ?? 'all'} subscriber${audience === 1 ? '' : 's'}? This cannot be undone.`}
          confirmLabel="Send now"
          onConfirm={sendAll}
          onCancel={() => setConfirmOpen(false)}
        />
      )}

      {/* ── Header ── */}
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontWeight: 700, fontSize: 28, color: T.black }}>
          Campaigns
        </h1>
        <p style={{ fontFamily: 'Jost, sans-serif', fontSize: 13, color: T.grey1, marginTop: 4 }}>
          Email your subscribers new drops and offers. Tapping a product opens it on the store.
          {audience !== null && <> Active subscribers: <strong>{audience}</strong>.</>}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20, alignItems: 'start' }}>
        {/* ── Composer ── */}
        <div className="panel">
          <div style={field}>
            <label style={lbl}>Subject line</label>
            <input style={inp} value={subject} onChange={e => setSubject(e.target.value)} placeholder="Early access: new sneakers just landed" />
          </div>
          <div style={field}>
            <label style={lbl}>Small label above heading</label>
            <input style={inp} value={eyebrow} onChange={e => setEyebrow(e.target.value)} placeholder="Early access" />
          </div>
          <div style={field}>
            <label style={lbl}>Heading</label>
            <input style={inp} value={heading} onChange={e => setHeading(e.target.value)} placeholder="You see it first" />
          </div>
          <div style={field}>
            <label style={lbl}>Message</label>
            <textarea style={{ ...inp, minHeight: 90, resize: 'vertical' }} value={intro} onChange={e => setIntro(e.target.value)}
              placeholder="Subscribers get first pick before these go public." />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, ...field }}>
            <div>
              <label style={lbl}>Offer text (optional)</label>
              <input style={inp} value={offerText} onChange={e => setOfferText(e.target.value)} placeholder="20% off this weekend" />
            </div>
            <div>
              <label style={lbl}>Offer code (optional)</label>
              <input style={inp} value={offerCode} onChange={e => setOfferCode(e.target.value.toUpperCase())} placeholder="PLUG20" />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, ...field }}>
            <div>
              <label style={lbl}>Button label</label>
              <input style={inp} value={buttonLabel} onChange={e => setButtonLabel(e.target.value)} />
            </div>
            <div>
              <label style={lbl}>Button link (blank = store home)</label>
              <input style={inp} value={buttonUrl} onChange={e => setButtonUrl(e.target.value)} placeholder="https://plugwalk.co/..." />
            </div>
          </div>

          {/* Images & videos */}
          <label style={lbl}>Images &amp; videos ({media.length}/{MAX_MEDIA})</label>
          <p style={{ fontFamily: 'Jost, sans-serif', fontSize: 12, color: T.grey1, marginBottom: 10, lineHeight: 1.5 }}>
            Shown full width above any products. Use them instead of products, or together with them.
            Videos appear as a still frame with a Watch video button, because email apps can't play video
            inside an email. For a short clip that plays in the email, upload it as a GIF.
          </p>
          <input
            ref={fileRef} type="file" accept="image/*,video/*" multiple style={{ display: 'none' }}
            onChange={e => uploadFiles(e.target.files)}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
            {media.map((m, i) => (
              <div key={m.key} className="row" style={{ padding: '10px 12px', gap: 10, alignItems: 'flex-start' }}>
                <img src={mediaThumb(m)} alt="" style={{ width: 56, height: 70, objectFit: 'cover', borderRadius: 4, flexShrink: 0, background: T.grey4 }} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 12, color: T.grey1, wordBreak: 'break-all' }}>
                    {m.type === 'video' ? '▶ Video' : 'Image'} · {m.name}
                  </div>
                  <input
                    style={{ ...inp, padding: '7px 10px', fontSize: 13 }} maxLength={140}
                    value={m.caption} onChange={e => updateMedia(m.key, { caption: e.target.value })}
                    placeholder="Caption (optional)"
                  />
                  <input
                    style={{ ...inp, padding: '7px 10px', fontSize: 13 }}
                    value={m.link} onChange={e => updateMedia(m.key, { link: e.target.value })}
                    placeholder={m.type === 'video' ? 'Link when tapped (blank = plays the video)' : 'Link when tapped (blank = store home)'}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button className="btn btn-secondary" onClick={() => moveMedia(m.key, -1)} disabled={i === 0}>↑</button>
                  <button className="btn btn-secondary" onClick={() => moveMedia(m.key, 1)} disabled={i === media.length - 1}>↓</button>
                  <button className="btn btn-secondary" onClick={() => removeMedia(m.key)}>✕</button>
                </div>
              </div>
            ))}
            {uploads.map(u => (
              <div key={u.key} className="row" style={{ padding: '10px 12px', fontFamily: 'Jost, sans-serif', fontSize: 13, color: T.grey1 }}>
                <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />
                <span style={{ flex: 1, minWidth: 0, wordBreak: 'break-all' }}>Uploading {u.name}</span>
                <span style={{ fontWeight: 600, color: T.black }}>{u.pct}%</span>
              </div>
            ))}
          </div>
          <button
            className="btn btn-secondary" style={{ marginBottom: 22 }}
            onClick={() => fileRef.current?.click()} disabled={media.length + uploads.length >= MAX_MEDIA}
          >
            + Add from device
          </button>

          {/* Selected products */}
          <label style={lbl}>Products in this email ({picked.length}/{MAX_PRODUCTS})</label>
          {picked.length === 0 && (
            <p style={{ fontFamily: 'Jost, sans-serif', fontSize: 13, color: T.grey1, marginBottom: 12 }}>
              None yet. Add products below.
            </p>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {picked.map(sel => {
              const p: any = byId.get(sel.id);
              if (!p) return null;
              return (
                <div key={sel.id} className="row" style={{ padding: '10px 12px', gap: 10 }}>
                  {pImg(p) && <img src={pImg(p)} alt="" style={{ width: 40, height: 50, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 13, fontWeight: 600, color: T.black }}>{pName(p)}</div>
                    <div style={{ fontFamily: 'Jost, sans-serif', fontSize: 12, color: T.grey1 }}>{money(pPrice(p))}</div>
                  </div>
                  <input
                    style={{ ...inp, width: 110, padding: '7px 10px', fontSize: 13 }}
                    inputMode="numeric" placeholder="Sale KSh"
                    value={sel.salePrice} onChange={e => setSale(sel.id, e.target.value)}
                  />
                  <button className="btn btn-secondary" onClick={() => removeProduct(sel.id)}>✕</button>
                </div>
              );
            })}
          </div>

          {/* Picker */}
          <label style={lbl}>Add products</label>
          <input style={{ ...inp, marginBottom: 10 }} type="search" value={search}
            onChange={e => setSearch(e.target.value)} placeholder="Search your products" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto', marginBottom: 18 }}>
            {available.map((p: any) => (
              <button key={p.id} className="track-opt" style={{ border: 'none', background: 'transparent', textAlign: 'left' }}
                onClick={() => addProduct(p.id)}>
                {pImg(p) && <img src={pImg(p)} alt="" style={{ width: 28, height: 35, objectFit: 'cover', borderRadius: 3 }} />}
                <span style={{ flex: 1 }}>{pName(p)}</span>
                <span style={{ color: T.grey1 }}>{money(pPrice(p))}</span>
                <span style={{ fontWeight: 700 }}>+</span>
              </button>
            ))}
            {available.length === 0 && (
              <p style={{ fontFamily: 'Jost, sans-serif', fontSize: 13, color: T.grey1 }}>No matching products.</p>
            )}
          </div>

          {/* Send */}
          <div style={{ borderTop: `1px solid ${T.grey3}`, paddingTop: 16 }}>
            <label style={lbl}>Send a test to</label>
            <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              <input style={{ ...inp, flex: 1, minWidth: 180 }} type="email" value={testTo}
                onChange={e => setTestTo(e.target.value)} placeholder="you@example.com" />
              <button className="btn btn-secondary" onClick={sendTest} disabled={busy !== ''}>
                {busy === 'test' ? 'Sending…' : 'Send test'}
              </button>
            </div>
            <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: '12px 14px' }}
              onClick={() => setConfirmOpen(true)} disabled={!canSend || busy !== '' || audience === 0}>
              {busy === 'send' ? 'Starting…' : `Send to ${audience ?? 'all'} subscriber${audience === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>

        {/* ── Preview + history ── */}
        <div>
          <div className="panel" style={{ padding: 0, overflow: 'hidden', marginBottom: 20 }}>
            <div style={{ padding: '12px 16px', borderBottom: `1px solid ${T.grey3}`, fontFamily: 'Jost, sans-serif', fontSize: 12, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color: T.grey1 }}>
              Live preview
            </div>
            {previewHtml ? (
              <iframe title="Email preview" srcDoc={previewHtml} sandbox="" style={{ width: '100%', height: 680, border: 'none', display: 'block' }} />
            ) : (
              <p style={{ padding: 24, fontFamily: 'Jost, sans-serif', fontSize: 13, color: previewErr ? T.err : T.grey1 }}>
                {previewErr || 'Add a heading to see the preview.'}
              </p>
            )}
          </div>

          <div className="panel">
            <div style={{ ...lbl, marginBottom: 12 }}>Recent campaigns</div>
            {history.length === 0 && (
              <p style={{ fontFamily: 'Jost, sans-serif', fontSize: 13, color: T.grey1 }}>Nothing sent yet.</p>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {history.map(c => (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontFamily: 'Jost, sans-serif', fontSize: 13 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, color: T.black }}>{c.subject}</div>
                    <div style={{ color: T.grey1, fontSize: 12 }}>{fmtDate(c.created_at)}</div>
                  </div>
                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ color: statusColor(c.status), fontWeight: 600, textTransform: 'capitalize' }}>{c.status}</div>
                    <div style={{ color: T.grey1, fontSize: 12 }}>{c.sent_count}/{c.recipient_count}</div>
                  </div>
                </div>
              ))}
            </div>
            <button className="btn btn-secondary" style={{ marginTop: 14 }} onClick={loadMeta}>↺ Refresh</button>
          </div>
        </div>
      </div>
    </div>
  );
}
