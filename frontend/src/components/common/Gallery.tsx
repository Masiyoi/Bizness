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

// ─── Video row: autoplay muted, small speaker button to turn sound on ──────────
const isVideoUrl = (u: string) => /\/video\/upload\//.test(u);
const posterOf = (src: string) =>
  src.replace('/video/upload/', '/video/upload/so_0,w_1200,q_auto/').replace(/\.\w+(\?.*)?$/, '.jpg');

function GalleryVideo({ src }: { src: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const vidRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => { if (vidRef.current) vidRef.current.muted = muted; }, [muted]);

  // Play only while at least half visible (pages swiped away stop playing),
  // and never leave sound on once the video is off-screen.
  useEffect(() => {
    const box = boxRef.current, v = vidRef.current;
    if (!box || !v) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        v.play().catch(() => {});
      } else {
        v.pause();
        setMuted(true);
      }
    }, { threshold: [0, 0.5] });
    io.observe(box);
    return () => io.disconnect();
  }, []);

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = vidRef.current;
    const next = !muted;
    setMuted(next);
    if (v) { v.muted = next; if (!next) v.play().catch(() => {}); }
  };

  return (
    <div ref={boxRef} style={{ position: 'relative', width: '100%', height: 'clamp(220px, 38vw, 520px)', background: '#0A0A0A', overflow: 'hidden' }}>
      <video
        ref={vidRef} src={src} poster={posterOf(src)}
        autoPlay muted loop playsInline preload="metadata"
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
      <button
        onClick={toggleSound}
        aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
        style={{
          position: 'absolute', right: 12, bottom: 12, width: 38, height: 38, borderRadius: '50%', padding: 0,
          border: '1px solid rgba(255,255,255,0.35)', background: 'rgba(0,0,0,0.55)', color: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 5L6 9H2v6h4l5 4V5z" />
          {muted ? (
            <>
              <line x1="22" y1="9" x2="16" y2="15" />
              <line x1="16" y1="9" x2="22" y2="15" />
            </>
          ) : (
            <>
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              <path d="M19 5a10 10 0 0 1 0 14" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}

export default function Gallery() {
  const [media, setMedia] = useState<string[]>(GALLERY_IMAGES);
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);

  const PER_PAGE = 4;
  const photos = media.filter(u => !isVideoUrl(u));
  const videos = media.filter(isVideoUrl);
  const imgs = photos.length ? photos : GALLERY_IMAGES;
  // one page per 4 photos; video n sits on the bottom row of page n
  const totalPages = Math.max(1, Math.ceil(imgs.length / PER_PAGE), videos.length);

  const onScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    const idx = Math.min(totalPages - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)));
    setActive(prev => (prev === idx ? prev : idx));
  };
  const goTo = (p: number) => {
    const el = trackRef.current;
    if (el) el.scrollTo({ left: p * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    axios.get('/api/gallery')
      .then(r => {
        const urls = Array.isArray(r.data) ? r.data.map((i: { url: string }) => i.url) : [];
        if (urls.length) setMedia(urls);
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

      <div
        ref={trackRef}
        className="gl-track"
        onScroll={onScroll}
        style={{ display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', overscrollBehaviorX: 'contain', WebkitOverflowScrolling: 'touch' }}
      >
        {Array.from({ length: totalPages }, (_, p) => {
          const start = p * PER_PAGE;
          const pageImgs = imgs.slice(start, start + PER_PAGE);
          const video = videos[p];
          return (
            <div key={p} style={{ flex: '0 0 100%', minWidth: 0, scrollSnapAlign: 'start', scrollSnapStop: 'always' }}>
              <div className="lp-gallery-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 0 }}>
                {pageImgs.map((src, n) => { const i = start + n; return (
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
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transition: 'transform 0.5s ease' }}
                      onMouseOver={e => { (e.currentTarget as HTMLImageElement).style.transform = 'scale(1.04)'; }}
                      onMouseOut={e => { (e.currentTarget as HTMLImageElement).style.transform = 'scale(1)'; }}
                      onError={e => { (e.target as HTMLImageElement).closest('div')!.style.display = 'none'; }}
                    />
                  </div>
                ); })}
              </div>
              {video && <GalleryVideo src={video} />}
            </div>
          );
        })}
      </div>

      {totalPages > 1 && (
        <div role="tablist" aria-label="Gallery pages" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 20 }}>
          {Array.from({ length: totalPages }, (_, p) => (
            <button
              key={p} role="tab" aria-selected={p === active} aria-label={`Go to page ${p + 1}`}
              onClick={() => goTo(p)}
              style={{
                width: p === active ? 22 : 8, height: 8, borderRadius: 4, border: 'none', padding: 0, cursor: 'pointer',
                background: p === active ? T.navy : 'rgba(0,0,0,0.2)', transition: 'width 0.25s, background 0.25s',
              }}
            />
          ))}
        </div>
      )}

      {openIdx !== null && (
        <Lightbox images={imgs} index={openIdx} onIndex={setOpenIdx} onClose={() => setOpenIdx(null)} />
      )}

      <style>{`
        .gl-track { scrollbar-width: none; }
        .gl-track::-webkit-scrollbar { display: none; }
        @media (max-width: 768px) {
          .lp-gallery-grid { grid-template-columns: repeat(2, 1fr) !important; }
        }
      `}</style>
    </div>
  );
}
