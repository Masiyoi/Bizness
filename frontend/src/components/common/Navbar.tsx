// src/components/common/Navbar.tsx
import { useRef, useState, useCallback, useEffect } from 'react';
import { useNavigate, useLocation }  from 'react-router-dom';
import axios            from 'axios';
import { getInitials, readUser } from '../../constants/theme';
import type { User } from '../../constants/theme';
import { performLogout } from '../../pages/profile/ProfileLayout';
import Gallery from './Gallery';
import { enablePushNotifications, disablePushNotifications, isPushEnabled, autoEnablePush } from '../../utils/push';
interface CategoryNode { id: string; name: string; slug: string; sort_order?: number; }
interface CategoryTree {
  men:   { footwear: CategoryNode[]; clothing: CategoryNode[]; accessories: CategoryNode[] };
  women: { footwear: CategoryNode[]; clothing: CategoryNode[]; accessories: CategoryNode[] };
  essentials: CategoryNode[];
}

interface NavbarProps {
  cartCount?: number;
  wishlistCount?: number;
  onLogout?: () => void;
  categories?: string[];
  activeCategory?: string;
  onCategorySelect?: (cat: string) => void;
  transparentOnTop?: boolean;
}

export default function Navbar({
  cartCount: cartCountProp,
  wishlistCount: wishlistCountProp,
  onLogout,
  categories = [],
  activeCategory = 'All',
  onCategorySelect,
  transparentOnTop = true,
}: NavbarProps) {
  const navigate    = useNavigate();
  const location    = useLocation();
  const menuRef     = useRef<HTMLDivElement>(null);
  const shopMenuRef = useRef<HTMLDivElement>(null);
  const saleMenuRef  = useRef<HTMLDivElement>(null);

  const [user,           setUser]           = useState<User | null>(readUser);
  const [showMenu,       setShowMenu]       = useState(false);
  const [showShopMenu,   setShowShopMenu]   = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cartCount,      setCartCount]      = useState(cartCountProp ?? 0);
  const [wishlistCount,  setWishlistCount]  = useState(wishlistCountProp ?? 0);
  const [showSaleMenu,   setShowSaleMenu]   = useState(false);
  const [flashProducts,  setFlashProducts]  = useState<any[]>([]);  const [categoryTree,   setCategoryTree]   = useState<CategoryTree | null>(null);
  const [shopGenderTab,  setShopGenderTab]  = useState<'men' | 'women'>(() => {
    const saved = localStorage.getItem('shopGenderTab');
    return saved === 'women' ? 'women' : 'men';
  });
  const [showFootwearList, setShowFootwearList] = useState(false);
  const [showClothingList, setShowClothingList] = useState(false);
  const [showAccessoriesList, setShowAccessoriesList] = useState(false);
  const [genderFootwearPreview, setGenderFootwearPreview] = useState<any[]>([]);

  const [lang, setLang] = useState(() => {
    const match = document.cookie.match(/googtrans=\/en\/([^;]+)/);
    if (!match) return 'EN';
    const LANGS_MAP: Record<string,string> = { sw:'SW', fr:'FR', ar:'AR', 'zh-CN':'ZH', es:'ES', de:'DE', pt:'PT', hi:'HI' };
    return LANGS_MAP[match[1]] || 'EN';
  });
  const [showLang,       setShowLang]       = useState(false);
  const [scrolled,       setScrolled]       = useState(false);
  // Defaults true (guests are always potential first-time buyers) — flips to
  // false only once we confirm a logged-in user has already used the discount.
  const [firstOrderEligible, setFirstOrderEligible] = useState(true);
  const [loyaltyEligible, setLoyaltyEligible] = useState(false);
  const [loyaltyOrdersUntilNext, setLoyaltyOrdersUntilNext] = useState<number | null>(null);
  const [regularBannerIndex, setRegularBannerIndex] = useState(0);
  const [pushOn,   setPushOn]   = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  useEffect(() => {
    if (!user) return;
    isPushEnabled().then(setPushOn).catch(() => {});
  }, [user?.id, showMenu]);
  useEffect(() => {
    if (!user || user.role === 'admin') return;
    return autoEnablePush();
  }, [user?.id]);
  const togglePush = async () => {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (pushOn) {
        await disablePushNotifications();
        setPushOn(false);
      } else {
        const ok = await enablePushNotifications();
        setPushOn(ok);
        if (!ok) alert('Could not enable notifications. Make sure notifications are allowed for this site in your browser settings.');
      }
    } finally {
      setPushBusy(false);
    }
  };
  const langRef          = useRef<HTMLDivElement>(null);

  // ── Scroll detection ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!transparentOnTop) return;
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [transparentOnTop]);

  // Transparent-at-top routes: homepage + category listing pages (/shop/:gender/:department/:slug)
  const isOnHomepage       = location.pathname === '/';
  const isCategoryPage     = /^\/shop\/[^/]+\/[^/]+\/[^/]+\/?$/.test(location.pathname);
  const isTransparentRoute = isOnHomepage || isCategoryPage;
  const isTransparent = transparentOnTop && isOnHomepage && !scrolled && !mobileMenuOpen && !showMenu;

  // ── Outside-click closers ─────────────────────────────────────────────────
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (shopMenuRef.current && !shopMenuRef.current.contains(e.target as Node)) setShowShopMenu(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (saleMenuRef.current && !saleMenuRef.current.contains(e.target as Node)) setShowSaleMenu(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) setShowLang(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // Re-read user from localStorage when AuthPopup (or any tab) updates it
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'user') setUser(e.newValue ? JSON.parse(e.newValue) : null);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Also poll on window focus (same-tab logins don't fire storage events)
  useEffect(() => {
    const onFocus = () => setUser(readUser());
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // Same-tab avatar updates (from AvatarPicker) — 'storage' only fires cross-tab
  useEffect(() => {
    const onUserUpdated = () => setUser(readUser());
    window.addEventListener('user-updated', onUserUpdated);
    return () => window.removeEventListener('user-updated', onUserUpdated);
  }, []);

  // Same-tab avatar updates (from AvatarPicker) — 'storage' only fires cross-tab
  useEffect(() => {
    const onUserUpdated = () => setUser(readUser());
    window.addEventListener('user-updated', onUserUpdated);
    return () => window.removeEventListener('user-updated', onUserUpdated);
  }, []);

  useEffect(() => { if (cartCountProp     !== undefined) setCartCount(cartCountProp);         }, [cartCountProp]);
  useEffect(() => { if (wishlistCountProp !== undefined) setWishlistCount(wishlistCountProp); }, [wishlistCountProp]);

  // Freeze background scroll while the mobile menu is open — otherwise
  // scrolling past the end of the dropdown chains into the page behind it.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, [mobileMenuOpen]);

  // First-order discount banner — only checkable once a user is logged in;
  // guests keep seeing the banner as an incentive to sign up and order.
  useEffect(() => {
    if (!user || user.role === 'admin') { setFirstOrderEligible(!!user ? false : true); return; }
    axios.get('/api/discount/preview')
      .then(r => {
        setFirstOrderEligible(r.data.discountType === 'first_order');
        setLoyaltyEligible(!!r.data.loyalty?.eligible);
        setLoyaltyOrdersUntilNext(r.data.loyalty?.ordersUntilNext ?? null);
      })
      .catch(() => {}); // fine to fail silently — banner just stays as-is
  }, [user?.id]);

  // Rotating marketing banner shown to customers who no longer see the
  // first-order offer (already redeemed it, or are an already-converted user).
  const REGULAR_BANNERS = [
    'Free shipping on orders above KSh 5,000',
    loyaltyOrdersUntilNext != null
      ? `Complete ${loyaltyOrdersUntilNext} more order${loyaltyOrdersUntilNext === 1 ? '' : 's'} to get 10% off your next`
      : 'Complete 3 orders to get 10% off your 4th',
    'Earn points by referring friends',
  ];

  useEffect(() => {
    if (firstOrderEligible) return;
    const id = setInterval(() => {
      setRegularBannerIndex(i => (i + 1) % REGULAR_BANNERS.length);
    }, 4000);
    return () => clearInterval(id);
  }, [firstOrderEligible]);

  useEffect(() => {
    axios.get('/api/products/flash-sales?limit=20')
      .then(r => {
        const all = Array.isArray(r.data) ? r.data : [];
        const shuffled = [...all].sort(() => Math.random() - 0.5);
        setFlashProducts(shuffled.slice(0, 4));
      })
      .catch(() => {});
  }, []);  useEffect(() => {
    axios.get('/api/categories/tree').then(r => setCategoryTree(r.data)).catch(() => {});
  }, []);
  // Remember the gender tab across visits — sticks until the user changes it
  useEffect(() => {
    localStorage.setItem('shopGenderTab', shopGenderTab);
  }, [shopGenderTab]);
  // 3 random footwear items for the currently selected gender, shown in the
  // mobile hamburger menu below the category dropdowns
  useEffect(() => {
    axios.get('/api/products', { params: { gender: shopGenderTab, department: 'footwear' } })
      .then(r => {
        const all = Array.isArray(r.data) ? r.data : [];
        const shuffled = [...all].sort(() => Math.random() - 0.5);
        setGenderFootwearPreview(shuffled.slice(0, 3));
      })
      .catch(() => {});
  }, [shopGenderTab]);

  // Cookie-based (axios.defaults.withCredentials is set globally in App.tsx) —
  // no manual Authorization header. A leftover localStorage 'token' read here
  // would always be null post-cookie-migration, so this used to no-op silently.
  const fetchCounts = useCallback(() => {
    if (!user || user.role === 'admin') return;
    axios.get('/api/cart').then(r => setCartCount(r.data.reduce((s: number, i: any) => s + i.quantity, 0))).catch(() => {});
    axios.get('/api/wishlist').then(r => setWishlistCount(r.data.length)).catch(() => {});
  }, [user?.id]);

  useEffect(() => { if (cartCountProp === undefined) fetchCounts(); }, [fetchCounts, cartCountProp]);
  useEffect(() => {
    window.addEventListener('focus', fetchCounts);
    return () => window.removeEventListener('focus', fetchCounts);
  }, [fetchCounts]);

  // Load Google Translate once
  useEffect(() => {
    if (document.querySelector('script[data-gt]')) return;
    (window as any).googleTranslateElementInit = () => {
      new (window as any).google.translate.TranslateElement(
        { pageLanguage: 'en', layout: (window as any).google.translate.TranslateElement.InlineLayout.SIMPLE },
        'google_translate_element'
      );
    };
    const s = document.createElement('script');
    s.src = '//translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    s.async = true;
    s.setAttribute('data-gt', 'true');
    document.body.appendChild(s);
  }, []);

  const LANGS = [
    { code: 'EN', label: 'English',   gtCode: '',      flag: '🇬🇧' },
    { code: 'SW', label: 'Kiswahili', gtCode: 'sw',    flag: '🇰🇪' },
    { code: 'FR', label: 'Français',  gtCode: 'fr',    flag: '🇫🇷' },
    { code: 'AR', label: 'العربية',   gtCode: 'ar',    flag: '🇸🇦' },
    { code: 'ZH', label: '中文',       gtCode: 'zh-CN', flag: '🇨🇳' },
    { code: 'ES', label: 'Español',   gtCode: 'es',    flag: '🇪🇸' },
    { code: 'DE', label: 'Deutsch',   gtCode: 'de',    flag: '🇩🇪' },
    { code: 'PT', label: 'Português', gtCode: 'pt',    flag: '🇵🇹' },
    { code: 'HI', label: 'हिन्दी',      gtCode: 'hi',    flag: '🇮🇳' },
  ];

  const applyLang = (gtCode: string, code: string) => {
    setLang(code); setShowLang(false);
    if (!gtCode) {
      // Reset to English — remove the GT cookie and reload
      document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=' + window.location.hostname;
      window.location.reload();
      return;
    }
    const val = '/en/' + gtCode;
    document.cookie = 'googtrans=' + val + '; path=/';
    document.cookie = 'googtrans=' + val + '; path=/; domain=' + window.location.hostname;
    window.location.reload();
  };

  // Cookie-based logout — clears the httpOnly cookie server-side via
  // performLogout() (POST /api/auth/logout) instead of just clearing
  // localStorage, which used to leave the user authenticated server-side.
  const handleLogout = async () => {
    await performLogout();
    setUser(null); setCartCount(0); setWishlistCount(0);
    setShowMenu(false); setMobileMenuOpen(false);
    onLogout?.();
    navigate('/');
  };

  const go = (path: string) => { navigate(path); setShowMenu(false); setMobileMenuOpen(false); };  const goCategory = (gender: 'men' | 'women', department: 'footwear' | 'clothing' | 'accessories', slug: string) => {
    onCategorySelect?.(slug);
    navigate(`/shop/${gender}/${department}/${slug}`);
    setShowShopMenu(false);
    setMobileMenuOpen(false);
  };

  // ── Colour tokens ─────────────────────────────────────────────────────────
  const ink       = isTransparent ? '#fff'                  : '#111';
  const badgeBg   = isTransparent ? 'rgba(255,255,255,0.9)' : '#111';
  const badgeFg   = isTransparent ? '#111'                  : '#fff';

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,300;1,400&family=Great+Vibes&family=Jost:wght@300;400;500&display=swap');

        .nav-link {
          font-family: 'Jost', sans-serif; font-size: 11px; font-weight: 400;
          letter-spacing: 2px; text-transform: uppercase;
          cursor: pointer; text-decoration: none; position: relative;
          transition: opacity 0.2s, color 0.3s;
        }
        .nav-link::after {
          content: ''; position: absolute; bottom: -2px; left: 0;
          width: 0; height: 1px; transition: width 0.25s ease;
        }
        .nav-link:hover::after { width: 100%; }
        .nav-link:hover { opacity: 0.6; }

        .nav-icon-btn {
          background: none; border: none; cursor: pointer; padding: 4px;
          display: flex; align-items: center; justify-content: center;
          transition: opacity 0.2s;
        }
        .nav-icon-btn:hover { opacity: 0.5; }

        .brand-logo {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          text-transform: none;
          line-height: 1;
          white-space: nowrap;
          transition: color 0.4s ease;
          font-size: 18px;
          font-weight: 400;
          letter-spacing: 0.5px;
        }
        @media (min-width: 768px) {
          .brand-logo {
            font-size: 28px;
            font-weight: 400;
            letter-spacing: 1px;
          }
        }

        .mitem {
          display: flex; align-items: center; gap: 8px; padding: 9px 14px;
          font-family: 'Jost', sans-serif; font-size: 12px; letter-spacing: 1px;
          color: #333; cursor: pointer; border-radius: 8px; transition: background 0.15s;
          width: 100%; background: none; border: none; text-align: left;
        }
        .mitem:hover { background: rgba(0,0,0,0.04); }
        .mitem-danger { color: #dc2626; }
        .mitem-danger:hover { background: rgba(220,38,38,0.06); }

        @keyframes fadeInDown {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }

        @media (max-width: 767px) {
          .nav-announce { padding: 0 12px !important; }
          .nav-announce-text { font-size: 9px !important; letter-spacing: 1px !important; line-height: 1.25 !important; text-align: center !important; white-space: normal !important; }
          .nav-right { gap: 8px !important; }
          .nav-join-btn { padding: 7px 12px !important; letter-spacing: 1.5px !important; }
          .navbar-brand-mobile { display: none !important; }
          .navbar-brand-center { gap: 6px !important; justify-self: center !important; min-width: 0 !important; }
          .navbar-brand-center img { width: 32px !important; height: 32px !important; flex-shrink: 0 !important; }
          .navbar-brand-center .brand-logo { font-size: 16px !important; letter-spacing: 0.5px !important; }
          .navbar-brand-mobile img { width: 30px !important; height: 30px !important; }
          .navbar-brand-mobile .brand-logo { font-size: 15px !important; overflow: visible !important; text-overflow: clip !important; }
          .navbar-brand-center {
            display: flex !important;
          }
          .nav-grid {
            grid-template-columns: auto minmax(0, 1fr) auto !important;
            padding: 0 4% !important;
          }
        }
      `}</style>

      {/* ── Announcement marquee — first-order offer for new/guest visitors, rotating perks for returning customers ── */}
      <div className="nav-announce" style={{ background: '#000', height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', position: 'fixed', top: 0, left: 0, right: 0, zIndex: 101 }}>
        <span
          key={firstOrderEligible ? 'first-order' : loyaltyEligible ? 'loyalty' : regularBannerIndex}
          className="nav-announce-text" style={{ fontFamily: "'Jost', sans-serif", fontSize: 11, fontWeight: 500, letterSpacing: '3px', color: 'rgba(255,255,255,0.85)', textTransform: 'uppercase', animation: 'fadeInDown 0.4s ease' }}
        >
          {firstOrderEligible
            ? 'Get 10% off on your first order'
            : loyaltyEligible
              ? 'Your next order gets 10% off — loyalty reward unlocked'
              : REGULAR_BANNERS[regularBannerIndex]}
        </span>
      </div>

      {/* ── Main navbar ── */}
      <nav style={{
        position: 'fixed', top: 32, left: 0, right: 0, zIndex: 100,
        background: isTransparent ? 'transparent' : (mobileMenuOpen ? 'rgba(255,255,255,0.28)' : '#fff'),
        borderBottom: isTransparent ? 'none' : (mobileMenuOpen ? '1px solid rgba(255,255,255,0.25)' : '1px solid rgba(0,0,0,0.09)'),
        transition: 'top 0.3s ease, background 0.4s ease, border-color 0.4s ease',
        backdropFilter: isTransparent ? 'none' : (mobileMenuOpen ? 'blur(20px) saturate(180%)' : 'blur(12px)'),
        WebkitBackdropFilter: isTransparent ? 'none' : (mobileMenuOpen ? 'blur(20px) saturate(180%)' : 'blur(12px)') as any,
      }}>

        <div className="nav-grid" style={{ padding: '0 5%', height: 64, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'center', position: 'relative' }}>

          {/* ── LEFT ── */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>

            {/* Desktop: Shop dropdown + nav links */}
            <div className="hidden md:flex items-center gap-8">
              {/* ── Sale — first, red, dropdown previews 3 random flash-sale items ── */}
              <div ref={saleMenuRef} style={{ position: 'relative' }}>
                <span className="nav-link flex items-center gap-1" style={{ color: '#EF4444', fontWeight: 700 }}
                  onClick={() => setShowSaleMenu(s => !s)}>
                  Sale
                  <svg width="7" height="4" viewBox="0 0 7 4" fill="none"
                    style={{ transition: 'transform 0.2s', transform: showSaleMenu ? 'rotate(180deg)' : 'none' }}>
                    <path d="M1 1l2.5 2L6 1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
                {showSaleMenu && (
                  <div style={{ position: 'absolute', top: 'calc(100% + 16px)', left: '50%', transform: 'translateX(-50%)', background: '#fff', border: '1px solid rgba(0,0,0,0.08)', borderRadius: 12, padding: 14, minWidth: 260, boxShadow: '0 8px 32px rgba(0,0,0,0.12)', zIndex: 200, animation: 'fadeInDown 0.15s ease' }}>
                    <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 700, letterSpacing: '2px', textTransform: 'uppercase', color: '#EF4444', marginBottom: 10 }}><img src="/sale.png" alt="Sale" style={{ width: 20, height: 20, objectFit: 'contain', verticalAlign: 'middle', marginRight: 6 }} />Flash Sale</div>
                    {flashProducts.length === 0 ? (
                      <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 11, color: '#999', padding: '4px 2px 8px' }}>No active sales right now</div>
                    ) : (
                      <div style={{ display: 'flex', gap: 8 }}>
                        {flashProducts.map((p: any) => (
                          <div key={p.id} onClick={() => { navigate(`/product/${p.id}`); setShowSaleMenu(false); }} style={{ width: 76, cursor: 'pointer' }}>
                            <div style={{ width: 76, height: 76, borderRadius: 8, overflow: 'hidden', background: '#f0f0f0', marginBottom: 5 }}>
                              <img src={(p.images && p.images[0]) || p.image_url} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                            </div>
                            <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 600, color: '#111', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                            <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 700, color: '#EF4444' }}>KSh {Number(p.sale_price).toLocaleString()}</div>
                          </div>
                        ))}
                      </div>
                    )}
                    <button className="mitem" style={{ marginTop: 10, justifyContent: 'center', color: '#EF4444', fontWeight: 700 }} onClick={() => { navigate('/sale'); setShowSaleMenu(false); }}>
                      Shop All Sale →
                    </button>
                  </div>
                )}
              </div>

              {/* Shop All: full catalogue */}
              <span className="nav-link" style={{ color: ink }} onClick={() => navigate('/shop-all')}>Shop All</span>

              {/* ── Shop — Men/Women mega-menu with Footwear/Clothing columns ── */}
              <div ref={shopMenuRef} style={{ position: 'relative' }}>
                <span className="nav-link flex items-center gap-1" style={{ color: ink }}
                  onClick={() => setShowShopMenu(s => !s)}>
                  Shop
                  <svg width="7" height="4" viewBox="0 0 7 4" fill="none"
                    style={{ transition: 'transform 0.2s', transform: showShopMenu ? 'rotate(180deg)' : 'none' }}>
                    <path d="M1 1l2.5 2L6 1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
                {showShopMenu && (
                  <div style={{ position: 'absolute', top: 'calc(100% + 16px)', left: '50%', transform: 'translateX(-50%)', background: '#fff', border: '1px solid rgba(0,0,0,0.08)', borderRadius: 12, padding: 16, minWidth: 620, boxShadow: '0 8px 32px rgba(0,0,0,0.12)', zIndex: 200, animation: 'fadeInDown 0.15s ease' }}>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
                      {(['men', 'women'] as const).map(g => (
                        <button key={g} onClick={() => setShopGenderTab(g)} style={{ flex: 1, fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', padding: '8px 0', border: 'none', borderRadius: 8, cursor: 'pointer', background: shopGenderTab === g ? '#111' : '#f5f5f5', color: shopGenderTab === g ? '#fff' : '#666' }}>
                          {g === 'men' ? 'Men' : 'Women'}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 20 }}>
                      <div>
                        <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'rgba(0,0,0,0.35)', marginBottom: 6, padding: '0 14px' }}>Footwear</div>
                        {(categoryTree?.[shopGenderTab]?.footwear ?? []).map(c => (
                          <button key={c.id} className="mitem" onClick={() => goCategory(shopGenderTab, 'footwear', c.slug)}>{c.name}</button>
                        ))}
                      </div>
                      <div>
                        <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'rgba(0,0,0,0.35)', marginBottom: 6, padding: '0 14px' }}>Clothing</div>
                        {(categoryTree?.[shopGenderTab]?.clothing ?? []).map(c => (
                          <button key={c.id} className="mitem" onClick={() => goCategory(shopGenderTab, 'clothing', c.slug)}>{c.name}</button>
                        ))}
                      </div>
                      <div>
                        <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'rgba(0,0,0,0.35)', marginBottom: 6, padding: '0 14px' }}>Accessories</div>
                        {(categoryTree?.[shopGenderTab]?.accessories ?? []).map(c => (
                          <button key={c.id} className="mitem" onClick={() => goCategory(shopGenderTab, 'accessories', c.slug)}>{c.name}</button>
                        ))}
                      </div>
                    </div>
                    <div style={{ margin: '10px 0', borderTop: '1px solid rgba(0,0,0,0.06)' }} />
                    <button className="mitem" style={{ justifyContent: 'center', fontWeight: 700 }} onClick={() => { navigate(`/shop/${shopGenderTab}`); setShowShopMenu(false); }}>
                      Shop All {shopGenderTab === 'men' ? 'Men' : 'Women'} →
                    </button>
                  </div>
                )}
              </div>

              <span className="nav-link" style={{ color: ink }} onClick={() => navigate('/pw-essentials')}>PW Essentials</span>
              {/* ── Members Club — last ── */}
              <span className="nav-link" style={{ color: ink }} onClick={() => navigate('/members-club')}>Members Club</span>
            </div>

            {/* Mobile: hamburger THEN lang */}
            <div className="flex md:hidden" style={{ alignItems: 'center', gap: 6 }}>
            <div>
              <button className="nav-icon-btn" style={{ color: ink }} onClick={() => setMobileMenuOpen(x => !x)}>
                {mobileMenuOpen
                  ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
                }
              </button>
            </div>

              
            </div>
          </div>

          {/* ── CENTER: Brand — desktop only, hidden on mobile via CSS ── */}
          <div className="navbar-brand-center" style={{ justifySelf: 'center', cursor: 'pointer', userSelect: 'none', display: 'flex', alignItems: 'center', gap: 8 }}
            onClick={() => navigate('/')}>
            <img src="/plugwalk.jpg" alt="Plug Walk" style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: '50%', display: 'block', mixBlendMode: 'multiply' }} />
            <span className="brand-logo" style={{ color: ink }}>
              𝓟𝓵𝓾𝓰 𝓦𝓪𝓵𝓴
            </span>
          </div>

          {/* ── RIGHT ── */}
          <div className="nav-right" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12 }}>

            {/* ── Language picker ── */}
            <div ref={langRef} className="hidden md:block" style={{ position: 'relative' }}>
              <button
                className="nav-icon-btn"
                style={{ color: ink, fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 500, letterSpacing: '2px', display: 'flex', alignItems: 'center', gap: 4, padding: '4px 6px' }}
                onClick={() => setShowLang(x => !x)}
              >
                <span style={{ fontSize: 16, lineHeight: 1 }}>{LANGS.find(l => l.code === lang)?.flag ?? '🌐'}</span>
                <svg width="6" height="4" viewBox="0 0 6 4" fill="none" style={{ transition: 'transform 0.2s', transform: showLang ? 'rotate(180deg)' : 'none' }}>
                  <path d="M1 1l2 2 2-2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
              {showLang && (
                <div style={{ position: 'absolute', top: 'calc(100% + 10px)', right: 0, background: '#fff', border: '1px solid rgba(0,0,0,0.08)', borderRadius: 10, padding: 6, minWidth: 148, boxShadow: '0 8px 28px rgba(0,0,0,0.11)', zIndex: 200, animation: 'fadeInDown 0.15s ease' }}>
                  {LANGS.map(l => (
                    <button key={l.code} className="mitem" style={{ fontWeight: lang === l.code ? 600 : undefined, fontSize: 12 }} onClick={() => applyLang(l.gtCode, l.code)}>
                      <span style={{ opacity: 0.45, fontSize: 10, fontWeight: 700, letterSpacing: '1px', minWidth: 24 }}>{l.code}</span>
                      {l.label}
                      {lang === l.code && <span style={{ marginLeft: 'auto', fontSize: 10, color: 'rgba(0,0,0,0.3)' }}>✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {/* Hidden GT element (required by the script) */}
            <div id="google_translate_element" style={{ display: 'none' }} />

            {/* Wishlist — desktop only */}
            {user?.role !== 'admin' && (
              <button className="nav-icon-btn relative hidden md:flex" style={{ color: ink }} onClick={() => navigate('/wishlist')} title="Wishlist">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                </svg>
                {wishlistCount > 0 && (
                  <span style={{ position: 'absolute', top: -4, right: -4, background: badgeBg, color: badgeFg, borderRadius: '50%', width: 14, height: 14, fontSize: 8, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Jost', sans-serif", transition: 'background 0.3s, color 0.3s' }}>
                    {wishlistCount}
                  </span>
                )}
              </button>
            )}

            {/* Cart — desktop + mobile */}
            {user?.role !== 'admin' && (
              <button className="nav-icon-btn relative" style={{ color: ink }} onClick={() => navigate('/cart')} title="Cart">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>
                </svg>
                {cartCount > 0 && (
                  <span key={cartCount} style={{ position: 'absolute', top: -4, right: -4, background: badgeBg, color: badgeFg, borderRadius: '50%', width: 14, height: 14, fontSize: 8, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Jost', sans-serif", transition: 'background 0.3s, color 0.3s' }}>
                    {cartCount}
                  </span>
                )}
              </button>
            )}

            {/* Profile avatar / auth */}
            {user ? (
              <div ref={menuRef} style={{ position: 'relative' }}>
                <div
                  onClick={() => setShowMenu(s => !s)}
                  title={user.full_name}
                  style={{
                    width: 32, height: 32, borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', userSelect: 'none',
                    background: user.role === 'admin'
                      ? 'linear-gradient(135deg,#7C3AED,#A855F7)'
                      : user.avatar_type === 'image' && user.profile_picture
                        ? '#eee'
                        : user.avatar_type === 'color' && user.avatar_color
                          ? user.avatar_color
                          : (isTransparent ? 'rgba(255,255,255,0.2)' : '#111'),
                    color: '#fff', overflow: 'hidden',
                    fontFamily: "'Jost', sans-serif", fontSize: 11, fontWeight: 500, letterSpacing: '1px',
                    border: showMenu
                      ? (isTransparent ? '2px solid rgba(255,255,255,0.8)' : '2px solid #555')
                      : (isTransparent ? '2px solid rgba(255,255,255,0.35)' : '2px solid transparent'),
                    transition: 'background 0.3s, border-color 0.3s',
                  }}
                >
                  {user.role !== 'admin' && user.avatar_type === 'image' && user.profile_picture
                    ? <img src={user.profile_picture} alt={user.full_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : getInitials(user.full_name)}
                </div>

                {showMenu && (
                  <div style={{ position: 'absolute', top: 'calc(100% + 10px)', right: 0, background: '#fff', border: '1px solid rgba(0,0,0,0.09)', borderRadius: 12, padding: 8, minWidth: 210, boxShadow: '0 8px 32px rgba(0,0,0,0.12)', zIndex: 200, animation: 'fadeInDown 0.15s ease' }}>
                    {/* User header */}
                    <div style={{ padding: '10px 14px 12px', borderBottom: '1px solid rgba(0,0,0,0.07)', marginBottom: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                        <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 600, fontSize: 13, color: '#111' }}>{user.full_name}</span>
                        {user.role === 'admin' && (
                          <span style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: 'linear-gradient(135deg,#7C3AED,#A855F7)', color: '#fff', letterSpacing: '1px', textTransform: 'uppercase' }}>Admin</span>
                        )}
                      </div>
                      <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 11, color: 'rgba(0,0,0,0.4)' }}>{user.email}</div>
                    </div>

                    {/* Admin */}
                    {user.role === 'admin' && (
                      <>
                        <button className="mitem" style={{ color: '#7C3AED', fontWeight: 600 }} onClick={() => go('/admin')}>Admin Dashboard</button>
                        <button className="mitem" disabled={pushBusy} onClick={togglePush}>
                          {pushBusy ? 'Working...' : pushOn ? 'Notifications: On (tap to turn off)' : 'Enable notifications'}
                        </button>
                        <div style={{ margin: '6px 12px', padding: '8px 10px', borderRadius: 8, background: '#faf5ff', border: '1px solid #ede9fe' }}>
                          <span style={{ fontFamily: "'Jost', sans-serif", fontSize: 10, color: '#9333ea' }}>Browsing as admin — cart disabled</span>
                        </div>
                      </>
                    )}

                    {/* Regular user account actions only */}
                    {user.role !== 'admin' && (
                      <>
                        <button className="mitem" onClick={() => go('/profile')}>Profile</button>
                        <button className="mitem" onClick={() => go('/orders')}>My Orders</button>
                        <button className="mitem" onClick={() => go('/wishlist')}>
                          Wishlist
                          {wishlistCount > 0 && <span style={{ marginLeft: 'auto', background: '#111', color: '#fff', borderRadius: 6, padding: '1px 6px', fontSize: 10, fontWeight: 700, fontFamily: "'Jost', sans-serif" }}>{wishlistCount}</span>}
                        </button>
                        <button className="mitem" onClick={() => go('/reviews')}>My Reviews</button>
                        <button className="mitem" disabled={pushBusy} onClick={togglePush}>
                          {pushBusy ? 'Working...' : pushOn ? 'Notifications: On (tap to turn off)' : 'Turn on notifications'}
                        </button>
                      </>
                    )}

                    <div style={{ borderTop: '1px solid rgba(0,0,0,0.07)', marginTop: 6, paddingTop: 6 }}>
                      <button className="mitem mitem-danger" onClick={handleLogout}>Sign Out</button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="nav-link hidden md:block" style={{ color: ink }} onClick={() => navigate('/login')}>Sign In</span>
                <button className="nav-join-btn" onClick={() => navigate('/register')}
                  style={{ fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 500, letterSpacing: '2px', textTransform: 'uppercase', padding: '8px 16px', background: isTransparent ? 'rgba(255,255,255,0.15)' : '#111', color: '#fff', border: isTransparent ? '1px solid rgba(255,255,255,0.4)' : 'none', cursor: 'pointer', transition: 'opacity 0.2s, background 0.3s', backdropFilter: isTransparent ? 'blur(4px)' : 'none' }}
                  onMouseEnter={e => (e.currentTarget.style.opacity = '0.75')}
                  onMouseLeave={e => (e.currentTarget.style.opacity = '1')}>
                  Join
                </button>
              </div>
            )}
          </div>
        </div>
      </nav>

      {/* ── Mobile category menu (hamburger) — categories only ── */}
      {mobileMenuOpen && (
        <div style={{ background: 'rgba(255,255,255,0.28)', backdropFilter: 'blur(20px) saturate(180%)', WebkitBackdropFilter: 'blur(20px) saturate(180%)' as any, borderBottom: '1px solid rgba(255,255,255,0.25)', padding: '16px 5% 28px', position: 'fixed', top: 96, left: 0, right: 0, bottom: 0, zIndex: 99, transition: 'top 0.3s ease', overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' as any }}>

          {/* ── Top row: Home + Members Club side by side ── */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 16 }}>
            <button
              onClick={() => { navigate('/'); setMobileMenuOpen(false); }}
              style={{
                fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 600,
                letterSpacing: '2px', textTransform: 'uppercase',
                padding: '13px 10px', background: '#0A0A0A', color: '#fff',
                border: 'none', cursor: 'pointer', textAlign: 'center',
              }}
            >
              Home
            </button>
            <button
              onClick={() => { navigate('/pw-essentials'); setMobileMenuOpen(false); }}
              style={{
                fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 600,
                letterSpacing: '2px', textTransform: 'uppercase',
                padding: '13px 10px', background: 'transparent', color: '#111',
                border: '1px solid rgba(0,0,0,0.2)', cursor: 'pointer', textAlign: 'center',
              }}
            >
              Essentials
            </button>
            <button
              onClick={() => { navigate('/members-club'); setMobileMenuOpen(false); }}
              style={{
                fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 600,
                letterSpacing: '2px', textTransform: 'uppercase',
                padding: '13px 10px', background: 'transparent', color: '#111',
                border: '1px solid rgba(0,0,0,0.2)', cursor: 'pointer', textAlign: 'center',
              }}
            >
              Members Club
            </button>
          </div>

          {/* ── Language — only visible inside the mobile menu ── */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
            <span style={{ fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 800, letterSpacing: '2.5px', textTransform: 'uppercase', color: '#111', width: '100%' }}>Language</span>
            {LANGS.map(l => (
              <button key={l.code} title={l.label} onClick={() => applyLang(l.gtCode, l.code)}
                style={{ display: 'flex', alignItems: 'center', gap: 5, fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: lang === l.code ? 700 : 500, letterSpacing: '1px', padding: '6px 10px', borderRadius: 999, cursor: 'pointer', background: lang === l.code ? '#111' : 'rgba(255,255,255,0.6)', color: lang === l.code ? '#fff' : '#111', border: lang === l.code ? '1px solid #111' : '1px solid rgba(0,0,0,0.15)' }}>
                <span style={{ fontSize: 14, lineHeight: 1 }}>{l.flag}</span>{l.code}
              </button>
            ))}
          </div>

          {/* ── Categories label ── */}          <div style={{ marginBottom: 6 }}>
            <span style={{ fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 800, letterSpacing: '2.5px', textTransform: 'uppercase', color: '#111' }}>Shop by Category</span>
          </div>

          {/* ── Sale — red, always shows 3 flash-sale previews below it ── */}
          <div style={{ borderBottom: '1px solid rgba(0,0,0,0.05)', padding: '11px 14px 14px' }}>
            <button
              className="mitem"
              style={{ padding: 0, marginBottom: flashProducts.length > 0 ? 10 : 0, color: '#EF4444', fontWeight: 700 }}
              onClick={() => go('/sale')}
            >
              <img src="/sale.png" alt="Sale" style={{ width: 22, height: 22, objectFit: 'contain', verticalAlign: 'middle', marginRight: 6 }} />Sale
            </button>
            {flashProducts.length > 0 && (
              <div style={{ display: 'flex', gap: 8 }}>
                {flashProducts.map((p: any) => (
                  <div key={p.id} onClick={() => go(`/product/${p.id}`)} style={{ width: 72, cursor: 'pointer' }}>
                    <div style={{ width: 72, height: 72, borderRadius: 8, overflow: 'hidden', background: '#f0f0f0', marginBottom: 4 }}>
                      <img src={(p.images && p.images[0]) || p.image_url} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                    </div>
                    <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 8, fontWeight: 700, color: '#EF4444' }}>KSh {Number(p.sale_price).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            )}
          </div>          {/* ── Shop — Men/Women tabs with Footwear/Clothing subcategories ── */}
          <button className="mitem" style={{ borderRadius: 0, padding: '11px 14px', fontWeight: 700 }} onClick={() => go('/shop-all')}>
            Shop All
          </button>
          <div className="mitem" style={{ borderRadius: 0, padding: '11px 14px', fontWeight: 700, cursor: 'default' }}>
            Find Your Style
          </div>
          <div style={{ borderBottom: '1px solid rgba(0,0,0,0.05)', paddingBottom: 8 }}>
            <div style={{ display: 'flex', gap: 6, padding: '0 14px 10px' }}>
              {(['men', 'women'] as const).map(g => (
                <button key={g} onClick={() => setShopGenderTab(g)} style={{ flex: 1, fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', padding: '8px 0', border: 'none', borderRadius: 8, cursor: 'pointer', background: shopGenderTab === g ? '#111' : '#f5f5f5', color: shopGenderTab === g ? '#fff' : '#666' }}>
                  {g === 'men' ? 'Men' : 'Women'}
                </button>
              ))}
            </div>            <button
              onClick={() => setShowFootwearList(s => !s)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'none', border: 'none', cursor: 'pointer', fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 800, letterSpacing: '1.5px', textTransform: 'uppercase', color: '#111', padding: '10px 26px 6px' }}
            >
              Footwear
              <svg width="8" height="5" viewBox="0 0 8 5" fill="none" style={{ transition: 'transform 0.2s', transform: showFootwearList ? 'rotate(180deg)' : 'none' }}>
                <path d="M1 1l3 3 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
            {showFootwearList && (categoryTree?.[shopGenderTab]?.footwear ?? []).map(c => (
              <button key={c.id} className="mitem" style={{ padding: '9px 14px 9px 26px' }} onClick={() => goCategory(shopGenderTab, 'footwear', c.slug)}>
                {c.name}
              </button>
            ))}
            <button
              onClick={() => setShowClothingList(s => !s)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'none', border: 'none', cursor: 'pointer', fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 800, letterSpacing: '1.5px', textTransform: 'uppercase', color: '#111', padding: '10px 26px 6px' }}
            >
              Clothing
              <svg width="8" height="5" viewBox="0 0 8 5" fill="none" style={{ transition: 'transform 0.2s', transform: showClothingList ? 'rotate(180deg)' : 'none' }}>
                <path d="M1 1l3 3 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>            {showClothingList && (categoryTree?.[shopGenderTab]?.clothing ?? []).map(c => (
              <button key={c.id} className="mitem" style={{ padding: '9px 14px 9px 26px' }} onClick={() => goCategory(shopGenderTab, 'clothing', c.slug)}>
                {c.name}
              </button>
            ))}
            <button
              onClick={() => setShowAccessoriesList(s => !s)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'none', border: 'none', cursor: 'pointer', fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 800, letterSpacing: '1.5px', textTransform: 'uppercase', color: '#111', padding: '10px 26px 6px' }}
            >
              Accessories
              <svg width="8" height="5" viewBox="0 0 8 5" fill="none" style={{ transition: 'transform 0.2s', transform: showAccessoriesList ? 'rotate(180deg)' : 'none' }}>
                <path d="M1 1l3 3 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
            {showAccessoriesList && (categoryTree?.[shopGenderTab]?.accessories ?? []).map(c => (
              <button key={c.id} className="mitem" style={{ padding: '9px 14px 9px 26px' }} onClick={() => goCategory(shopGenderTab, 'accessories', c.slug)}>
                {c.name}
              </button>
            ))}
          </div>
          {/* ── Footwear preview — 3 items for the selected gender ── */}
          {genderFootwearPreview.length > 0 && (
            <div style={{ padding: '14px 14px 4px' }}>
              <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'rgba(0,0,0,0.35)', marginBottom: 8 }}>
                {shopGenderTab === 'men' ? "Men's" : "Women's"} Footwear
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {genderFootwearPreview.map((p: any) => (
                  <div key={p.id} onClick={() => go(`/product/${p.id}`)} style={{ width: 76, cursor: 'pointer' }}>
                    <div style={{ width: 76, height: 76, borderRadius: 8, overflow: 'hidden', background: '#f0f0f0', marginBottom: 5 }}>
                      <img src={(p.images && p.images[0]) || p.image_url} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                    </div>
                    <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 600, color: '#111', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                    <div style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 700, color: '#333' }}>KSh {Number(p.price).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* ── Gallery — styled looks ── */}
          <Gallery/>

          {/* Sign in / join for guests */}
          {!user && (
            <div style={{ display: 'flex', gap: 10, marginTop: 16, paddingTop: 12, borderTop: '1px solid rgba(0,0,0,0.07)' }}>
              <button onClick={() => go('/login')}
                style={{ flex: 1, fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 500, letterSpacing: '2px', textTransform: 'uppercase', padding: 10, background: 'transparent', color: '#111', border: '1px solid rgba(0,0,0,0.25)', cursor: 'pointer' }}>
                Sign In
              </button>
              <button onClick={() => go('/register')}
                style={{ flex: 1, fontFamily: "'Jost', sans-serif", fontSize: 10, fontWeight: 500, letterSpacing: '2px', textTransform: 'uppercase', padding: 10, background: '#111', color: '#fff', border: 'none', cursor: 'pointer' }}>
                Join Free
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ── Circular, auto-scrolling category tile strip (used in mobile menu) ─────────
function CircularCategoryScroller({ tiles, activeCategory, goCategory }: {
  tiles: { slug: string; img: string; label: string }[];
  activeCategory: string;
  goCategory: (cat: string) => void;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const rafId = useRef<number | null>(null);
  const resumeTimer = useRef<number | null>(null);

  useEffect(() => {
    const step = () => {
      const el = stripRef.current;
      if (el && !paused) {
        const maxScroll = el.scrollWidth - el.clientWidth;
        if (maxScroll > 0) {
          if (el.scrollLeft >= maxScroll - 1) el.scrollLeft = 0;
          else el.scrollLeft += 0.5;
        }
      }
      rafId.current = requestAnimationFrame(step);
    };
    rafId.current = requestAnimationFrame(step);
    return () => { if (rafId.current) cancelAnimationFrame(rafId.current); };
  }, [paused]);

  const pauseAndResume = () => {
    setPaused(true);
    if (resumeTimer.current) window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => setPaused(false), 1800);
  };

  return (
    <div style={{ marginTop: 14, marginBottom: 2, padding: '0 14px 14px' }}>
      <div style={{ marginBottom: 8 }}>
        <span style={{ fontFamily: "'Jost', sans-serif", fontSize: 9, fontWeight: 600, letterSpacing: '2.5px', textTransform: 'uppercase', color: 'rgba(0,0,0,0.3)' }}>Browse</span>
      </div>
      <div
        ref={stripRef}
        onTouchStart={pauseAndResume}
        onMouseDown={pauseAndResume}
        style={{ display: 'flex', gap: 14, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' as any }}
      >
        {tiles.map(tile => (
          <div key={tile.slug} onClick={() => goCategory(tile.slug)} style={{ flexShrink: 0, width: 68, cursor: 'pointer', textAlign: 'center' }}>
            <div style={{
              width: 68, height: 68, borderRadius: '50%', overflow: 'hidden', position: 'relative', background: '#f0f0f0',
              outline: activeCategory === tile.slug ? '2px solid #111' : 'none', outlineOffset: 3,
            }}>
              <img
                src={tile.img}
                alt={tile.label}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', filter: 'brightness(0.82)' }}
                onError={e => { (e.target as HTMLImageElement).src = 'https://placehold.co/80x80/f0f0f0/999?text=LP'; }}
              />
            </div>
            <span style={{ display: 'block', marginTop: 5, fontFamily: "'Jost', sans-serif", fontSize: 8, fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', color: '#333' }}>
              {tile.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}