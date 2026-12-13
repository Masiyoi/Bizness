// src/pages/Homepage.tsx
import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams }      from 'react-router-dom';
import axios                                  from 'axios';

import Navbar          from '../components/common/Navbar';
import Footer          from '../components/common/Footer';
import InstagramStrip  from '../components/common/InstagramStrip';
import Gallery         from '../components/common/Gallery';
import AuthPopup from '../components/common/AuthPopup';
import NotificationBell from '../components/home/NotificationBell';
import ProductCard     from '../components/home/ProductCard';
import ReviewSection   from '../components/home/ReviewSection';
import VideoCarousel, { VIDEO_TILES, mergeVideoOverrides } from '../components/home/VideoCarousel';
import type { VideoTile } from '../components/home/VideoCarousel';
import FlashSaleStrip from '../components/home/FlashSaleStrip';
import CategoryBanner   from '../components/home/CategoryBanner';
import HeadwearSection  from '../components/home/HeadwearSection';
import FootwearSection  from '../components/home/FootwearSection';
import AccessoriesSection from '../components/home/AccessoriesSection';
import StoreLocator from '../components/home/StoreLocator';
import AppDownload from '../components/home/AppDownload';
import ChatbotWidget from '../components/home/ChatbotWidget';
import { useGridColumns } from '../hooks/useGridColumns';

import { readUser, ANNOUNCEMENTS } from '../constants/theme';
import type { Product, HomepageReview, User } from '../constants/theme';

