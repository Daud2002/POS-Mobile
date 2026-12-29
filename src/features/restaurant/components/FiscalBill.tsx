import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';

import { Text } from '@/components/ui';
import type { Slips } from '@/lib/billPapers';
import { fiscalPreview, type FiscalStatus } from '@/lib/fiscal';
import { paymentMethodLabel } from '@/lib/payment';
import { tint, useTheme } from '@/theme';

// One method for the whole bill: split payments left the till on 2026-12-23.
const METHODS = ['cash', 'card', 'online'] as const;

/**
 * The three ways to pay, as one row.
 *
 * `allowed` narrows it once a bill is printed for one way of paying: the
 * others stay on screen, greyed out, so the cashier can see why.
 */
export function PaymentMethodPicker({
  value,
  onChange,
  disabled,
  allowed,
}: {
  value: string;
  onChange: (method: string) => void;
  disabled?: boolean;
  allowed?: string[] | null;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: theme.spacing.sm, opacity: disabled ? 0.5 : 1 }}>
      {METHODS.map((method) => {
        const active = value === method;
        const off = disabled || (!!allowed && !allowed.includes(method));
        return (
          <Pressable
            key={method}
            onPress={() => onChange(method)}
            disabled={off}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled: off }}
            style={[
              styles.pill,
              {
                borderRadius: theme.radius.md,
                borderColor: active ? theme.colors.primary : theme.colors.border,
                backgroundColor: active ? tint(theme.colors.primary, 0.1) : 'transparent',
                opacity: off && !disabled ? 0.4 : 1,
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
 * The tax and total of a bill at a restaurant that reports to PRA, for the
 * payment method that is ticked. The till always has one ticked (cash, until
 * the cashier says otherwise), so there is one total to read out.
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
  const chosen = fiscalPreview(status, method || 'cash', bill);
  if (!chosen) return null;

  const row = (label: string, amount: number, strong = false) => (
    <View style={styles.row}>
      <Text variant={strong ? 'bodySemibold' : 'caption'} color={strong ? undefined : 'mutedForeground'}>
        {label}
      </Text>
      <Text variant={strong ? 'bodySemibold' : 'body'}>{format(amount)}</Text>
    </View>
  );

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

const SLIP_OPTIONS: { key: keyof Slips; label: string }[] = [
  { key: 'kitchen', label: 'Kitchen receipt' },
  { key: 'counter', label: 'Counter receipt' },
];

/**
 * The two tick boxes above the till's print button.
 *
 * Ticked, the button prints those slips and the order stays open: nothing is
 * paid and nothing goes to PRA. With neither ticked the button prints the
 * customer's bill, which takes the payment and closes the order.
 */
export function SlipPicker({
  value,
  onChange,
  disabled,
}: {
  value: Slips;
  onChange: (slips: Slips) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: theme.spacing.sm, opacity: disabled ? 0.5 : 1 }}>
      {SLIP_OPTIONS.map((option) => {
        const ticked = value[option.key];
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange({ ...value, [option.key]: !ticked })}
            disabled={disabled}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked, disabled }}
            accessibilityLabel={option.label}
            style={[
              styles.slip,
              {
                borderRadius: theme.radius.md,
                borderColor: ticked ? theme.colors.primary : theme.colors.border,
                backgroundColor: ticked ? tint(theme.colors.primary, 0.1) : 'transparent',
              },
            ]}
          >
            <View
              style={[
                styles.box,
                {
                  borderColor: ticked ? theme.colors.primary : theme.colors.mutedForeground,
                  backgroundColor: ticked ? theme.colors.primary : 'transparent',
                },
              ]}
            >
              {ticked ? <Check size={12} color={theme.colors.primaryForeground} /> : null}
            </View>
            <Text variant="caption" style={{ flexShrink: 1 }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  pill: { flex: 1, borderWidth: 1, paddingVertical: 10, alignItems: 'center' },
  slip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, paddingVertical: 10, paddingHorizontal: 10,
  },
  box: { width: 18, height: 18, borderWidth: 1.5, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
});
