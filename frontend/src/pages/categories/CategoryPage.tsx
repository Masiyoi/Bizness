// src/pages/categories/CategoryPage.tsx
import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';

import Navbar      from '../../components/common/Navbar';
import Footer      from '../../components/common/Footer';
import ProductCard from '../../components/home/ProductCard';
import Ornament    from '../../components/ui/Ornament';
import { readUser } from '../../constants/theme';
import emptyIcon from '../../assets/empty.png';
import HomeReviews from '../../components/home/HomeReviews';
import InstagramStrip from '../../components/common/InstagramStrip';
import type { Product, User } from '../../constants/theme';

type Gender = 'men' | 'women';
type Department = 'footwear' | 'clothing' | 'accessories';
type BadgeStyle = 'gold' | 'red' | 'white' | 'black';

// A tab shown above the product grid. Each tab can hit one or more endpoints;
// results are merged (e.g. "All" = men's + women's headgear).
export interface FilterRequest { url: string; params?: Record<string, string>; }
export interface CategoryFilter { label: string; requests: FilterRequest[]; }

interface CategoryNode { id: string; name: string; slug: string; sort_order?: number; }
interface CategoryTree {
  men:   { footwear: CategoryNode[]; clothing: CategoryNode[]; accessories: CategoryNode[] };
  women: { footwear: CategoryNode[]; clothing: CategoryNode[]; accessories: CategoryNode[] };
}

// Optional overrides for pages outside the gender/department/slug taxonomy
// (New Arrivals, Best Sellers) — same component, a custom data source.
interface CategoryPageOverrideProps {
  categoryName?:   string;
  headline?:       string;
  description?:    string;
  bannerUrl?:      string;
  bannerVideoUrl?: string;
  badge?:          string;
  badgeStyle?:     BadgeStyle;
  apiEndpoint?:    string;
  filters?:        CategoryFilter[];
  pageSize?:       number;  // products per page (default 12, pass 0 to disable pagination)
}

