import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { ChevronDown } from 'lucide-react-native';

import { Input, Text } from '@/components/ui';
import { paymentMethodLabel } from '@/lib/payment';
import { tipFromReceived, type SettlePlan, type TipMethod } from '@/lib/tips';
import { tint, useTheme } from '@/theme';

type Money = (amount: number) => string;

/** How long the amount box takes to slide open or shut. */
const FOLD_MS = 200;

/**
 * "How much did you receive?" — shown under the payment method when the
 * owner records tips for it. Mirrors the web's TipEntry.
 *
 * The cashier types what they KEPT (after any change given back); whatever is
 * above the bill is the tip. Leaving it blank means exactly the bill, so a
 * payment without a tip is still one tap.
 *
 * It starts closed, as one line with its name on it (the owner's choice,
 * 2026-12-29): most payments are exactly the bill, and then there is nothing
 * here to fill in. A tap slides the box open, and another slides it shut.
 * Closed again with an amount typed, the line still says what that amount
 * comes to, so a tip or a shortfall is never hidden.
 *
 * The slide: the field and its line stay mounted inside a strip that is cut
 * off at a height going from nothing to their own measured height, so what is
 * under the box moves with it and does not jump.
 */
export function AmountReceived({
  total,
  method,
  value,
  onChange,
  money,
}: {
  total: number;
  method: TipMethod;
  value: string;
  onChange: (text: string) => void;
  money: Money;
}) {
  const theme = useTheme();
  const { tip, short, blank } = tipFromReceived(total, value);
  const [open, setOpen] = useState(false);
  /** 0 shut, 1 open, and everything between while it moves. */
  const fold = useSharedValue(0);
  /** The height of what is inside, as laid out. */
  const bodyHeight = useSharedValue(0);
  const field = useRef<TextInput>(null);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    fold.value = withTiming(next ? 1 : 0, { duration: FOLD_MS });
    // Opened to type in: the keyboard comes up with it, and goes with it.
    if (next) field.current?.focus();
    else field.current?.blur();
  };

  const stripStyle = useAnimatedStyle(() => ({
    height: bodyHeight.value * fold.value,
    opacity: fold.value,
  }));
  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${fold.value * 180}deg` }],
  }));

  const label = `Amount received in ${paymentMethodLabel(method).toLowerCase()}`;
  const neutral = blank
    ? 'What you kept, after any change. Anything above the bill is recorded as a tip.'
    : 'Exactly the bill. No tip.';
  const color = short > 0 ? theme.colors.destructive : theme.colors.success;

  return (
    <View style={[styles.fold, { borderColor: theme.colors.border, borderRadius: theme.radius.md }]}>
      <Pressable
        onPress={toggle}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        style={styles.line}
      >
        <Text variant="smallMedium" style={styles.head}>
          {label}
        </Text>
        <View style={styles.headEnd}>
          {!open && (short > 0 || tip > 0) ? (
            <Text variant="caption" style={{ color }}>
              {short > 0 ? `Short by ${money(short)}` : `Tip ${money(tip)}`}
            </Text>
          ) : null}
          <Animated.View style={arrowStyle}>
            <ChevronDown size={16} color={theme.colors.mutedForeground} />
          </Animated.View>
        </View>
      </Pressable>
      {/* Shut, it is out of reach: of a finger, and of a screen reader. */}
      <Animated.View
        style={[styles.strip, stripStyle]}
        pointerEvents={open ? 'auto' : 'none'}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      >
        <View
          style={styles.body}
          onLayout={(e) => {
            bodyHeight.value = e.nativeEvent.layout.height;
          }}
        >
          <Input
            ref={field}
            accessibilityLabel={label}
            // What the line under the box says, for a screen reader on the field.
            accessibilityHint={
              short > 0
                ? `Less than the bill by ${money(short)}`
                : tip > 0
                  ? `Tip, not counted in sales: ${money(tip)}`
                  : neutral
            }
            keyboardType="decimal-pad"
            placeholder={String(total)}
            value={value}
            onChangeText={onChange}
          />
          {short > 0 || tip > 0 ? (
            <View style={styles.line}>
              <Text variant="caption" style={{ color }}>
                {short > 0 ? 'Less than the bill by' : 'Tip, not counted in sales'}
              </Text>
              <Text
                variant="caption"
                style={[{ color }, short > 0 ? null : { fontFamily: theme.fontFamily.bodyMedium }]}
              >
                {money(short > 0 ? short : tip)}
              </Text>
            </View>
          ) : (
            <Text variant="caption" color="mutedForeground">
              {neutral}
            </Text>
          )}
        </View>
      </Animated.View>
    </View>
  );
}

/**
 * The bottom line of the split boxes once they add up to more than the bill:
 * the extra is a tip, and the cashier says which method it came by. Only
 * methods the owner records tips for, and that received at least that much,
 * are offered.
 */
export function SplitTipPicker({
  plan,
  onPick,
  money,
}: {
  plan: SettlePlan;
  onPick: (method: TipMethod) => void;
  money: Money;
}) {
  const theme = useTheme();
  if (plan.tip <= 0) return null;

  const rule = {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    paddingTop: theme.spacing.sm,
  };

  if (!plan.eligible.length) {
    return (
      <View style={rule}>
        <Text variant="caption" style={{ color: theme.colors.destructive }}>
          {money(plan.tip)} over the bill, more than any one amount. Check the figures.
        </Text>
      </View>
    );
  }

  return (
    <View style={[rule, { gap: theme.spacing.sm }]}>
      <View style={styles.line}>
        <Text variant="caption" style={{ color: theme.colors.success }}>
          Tip, not counted in sales
        </Text>
        <Text
          variant="caption"
          style={{ color: theme.colors.success, fontFamily: theme.fontFamily.bodyMedium }}
        >
          {money(plan.tip)}
        </Text>
      </View>
      <View style={styles.pickRow}>
        <Text variant="caption" color="mutedForeground">
          Tip came by
        </Text>
        {plan.eligible.map((method) => {
          const active = plan.tipMethod === method;
          return (
            <Pressable
              key={method}
              onPress={() => onPick(method)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={`Tip came by ${paymentMethodLabel(method).toLowerCase()}`}
              accessibilityState={{ selected: active }}
              style={[
                styles.pick,
                {
                  borderRadius: theme.radius.sm,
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
    </View>
  );
}

const styles = StyleSheet.create({
  // The same box the split editor sits in, so the two read as one family.
  // No gap of its own: shut, it is its one line and nothing under it.
  fold: { borderWidth: 1, padding: 12 },
  // What slides: cut off at the height it has reached.
  strip: { overflow: 'hidden' },
  // Laid out at its full height whatever the strip shows, so it can be measured.
  body: { position: 'absolute', left: 0, right: 0, top: 0, paddingTop: 8, gap: 8 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  // The closed box's one line: its name, then what a typed amount comes to.
  head: { flexShrink: 1 },
  headEnd: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pickRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  pick: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
});
