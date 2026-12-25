import { Text, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { formatMoney } from '@/lib/utils';
import type { StopExtra } from '@/lib/api/types';

/** Whether an extra is already paid, or its cash has to be taken at the door. */
function paymentBadge(extra: StopExtra) {
  if (extra.cash_to_collect != null && extra.cash_to_collect > 0) {
    return <Badge label={`COLLECT ${formatMoney(extra.cash_to_collect)}`} variant="warning" />;
  }
  return <Badge label={extra.payment_state === 'cash_collected' ? 'CASH TAKEN' : 'PAID'} variant="success" />;
}

/** Food bought on top of the plan meal. It is handed over with the box, never on its own. */
export function StopExtras({ extras }: { extras: StopExtra[] }) {
  return (
    <View className="gap-2 rounded-2xl border-2 border-brand-500 bg-brand-50 p-3">
      <Text className="text-xs font-black uppercase tracking-wider text-brand-700" accessibilityRole="header">
        ➕ Extra items: hand over with the meal
      </Text>
      {extras.map((extra) => (
        <View key={extra.order_id} className="gap-1.5 rounded-xl border border-border bg-surface p-2.5">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text className="text-xs font-bold text-text-muted">Order {extra.order_number}</Text>
            {paymentBadge(extra)}
          </View>
          {extra.items.map((item, index) => (
            <View key={`${item.name}-${index}`} className="flex-row items-center justify-between gap-2">
              <Text className="flex-1 text-sm font-bold text-text-primary">{item.name}</Text>
              <Text className="text-sm font-black text-brand-700">×{item.quantity}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