// Optional per-slug overrides for the hero banner / copy / badge that your old
// Bags.tsx, Heels.tsx, etc. used to hardcode. Anything not listed here falls
// back to a generic banner + auto-generated copy, so a brand-new category
// created purely in the DB "just works" with zero frontend changes.
const CATEGORY_META: Record<string, { bannerUrl?: string; description?: string; badge?: string; badgeStyle?: BadgeStyle }> = {
  // ── Men's Footwear ──────────────────────────────────────────
  'men-sandals-slides': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789304424/sandals_av3aaw.jpg',
    description: 'Upgrade your warm weather footwear. Browse breathable sandals, easy pool slides, and supportive footbed designs made for effortless casual wear. Explore now.',
  },
  'men-sneakers': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789304787/Limited_Sneakers_uhx27z.jpg',
    description: 'Explore everyday sneakers, high-performance running shoes, and iconic court classics. Shop lightweight, durable kicks built for all-day comfort. Order today.',
  },
  'men-boots': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789304951/boots_i0aaep.jpg',
    description: 'Step out in premium leather and suede boots. From sleek Chelsea boots to heavy-duty outdoor and combat styles, discover durable footwear made to last. Shop now.',
  },
  'men-formal-shoes': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789305060/formal_ih2kyv.jpg',
    description: 'Elevate your wardrobe with handcrafted formal footwear. Browse classic leather Oxfords, brogues, and tailored dress loafers built for sharp, professional style.',
  },

  // ── Men's Clothing ────────────────────────────────────────────
  'men-tops': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789303696/menstop_vdgheb.jpg',
    description: 'Upgrade your daily rotation with tailored button-downs, casual tees, and versatile tops. Breathable fabrics made to layer or stand alone. Shop now.',
  },
  'men-bottoms': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789307802/jeans_eeyuc5.jpg',
    description: 'Discover the perfect fit. Explore durable denim, tailored trousers, casual chinos, and everyday shorts built for versatile wear and effortless style.',
  },
  'men-outwear': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789305465/outwearmen_gdaag8.jpg',
    description: 'Brave the elements in style. Shop functional trench coats, insulated parkas, and tailored overcoats crafted for dependable warmth and modern layering.',
  },
  'men-sets': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789305598/Mensets_skpbk5.jpg',
    description: 'Take the guesswork out of dressing with matching two-piece sets. Browse relaxed lounge duos, tailored co-ords, and effortless statement pairings today.',
  },
  'men-headgear': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789305720/mensheadwear_sqrtjk.jpg',
    description: 'Top off your fit with premium headwear. Shop structured baseball caps, warm knit beanies, and classic bucket hats designed for every season and style.',
  },
  'men-hoodies-jackets': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789305868/hoodiesmen_vecgqw.jpg',
    description: 'Layer up with fleece hoodies, casual zip-ups, and lightweight transitional jackets. Premium comfort and street-ready style built for everyday wear.',
  },
  'men-loungewear': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789305980/mensloungewear_j44c28.jpg',
    description: 'Unwind in luxury. Explore ultra-soft sweatpants, breathable modal lounge tees, and cozy matching sleepwear engineered for premium off-duty comfort.',
  },
  'men-socks': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789306080/menssocks_sho8gt.jpg',
    description: 'Step into all-day support with breathable cotton crew socks, invisible no-shows, and cushioned everyday pairs made to stay in place. Order now.',
  },
  'men-accessories': {
    bannerUrl: 'https://res.cloudinary.com/dfiy43f01/image/upload/v1789306195/mensaccessories_mzvmn9.jpg',
    description: 'Complete every look with essential accessories. Browse genuine leather belts, functional everyday bags, sunglasses, and wallets built to last.',
  },

  // ── Women's Footwear ────────────────────────────────────────
  'women-sneakers-athletic': {
    bannerUrl: '/women/womensneakers.jpg',
    description: 'Explore everyday sneakers, high-performance running shoes, and iconic court classics. Shop lightweight, durable kicks built for all-day comfort. Order today.',
  },
  'women-boots': {
    bannerUrl: '/women/bootswoman.jpg',
    description: 'Step out in premium leather and suede boots. From sleek Chelsea boots to heavy-duty outdoor and combat styles, discover durable footwear made to last. Shop now.',
  },
  'women-formal-dress': {
    bannerUrl: '/women/womenformal.jpg',
    description: 'Elevate your wardrobe with handcrafted formal footwear. Browse classic leather Oxfords, brogues, and tailored dress loafers built for sharp, professional style.',
  },
  'women-heels': {
    bannerUrl: '/women/heels.jpg',
    description: 'Find your perfect lift. Shop elegant pointed pumps, supportive block heels, and statement platforms designed for evening events and everyday sophistication.',
  },
  'women-sandals-slides': {
    bannerUrl: '/women/womensandals.jpg',
    description: 'Upgrade your warm-weather footwear. Browse breathable sandals, easy pool slides, and supportive footbed designs made for effortless casual wear. Explore now.',
  },
  'women-flats-casuals': {
    bannerUrl: '/women/womenflats.jpg',
    description: 'Discover effortless daily comfort with our collection of ballet flats, leather driving moccasins, and slip-on loafers. Stylish, versatile, and made to move.',
  },

  // ── Women's Clothing ──────────────────────────────────────────
  'women-tops': {
    bannerUrl: '/women/womentops.jpg',
    description: 'Upgrade your rotation with women\u2019s tops. Shop breezy linen blouses, soft knit tees, and elegant camis designed for effortless workday-to-weekend layering.',
  },
  'women-bottoms': {
    bannerUrl: '/women/womenbottoms.jpg',
    description: 'Find your perfect fit with women\u2019s bottoms. Browse flattering high-rise jeans, tailored wide-leg trousers, and versatile everyday skirts made for movement.',
  },
  'women-outwear': {
    bannerUrl: '/women/outwear.jpg',
    description: 'Stay chic in any forecast. Discover women\u2019s trench coats, warm wool overcoats, and tailored parkas crafted for effortless layering and cold-weather style.',
  },
  'women-sets': {
    bannerUrl: '/women/womensets.jpg',
    description: 'Look put-together instantly with women\u2019s matching sets. Explore chic knit duos, tailored two-piece blazers, and breezy linen co-ords for everyday elegance.',
  },
  'women-headgear': {
    bannerUrl: '/women/womenheadgear.jpg',
    description: 'Top off your look with women\u2019s headwear. Browse structured sun hats, ribbed knit beanies, and classic baseball caps designed for bad-hair-days and beyond.',
  },
  'women-hoodies-jackets': {
    bannerUrl: '/women/womenhoodiesandjackets.jpg',
    description: 'Layer up with cozy women\u2019s hoodies, cropped denim jackets, and lightweight zip layers. Effortless street-ready silhouettes built for all-day warmth.',
  },
  'women-loungewear': {
    bannerUrl: '/women/womenloungewear.jpg',
    description: 'Unwind in luxury with soft women\u2019s loungewear. Shop plush modal robes, relaxed joggers, and matching cozy sweat sets designed for stylish downtime at home.',
  },
  'women-socks': {
    bannerUrl: '/women/womensocks.jpg',
    description: 'Treat your feet with women\u2019s socks and hosiery. Explore ribbed crew socks, no-slip invisible liners, and breathable everyday cotton pairs that stay up.',
  },
  'women-accessories': {
    bannerUrl: '/women/womenaccessories.jpg',
    description: 'Add the finishing touch with chic women\u2019s accessories. Browse versatile leather crossbody bags, statement belts, jewelry, and UV sunglasses today.',
  },

  // ── Accessories subcategories ─────────────────────────────────
  'men-jewelry-watches': {
    // TODO: add bannerUrl
     bannerUrl: '/banner/menWatches.jpg',
    description: 'Finish your look with statement pieces. Shop sleek watches, chains, bracelets, and rings crafted to stand out and built for everyday wear. Order today.',
  },
  'men-leather-goods-bags': {
    // TODO: add bannerUrl
     bannerUrl: '/banner/menBags.jpg',
    description: 'Carry it in style. Browse genuine leather wallets, belts, backpacks, and messenger bags designed for daily essentials and a sharp finish. Shop now.',
  },
  'men-eyewear': {
    // TODO: add bannerUrl
     bannerUrl: '/banner/menEyes.jpg',
    description: 'See and be seen. Explore UV-protective sunglasses and sharp frames in classic and modern shapes made to complete any outfit. Shop now.',
  },
  'women-jewelry-watches': {
    // TODO: add bannerUrl
     bannerUrl: '/banner/womenWatches.jpg',
    description: 'Add some sparkle. Discover delicate necklaces, statement earrings, stacking rings, and elegant watches made for every occasion. Explore now.',
  },
  'women-handbags-belts': {
    // TODO: add bannerUrl
     bannerUrl: '/banner/womenBags.jpg',
    description: 'Find your carry-all. Shop structured totes, crossbody bags, clutches, and statement belts that pull every outfit together. Order today.',
  },
  'women-hair-accessories': {
    // TODO: add bannerUrl
     bannerUrl: '/banner/womenHair.jpg',
    description: 'Style your hair your way. Browse claw clips, satin scrunchies, headbands, and pins that add polish to every look. Shop now.',
  },
  'women-eyewear': {
    // TODO: add bannerUrl
     bannerUrl: '/banner/womenEyewear.jpg',
    description: 'Shade in style. Explore oversized, cat-eye, and classic sunglasses with UV protection to match every mood and outfit. Shop now.',
  },
  'women-neckwear': {
    // TODO: add bannerUrl
     bannerUrl: '/banner/womenNeck.jpg',
    description: 'Wrap it up beautifully. Shop silky scarves, light shawls, and neck ties in colors and prints that lift any outfit. Order today.',
  },
};

