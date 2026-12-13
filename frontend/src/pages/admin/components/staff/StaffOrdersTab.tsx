import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import type { Order } from '../../types';
import { T } from '../../constants';
import { authH } from '../../utils';
import { OrdersTab } from '../orders/OrdersTab';
interface Props {
  onView:    (o: Order) => void;
  showToast: (msg: string, type?: 'ok' | 'err') => void;
}
export function StaffOrdersTab({ onView, showToast }: Props) {
  const [orders,  setOrders]  = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const res = await axios.get('/api/staff/orders', authH());
      setOrders(res.data);
    } catch {
      showToast('Could not load orders', 'err');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);   // pick up new orders / teammates' ticks
    return () => clearInterval(t);
  }, [load]);
  const togglePacked = async (o: Order) => {
    const next = !(o as any).packed_at;
    try {
      const res = await axios.patch(`/api/staff/orders/${o.id}/packed`, { packed: next }, authH());
      setOrders(prev => prev.map(x =>
        x.id === o.id ? ({ ...x, packed_at: res.data.packed_at, packed_by: res.data.packed_by } as Order) : x
      ));
      showToast(next ? '✓ Marked as packed' : 'Packed mark removed');
    } catch (e: any) {
      showToast(e?.response?.data?.msg || 'Could not update order', 'err');
    }
  };
  if (loading) {
    return <p style={{ fontFamily: 'Jost,sans-serif', color: T.grey1, fontSize: 13 }}>Loading orders…</p>;
  }
  return (
    <OrdersTab
      orders={orders}
      stats={null}
      onView={onView}
      onUpdate={() => {}}
      staffMode
      onTogglePacked={togglePacked}
    />
  );
}