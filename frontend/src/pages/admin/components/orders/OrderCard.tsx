// ─────────────────────────────────────────────────────────────────────────────
// OrderCard.tsx
// ─────────────────────────────────────────────────────────────────────────────
import React from 'react';
import type { Order } from '../../types';
import { T, SC } from '../../constants';
import { parseItemsSnapshot } from '../../utils';
import emailIcon    from '../../../../assets/email.png';
import deliveryIcon from '../../../../assets/delivery.png';
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
const userIcon = '/orders/user.png';
const billIcon = '/orders/bill.png';
const timeIcon = '/orders/time (1).png';
const TRACKING_ICON: Record<string, string> = {
  'Delivered':            '/delivered.png',
  'Delivery in progress': '/deliveryinprogress.png',
};

interface OrderCardProps {
  order:    Order;
  onView:   (o: Order) => void;
  onUpdate: (o: Order) => void;
  staffMode?: boolean;
  onTogglePacked?: (o: Order) => void | Promise<void>;
}

const MEMBER_TIER_THEME: Record<'Bronze' | 'Gold' | 'Diamond', { color: string; lottie: string }> = {
  Bronze:  { color: '#CD7F32', lottie: '/animations/bronze_coin.lottie' },
  Gold:    { color: '#B8960C', lottie: '/animations/Gold_Coin.lottie' },
  Diamond: { color: '#6A7FA8', lottie: '/animations/Red_Diamond.lottie' },
};

// Status badge color mapping
const getStatusStyle = (status: string): React.CSSProperties => {
  const baseStyle = {
    fontFamily: 'Jost,sans-serif',
    fontSize: 10,
    fontWeight: 600,
    borderRadius: 20,
    padding: '2px 9px',
    border: '1px solid',
    display: 'inline-block',
  } as React.CSSProperties;

  switch (status) {
    case 'Delivered':
      return {
        ...baseStyle,
        background: '#E0F2FE',
        color: '#0369A1',
        borderColor: '#BAE6FD',
      };
    case 'Delivery in progress':
      return {
        ...baseStyle,
        background: '#DCFCE7',
        color: '#166534',
        borderColor: '#BBF7D0',
      };
    case 'New order':
      return {
        ...baseStyle,
        background: '#FFFFFF',
        color: '#000000',
        borderColor: '#E5E7EB',
      };
    case 'Payment Confirmed':
      return {
        ...baseStyle,
        background: '#FEF3C7',
        color: '#92400E',
        borderColor: '#FCD34D',
      };
    case 'Payment Failed':
    case 'Cancelled':
      return {
        ...baseStyle,
        background: '#FEF2F2',
        color: '#B91C1C',
        borderColor: '#FECACA',
      };
    default:
      return {
        ...baseStyle,
        background: '#F3F4F6',
        color: '#6B7280',
        borderColor: '#E5E7EB',
      };
  }
};