const DEFAULT_BANNER = '/banners/default.jpg';

const BADGE_CLASSES: Record<BadgeStyle, string> = {
  red:   'bg-[#e8443a] text-white',
  white: 'bg-white text-navy',
  black: 'bg-black text-white',
  gold:  'bg-gold text-navy',
};

export default function CategoryPage({
  categoryName: nameOverride,
  headline:     headlineOverride,
  description:  descOverride,
  bannerUrl:    bannerOverride,
  bannerVideoUrl,
  badge:        badgeOverride,
  badgeStyle:   badgeStyleOverride,
  apiEndpoint,
  filters,
  pageSize = 12,
}: CategoryPageOverrideProps = {}) {
  const navigate = useNavigate();
  const { gender, department, slug } = useParams<{ gender: Gender; department: Department; slug: string }>();

  const [user,       setUser]       = useState<User | null>(readUser);
  const [tree,       setTree]       = useState<CategoryTree | null>(null);
  const [products,   setProducts]   = useState<Product[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [sortBy,     setSortBy]     = useState('featured');
  const [cartIds,    setCartIds]    = useState<number[]>([]);
  const [cartCount,  setCartCount]  = useState(0);
  const [wishlist,   setWishlist]   = useState<number[]>([]);
  const [navSpacerHeight, setNavSpacerHeight] = useState(96);
  const [activeFilter, setActiveFilter] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  // ── Resolve display name from the same tree the navbar uses ─────
  useEffect(() => {
    axios.get('/api/categories/tree').then(r => setTree(r.data)).catch(() => {});
  }, []);

  const categoryNode = gender && department
    ? tree?.[gender]?.[department]?.find(c => c.slug === slug)
    : undefined;

  const fallbackName = (slug ?? '').replace(/-/g, ' ');
  const categoryName = nameOverride ?? categoryNode?.name ?? fallbackName;
  const meta          = CATEGORY_META[slug ?? ''] ?? {};
  const headline      = headlineOverride ?? categoryNode?.name ?? categoryName;
  const description   = descOverride ?? meta.description ?? `Shop our full ${categoryName.toLowerCase()} collection.`;
  const bannerUrl      = bannerOverride ?? meta.bannerUrl ?? DEFAULT_BANNER;
  const badge          = badgeOverride ?? meta.badge;
  const badgeStyle: BadgeStyle = badgeStyleOverride ?? meta.badgeStyle ?? 'gold';

  // ── Fetch products for this gender/department/slug ──────────────
  // Backend resolves `category` (the slug) to a category_id and filters by
  // gender + department too, so a stale/mismatched combination in the URL
  // just returns an empty set rather than someone else's products.
  // Filter tabs (e.g. Headgear: All / Men / Women). `filters` must be a stable
  // reference (define it at module level, not inline in JSX).
  useEffect(() => {
    if (!filters?.length) return undefined;
    const active = filters[Math.min(activeFilter, filters.length - 1)];
    let cancelled = false;
    setLoading(true);
    Promise.all(
      active.requests.map(r =>
        axios.get(r.url, { params: r.params })
          .then(res => (Array.isArray(res.data) ? (res.data as Product[]) : []))
          .catch(() => [] as Product[])
      )
    ).then(lists => {
      if (cancelled) return;
      const merged = new Map<number, Product>();
      lists.flat().forEach(p => merged.set(p.id, p));
      setProducts([...merged.values()]);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [filters, activeFilter]);

  useEffect(() => {
    if (filters?.length) return;
    if (apiEndpoint) {
      setLoading(true);
      axios.get(apiEndpoint)
        .then(res => {
          setProducts(Array.isArray(res.data) ? res.data : []);
          setLoading(false);
        })
        .catch(() => setLoading(false));
      return;
    }
    if (!gender || !department || !slug) return;
    setLoading(true);
    axios.get('/api/products', { params: { gender, department, category: slug } })
      .then(res => {
        setProducts(Array.isArray(res.data) ? res.data : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [gender, department, slug, apiEndpoint, filters]);

  // ── Fetch cart ────────────────────────────────────────────────
  const fetchCart = useCallback(() => {
    if (!user || user.role === 'admin') { setCartIds([]); setCartCount(0); return; }
    axios.get('/api/cart')
      .then(res => {
        setCartIds(res.data.map((i: any) => i.product_id));
        setCartCount(res.data.reduce((s: number, i: any) => s + i.quantity, 0));
      })
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => { fetchCart(); }, [fetchCart]);

  // ── Fetch wishlist ───────────────────────────────────────────────
  const fetchWishlist = useCallback(() => {
    if (!user || user.role === 'admin') { setWishlist([]); return; }
    axios.get('/api/wishlist')
      .then(res => setWishlist(res.data.map((i: any) => i.product_id)))
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => { fetchWishlist(); }, [fetchWishlist]);

  // ── Cart toggle ───────────────────────────────────────────────
  const toggleCart = async (productId: number) => {
    if (!user) { navigate('/login'); return; }
    if (cartIds.includes(productId)) {
      try {
        await axios.delete(`/api/cart/${productId}`);
        setCartIds(p => p.filter(id => id !== productId));
        setCartCount(p => Math.max(0, p - 1));
      } catch (e: any) { if (e.response?.status === 401) navigate('/login'); }
    } else {
      try {
        await axios.post('/api/cart', { product_id: productId, quantity: 1 });
        setCartIds(p => [...p, productId]);
        setCartCount(p => p + 1);
      } catch (e: any) { if (e.response?.status === 401) navigate('/login'); }
    }
  };

  // ── Wishlist toggle ──────────────────────────────────────────
  const toggleWishlist = async (productId: number) => {
    if (!user) { navigate('/login'); return; }
    if (wishlist.includes(productId)) {
      setWishlist(p => p.filter(id => id !== productId));
      try { await axios.delete(`/api/wishlist/${productId}`); }
      catch { fetchWishlist(); }
    } else {
      setWishlist(p => [...p, productId]);
      try { await axios.post('/api/wishlist', { product_id: productId }); }
      catch { fetchWishlist(); }
    }
  };

  const handleLogout = () => {
    setUser(null); setCartIds([]); setCartCount(0); setWishlist([]);
  };

  // ── Measure navbar so the spacer matches its height ──────────
  useEffect(() => {
    const measure = () => {
      const navEl = document.querySelector('nav');
      if (navEl) setNavSpacerHeight(navEl.getBoundingClientRect().bottom);
    };
    measure();
    const t = setTimeout(measure, 400);
    window.addEventListener('resize', measure);
    return () => { clearTimeout(t); window.removeEventListener('resize', measure); };
  }, []);

  // ── Sort ─────────────────────────────────────────────────────
  const matches = products.filter(p => p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const sorted = matches.sort((a, b) => {
    if (sortBy === 'price-asc')  return Number(a.price) - Number(b.price);
    if (sortBy === 'price-desc') return Number(b.price) - Number(a.price);
    if (sortBy === 'newest')     return b.id - a.id;
    return 0;
  });

  // ── Pagination (only active when the pageSize prop is set) ──────
  const totalPages  = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const currentPage = Math.min(page, totalPages);
  const visible     = pageSize
    ? sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : sorted;
  const pageNumbers: (number | '...')[] = (() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const out: (number | '...')[] = [1];
    if (currentPage > 3) out.push('...');
    for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) out.push(i);
    if (currentPage < totalPages - 2) out.push('...');
    out.push(totalPages);
    return out;
  })();
  useEffect(() => { setPage(1); }, [search, sortBy, activeFilter, slug, gender, department, apiEndpoint]);
  useEffect(() => { setSearch(''); }, [slug, gender, department, apiEndpoint]);
  const goToPage = (n: number) => {
    setPage(n);
    document.getElementById('cat-products-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (!apiEndpoint && !filters?.length && (!gender || !department || !slug)) return null;

  return (
    <div className="font-serif bg-cream min-h-screen text-navy overflow-x-hidden">
      <Navbar
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        onLogout={handleLogout}
        transparentOnTop={false}
      />

      <div style={{ height: navSpacerHeight }} />

      {/* ── Hero Banner ──
          With a video, it is fitted (uncropped) inside a fixed-height frame.
          Without one, it keeps the fixed-height image banner. */}
      <div
        className={`relative w-full overflow-hidden bg-black ${
          bannerVideoUrl ? 'h-[45vh] min-h-[260px] max-h-[420px]' : 'h-[38vw] min-h-[200px] max-h-[420px]'
        }`}
      >
        {bannerVideoUrl ? (
          <video
            src={bannerVideoUrl}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            className="absolute inset-0 w-full h-full object-contain"
          />
        ) : (
          <img src={bannerUrl} alt={categoryName} className="absolute inset-0 w-full h-full object-cover" />
        )}

        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(to top, rgba(8,5,3,0.75) 0%, rgba(8,5,3,0.1) 60%)' }}
        />

        {badge && (
          <span
            className={`absolute top-4 right-4 z-10 font-sans text-[11px] font-bold px-3 py-1.5 rounded-full tracking-[0.5px] ${BADGE_CLASSES[badgeStyle]}`}
          >
            {badge}
          </span>
        )}

        <button
          onClick={() => navigate(-1)}
          className="absolute top-4 left-4 z-10 font-sans text-[12px] font-semibold text-white bg-black/30 hover:bg-black/50 transition-colors px-3 py-1.5 rounded-full backdrop-blur-sm"
        >
          ← Back
        </button>

        <div className="absolute bottom-0 left-0 p-6 md:p-10 z-10">
          <Ornament label={categoryName} />
          <h1
            className="font-serif font-bold text-white mt-1"
            style={{ fontSize: 'clamp(24px, 5vw, 48px)', textShadow: '0 2px 16px rgba(0,0,0,0.5)' }}
          >
            {headline}
          </h1>
          <p className="font-sans text-white/70 text-[13px] mt-1 max-w-md">{description}</p>
        </div>
      </div>

      {/* ── Filter tabs ── */}
      {filters && filters.length > 1 && (
        <div className="px-[5%] pt-5 flex gap-2 overflow-x-auto">
          {filters.map((f, i) => (
            <button
              key={f.label}
              onClick={() => setActiveFilter(i)}
              className={`font-sans text-[11px] font-semibold tracking-[2px] uppercase px-5 py-2 rounded-full border transition-colors whitespace-nowrap ${
                i === activeFilter
                  ? 'bg-black text-white border-black'
                  : 'bg-white text-navy border-cream-deep hover:border-black'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* ── Toolbar ── */}
      <div id="cat-products-top" className="px-[5%] py-4 flex justify-between items-center border-b border-cream-deep scroll-mt-24">
        <span className="font-sans text-[12px] text-muted">
          {loading ? 'Loading...' : `${sorted.length} product${sorted.length !== 1 ? 's' : ''}`}
        </span>
        <select
          value={sortBy}
          onChange={e => setSortBy(e.target.value)}
          className="font-sans border border-cream-deep rounded-md px-3 py-1.5 text-[11px] text-navy bg-white cursor-pointer outline-none"
        >
          <option value="featured">Featured</option>
          <option value="price-asc">Price: Low → High</option>
          <option value="price-desc">Price: High → Low</option>
          <option value="newest">Newest First</option>
        </select>
      </div>

      {/* ── Products ── */}
      <div className="px-[5%] pt-4 flex items-center gap-3">
        <span className="text-[15px] text-[#888] shrink-0">&#8981;</span>
        <input
          className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13px] font-light text-[#0A0A0A] placeholder:text-[#888]"
          style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}
          placeholder="Search products..."
          aria-label="Search products"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        {search && (
          <button type="button" className="font-sans text-[11px] text-[#888] whitespace-nowrap" onClick={() => setSearch('')}>
            {sorted.length} result{sorted.length !== 1 ? 's' : ''} &middot; clear &times;
          </button>
        )}
      </div>
      <div className="px-[5%] py-8">
        {loading && (
          <div className="grid grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="rounded-card overflow-hidden border border-cream-deep">
                <div className="skel h-60" />
                <div className="p-3.5 bg-white">
                  <div className="skel h-3 w-[70%] mb-2" />
                  <div className="skel h-2.5 w-[40%] mb-3" />
                  <div className="skel h-9" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && sorted.length === 0 && search && (
          <p className="font-sans text-[13px] text-muted text-center py-20">No results for "{search}"</p>
        )}
        {!loading && sorted.length === 0 && !search && (
          <div className="text-center py-20">
            <img src={emptyIcon} alt="No products available" className="w-20 h-20 mx-auto mb-4 opacity-70 object-contain" />
            <p className="font-sans font-bold text-[16px] text-navy mb-2">No products here yet</p>
            <p className="font-sans text-[13px] text-muted mb-6">
              We're stocking up {categoryName} — check back soon!
            </p>
            <button
              onClick={() => navigate('/')}
              className="font-sans text-[11px] font-semibold tracking-[2px] uppercase bg-black text-white px-8 py-3.5 hover:bg-[#222] transition-colors"
            >
              Back to Home →
            </button>
          </div>
        )}

        {!loading && sorted.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
            {visible.map(product => (
              <ProductCard
                key={product.id}
                product={product}
                inCart={cartIds.includes(product.id)}
                inWishlist={wishlist.includes(product.id)}
                isAdmin={user?.role === 'admin'}
                onCartToggle={toggleCart}
                onWishlistToggle={toggleWishlist}
              />
            ))}
          </div>
        )}
      </div>

      {!!pageSize && !loading && totalPages > 1 && (
        <div className="px-[5%] pb-14 flex flex-col items-center gap-3">
          <div className="flex items-center justify-center gap-1 flex-wrap">
            <button
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage === 1}
              className="font-sans text-[11px] font-semibold tracking-[1.5px] uppercase px-4 h-10 border border-cream-deep bg-white text-navy hover:border-black transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              ← Prev
            </button>
            {pageNumbers.map((n, i) =>
              n === '...' ? (
                <span key={`gap${i}`} className="px-2 font-sans text-[12px] text-muted">…</span>
              ) : (
                <button
                  key={n}
                  onClick={() => goToPage(n)}
                  className={`font-sans text-[12px] font-semibold w-10 h-10 border transition-colors ${
                    n === currentPage
                      ? 'bg-black text-white border-black'
                      : 'bg-white text-navy border-cream-deep hover:border-black'
                  }`}
                >
                  {n}
                </button>
              )
            )}
            <button
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="font-sans text-[11px] font-semibold tracking-[1.5px] uppercase px-4 h-10 border border-cream-deep bg-white text-navy hover:border-black transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Next →
            </button>
          </div>
          <p className="font-sans text-[11px] text-muted">Page {currentPage} of {totalPages}</p>
        </div>
      )}

      <HomeReviews isAdmin={user?.role === 'admin'} />
      <InstagramStrip handle="@plugwalkstudio" profileUrl="https://www.instagram.com/plugwalk.studio?stkn=MXE5bHNucTNraHY0OA==" limit={12} />
      <Footer />
    </div>
  );
}