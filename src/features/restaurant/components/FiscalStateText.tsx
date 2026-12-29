import { Text } from '@/components/ui';
import { fiscalStateLabel, type FiscalStatus } from '@/lib/fiscal';
import { useTheme } from '@/theme';

/** Where one bill stands with PRA. Nothing at a restaurant that does not report. */
export function FiscalStateText({
  status,
  order,
}: {
  status: FiscalStatus;
  order: Parameters<typeof fiscalStateLabel>[1];
}) {
  const theme = useTheme();
  const state = fiscalStateLabel(status, order);
  if (!state) return null;
  const color = {
    success: theme.colors.success,
    warning: theme.colors.warning,
    danger: theme.colors.destructive,
    muted: theme.colors.mutedForeground,
  }[state.tone];
  return (
    <Text variant="caption" style={{ color }}>
      {state.label.includes('PRA') ? state.label : `PRA: ${state.label}`}
    </Text>
  );
}
