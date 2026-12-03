// src/components/home/GridPager.tsx
interface GridPagerProps {
  currentPage: number;
  totalPages:  number;
  onChange:    (page: number) => void;
}
const css = `
  .gp-wrap { display: flex; align-items: center; justify-content: center; gap: 4px; padding: 32px 0 0; flex-wrap: wrap; }
  .gp-btn { min-width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; font-family: var(--f-sans,'DM Sans',sans-serif); font-size: 12px; font-weight: 500; border: 1px solid rgba(0,0,0,0.10); background: none; color: #888; cursor: pointer; transition: all 0.18s; }
  .gp-btn:hover { border-color: #0A0A0A; color: #0A0A0A; }
  .gp-btn.active { background: #0A0A0A; color: #fff; border-color: #0A0A0A; }
  .gp-btn:disabled { opacity: 0.3; cursor: not-allowed; }
  .gp-arrow { padding: 0 14px; font-size: 10px; letter-spacing: 1.5px; text-transform: uppercase; }
  .gp-dots { padding: 0 6px; color: #888; font-family: var(--f-sans,'DM Sans',sans-serif); font-size: 12px; }
  .gp-info { text-align: center; margin-top: 12px; font-family: var(--f-sans,'DM Sans',sans-serif); font-size: 11px; color: #888; }
`;
function getPages(current: number, total: number): (number | '...')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | '...')[] = [1];
  if (current > 3) pages.push('...');
  for (let i = Math.max(2, current - 1); i <= Math.min(total - 1, current + 1); i++) pages.push(i);
  if (current < total - 2) pages.push('...');
  pages.push(total);
  return pages;
}
export default function GridPager({ currentPage, totalPages, onChange }: GridPagerProps) {
  if (totalPages <= 1) return null;
  return (
    <>
      <style>{css}</style>
      <nav className="gp-wrap" aria-label="Pagination">
        <button className="gp-btn gp-arrow" onClick={() => onChange(currentPage - 1)} disabled={currentPage === 1}>← Prev</button>
        {getPages(currentPage, totalPages).map((p, i) =>
          p === '...'
            ? <span key={`e${i}`} className="gp-dots">…</span>
            : <button key={p} className={`gp-btn ${p === currentPage ? 'active' : ''}`} onClick={() => onChange(p)}>{p}</button>
        )}
        <button className="gp-btn gp-arrow" onClick={() => onChange(currentPage + 1)} disabled={currentPage === totalPages}>Next →</button>
      </nav>
      <p className="gp-info">Page {currentPage} of {totalPages}</p>
    </>
  );
}