import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { T } from '../../constants';                       // ← same import AdminGallery uses
import { VIDEO_TILES } from '../../../../components/home/VideoCarousel';

interface Props { showToast: (msg: string, type?: 'ok' | 'err') => void; }
type Draft = { src: string; badge: string; headline: string; sub: string; cta_label: string; cta_href: string };

const fromDefault = (id: number): Draft => {
  const t = VIDEO_TILES.find(v => v.id === id)!;
  return { src: t.src, badge: t.badge, headline: t.headline, sub: t.sub, cta_label: t.ctaLabel, cta_href: t.ctaHref };
};

const label: React.CSSProperties = { fontFamily: 'Jost,sans-serif', fontSize: 11, fontWeight: 600, color: T.grey1, display: 'block', margin: '10px 0 4px' };
const input: React.CSSProperties = { width: '100%', padding: '9px 10px', border: `1px solid ${T.grey3}`, borderRadius: 6, fontFamily: 'Jost,sans-serif', fontSize: 13, boxSizing: 'border-box' };

function Slot({ slot, saved, showToast, onChanged }: {
  slot: number; saved: any | null; showToast: Props['showToast']; onChanged: () => void;
}) {
  const [d, setD] = useState<Draft>(fromDefault(slot));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const base = fromDefault(slot);
    setD(saved ? {
      src: saved.src || base.src, badge: saved.badge || base.badge, headline: saved.headline || base.headline,
      sub: saved.sub || base.sub, cta_label: saved.cta_label || base.cta_label, cta_href: saved.cta_href || base.cta_href,
    } : base);
  }, [saved, slot]);

  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setD(p => ({ ...p, [k]: e.target.value }));

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) { showToast('Please choose a video file', 'err'); return; }
    setUploading(true);
    try {
      const s = (await axios.get('/api/admin/homepage-videos/signature')).data;
      const form = new FormData();
      form.append('file', file);
      form.append('api_key', s.apiKey);
      form.append('timestamp', String(s.timestamp));
      form.append('signature', s.signature);
      form.append('folder', s.folder);
      // plain fetch: no app cookies/headers, so Cloudinary CORS stays happy
      const r = await fetch(`https://api.cloudinary.com/v1_1/${s.cloudName}/video/upload`, { method: 'POST', body: form });
      const j = await r.json();
      if (!r.ok || !j.secure_url) throw new Error(j?.error?.message || 'Upload failed');
      setD(p => ({ ...p, src: j.secure_url }));
      showToast('✓ Video uploaded — press Save to publish');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed', 'err');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await axios.put(`/api/admin/homepage-videos/${slot}`, d);
      showToast('✓ Homepage video updated');
      onChanged();
    } catch { showToast('Save failed', 'err'); }
    finally { setSaving(false); }
  };

  const reset = async () => {
    setSaving(true);
    try {
      await axios.delete(`/api/admin/homepage-videos/${slot}`);
      showToast('Reverted to default');
      onChanged();
    } catch { showToast('Reset failed', 'err'); }
    finally { setSaving(false); }
  };

  return (
    <div className="panel" style={{ padding: 16 }}>
      <p style={{ fontFamily: 'Jost,sans-serif', fontSize: 11, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase', color: T.black, marginBottom: 10 }}>
        {slot === 1 ? 'Top video (after flash sale)' : 'Bottom video (before accessories)'}
      </p>
      <video key={d.src} src={d.src} muted loop playsInline controls
        style={{ width: '100%', aspectRatio: '16/10', objectFit: 'cover', borderRadius: 8, background: '#0A1628' }} />
      <input ref={fileRef} type="file" accept="video/*" onChange={upload} style={{ display: 'none' }} />
      <button className="btn btn-primary" disabled={uploading} onClick={() => fileRef.current?.click()} style={{ marginTop: 10 }}>
        {uploading ? 'Uploading…' : 'Replace video'}
      </button>

      <label style={label}>Badge</label>
      <input style={input} value={d.badge} onChange={set('badge')} />
      <label style={label}>Headline</label>
      <input style={input} value={d.headline} onChange={set('headline')} />
      <label style={label}>Description</label>
      <textarea style={{ ...input, minHeight: 70, resize: 'vertical' }} value={d.sub} onChange={set('sub')} />
      <label style={label}>Button text</label>
      <input style={input} value={d.cta_label} onChange={set('cta_label')} />
      <label style={label}>Button link (e.g. /categories/headgear)</label>
      <input style={input} value={d.cta_href} onChange={set('cta_href')} />

      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button className="btn btn-primary" disabled={saving || uploading} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
        {saved && <button className="btn" disabled={saving} onClick={reset}>Reset to default</button>}
      </div>
    </div>
  );
}

export function AdminHomeVideos({ showToast }: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const load = () => axios.get('/api/homepage-videos').then(r => setRows(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  useEffect(() => { load(); }, []);

  return (
    <div style={{ marginTop: 40 }}>
      <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 24, color: T.black }}>Homepage videos</h2>
      <p style={{ fontFamily: 'Jost,sans-serif', fontSize: 12, color: T.grey1, margin: '4px 0 16px' }}>
        The two full-width video banners on the homepage. MP4 works best, keep it under 100 MB, and use landscape footage (it's cropped to portrait on phones).
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        {[1, 2].map(slot => (
          <Slot key={slot} slot={slot} saved={rows.find(r => r.slot === slot) ?? null} showToast={showToast} onChanged={load} />
        ))}
      </div>
    </div>
  );
}