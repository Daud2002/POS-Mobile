import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { AlertTriangle, X } from 'lucide-react-native';

import { useAuth } from '@/app/providers/AuthProvider';
import type { AppUser } from '@/api/types';
import { Text } from '@/components/ui/Text';
import { effectiveRoleOf } from '@/lib/roles';
import { subscriptionAlert, subscriptionMessage } from '@/lib/subscription';
import { useSubscriptionNotice } from '@/lib/subscriptionNotice';
import { tint, useTheme } from '@/theme';

/** Who is told about renewal: the owner, and the supervisor who stands in for them. */
export function seesSubscriptionBanner(user: AppUser | null | undefined): boolean {
  if (!user || user.impersonatedBy) return false;
  const role = effectiveRoleOf(user);
  return role === 'store_owner' || role === 'restaurant_owner' || role === 'supervisor';
}

/**
 * The renewal warning: amber from three days before the subscription lapses,
 * red from the day before, through the grace day. Renders nothing while the
 * store is paid up, has no expiry recorded, or the viewer is not the owner or
 * a supervisor. Shown at the top of every Screen; the cross hides it until
 * the app restarts or a dashboard is opened again.
 */
export function SubscriptionBanner({
  style,
  outerStyle,
}: {
  style?: StyleProp<ViewStyle>;
  /** A wrapper drawn only when the banner is, so its spacing vanishes with it. */
  outerStyle?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const { user } = useAuth();
  const hidden = useSubscriptionNotice((state) => state.hidden);
  const hide = useSubscriptionNotice((state) => state.hide);
  if (hidden || !seesSubscriptionBanner(user)) return null;

  const alert = subscriptionAlert(user?.subscriptionExpiresAt);
  const message = subscriptionMessage(alert);
  if (!message) return null;

  const color = alert.level === 'critical' ? theme.colors.destructive : theme.colors.warning;

  const banner = (
    <View
      accessibilityRole="alert"
      style={[
        styles.container,
        {
          backgroundColor: tint(color, 0.1),
          borderColor: tint(color, 0.4),
          borderRadius: theme.radius.md,
        },
        style,
      ]}
    >
      <AlertTriangle size={16} color={color} />
      <Text variant="smallMedium" style={{ color, flex: 1 }}>
        {message}
      </Text>
      <Pressable
        onPress={hide}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Hide this notice"
      >
        <X size={16} color={color} />
      </Pressable>
    </View>
  );
  return outerStyle ? <View style={outerStyle}>{banner}</View> : banner;
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
