import { StyleSheet, View } from 'react-native';
import { AlertTriangle, FlaskConical } from 'lucide-react-native';

import { Button, Text, useToast } from '@/components/ui';
import { fiscalAlert, type FiscalStatus } from '@/lib/fiscal';
import { tint, useTheme } from '@/theme';

/** What the cashier should know about PRA right now. Renders nothing when all is well. */
export function FiscalBanner({
  status,
  onRetry,
  retrying,
}: {
  status: FiscalStatus;
  onRetry: () => Promise<void>;
  retrying: boolean;
}) {
  const theme = useTheme();
  const toast = useToast();
  const alert = fiscalAlert(status);
  if (!alert) return null;

  const color =
    alert.tone === 'danger'
      ? theme.colors.destructive
      : alert.tone === 'warning'
        ? theme.colors.warning
        : theme.colors.info;
  const Icon = alert.tone === 'info' ? FlaskConical : AlertTriangle;

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.box,
        { backgroundColor: tint(color, 0.1), borderColor: tint(color, 0.4), borderRadius: theme.radius.md },
      ]}
    >
      <Icon size={16} color={color} />
      <Text variant="caption" style={{ color, flex: 1 }}>
        {alert.text}
      </Text>
      {alert.retry && (
        <Button
          size="sm"
          variant="outline"
          label="Send now"
          loading={retrying}
          onPress={() => {
            onRetry().catch((e: Error) => toast.error(e?.message || 'Could not reach the server'));
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
});
