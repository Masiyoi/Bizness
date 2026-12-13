import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
const T = {
  navy:  '#000000',
  muted: '#666666',
};
// Photos live in /public/gallery — served from site root as /gallery/<file>
const GALLERY_IMAGES = [
  '/gallery/1.jpg',
  '/gallery/2.jpg',
  '/gallery/3.jpg',
  '/gallery/4.jpg',
];

// ─── Lightbox: zoom in/out, pan, pinch, and 360° spin ─────────────────────────
type LightboxProps = { images: string[]; index: number; onIndex: (i: number) => void; onClose: () => void };

function Lightbox({ images, index, onIndex, onClose }: LightboxProps) {
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [rot, setRot] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; s: number } | null>(null);
  const spinTimer = useRef<number | undefined>(undefined);
  const total = images.length;
  const src = images[index];

  const zoomTo = (s: number) => {
    const c = Math.min(4, Math.max(1, s));
    setScale(c);
    if (c === 1) setPos({ x: 0, y: 0 });
  };
  const next = () => onIndex((index + 1) % total);
  const prev = () => onIndex((index - 1 + total) % total);

  useEffect(() => { setScale(1); setPos({ x: 0, y: 0 }); setRot(0); }, [index]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; window.clearTimeout(spinTimer.current); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === '+' || e.key === '=') zoomTo(scale + 0.5);
      else if (e.key === '-') zoomTo(scale - 0.5);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = Array.from(pts.current.values());
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: scale };
    }
    setDragging(true);
  };
  const onMove = (e: React.PointerEvent) => {
    const before = pts.current.get(e.pointerId);
    if (!before) return;
    const cur = { x: e.clientX, y: e.clientY };
    pts.current.set(e.pointerId, cur);
    if (pts.current.size === 2 && pinch.current) {
      const [a, b] = Array.from(pts.current.values());
      zoomTo(pinch.current.s * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d));
    } else if (pts.current.size === 1) {
      const dx = cur.x - before.x, dy = cur.y - before.y;
      if (scale > 1) setPos(p => ({ x: p.x + dx, y: p.y + dy }));  // zoomed → pan
      else setRot(r => r + dx * 0.6);                              // not zoomed → rotate
    }
  };
  const onUp = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    if (pts.current.size === 0) setDragging(false);
  };

  const spin = () => {
    window.clearTimeout(spinTimer.current);
    setSpinning(true);
    setRot(r => r + 360);
    spinTimer.current = window.setTimeout(() => setSpinning(false), 1200);
  };

  const face: React.CSSProperties = {
    position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain',
    backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', pointerEvents: 'none',
  };
  const ctl: React.CSSProperties = {
    minWidth: 40, height: 40, padding: '0 14px', border: '1px solid rgba(255,255,255,0.35)',
    background: 'rgba(255,255,255,0.08)', color: '#fff', cursor: 'pointer',
    fontFamily: "'Jost',sans-serif", fontSize: 12, fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase',
  };
  const arrow = (side: 'left' | 'right'): React.CSSProperties => ({
    position: 'absolute', top: '50%', [side]: 12, transform: 'translateY(-50%)', width: 44, height: 44,
    borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.14)', color: '#fff',
    fontSize: 20, cursor: 'pointer', zIndex: 2,
  });

  return (
    <div
      onClick={onClose}
      onWheel={e => zoomTo(scale - e.deltaY * 0.002)}
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.92)', display: 'flex',
               alignItems: 'center', justifyContent: 'center', overflow: 'hidden', userSelect: 'none' }}
    >
      <div style={{ position: 'absolute', top: 16, left: 20, color: '#fff', fontFamily: "'Jost',sans-serif", fontSize: 12, letterSpacing: '2px', zIndex: 2 }}>
        {index + 1} / {total}
      </div>
      <button onClick={e => { e.stopPropagation(); onClose(); }} aria-label="Close"
        style={{ position: 'absolute', top: 12, right: 14, width: 40, height: 40, borderRadius: '50%', border: 'none',
                 background: 'rgba(255,255,255,0.14)', color: '#fff', fontSize: 16, cursor: 'pointer', zIndex: 2 }}>✕</button>
      {total > 1 && <button aria-label="Previous" onClick={e => { e.stopPropagation(); prev(); }} style={arrow('left')}>←</button>}
      {total > 1 && <button aria-label="Next" onClick={e => { e.stopPropagation(); next(); }} style={arrow('right')}>→</button>}

      <div style={{ perspective: 1400 }}>
        <div
          onClick={e => e.stopPropagation()}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onDoubleClick={() => zoomTo(scale > 1 ? 1 : 2.5)}
          style={{
            position: 'relative', height: '72vh', aspectRatio: '3/4', maxWidth: '88vw',
            transformStyle: 'preserve-3d',
            transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale}) rotateY(${rot}deg)`,
            transition: dragging ? 'none' : spinning ? 'transform 1.1s cubic-bezier(.45,0,.2,1)' : 'transform 0.3s ease-out',
            cursor: scale > 1 ? (dragging ? 'grabbing' : 'grab') : 'ew-resize',
            touchAction: 'none',
          }}
        >
          <img src={src} alt="" draggable={false} style={face} />
          <img src={src} alt="" draggable={false} style={{ ...face, transform: 'rotateY(180deg) scaleX(-1)' }} />
        </div>
      </div>

      <div onClick={e => e.stopPropagation()}
        style={{ position: 'absolute', bottom: 18, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, zIndex: 2 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button style={ctl} onClick={() => zoomTo(scale - 0.5)} aria-label="Zoom out">−</button>
          <span style={{ ...ctl, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'default' }}>{Math.round(scale * 100)}%</span>
          <button style={ctl} onClick={() => zoomTo(scale + 0.5)} aria-label="Zoom in">+</button>
          <button style={ctl} onClick={spin}>Spin 360°</button>
          <button style={ctl} onClick={() => { zoomTo(1); setRot(0); }}>Reset</button>
        </div>
        <p style={{ color: 'rgba(255,255,255,0.6)', fontFamily: "'Jost',sans-serif", fontSize: 11, letterSpacing: '1px', textAlign: 'center', padding: '0 16px' }}>
          Drag to rotate · scroll or pinch to zoom · double-tap to zoom
        </p>
      </div>
    </div>
  );
}

export default function Gallery() {
  const [images, setImages] = useState<string[]>(GALLERY_IMAGES);
  const [page, setPage] = useState(1);
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  const PER_PAGE = 4;
  const totalPages = Math.max(1, Math.ceil(images.length / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PER_PAGE;
  const paged = images.slice(pageStart, pageStart + PER_PAGE);

  const getPages = (): (number | '...')[] => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const out: (number | '...')[] = [1];
    if (safePage > 3) out.push('...');
    for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) out.push(i);
    if (safePage < totalPages - 2) out.push('...');
    out.push(totalPages);
    return out;
  };
  const pageBtn = (active: boolean, disabled = false): React.CSSProperties => ({
    minWidth: 38, height: 38, padding: '0 12px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    fontFamily: "'Jost',sans-serif", fontSize: 12, fontWeight: 500,
    border: '1px solid rgba(0,0,0,0.10)', background: active ? T.navy : 'none', color: active ? '#fff' : T.muted,
    cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.3 : 1,
  });
  useEffect(() => {
    axios.get('/api/gallery')
      .then(r => {
        const urls = Array.isArray(r.data) ? r.data.map((i: { url: string }) => i.url) : [];
        if (urls.length) setImages(urls);
      })
      .catch(() => {});
  }, []);
  return (
    <div style={{ background: '#fff', paddingTop: 8, paddingBottom: 24 }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <h2 style={{
          fontFamily: "'Playfair Display',serif", fontWeight: 800,
          fontSize: 'clamp(20px,3vw,28px)', color: T.navy,
          letterSpacing: '-0.3px', marginBottom: 6,
        }}>
          Styled By The Plug
        </h2>
        <p style={{
          fontFamily: "'Jost',sans-serif", fontSize: 12, color: T.muted,
          letterSpacing: '1px', textTransform: 'uppercase',
        }}>
          The look, in motion
        </p>
      </div>
      <div key={safePage} className="lp-gallery-grid" style={{
        animation: 'glFade 0.45s ease both',
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: 0,
      }}>
        {paged.map((src, n) => { const i = pageStart + n; return (
          <div
            key={i}
            role="button" tabIndex={0} aria-label={`Open look ${i + 1}`}
            onClick={() => setOpenIdx(i)}
            onKeyDown={e => { if (e.key === 'Enter') setOpenIdx(i); }}
            style={{ aspectRatio: '3/4', overflow: 'hidden', background: '#f2f2f2', cursor: 'zoom-in' }}
          >
            <img
              src={src}
              alt={`Plug Walk styled look ${i + 1}`}
              loading="lazy"
              style={{
                width: '100%', height: '100%', objectFit: 'cover', display: 'block',
                transition: 'transform 0.5s ease',
              }}
              onMouseOver={e => { (e.currentTarget as HTMLImageElement).style.transform = 'scale(1.04)'; }}
              onMouseOut={e => { (e.currentTarget as HTMLImageElement).style.transform = 'scale(1)'; }}
              onError={e => { (e.target as HTMLImageElement).closest('div')!.style.display = 'none'; }}
            />
          </div>
        ); })}
      </div>

      <style>{`@keyframes glFade { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }`}</style>

      {totalPages > 1 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, flexWrap: 'wrap', padding: '28px 16px 0' }}>
            <button disabled={safePage === 1} onClick={() => setPage(safePage - 1)} style={pageBtn(false, safePage === 1)}>← Prev</button>
            {getPages().map((p, k) =>
              p === '...'
                ? <span key={`e${k}`} style={{ padding: '0 6px', color: T.muted, fontFamily: "'Jost',sans-serif", fontSize: 12 }}>…</span>
                : <button key={p} onClick={() => setPage(p)} style={pageBtn(p === safePage)}>{p}</button>
            )}
            <button disabled={safePage === totalPages} onClick={() => setPage(safePage + 1)} style={pageBtn(false, safePage === totalPages)}>Next →</button>
          </div>
          <p style={{ textAlign: 'center', marginTop: 12, fontFamily: "'Jost',sans-serif", fontSize: 11, color: T.muted }}>
            Page {safePage} of {totalPages}
          </p>
        </>
      )}

      {openIdx !== null && (
        <Lightbox images={images} index={openIdx} onIndex={setOpenIdx} onClose={() => setOpenIdx(null)} />
      )}

      <style>{`
        @media (max-width: 768px) {
          .lp-gallery-grid { grid-template-columns: repeat(2, 1fr) !important; }
        }
      `}</style>
    </div>
  );
}