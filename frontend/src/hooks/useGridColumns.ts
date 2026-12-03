// src/hooks/useGridColumns.ts
import { useEffect, useState } from 'react';
// Mirrors the grid breakpoints used in the product grids:
// 4 cols desktop, 3 cols <=1024px, 2 cols <=640px
const read = (): number => {
  if (typeof window === 'undefined') return 4;
  if (window.matchMedia('(max-width: 640px)').matches)  return 2;
  if (window.matchMedia('(max-width: 1024px)').matches) return 3;
  return 4;
};
export function useGridColumns(): number {
  const [cols, setCols] = useState<number>(read);
  useEffect(() => {
    const onResize = () => setCols(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return cols;
}