// src/components/home/HomeReviews.tsx
import { useEffect, useState } from 'react';
import axios from 'axios';
import ReviewSection from './ReviewSection';
import type { HomepageReview } from '../../constants/theme';
// Homepage defines these variables itself, so set them here for other pages
const themeVars = {
  '--ink': '#0A0A0A', '--paper': '#FAFAFA', '--mid': '#888', '--rule': 'rgba(0,0,0,0.10)',
  '--f-display': "'Cormorant Garamond', Georgia, serif",
  '--f-sans': "'DM Sans', system-ui, sans-serif",
} as React.CSSProperties;
export default function HomeReviews({ isAdmin }: { isAdmin: boolean }) {
  const [reviews, setReviews] = useState<HomepageReview[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    axios.get('/api/reviews/homepage?limit=12')
      .then(r => setReviews(Array.isArray(r.data) ? r.data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  return (
    <div style={themeVars}>
      <ReviewSection reviews={reviews} loading={loading} isAdmin={isAdmin} />
    </div>
  );
}