const MAX_ROWS = 3;
interface CategoryNode { id: string; name: string; slug: string; sort_order?: number; }
interface CategoryTree {
  men:   { footwear: CategoryNode[]; clothing: CategoryNode[]; accessories: CategoryNode[] };
  women: { footwear: CategoryNode[]; clothing: CategoryNode[]; accessories: CategoryNode[] };
}

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,600;1,300;1,400&family=DM+Sans:wght@300;400;500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0 }
  :root {
    --ink: #0A0A0A; --paper: #FAFAFA; --mid: #888; --rule: rgba(0,0,0,0.10);
    --f-display: 'Cormorant Garamond', Georgia, serif;
    --f-sans: 'DM Sans', system-ui, sans-serif;
    --nav-h: 64px;
  }
  @keyframes fadeUp { from { opacity:0; transform:translateY(28px) } to { opacity:1; transform:translateY(0) } }
  @keyframes fadeIn { from { opacity:0 } to { opacity:1 } }
  @keyframes slideL { from { transform:translateX(0) } to { transform:translateX(-50%) } }
  @keyframes marqueeScroll { from { transform:translateX(0) } to { transform:translateX(-50%) } }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
  .lp-fade-up { animation: fadeUp 0.6s cubic-bezier(.22,.68,0,1.2) both }
  .lp-d1 { animation-delay: 0.05s } .lp-d2 { animation-delay: 0.15s }
  .lp-d3 { animation-delay: 0.25s } .lp-d4 { animation-delay: 0.35s }
  .lp-hero-split { display: grid; grid-template-columns: 1fr 1fr; min-height: 100vh; border-bottom: 1px solid var(--rule); }
  @media(max-width:640px) { .lp-hero-split { grid-template-columns: 1fr 1fr; min-height: auto } }
  .lp-hero-panel { position: relative; overflow: hidden; min-height: 100vh; cursor: pointer; }
  @media(max-width:640px) { .lp-hero-panel { min-height: 72vw } }
  .lp-hero-panel-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: transform 7s ease; will-change: transform; filter: brightness(0.72); }
  .lp-hero-panel:hover .lp-hero-panel-img { transform: scale(1.05) }
  .lp-hero-panel-overlay { position: absolute; inset: 0; background: linear-gradient(to top, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.1) 55%, transparent 100%); pointer-events: none; }
  .lp-hero-panel + .lp-hero-panel { border-left: none; }
  .lp-hero-panel-content { position: absolute; bottom: 0; left: 0; right: 0; padding: clamp(14px,3vw,56px); display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
  .lp-hero-panel-eyebrow { font-family: var(--f-sans); font-size: 10px; font-weight: 600; letter-spacing: 4px; text-transform: uppercase; color: rgba(255,255,255,0.65); }
  @media(max-width:640px) { .lp-hero-panel-eyebrow { display: none } }
  .lp-hero-panel-title { font-family: var(--f-sans); font-size: clamp(22px, 5vw, 80px); font-weight: 800; text-transform: uppercase; color: #fff; line-height: 0.92; letter-spacing: -1px; text-shadow: 0 2px 24px rgba(0,0,0,0.4); }
  .lp-hero-panel-ctas { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 2px; }
  .lp-hero-cta-primary { font-family: var(--f-sans); font-size: 11px; font-weight: 700; letter-spacing: 3px; text-transform: uppercase; background: #fff; color: #000; border: none; padding: 14px 28px; cursor: pointer; transition: background 0.2s, transform 0.15s; }
  @media(max-width:640px) { .lp-hero-cta-primary { font-size: 9px; letter-spacing: 1.5px; padding: 10px 14px } }
  .lp-hero-cta-primary:hover { background: #e5e5e5; transform: translateY(-1px) }
  .lp-hero-cta-ghost { font-family: var(--f-sans); font-size: 11px; font-weight: 600; letter-spacing: 3px; text-transform: uppercase; background: transparent; color: #fff; border: 1px solid rgba(255,255,255,0.5); padding: 14px 28px; cursor: pointer; transition: border-color 0.2s, background 0.2s; }
  @media(max-width:640px) { .lp-hero-cta-ghost { font-size: 9px; letter-spacing: 1.5px; padding: 10px 14px } }
  .lp-hero-cta-ghost:hover { border-color: #fff; background: rgba(255,255,255,0.08) }
  .lp-btn-primary { font-family: var(--f-sans); font-size: 11px; font-weight: 500; letter-spacing: 3px; text-transform: uppercase; background: var(--ink); color: #fff; border: none; padding: 16px 36px; cursor: pointer; transition: background 0.2s, transform 0.15s; }
  .lp-btn-primary:hover { background: #222; transform: translateY(-1px) }
  .lp-btn-ghost { font-family: var(--f-sans); font-size: 11px; font-weight: 500; letter-spacing: 3px; text-transform: uppercase; background: transparent; color: var(--ink); border: 1px solid rgba(0,0,0,0.25); padding: 16px 36px; cursor: pointer; transition: border-color 0.2s, background 0.2s; }
  .lp-btn-ghost:hover { border-color: var(--ink); background: rgba(0,0,0,0.03) }
  .lp-stats { display: grid; grid-template-columns: repeat(3,1fr); border-bottom: 1px solid var(--rule); }
  .lp-stat { padding: clamp(20px,3.5vw,48px) clamp(16px,3vw,40px); border-right: 1px solid var(--rule); display: flex; align-items: center; justify-content: center; gap: clamp(10px,1.5vw,20px); }
  .lp-stat:last-child { border-right: none }
  .lp-stat-icon { color: var(--ink); flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
  .lp-stat-label { font-family: var(--f-sans); font-size: clamp(10px,1.1vw,13px); font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: var(--ink); line-height: 1.4; }
  @media(max-width:640px) { .lp-stat { flex-direction: column; text-align: center; gap: 8px; padding: 20px 10px } .lp-stat-icon svg { width: 28px; height: 28px } .lp-stat-label { font-size: 9px; letter-spacing: 1px } }
  .lp-section-head { display: flex; align-items: flex-end; justify-content: space-between; padding: clamp(32px,5vw,72px) clamp(20px,5%,80px) 24px; flex-wrap: wrap; gap: 12px; }
  .lp-section-kicker { font-family: var(--f-sans); font-size: 10px; font-weight: 500; letter-spacing: 3.5px; text-transform: uppercase; color: var(--mid); margin-bottom: 8px; }
  .lp-section-title { font-family: var(--f-display); font-weight: 300; font-size: clamp(24px,4vw,48px); color: var(--ink); letter-spacing: -1px; line-height: 1.05; }
  .lp-section-title em { font-style: inherit; font-weight: inherit; color: inherit }
  .lp-cats { display: flex; overflow-x: auto; gap: 0; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  .lp-cats::-webkit-scrollbar { display: none }
  .lp-cat-btn { flex-shrink: 0; padding: 16px 20px; font-family: var(--f-sans); font-size: 11px; font-weight: 500; letter-spacing: 2px; text-transform: uppercase; color: var(--mid); background: none; border: none; cursor: pointer; transition: all 0.18s; white-space: nowrap; position: relative; }
  .lp-cat-btn::after { content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 2px; background: var(--ink); transform: scaleX(0); transform-origin: left; transition: transform 0.25s cubic-bezier(.22,.68,0,1.2); }
  .lp-cat-btn:hover, .lp-cat-btn.active { color: var(--ink) }
  .lp-cat-btn.active::after, .lp-cat-btn:hover::after { transform: scaleX(1) }
  @media(max-width:640px) { .lp-cat-btn { padding: 14px 16px; font-size: 10px } }
  .lp-search-wrap { padding: 16px clamp(20px,5%,80px); display: flex; align-items: center; gap: 12px; }
  .lp-search { flex: 1; background: none; border: none; outline: none; font-family: var(--f-sans); font-size: 13px; font-weight: 300; color: var(--ink); caret-color: var(--ink); }
  .lp-search::placeholder { color: var(--mid) }
  .lp-search-icon { color: var(--mid); font-size: 15px; flex-shrink:0 }
  .lp-result-count { font-family: var(--f-sans); font-size: 11px; color: var(--mid); white-space: nowrap; flex-shrink: 0; }
  .lp-grid-wrap { padding: 20px clamp(20px,5%,80px) clamp(40px,6vw,80px); overflow: hidden; }
  .lp-grid { width: 100%; box-sizing: border-box; display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px 16px; }
  @media(max-width:1024px) { .lp-grid { grid-template-columns: repeat(3,1fr); gap: 16px 12px } }
  @media(max-width:640px) { .lp-grid { grid-template-columns: repeat(2,1fr); gap: 12px 8px } }
  .lp-editorial { display: grid; grid-template-columns: 1fr 1fr; min-height: 70vh; overflow: hidden; }
  @media(max-width:640px) { .lp-editorial { grid-template-columns: 1fr; min-height: auto } .lp-editorial-copy { padding: 32px 24px 40px } }
  .lp-editorial-img { position: relative; overflow: hidden; background: #111; }
  .lp-editorial-img img { width: 100%; height: 100%; min-height: 320px; object-fit: cover; filter: contrast(1.05); opacity: 1; transition: transform 6s ease, opacity 0.4s; }
  .lp-editorial-img:hover img { transform: scale(1.05); opacity: 0.95 }
  .lp-editorial-badge { position: absolute; top: 20px; left: 20px; font-family: var(--f-sans); font-size: 9px; font-weight: 700; letter-spacing: 3px; text-transform: uppercase; color: #fff; text-shadow: 0 1px 8px rgba(0,0,0,0.5); }
  .lp-editorial-copy { display: flex; flex-direction: column; justify-content: flex-end; padding: clamp(32px,5vw,72px); background: #fff; }
  .lp-editorial-copy h3 { font-family: var(--f-display); font-weight: 300; font-style: italic; font-size: clamp(28px,4vw,56px); line-height: 1.05; color: var(--ink); margin-bottom: 16px; }
  .lp-editorial-copy p { font-family: var(--f-sans); font-size: clamp(13px,1.4vw,15px); font-weight: 300; color: var(--ink); line-height: 1.8; margin-bottom: 28px; max-width: 340px; }
  .lp-page-wrap { display: flex; align-items: center; justify-content: center; gap: 4px; padding: 36px 0 0; flex-wrap: wrap; }
  .lp-page-btn { width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; font-family: var(--f-sans); font-size: 12px; font-weight: 500; border: 1px solid var(--rule); background: none; color: var(--mid); cursor: pointer; transition: all 0.18s; }
  .lp-page-btn:hover { border-color: var(--ink); color: var(--ink) }
  .lp-page-btn.active { background: var(--ink); color: #fff; border-color: var(--ink) }
  .lp-page-btn:disabled { opacity: 0.3; cursor: not-allowed }
  .lp-page-arrow { padding: 0 14px; font-size: 10px; letter-spacing: 1.5px; text-transform: uppercase; font-weight: 500; width: auto }
  @media(max-width:480px) { .lp-page-arrow span { display: none } }
  .lp-empty { text-align: center; padding: clamp(48px,8vw,96px) 24px; border-top: 1px solid var(--rule); }
  .lp-empty-title { font-family: var(--f-display); font-weight: 300; font-style: italic; font-size: clamp(26px,4vw,42px); color: var(--ink); margin-bottom: 12px; }
  .lp-empty-sub { font-family: var(--f-sans); font-size: 13px; color: var(--mid); margin-bottom: 28px; font-weight: 300; }
  .lp-skel { background: linear-gradient(90deg,#f0f0f0 25%,#e0e0e0 50%,#f0f0f0 75%); background-size: 200% 100%; animation: pulse 1.4s ease infinite; }
  .lp-video-wrap { border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule) }
  .lp-sort { font-family: var(--f-sans); font-size: 11px; font-weight: 500; background: none; border: 1px solid var(--rule); padding: 8px 12px; color: var(--ink); cursor: pointer; outline: none; appearance: none; -webkit-appearance: none; }
  .lp-sort:hover { border-color: var(--ink) }
  .lp-wa-fab { position: fixed; bottom: 28px; right: 28px; z-index: 9999; width: 58px; height: 58px; border-radius: 50%; box-shadow: 0 4px 20px rgba(0,0,0,0.18); cursor: pointer; border: none; background: none; padding: 0; transition: transform 0.2s, box-shadow 0.2s; display: flex; align-items: center; justify-content: center; }
  .lp-wa-fab:hover { transform: translateY(-3px) scale(1.06); box-shadow: 0 8px 28px rgba(0,0,0,0.22); }
  .lp-wa-fab img { width: 58px; height: 58px; border-radius: 50%; object-fit: cover; display: block; }
  .lp-wa-tooltip { position: fixed; bottom: 96px; right: 28px; z-index: 9999; background: #0a0a0a; color: #fff; font-family: 'DM Sans', system-ui, sans-serif; font-size: 11px; font-weight: 500; letter-spacing: 1px; padding: 7px 14px; border-radius: 4px; white-space: nowrap; pointer-events: none; opacity: 0; transform: translateY(4px); transition: opacity 0.18s, transform 0.18s; }
  .lp-wa-fab:hover + .lp-wa-tooltip, .lp-wa-fab:focus + .lp-wa-tooltip { opacity: 1; transform: translateY(0); }
  @media(max-width:640px) { .lp-wa-fab { width: 50px; height: 50px; bottom: 20px; right: 20px; } .lp-wa-fab img { width: 50px; height: 50px; } .lp-wa-tooltip { display: none; } }
  .lp-bestsellers { position: relative; min-height: 70vh; overflow: hidden; display: flex; align-items: center; justify-content: center; text-align: center; }
  .lp-bestsellers img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: brightness(0.55); }
  .lp-bestsellers-content { position: relative; z-index: 1; max-width: 560px; padding: 0 24px; }
  .lp-bestsellers-title { font-family: var(--f-sans); font-size: clamp(32px,6vw,64px); font-weight: 800; text-transform: uppercase; color: #fff; letter-spacing: -1px; line-height: 1; margin-bottom: 20px; text-shadow: 0 2px 24px rgba(0,0,0,0.4); }
  .lp-bestsellers-desc { font-family: var(--f-sans); font-size: clamp(13px,1.4vw,15px); font-weight: 300; color: rgba(255,255,255,0.85); line-height: 1.8; margin-bottom: 32px; }
  @media(max-width:640px) { .lp-bestsellers { min-height: 380px; } }
  .lp-video-wrap-top { border-top: 1px solid var(--rule); }
  .lp-filter-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; padding: 0 clamp(20px,5%,80px) 20px; }
  .lp-toggle-group { display: flex; gap: 6px; }
  .lp-toggle-btn { font-family: var(--f-sans); font-size: 10px; font-weight: 600; letter-spacing: 2px; text-transform: uppercase; padding: 9px 18px; border: 1px solid rgba(0,0,0,0.15); background: #fff; color: var(--mid); cursor: pointer; transition: all 0.18s; }
  .lp-toggle-btn:hover { border-color: var(--ink); color: var(--ink); }
  .lp-toggle-btn.active { background: var(--ink); color: #fff; border-color: var(--ink); }
  @media(max-width:640px) { .lp-toggle-btn { padding: 8px 12px; font-size: 9px; letter-spacing: 1px; } }
  .lp-chatbot-fab { position: fixed; right: 28px; bottom: 94px; z-index: 9999; width: 58px; height: 58px; display: flex; align-items: center; justify-content: center; transition: width 0.35s cubic-bezier(.22,.68,0,1.2), height 0.35s, border-radius 0.35s, background 0.35s, padding 0.35s, gap 0.35s, box-shadow 0.2s; }
  .lp-chatbot-fab.open { left: 90px; right: 100px; bottom: 28px; width: auto; height: 60px; border-radius: 30px; background: #E9E9E9; padding: 8px 44px 8px 8px; gap: 12px; justify-content: flex-start; box-shadow: 0 4px 20px rgba(0,0,0,0.14); }
  .lp-chatbot-main { position: relative; display: flex; align-items: center; gap: 12px; background: none; border: none; padding: 0; margin: 0; width: 100%; height: 100%; min-width: 0; cursor: grab; touch-action: none; }
  .lp-chatbot-main:active { cursor: grabbing; }
  .lp-chatbot-fab.open .lp-chatbot-main { width: auto; height: auto; cursor: pointer; touch-action: auto; }
  .lp-chatbot-fab-img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block; flex-shrink: 0; box-shadow: 0 4px 16px rgba(0,0,0,0.28); transition: width 0.35s, height 0.35s; }
  .lp-chatbot-fab.open .lp-chatbot-fab-img { width: 44px; height: 44px; }
  .lp-chatbot-fab-badge { position: absolute; top: -2px; right: -2px; width: 20px; height: 20px; border-radius: 50%; background: #0A0A0A; color: #fff; font-family: var(--f-sans); font-size: 14px; font-weight: 700; line-height: 1; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(0,0,0,0.3); pointer-events: none; }
  .lp-chatbot-fab-label { font-family: var(--f-sans); font-size: 11px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: #0A0A0A; white-space: nowrap; }
  .lp-chatbot-minus { position: absolute; top: 50%; right: 8px; transform: translateY(-50%); width: 26px; height: 26px; border-radius: 50%; border: none; background: #0A0A0A; color: #fff; font-family: var(--f-sans); font-size: 16px; font-weight: 700; line-height: 1; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; }
  .lp-chatbot-minus:hover { background: #222; }
  @media(max-width:640px) { .lp-chatbot-fab { right: 20px; bottom: 76px; width: 50px; height: 50px; } .lp-chatbot-fab.open { left: 70px; right: 78px; bottom: 20px; height: 54px; padding: 6px 40px 6px 6px; gap: 8px; } .lp-chatbot-fab.open .lp-chatbot-fab-img { width: 38px; height: 38px; } .lp-chatbot-fab-badge { width: 18px; height: 18px; font-size: 12px; } .lp-chatbot-fab-label { font-size: 9px; letter-spacing: 1px; } .lp-chatbot-minus { width: 22px; height: 22px; font-size: 14px; right: 6px; } }
`;

function Hero({ onShop }: { onShop: (cat?: string) => void }) {
  const navigate = useNavigate();
  return (
    <section className="lp-hero-split">
      <div className="lp-hero-panel lp-fade-up lp-d1">
        <img src="/i1.webp" alt="New Collection" className="lp-hero-panel-img" />
        <div className="lp-hero-panel-overlay" />
        <div className="lp-hero-panel-content">
          <p className="lp-hero-panel-eyebrow">New Collection 2025</p>
          <h2 className="lp-hero-panel-title">New<br/>Arrivals</h2>
          <div className="lp-hero-panel-ctas">
            <button className="lp-hero-cta-primary" onClick={() => onShop()}>Shop Collection</button>

          </div>
        </div>
      </div>
      <div className="lp-hero-panel lp-fade-up lp-d2">
        <img src="/i2.webp" alt="PW Essentials" className="lp-hero-panel-img" />
        <div className="lp-hero-panel-overlay" />
        <div className="lp-hero-panel-content">
          <p className="lp-hero-panel-eyebrow">Top Picks</p>
          <h2 className="lp-hero-panel-title">PW<br/>Essentials</h2>
          <div className="lp-hero-panel-ctas">
            <button className="lp-hero-cta-primary" onClick={() => navigate('/pw-essentials')}>Shop Now</button>
          </div>
        </div>
      </div>
    </section>
  );
}

import worldwideShipping from '../assets/worldwideshipping.png';
import returnArrow from '../assets/returnarrow.png';
import shopperIcon from '../assets/shoppericon.png';
import securePayment from '../assets/securepayment.png';

function StatsBar({ productCount }: { productCount: number }) {
  const items = [
    { line1: 'WORLDWIDE', line2: 'SHIPPING', img: worldwideShipping },
    { line1: '2–3 DAY', line2: 'RETURN POLICY', img: returnArrow },
    { line1: 'OVER 10K', line2: 'CUSTOMERS', img: shopperIcon },
    { line1: 'SECURE', line2: 'PAYMENT', img: securePayment },
  ];
  return (
    <>
      <style>{`
        .stats-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          background: #FFFFFF;
        }
        @media (max-width: 640px) {
          .stats-grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 0;
          }
        }
        .stat-item {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: clamp(16px,3vw,40px) clamp(10px,2vw,32px);
        }
        @media (max-width: 640px) {
          .stat-item {
            flex-direction: column;
            text-align: center;
            gap: 8px;
            padding: 20px 12px;
          }
        }
        .stat-img {
          width: 56px;
          height: 56px;
          object-fit: contain;
          flex-shrink: 0;
        }
        @media (max-width: 640px) {
          .stat-img {
            width: 36px;
            height: 36px;
          }
        }
        .stat-label {
          font-family: var(--f-sans);
          font-size: clamp(10px,1.1vw,13px);
          font-weight: 700;
          letter-spacing: 1.5px;
          text-transform: uppercase;
          color: var(--ink);
          line-height: 1.4;
        }
        @media (max-width: 640px) {
          .stat-label {
            font-size: 9px;
            letter-spacing: 1px;
          }
        }
      `}</style>
      <div className="stats-grid">
        {items.map(({ img, line1, line2 }) => (
          <div key={line1} className="stat-item">
            <img src={img} alt={line1} className="stat-img" />
            <div className="stat-label">
              <span>{line1}</span><br/><span>{line2}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Tagline() {
  return (
    <>
      <style>{`
        .lp-tagline {
          background: #FFFFFF;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: clamp(8px,1.2vw,16px);
          padding: clamp(28px,4vw,56px) 20px 0;
        }
        .lp-tagline-text {
          font-family: var(--f-display);
          font-style: italic;
          font-weight: 400;
          font-size: clamp(22px,3.2vw,44px);
          letter-spacing: 1px;
          color: var(--ink);
          line-height: 1.1;
        }
        .lp-tagline-text {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          column-gap: clamp(14px,2.4vw,36px);
        }
        .lp-tagline-icon {
          width: clamp(26px,3.2vw,44px);
          height: clamp(26px,3.2vw,44px);
          object-fit: contain;
          flex-shrink: 0;
        }
        @media (max-width: 640px) {
          .lp-tagline { padding: 24px 16px 0; }
          .lp-tagline-text { flex-direction: column; align-items: center; text-align: center; row-gap: 4px; }
        }
      `}</style>
      <section className="lp-tagline">
        <p className="lp-tagline-text"><span>Make your move</span><span>We bring the access</span></p>
        <img src="/diamond.png" alt="" className="lp-tagline-icon" />
      </section>
    </>
  );
}

function Editorial({ onShop }: { onShop: (cat: string) => void }) {
  const navigate = useNavigate();
  return (
    <section id="editorial" className="lp-editorial">
      <div className="lp-editorial-img">
        <img src="https://res.cloudinary.com/dfiy43f01/image/upload/v1785022537/IMG-20260726-WA0000_tlhkhh.jpg" alt="Our Story" />
        <div className="lp-editorial-badge">Est. 2025 Nairobi, Kenya</div>
      </div>
      <div className="lp-editorial-copy">
        <p style={{ fontFamily:"var(--f-sans)", fontSize:10, fontWeight:800, letterSpacing:'3px', textTransform:'uppercase', color:'#0A0A0A', marginBottom:16 }}>Editorial</p>
        <h3>Rooted in the City,<br/>Built for<br/>the Culture</h3>
        <p>Karibu Plug Walk Studio — your ultimate Plug for the freshest kicks and street ready drip hapa 254<img src="https://flagcdn.com/w40/ke.png" alt="Kenya" style={{ height: "0.85em", width: "auto", marginLeft: 6, verticalAlign: "-0.05em", display: "inline-block" }} />. Our customer is the real main character-everything we drop is curated with you at the center. Satisfaction yako ndio standard yetu, hakuna stories mob only genuine care na premium service. Our mission is to elevate individual style, with the vision of becoming the definitive heartbeat of kenya's urban drip culture. </p>
        <button className="lp-btn-primary" onClick={() => navigate('/about')}>Read About Us</button>
      </div>
    </section>
  );
}

function BestSellersBanner() {
  const navigate = useNavigate();
  return (
    <section className="lp-bestsellers">
      <img
        src="https://res.cloudinary.com/dfiy43f01/image/upload/v1789506683/ny_bsfa2u.jpg"
        alt="Best Sellers"
      />
      <div className="lp-bestsellers-content">
        <h2 className="lp-bestsellers-title">Best Sellers</h2>
        <p className="lp-bestsellers-desc">
          Handpicked by you, loved by thousands. These are the undisputed non-negotiables everyone is reaching out for right now.
        </p>
        <button className="lp-hero-cta-primary" onClick={() => navigate('/categories/best-sellers')}>
          Community Favorites
        </button>
      </div>
    </section>
  );
}

export default function Homepage() {
  const navigate       = useNavigate();
  const [searchParams] = useSearchParams();
  const gridRef        = useRef<HTMLDivElement>(null);
  const gridCols       = useGridColumns();
  const PRODUCTS_PER_PAGE = gridCols * MAX_ROWS;

  const [user, setUser]               = useState<User | null>(readUser);
  const [products, setProducts]       = useState<Product[]>([]);
  const [loading, setLoading]         = useState(true);
  const [genderFilter, setGenderFilter] = useState<'men' | 'women'>('men');
  const [departmentFilter, setDepartmentFilter] = useState<'all' | 'clothing' | 'footwear' | 'accessories'>('all');
  const [categoryTree, setCategoryTree] = useState<CategoryTree | null>(null);
  const [activeCategory, setCategory] = useState('all');
  const [search, setSearch]           = useState(searchParams.get('search') ?? '');
  const [currentPage, setPage]        = useState(1);
  const [cartIds, setCartIds]         = useState<number[]>([]);
  const [cartCount, setCartCount]     = useState(0);
  const [wishlist, setWishlist]       = useState<number[]>([]);
  const [reviews, setReviews]         = useState<HomepageReview[]>([]);
  const [reviewsLoading, setRLoading] = useState(true);
  const [sortBy, setSortBy]           = useState('featured');
  const [sortDrawerOpen, setSortDrawerOpen] = useState(false);
  const [selectedSizes, setSelectedSizes]   = useState<string[]>([]);
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const sortBtnRef                          = useRef<HTMLDivElement>(null);
  const [flashSaleMap, setFlashSaleMap] = useState<Record<number, number>>({});
  // maps product_id → sale_price (used to hide flash items from main grid)

  const [videoTiles, setVideoTiles] = useState<VideoTile[]>(VIDEO_TILES);
  useEffect(() => {
    axios.get('/api/homepage-videos')
      .then(r => { if (Array.isArray(r.data) && r.data.length) setVideoTiles(mergeVideoOverrides(r.data)); })
      .catch(() => {});
  }, []);
  const topVideo    = [videoTiles[0]];
  const bottomVideo = [videoTiles[1]];

  useEffect(() => {
    axios.get('/api/products')
      .then(r => { setProducts(r.data); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    axios.get('/api/reviews/homepage?limit=12')
      .then(r => { setReviews(Array.isArray(r.data) ? r.data : []); setRLoading(false); })
      .catch(() => setRLoading(false));
  }, []);

  useEffect(() => {
    axios.get('/api/products/flash-sales?limit=100')
      .then(r => {
        const map: Record<number, number> = {};
        (r.data as { id: number; sale_price: number }[]).forEach(p => {
          map[p.id] = p.sale_price;
        });
        setFlashSaleMap(map);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    axios.get('/api/categories')
      .then(r => {
        type CategoryRow = CategoryNode & { gender: 'men' | 'women'; department: 'footwear' | 'clothing' | 'accessories' };
        const rows: CategoryRow[] = r.data;
        const tree: CategoryTree = {
          men:   { footwear: [], clothing: [], accessories: [] },
          women: { footwear: [], clothing: [], accessories: [] },
        };
        rows.forEach(row => {
          const bucket = tree[row.gender]?.[row.department];
          if (bucket) bucket.push({ id: row.id, name: row.name, slug: row.slug, sort_order: row.sort_order });
        });
        (Object.keys(tree) as Array<'men' | 'women'>).forEach(g => {
          (Object.keys(tree[g]) as Array<'footwear' | 'clothing' | 'accessories'>).forEach(d => {
            tree[g][d].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
          });
        });
        setCategoryTree(tree);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const cat = searchParams.get('category');
    const q   = searchParams.get('search');
    if (cat) setCategory(decodeURIComponent(cat));
    if (q !== null) setSearch(q);
  }, [searchParams]);

  const fetchCart = useCallback(() => {
    if (!user || user.role === 'admin') { setCartIds([]); setCartCount(0); return; }
    axios.get('/api/cart').then(r => {
      setCartIds(r.data.map((i: any) => i.product_id));
      setCartCount(r.data.reduce((s: number, i: any) => s + i.quantity, 0));
    }).catch(() => {});
  }, [user?.id]);

  const fetchWishlist = useCallback(() => {
    if (!user || user.role === 'admin') { setWishlist([]); return; }
    axios.get('/api/wishlist').then(r => setWishlist(r.data.map((i: any) => i.product_id))).catch(() => {});
  }, [user?.id]);

  useEffect(() => { fetchCart(); fetchWishlist(); }, [fetchCart, fetchWishlist]);
  useEffect(() => {
    window.addEventListener('focus', fetchCart);
    return () => window.removeEventListener('focus', fetchCart);
  }, [fetchCart]);

  const toggleCart = async (productId: number) => {
    if (!user) { navigate('/login'); return; }
    const wasInCart = cartIds.includes(productId);

    // Optimistic update — flip the UI instantly, reconcile with the server after
    if (wasInCart) {
      setCartIds(p => p.filter(id => id !== productId));
      setCartCount(p => Math.max(0, p - 1));
    } else {
      setCartIds(p => [...p, productId]);
      setCartCount(p => p + 1);
    }

    try {
      if (wasInCart) {
        await axios.delete(`/api/cart/product/${productId}`);
      } else {
        await axios.post('/api/cart', { product_id: productId, quantity: 1 });
      }
    } catch (e: any) {
      // Roll back on failure so the UI doesn't lie about cart state
      if (wasInCart) {
        setCartIds(p => [...p, productId]);
        setCartCount(p => p + 1);
      } else {
        setCartIds(p => p.filter(id => id !== productId));
        setCartCount(p => Math.max(0, p - 1));
      }
      if (e.response?.status === 401) navigate('/login');
    }
  };

  const toggleWishlist = async (productId: number) => {
    if (!user) { navigate('/login'); return; }
    if (wishlist.includes(productId)) {
      setWishlist(p => p.filter(id => id !== productId));
      try { await axios.delete(`/api/wishlist/${productId}`); } catch { fetchWishlist(); }
    } else {
      setWishlist(p => [...p, productId]);
      try { await axios.post('/api/wishlist', { product_id: productId }); } catch { fetchWishlist(); }
    }
  };

  const handleLogout = () => { setUser(null); setCartIds([]); setCartCount(0); setWishlist([]); };

  const shopFootwear = (gender: 'men' | 'women') => {
    setGenderFilter(gender);
    setDepartmentFilter('footwear');
    selectCategory('all');
  };

  const shopAccessories = (gender: 'men' | 'women') => {
    setGenderFilter(gender);
    setDepartmentFilter('accessories');
    selectCategory('all');
  };

  const genderCategoryNodes = categoryTree
    ? (departmentFilter === 'all'
        ? [...categoryTree[genderFilter].clothing, ...categoryTree[genderFilter].footwear, ...categoryTree[genderFilter].accessories]
        : categoryTree[genderFilter][departmentFilter])
    : [];

  // CategoryBanner needs { slug, name }; slugs are gender-prefixed to match
  // the keys hardcoded in CategoryBanner.tsx's CATEGORY_IMAGES.
 const categoryBannerItems: { slug: string; name: string }[] = [
  { slug: 'all', name: 'All' },
  ...genderCategoryNodes.map(c => ({ slug: c.slug, name: c.name })),
];
  const activeCategoryName =
    categoryBannerItems.find(c => c.slug === activeCategory)?.name ?? activeCategory;

  // Navbar shows plain category names (not gender-specific slugs), deduped
  // across both genders and departments.
  const navCategoryNames = categoryTree
    ? Array.from(new Set(
        [
          ...categoryTree.men.clothing, ...categoryTree.men.footwear, ...categoryTree.men.accessories,
          ...categoryTree.women.clothing, ...categoryTree.women.footwear, ...categoryTree.women.accessories,
        ].map(c => c.name)
      ))
    : [];

  const selectCategory = (cat: string) => {
    setCategory(cat); setSearch(''); setPage(1);
    gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const activeBaseSlug = activeCategory === 'all' ? null : activeCategory.slice(genderFilter.length + 1);

  let filtered = products
    .filter(p => !(p.id in flashSaleMap))
    .filter(p =>
      p.category_gender === genderFilter &&
      (activeBaseSlug === null || p.category_slug === activeBaseSlug) &&
      (departmentFilter === 'all' || p.category_department === departmentFilter) &&
      p.name.toLowerCase().includes(search.toLowerCase())
    );

  // ── Size / colour filters ─────────────────────────────────────
  // Options come from the products currently in view (gender, department,
  // category and search already applied), so only relevant values show.
  const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
  const optionsOf = (key: 'sizes' | 'colors', selected: string[]) => {
    const seen = new Map<string, string>();
    [...filtered.map(p => (p as any)[key]), selected].forEach(arr => {
      if (!Array.isArray(arr)) return;
      arr.forEach((v: unknown) => {
        const t = String(v ?? '').trim();
        if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
      });
    });
    return Array.from(seen.values());
  };
  const sizeOptions = optionsOf('sizes', selectedSizes).sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a.toUpperCase()), ib = SIZE_ORDER.indexOf(b.toUpperCase());
    if (ia > -1 && ib > -1) return ia - ib;
    const na = parseFloat(a), nb = parseFloat(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
  const colorOptions = optionsOf('colors', selectedColors).sort((a, b) => a.localeCompare(b));
  const matchesAny = (p: any, key: 'sizes' | 'colors', selected: string[]) =>
    selected.length === 0 ||
    (Array.isArray(p[key]) && p[key].some((v: unknown) =>
      selected.some(s => s.toLowerCase() === String(v ?? '').trim().toLowerCase())));
  if (selectedSizes.length || selectedColors.length) {
    filtered = filtered.filter(p =>
      matchesAny(p, 'sizes', selectedSizes) && matchesAny(p, 'colors', selectedColors));
  }
  const activeFilterCount = selectedSizes.length + selectedColors.length;
  const toggleOption = (setter: React.Dispatch<React.SetStateAction<string[]>>, value: string) =>
    setter(prev => prev.some(x => x.toLowerCase() === value.toLowerCase())
      ? prev.filter(x => x.toLowerCase() !== value.toLowerCase())
      : [...prev, value]);
  const clearFilters = () => { setSelectedSizes([]); setSelectedColors([]); };
  const filterLabelStyle: React.CSSProperties = {
    fontFamily: 'var(--f-sans)', fontSize: 10, fontWeight: 700, letterSpacing: '2px',
    textTransform: 'uppercase', color: 'var(--ink)', margin: '0 0 8px',
  };
  const chipStyle = (on: boolean): React.CSSProperties => ({
    display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 36, justifyContent: 'center',
    padding: '7px 10px', fontFamily: 'var(--f-sans)', fontSize: 11, fontWeight: 600,
    border: on ? '1px solid var(--ink)' : '1px solid rgba(0,0,0,0.15)',
    background: on ? 'var(--ink)' : '#fff', color: on ? '#fff' : 'var(--ink)', cursor: 'pointer',
  });

  if (sortBy === 'price_asc')  filtered = [...filtered].sort((a,b) => Number(a.price) - Number(b.price));
  if (sortBy === 'price_desc') filtered = [...filtered].sort((a,b) => Number(b.price) - Number(a.price));
  if (sortBy === 'newest')     filtered = [...filtered].sort((a,b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());

  useEffect(() => { setPage(1); }, [activeCategory, search, selectedSizes, selectedColors, PRODUCTS_PER_PAGE]);
  useEffect(() => { setCategory('all'); setPage(1); setSelectedSizes([]); setSelectedColors([]); }, [genderFilter, departmentFilter]);

  const totalPages = Math.ceil(filtered.length / PRODUCTS_PER_PAGE);
  const pageStart  = (currentPage - 1) * PRODUCTS_PER_PAGE;
  const paginated  = filtered.slice(pageStart, pageStart + PRODUCTS_PER_PAGE);

  const goToPage = (page: number) => {
    setPage(page);
    gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const getPages = (): (number | '...')[] => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages: (number | '...')[] = [1];
    if (currentPage > 3) pages.push('...');
    for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) pages.push(i);
    if (currentPage < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  };

  return (
    <div style={{ background:'#FAFAFA', minHeight:'100vh', color:'#0A0A0A', overflowX:'hidden' }}>
      <style>{css}</style>

      <AuthPopup onAuthSuccess={(u) => { setUser(u); fetchCart(); fetchWishlist(); }} />

      <Navbar
        transparentOnTop
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        onLogout={handleLogout}
        categories={navCategoryNames}
        activeCategory={activeCategory}
        onCategorySelect={selectCategory}
      />

      <Hero onShop={(cat?: string) => selectCategory(cat ?? 'all')} />
      <Tagline />
      <StatsBar productCount={products.length} />

      <FlashSaleStrip
        cartIds={cartIds}
        wishlistIds={wishlist}
        isAdmin={user?.role === 'admin'}
        onCartToggle={toggleCart}
        onWishlistToggle={toggleWishlist}
      />

      <div className="lp-video-wrap-top">
        <VideoCarousel tiles={topVideo} />
      </div>
      <FootwearSection
        products={products}
        categoryTree={categoryTree}
        cartIds={cartIds}
        wishlist={wishlist}
        isAdmin={user?.role === 'admin'}
        onCartToggle={toggleCart}
        onWishlistToggle={toggleWishlist}
        onShopAll={shopFootwear}
      />
      <BestSellersBanner />

      <HeadwearSection
        products={products}
        onExplore={() => selectCategory(`${genderFilter}-headgear`)}
        cartIds={cartIds}
        wishlist={wishlist}
        isAdmin={user?.role === 'admin'}
        onCartToggle={toggleCart}
        onWishlistToggle={toggleWishlist}
      />

      <Editorial onShop={selectCategory} />

      <div ref={gridRef} style={{ scrollMarginTop: 80, background: '#fff' }}>
        <div className="lp-section-head">
          <div>
            <h2 className="lp-section-title">
              {activeCategory === 'all' ? 'Featured Fashion' : activeCategoryName}
            </h2>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:12, flexWrap:'wrap' }}>
            {filtered.length > 0 && (
              <span className="lp-result-count" style={{ fontFamily:'var(--f-sans)', fontSize:11, color:'var(--mid)' }}>
                {pageStart + 1}–{Math.min(pageStart + PRODUCTS_PER_PAGE, filtered.length)} of {filtered.length}
              </span>
            )}
            <div ref={sortBtnRef} style={{ position: 'relative', display: 'inline-block' }}>
              <button
                onClick={() => setSortDrawerOpen(v => !v)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  fontFamily: 'var(--f-sans)', fontSize: 11, fontWeight: 600,
                  letterSpacing: '2px', textTransform: 'uppercase',
                  background: '#fff', color: 'var(--ink)',
                  border: 'none', padding: '9px 18px',
                  cursor: 'pointer',
                }}
              >
                <svg width="16" height="14" viewBox="0 0 16 14" fill="none">
                  <line x1="0" y1="2" x2="16" y2="2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  <circle cx="5" cy="2" r="2" fill="#fff" stroke="currentColor" strokeWidth="1.5"/>
                  <line x1="0" y1="7" x2="16" y2="7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  <circle cx="11" cy="7" r="2" fill="#fff" stroke="currentColor" strokeWidth="1.5"/>
                  <line x1="0" y1="12" x2="16" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  <circle cx="4" cy="12" r="2" fill="#fff" stroke="currentColor" strokeWidth="1.5"/>
                </svg>
                Filter
                {activeFilterCount > 0 && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 16, height: 16, padding: '0 4px', borderRadius: 8, background: 'var(--ink)', color: '#fff', fontSize: 9, fontWeight: 700, letterSpacing: 0 }}>
                    {activeFilterCount}
                  </span>
                )}

              </button>

              {sortDrawerOpen && (
                <>
                  <div onClick={() => setSortDrawerOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 998 }} />
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 8px)',
                      right: 0,
                      width: 280, maxHeight: '70vh',
                      background: '#fff',
                      border: '1px solid rgba(0,0,0,0.10)',
                      borderRadius: 10,
                      boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
                      zIndex: 999,
                      overflowX: 'hidden', overflowY: 'auto',
                      animation: 'popupFadeUp 0.18s cubic-bezier(0.22,0.68,0,1.2) both',
                    }}
                  >
                    <style>{`@keyframes popupFadeUp { from { opacity:0; transform:translateY(6px) } to { opacity:1; transform:translateY(0) } }`}</style>

                    <div style={{ padding: '12px 16px 10px', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                      <p style={{ fontFamily: 'var(--f-sans)', fontSize: 8, fontWeight: 700, letterSpacing: '3px', textTransform: 'uppercase', color: 'var(--ink)', margin: '0 0 2px' }}>The Collection</p>
                      <p style={{ fontFamily: 'var(--f-sans)', fontSize: 10, fontWeight: 700, letterSpacing: '2px', textTransform: 'uppercase', color: 'var(--ink)', margin: 0 }}>Sort By</p>
                    </div>

                <button
                  onClick={() => { setSortBy('featured'); setSortDrawerOpen(false); }}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 16px',
                    background: sortBy === 'featured' ? 'rgba(0,0,0,0.04)' : 'none',
                    border: 'none',
                    borderLeft: sortBy === 'featured' ? '2px solid var(--ink)' : '2px solid transparent',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontFamily: 'var(--f-sans)', fontSize: 10, fontWeight: sortBy === 'featured' ? 700 : 400, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--ink)' }}>Featured</span>
                </button>
                <button
                  onClick={() => { setSortBy('price_asc'); setSortDrawerOpen(false); }}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 16px',
                    background: sortBy === 'price_asc' ? 'rgba(0,0,0,0.04)' : 'none',
                    border: 'none',
                    borderLeft: sortBy === 'price_asc' ? '2px solid var(--ink)' : '2px solid transparent',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontFamily: 'var(--f-sans)', fontSize: 10, fontWeight: sortBy === 'price_asc' ? 700 : 400, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--ink)' }}>Price: Low → High</span>
                </button>
                <button
                  onClick={() => { setSortBy('price_desc'); setSortDrawerOpen(false); }}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 16px',
                    background: sortBy === 'price_desc' ? 'rgba(0,0,0,0.04)' : 'none',
                    border: 'none',
                    borderLeft: sortBy === 'price_desc' ? '2px solid var(--ink)' : '2px solid transparent',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontFamily: 'var(--f-sans)', fontSize: 10, fontWeight: sortBy === 'price_desc' ? 700 : 400, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--ink)' }}>Price: High → Low</span>
                </button>
                <button
                  onClick={() => { setSortBy('newest'); setSortDrawerOpen(false); }}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 16px',
                    background: sortBy === 'newest' ? 'rgba(0,0,0,0.04)' : 'none',
                    border: 'none',
                    borderLeft: sortBy === 'newest' ? '2px solid var(--ink)' : '2px solid transparent',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontFamily: 'var(--f-sans)', fontSize: 10, fontWeight: sortBy === 'newest' ? 700 : 400, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--ink)' }}>Newest First</span>
                </button>

                    {sizeOptions.length > 0 && (
                      <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(0,0,0,0.06)' }}>
                        <p style={filterLabelStyle}>Size</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {sizeOptions.map(s => {
                            const on = selectedSizes.some(x => x.toLowerCase() === s.toLowerCase());
                            return (
                              <button key={s} onClick={() => toggleOption(setSelectedSizes, s)} style={chipStyle(on)}>{s}</button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {colorOptions.length > 0 && (
                      <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(0,0,0,0.06)' }}>
                        <p style={filterLabelStyle}>Colour</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {colorOptions.map(c => {
                            const on = selectedColors.some(x => x.toLowerCase() === c.toLowerCase());
                            return (
                              <button key={c} onClick={() => toggleOption(setSelectedColors, c)} style={chipStyle(on)}>
                                <span style={{ width: 10, height: 10, borderRadius: '50%', background: c, border: '1px solid rgba(0,0,0,0.25)', display: 'inline-block', flexShrink: 0 }} />
                                {c}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {activeFilterCount > 0 && (
                      <button
                        onClick={clearFilters}
                        style={{ width: '100%', padding: '12px 16px', background: 'none', border: 'none', borderTop: '1px solid rgba(0,0,0,0.06)', cursor: 'pointer', fontFamily: 'var(--f-sans)', fontSize: 10, fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--ink)', textAlign: 'center' }}
                      >
                        Clear filters ({activeFilterCount})
                      </button>
                    )}

                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="lp-filter-row">
          <div className="lp-toggle-group">
            {(['men', 'women'] as const).map(g => (
              <button
                key={g}
                className={`lp-toggle-btn ${genderFilter === g ? 'active' : ''}`}
                onClick={() => setGenderFilter(g)}
              >
                {g === 'men' ? 'Men' : 'Women'}
              </button>
            ))}
          </div>
          <div className="lp-toggle-group">
            {(['all', 'clothing', 'footwear', 'accessories'] as const).map(d => (
              <button
                key={d}
                className={`lp-toggle-btn ${departmentFilter === d ? 'active' : ''}`}
                onClick={() => setDepartmentFilter(d)}
              >
                {d === 'all' ? 'All' : d === 'clothing' ? 'Clothing' : d === 'footwear' ? 'Footwear' : 'Accessories'}
              </button>
            ))}
          </div>
        </div>

        <CategoryBanner
          categories={categoryBannerItems}
          activeCategory={activeCategory}
          onSelect={selectCategory}
        />

        <div className="lp-search-wrap">
          <span className="lp-search-icon">⌕</span>
          <input
            className="lp-search"
            placeholder="Search products…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
          {search && (
            <span className="lp-result-count" style={{ cursor:'pointer', fontFamily:'var(--f-sans)', fontSize:11, color:'var(--mid)' }} onClick={() => setSearch('')}>
              {filtered.length} result{filtered.length !== 1 ? 's' : ''} · clear ×
            </span>
          )}
        </div>

        <div className="lp-grid-wrap">
          {loading && (
            <div className="lp-grid">
              {[...Array(8)].map((_, i) => (
                <div key={i}>
                  <div className="lp-skel" style={{ width:'100%', aspectRatio:'4/5' }} />
                  <div style={{ padding:'16px 14px' }}>
                    <div className="lp-skel" style={{ height:12, width:'65%', marginBottom:8 }}/>
                    <div className="lp-skel" style={{ height:10, width:'40%' }}/>
                  </div>
                </div>
              ))}
            </div>
          )}

          {!loading && filtered.length === 0 && (
            <div className="lp-empty">
              <p className="lp-empty-title">Nothing found</p>
              <p className="lp-empty-sub">
                {search ? `No results for "${search}" — try a different term` : `No products in ${activeCategory} yet — check back soon`}
              </p>
              <button className="lp-btn-primary" onClick={() => { setCategory('all'); setSearch(''); clearFilters(); }}>Browse All</button>
            </div>
          )}

          {!loading && filtered.length > 0 && (
            <>
              <div className="lp-grid">
                {paginated.map(product => (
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

              {totalPages > 1 && (
                <div className="lp-page-wrap">
                  <button className="lp-page-btn lp-page-arrow" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1}>← Prev</button>
                  {getPages().map((p, i) =>
                    p === '...'
                      ? <span key={`e${i}`} style={{ padding:'0 6px', color:'var(--mid)', fontFamily:'var(--f-sans)', fontSize:12 }}>…</span>
                      : <button key={p} className={`lp-page-btn ${p === currentPage ? 'active' : ''}`} onClick={() => goToPage(p as number)}>{p}</button>
                  )}
                  <button className="lp-page-btn lp-page-arrow" onClick={() => goToPage(currentPage + 1)} disabled={currentPage === totalPages}>Next →</button>
                </div>
              )}
              {totalPages > 1 && (
                <p style={{ textAlign:'center', marginTop:12, fontFamily:'var(--f-sans)', fontSize:11, color:'var(--mid)' }}>
                  Page {currentPage} of {totalPages}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <div className="lp-video-wrap">
        <VideoCarousel tiles={bottomVideo} />
      </div>

      <AccessoriesSection
        products={products}
        categoryTree={categoryTree}
        cartIds={cartIds}
        wishlist={wishlist}
        isAdmin={user?.role === 'admin'}
        onCartToggle={toggleCart}
        onWishlistToggle={toggleWishlist}
        onShopAll={shopAccessories}
      />

      <div style={{ background: '#fff', paddingTop: 32 }}><Gallery/></div>

      <InstagramStrip handle="@plugwalkstudio" profileUrl="https://www.instagram.com/plugwalk.studio?stkn=MXE5bHNucTNraHY0OA==" limit={12} />
      <AppDownload />
      <ReviewSection reviews={reviews} loading={reviewsLoading} isAdmin={user?.role === 'admin'} />
      <StoreLocator />
      <Footer />

      <a href="https://wa.me/254723831949" target="_blank" rel="noopener noreferrer" className="lp-wa-fab" aria-label="Chat with us on WhatsApp">
        <img src="/whatsappbusiness.webp" alt="WhatsApp" />
      </a>
      <span className="lp-wa-tooltip">Chat with us on WhatsApp</span>

      <ChatbotWidget />

      {user && <NotificationBell userId={user.id} />}
    </div>
  );
}