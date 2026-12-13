import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { T } from '../../constants';
import { ConfirmDialog } from '../ConfirmDialog';
import { AdminHomeVideos } from './AdminHomeVideos';
interface GalleryImage { id: number; url: string; sort_order: number; }
interface Props { showToast: (msg: string, type?: 'ok' | 'err') => void; }
export function AdminGallery({ showToast }: Props) {
  const [images, setImages]       = useState<GalleryImage[]>([]);
  const [loading, setLoading]     = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GalleryImage | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const [videoUploading, setVideoUploading] = useState(false);
  const isVideoUrl = (u: string) => /\/video\/upload\//.test(u);
  const load = useCallback(async () => {
    try {
      const r = await axios.get('/api/gallery');
      setImages(Array.isArray(r.data) ? r.data : []);
    } catch {
      showToast('Failed to load gallery', 'err');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    const form = new FormData();
    files.forEach(f => form.append('images', f));
    setUploading(true);
    try {
      const r = await axios.post('/api/admin/gallery', form);
      setImages(prev => [...prev, ...(r.data as GalleryImage[])]);
      showToast(`✓ ${files.length} image${files.length > 1 ? 's' : ''} added`);
    } catch {
      showToast('Upload failed', 'err');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const handleVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) { showToast('Please choose a video file', 'err'); return; }
    setVideoUploading(true);
    try {
      const s = (await axios.get('/api/admin/gallery/signature')).data;
      const form = new FormData();
      form.append('file', file);
      form.append('api_key', s.apiKey);
      form.append('timestamp', String(s.timestamp));
      form.append('signature', s.signature);
      form.append('folder', s.folder);
      // plain fetch: no app cookies/headers, so Cloudinary CORS stays happy
      const up = await fetch(`https://api.cloudinary.com/v1_1/${s.cloudName}/video/upload`, { method: 'POST', body: form });
      const j = await up.json();
      if (!up.ok || !j.secure_url) throw new Error(j?.error?.message || 'Upload failed');
      const r = await axios.post('/api/admin/gallery/video', { url: j.secure_url, public_id: j.public_id });
      setImages(prev => [...prev, r.data as GalleryImage]);
      showToast('✓ Video added');
    } catch (err: any) {
      showToast(err?.message || 'Video upload failed', 'err');
    } finally {
      setVideoUploading(false);
      if (videoRef.current) videoRef.current.value = '';
    }
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await axios.delete(`/api/admin/gallery/${deleteTarget.id}`);
      setImages(prev => prev.filter(i => i.id !== deleteTarget.id));
      showToast('Image removed');
    } catch {
      showToast('Delete failed', 'err');
    } finally {
      setDeleteTarget(null);
    }
  };
  return (
    <div className="fade-up">
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 28, color: T.black }}>Gallery</h1>
          <p style={{ fontFamily: 'Jost,sans-serif', fontSize: 12, color: T.grey1, marginTop: 4 }}>
            Photos shown in "Styled By The Plug" on the homepage. Portrait (3:4) images fit best. Videos appear on the bottom row of each page, in the order added (first video → page 1).
          </p>
        </div>
        <div>
          <input ref={videoRef} type="file" accept="video/*" onChange={handleVideo} style={{ display: 'none' }} />
          <button className="btn" disabled={videoUploading} onClick={() => videoRef.current?.click()} style={{ marginRight: 8 }}>
            {videoUploading ? 'Uploading video…' : '+ Add video'}
          </button>
          <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleFiles} style={{ display: 'none' }} />
          <button className="btn btn-primary" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? 'Uploading…' : '+ Add images'}
          </button>
        </div>
      </div>
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><div className="spinner" /></div>
      ) : images.length === 0 ? (
        <div className="panel" style={{ textAlign: 'center', padding: 48, fontFamily: 'Jost,sans-serif', color: T.grey1, fontSize: 13 }}>
          No custom images yet. The homepage is showing the default photos until you add some.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
          {images.map(img => (
            <div key={img.id} style={{ position: 'relative', aspectRatio: '3/4', borderRadius: 10, overflow: 'hidden', border: `1px solid ${T.grey3}`, background: T.grey4 }}>
              {isVideoUrl(img.url) ? (
                <>
                  <video src={img.url} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  <span style={{ position: 'absolute', left: 8, bottom: 8, padding: '3px 8px', borderRadius: 4, background: 'rgba(10,10,10,0.8)', color: '#fff', fontFamily: 'Jost,sans-serif', fontSize: 10, fontWeight: 700, letterSpacing: '1.5px' }}>VIDEO</span>
                </>
              ) : (
                <img src={img.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              )}
              <button
                onClick={() => setDeleteTarget(img)}
                aria-label="Remove image"
                style={{ position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(10,10,10,0.8)', color: '#fff', fontSize: 14, cursor: 'pointer' }}
              >✕</button>
            </div>
          ))}
        </div>
      )}
      <AdminHomeVideos showToast={showToast} />
      {deleteTarget && (
        <ConfirmDialog
          title="Remove image"
          message="Remove this image from the gallery? This cannot be undone."
          confirmLabel="Remove"
          confirmDanger
          onConfirm={confirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}