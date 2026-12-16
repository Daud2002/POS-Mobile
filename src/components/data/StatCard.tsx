import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

export type StatTone = 'primary' | 'accent' | 'info' | 'warning' | 'destructive';

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: ReactNode;
  /** Icon chip color. Varying tones across a stat row keeps it scannable. */
  tone?: StatTone;
  /** Colours the figure itself: a profit reads green, a loss red. Plain figures stay neutral. */
  valueTone?: 'positive' | 'negative' | 'neutral';
  trend?: { value: string; positive: boolean };
  loading?: boolean;
  /**
   * Rendered across the bottom of the card, under the figure — e.g. a
   * breakdown that opens. Held back while `loading`, like the figure it
   * belongs to.
   */
  footer?: ReactNode;
}

/**
 * Steps the figure down as it gets longer. A phone's card holds about eight
 * digits at full size, and "Rs86750…." is not a figure anyone can use.
 * `adjustsFontSizeToFit` then covers large system fonts and longer currencies.
 */
function sizeToFit(value: string): { fontSize: number; lineHeight: number } | undefined {
  if (value.length <= 8) return undefined;
  if (value.length <= 10) return { fontSize: 22, lineHeight: 34 };
  if (value.length <= 12) return { fontSize: 18, lineHeight: 34 };
  return { fontSize: 15, lineHeight: 34 };
}

/**
 * Dashboard KPI card. The icon chip takes a per-stat tone (info blue for
 * orders, violet for products, amber for low stock…) so a row of four stats
 * doesn't read as one undifferentiated block of green.
 */
export function StatCard({
  title,
  value,
  subtitle,
  icon,
  tone = 'primary',
  valueTone = 'neutral',
  trend,
  loading = false,
  footer,
}: StatCardProps) {
  const theme = useTheme();
  const toneColor = theme.colors[tone];
  const valueColor =
    valueTone === 'positive'
      ? theme.colors.success
      : valueTone === 'negative'
        ? theme.colors.destructive
        : theme.colors.foreground;

  return (
    <Card padding="lg" style={styles.card}>
      <View style={[styles.header, { gap: theme.spacing.md }]}>
        <View
          style={[
            styles.iconChip,
            {
              borderRadius: theme.radius.md,
              backgroundColor: theme.tint(toneColor, 0.12),
            },
          ]}
        >
          {icon}
        </View>

        {trend ? (
          <View
            style={{
              backgroundColor: theme.tint(
                trend.positive ? theme.colors.success : theme.colors.destructive,
                0.1,
              ),
              borderRadius: theme.radius.full,
              paddingHorizontal: 8,
              paddingVertical: 3,
            }}
          >
            <Text
              variant="caption"
              style={{
                color: trend.positive ? theme.colors.success : theme.colors.destructive,
              }}
            >
              {trend.positive ? '↑' : '↓'} {trend.value}
            </Text>
          </View>
        ) : null}
      </View>

      {loading ? (
        <Skeleton width="70%" height={26} style={{ marginTop: theme.spacing.md }} />
      ) : (
        <Text
          variant="display"
          style={{ marginTop: theme.spacing.md, color: valueColor, ...sizeToFit(value) }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {value}
        </Text>
      )}

      <Text
        variant="caption"
        color="mutedForeground"
        style={{ marginTop: theme.spacing.xxs }}
      >
        {title}
        {subtitle ? ` · ${subtitle}` : ''}
      </Text>

      {footer && !loading ? (
        <View
          style={[
            styles.footer,
            {
              marginTop: theme.spacing.md,
              paddingTop: theme.spacing.sm,
              borderTopColor: theme.colors.border,
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 150 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconChip: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
});