export function OrderCard({ order: o, onView, onUpdate, staffMode = false, onTogglePacked }: OrderCardProps) {
  const [busy, setBusy] = React.useState(false);
 const TRACKING_CARD_THEME: Record<string, {
  bg: string; border: string; text: string; muted: string;
  badgeBg: string; badgeCol: string; badgeBorder: string;
}> = {
  'Payment Confirmed':    { bg: T.white,   border: T.grey3,   text: T.black, muted: T.grey1, badgeBg: T.grey5, badgeCol: T.grey1,   badgeBorder: T.grey3  },
  'Delivery in progress': { bg: '#DCFCE7', border: '#86EFAC', text: T.black, muted: '#166534', badgeBg: T.white, badgeCol: '#166534', badgeBorder: '#86EFAC' },
  'Delivered':             { bg: '#DBEAFE', border: '#93C5FD', text: T.black, muted: '#1D4ED8', badgeBg: T.white, badgeCol: '#1D4ED8', badgeBorder: '#93C5FD' },
  'Payment Failed':        { bg: '#FEF2F2', border: '#FECACA', text: T.black, muted: '#B91C1C', badgeBg: T.white, badgeCol: '#B91C1C', badgeBorder: '#FECACA' },
  'Cancelled':             { bg: '#FEF2F2', border: '#FECACA', text: T.black, muted: '#B91C1C', badgeBg: T.white, badgeCol: '#B91C1C', badgeBorder: '#FECACA' },
};
  const baseTheme = TRACKING_CARD_THEME[o.tracking_status] || {
    bg: T.white, border: T.grey3, text: T.black, muted: T.grey1,
    badgeBg: T.grey5, badgeCol: T.grey1, badgeBorder: T.grey3,
  };
  const isPacked = !!(o as any).packed_at;
  const canPack  = staffMode && o.status !== 'cancelled' && o.tracking_status !== 'Payment Failed';
  const isDelivered =
    o.tracking_status === 'Delivered' ||
    String(o.status).toLowerCase() === 'delivered';
  // Delivered is terminal: it always beats the packed (green) theme
  const theme = isDelivered
    ? TRACKING_CARD_THEME['Delivered']
    : isPacked
      ? { bg: '#D1FAE5', border: '#10B981', text: T.black, muted: '#047857', badgeBg: T.white, badgeCol: '#047857', badgeBorder: '#10B981' }
      : baseTheme;
  const items = parseItemsSnapshot(o.items_snapshot);
  const preview = items.slice(0, 3);

  return (
    <div
      className="order-card order-card-clickable"
      data-theme={isDelivered ? 'delivered' : isPacked ? 'packed' : 'base'}
      onClick={() => onView(o)}
      style={{ background: theme.bg, border: `1px solid ${theme.border}`, borderRadius: 14, padding: '16px 20px', transition: 'background 0.2s, border-color 0.2s' }}
    >
      <div className="order-card-inner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14 }}>

        {/* ── Left ── */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Top row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 16, color: theme.text }}>
              Order #{o.order_number || o.id}
            </span>
            {isPacked && (
              <span style={{ fontFamily: 'Jost,sans-serif', fontSize: 10, fontWeight: 700, borderRadius: 20, padding: '2px 9px', background: '#10B981', color: '#fff' }}>✓ Packed</span>
            )}
            <span style={getStatusStyle(o.tracking_status)}>
              <img src={TRACKING_ICON[o.tracking_status] || deliveryIcon} alt="" style={{ width: 11, height: 11, verticalAlign: 'middle', marginRight: 4 }} />{o.tracking_status}
            </span>
          </div>

          {/* Meta */}
          <div className="order-meta-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px,1fr))', gap: 4, marginBottom: preview.length > 0 ? 12 : 0 }}>
            <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 12, color: theme.text, display: 'flex', alignItems: 'center', gap: 5 }}>
              <img src={userIcon} alt="" style={{ width: 12, height: 12, flexShrink: 0 }} /><strong>{o.customer_name || 'Unknown'}</strong>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 11, color: theme.muted, display: 'flex', alignItems: 'center', gap: 5 }}>
                <img src={emailIcon} alt="" style={{ width: 12, height: 12, flexShrink: 0 }} />
                {o.customer_email
                  ? <a href={`mailto:${o.customer_email}`} onClick={e => e.stopPropagation()} style={{ color: theme.text, textDecoration: 'underline' }}>{o.customer_email}</a>
                  : '—'}
              </div>
              {o.member_tier && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <DotLottieReact
                    src={MEMBER_TIER_THEME[o.member_tier].lottie}
                    loop
                    autoplay
                    style={{ width: 16, height: 16, flexShrink: 0 }}
                  />
                  <span style={{
                    fontFamily: 'Jost,sans-serif', fontSize: 9, fontWeight: 700,
                    letterSpacing: '1.5px', textTransform: 'uppercase',
                    color: MEMBER_TIER_THEME[o.member_tier].color,
                  }}>
                    {o.member_tier} Member
                  </span>
                </div>
              )}
            </div>
            <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 11, color: theme.muted, display: 'flex', alignItems: 'center', gap: 5 }}>
              <img src="/orders/mobile.png" alt="" style={{ width: 12, height: 12, flexShrink: 0 }} />{o.mpesa_phone
                ? <a href={`tel:${o.mpesa_phone}`} onClick={e => e.stopPropagation()} style={{ color: theme.text, textDecoration: 'underline' }}>{o.mpesa_phone}</a>
                : '—'}
            </div>
            {o.mpesa_receipt && (
              <div
                onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(o.mpesa_receipt); }}
                title="Click to copy"
                style={{ fontFamily: 'Jost,sans-serif', fontSize: 11, color: T.grey1, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <img src={billIcon} alt="" style={{ width: 12, height: 12, verticalAlign: 'middle', marginRight: 5 }} /><strong style={{ color: '#166534' }}>{o.mpesa_receipt}</strong>
                <span style={{ fontSize: 9, color: T.grey2, background: T.grey5, border: `1px solid ${T.grey3}`, borderRadius: 4, padding: '1px 5px' }}>copy</span>
              </div>
            )}
            <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 10, color: theme.muted, display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
              <img src={timeIcon} alt="" style={{ width: 10, height: 10, flexShrink: 0 }} />{new Date(o.created_at).toLocaleString('en-KE')}
            </div>
          </div>

          {/* Item previews */}
          {preview.length > 0 && (
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
              {preview.map((item: any, i: number) => {
                const imgSrc = item.image_url || item.imageUrl || item.image || null;
                const name   = item.name || item.product_name || `Item ${i + 1}`;
                const color  = item.selected_color || item.color || null;
                const size   = item.selected_size  || item.size  || null;
                return (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'center', gap: 7,
                    background: T.grey5, border: `1px solid ${T.grey3}`,
                    borderRadius: 9, padding: '5px 9px 5px 5px', maxWidth: 200,
                  }}>
                    <div style={{ width: 32, height: 32, borderRadius: 7, overflow: 'hidden', flexShrink: 0, background: T.grey4 }}>
                      {imgSrc
                        ? <img src={imgSrc} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={e => { (e.target as HTMLImageElement).src = `https://placehold.co/32x32/F0F0F0/0A0A0A?text=📦`; }}/>
                        : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>📦</div>
                      }
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontFamily: 'Jost,sans-serif', fontSize: 11, fontWeight: 600, color: T.black, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 110 }}>{name}</div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 2, flexWrap: 'wrap' }}>
                        {color && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                            <div style={{ width: 7, height: 7, borderRadius: '50%', background: color, border: '1px solid rgba(0,0,0,0.1)', flexShrink: 0 }}/>
                            <span style={{ fontFamily: 'Jost,sans-serif', fontSize: 9, color: T.grey1 }}>{color}</span>
                          </div>
                        )}
                        {size && <span style={{ fontFamily: 'Jost,sans-serif', fontSize: 9, fontWeight: 700, color: T.grey1 }}>/ {size}</span>}
                        {item.quantity > 1 && <span style={{ fontFamily: 'Jost,sans-serif', fontSize: 9, color: T.grey1 }}>× {item.quantity}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
              {items.length > 3 && (
                <span style={{ fontFamily: 'Jost,sans-serif', fontSize: 11, color: T.grey1, fontWeight: 600 }}>+{items.length - 3} more</span>
              )}
            </div>
          )}
        </div>

        {/* ── Right ── */}
        <div className="order-card-right" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, flexShrink: 0 }}>
          <div style={{ fontFamily: "'Cormorant Garamond',serif", fontWeight: 700, fontSize: 20, color: theme.text }}>
            KSh {Number(o.total).toLocaleString()}
          </div>
          <div style={{ display: 'flex', gap: 7 }}>
            <button
              className="btn btn-secondary"
              style={{ background: T.grey5, color: T.black, border: `1px solid ${T.grey3}`, fontSize: 11, padding: '7px 12px' }}
              onClick={e => { e.stopPropagation(); onView(o); }}
            >👁 Details</button>
            {staffMode ? (
              canPack && (
                <button
                  className="btn"
                  disabled={busy}
                  title={isPacked ? 'Packed - click to undo' : 'Mark as packed'}
                  style={{
                    background: isPacked ? '#10B981' : T.white,
                    color:      isPacked ? T.white   : T.black,
                    border: '1.5px solid ' + (isPacked ? '#10B981' : T.black),
                    padding: '7px 14px', fontWeight: 700, fontSize: 12,
                  }}
                  onClick={async e => {
                    e.stopPropagation();
                    setBusy(true);
                    try { await onTogglePacked?.(o); } finally { setBusy(false); }
                  }}
                >{isPacked ? '✓ Packed' : '✓ Mark packed'}</button>
              )
            ) : (
              <button
                className="btn btn-primary"
                style={{ background: T.black, color: T.white, padding: '7px 12px', fontWeight: 700, fontSize: 11 }}
                onClick={e => { e.stopPropagation(); onUpdate(o); }}
              >✏ Update</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}