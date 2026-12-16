import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { fiscalPreview, type FiscalStatus } from '@/lib/fiscal';
import { paymentMethodLabel } from '@/lib/payment';
import { tint, useTheme } from '@/theme';

const METHODS = ['cash', 'card', 'online', 'partial'] as const;

/** The four ways to pay, as one row. `value` is '' until one is chosen. */
export function PaymentMethodPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (method: string) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: theme.spacing.sm, opacity: disabled ? 0.5 : 1 }}>
      {METHODS.map((method) => {
        const active = value === method;
        return (
          <Pressable
            key={method}
            onPress={() => onChange(method)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled }}
            style={[
              styles.pill,
              {
                borderRadius: theme.radius.md,
                borderColor: active ? theme.colors.primary : theme.colors.border,
                backgroundColor: active ? tint(theme.colors.primary, 0.1) : 'transparent',
              },
            ]}
          >
            <Text variant="caption">{paymentMethodLabel(method)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The tax and total of a bill at a restaurant that reports to PRA.
 *
 * Until the cashier picks a payment method the total is not known, so both
 * are shown: it is what they tell a customer who asks before deciding.
 */
export function FiscalTotals({
  status,
  method,
  bill,
  format,
}: {
  status: FiscalStatus;
  method: string;
  bill: { lines: number[]; discount: number; deliveryCharge: number };
  format: (amount: number) => string;
}) {
  const row = (label: string, amount: number, strong = false) => (
    <View style={styles.row}>
      <Text variant={strong ? 'bodySemibold' : 'caption'} color={strong ? undefined : 'mutedForeground'}>
        {label}
      </Text>
      <Text variant={strong ? 'bodySemibold' : 'body'}>{format(amount)}</Text>
    </View>
  );

  const chosen = fiscalPreview(status, method, bill);
  if (chosen) {
    return (
      <>
        {row(
          status.pricesIncludeTax ? `Includes sales tax (${chosen.rate}%)` : `Sales tax (${chosen.rate}%)`,
          chosen.tax,
        )}
        {row('Total', chosen.total, true)}
      </>
    );
  }

  const cash = fiscalPreview(status, 'cash', bill);
  const card = fiscalPreview(status, 'card', bill);
  if (!cash || !card) return null;
  return (
    <>
      {row('Total if cash', cash.total, true)}
      {row('Total if card or online', card.total, true)}
      <Text variant="caption" color="mutedForeground">
        Sales tax is {cash.rate}% in cash and {card.rate}% by card or online.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  pill: { flex: 1, borderWidth: 1, paddingVertical: 10, alignItems: 'center' },
});
