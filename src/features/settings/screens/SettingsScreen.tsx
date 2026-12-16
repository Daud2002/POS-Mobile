import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ChevronRight,
  LogOut,
  Lock,
  Monitor,
  Moon,
  Printer,
  Server,
  ShieldCheck,
  Sun,
  UserX,
} from 'lucide-react-native';
import Constants from 'expo-constants';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { RootStackParamList } from '@/app/navigation/types';
import { useAuth } from '@/app/providers/AuthProvider';
import { serverLabel } from '@/lib/connection/qr';
import { useConnection } from '@/lib/connection/useConnection';
import { DELETE_ACCOUNT_URL, PRIVACY_URL, openPage } from '@/lib/legal';
import { effectiveRoleOf } from '@/lib/roles';
import { assetUrl } from '@/api/client';
import { Screen } from '@/components/layout/Screen';
import { SectionHeader } from '@/components/layout/SectionHeader';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FilterPillRow } from '@/components/ui/FilterPill';
import { Text } from '@/components/ui/Text';
import { usePrinterStore } from '@/features/printing/store/printer.store';
import { ThemeMode, useTheme, useThemeMode } from '@/theme/ThemeProvider';

import { SettingsRow } from '../components/SettingsRow';

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

const THEME_ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

/**
 * Profile, printer, appearance and sign-out.
 *
 * The web Settings page is read-only — its Password tab is a static notice
 * saying "Password management is currently handled by your administrator", and
 * its Store tab is gated on a `manager` role that no longer exists, so it never
 * renders. Change Password is real here (and has been added to the web app too).
 */
export function SettingsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, logout } = useAuth();
  const { mode, setMode } = useThemeMode();
  const printer = usePrinterStore((state) => state.profile);
  // Everyone except a restaurant waiter has a reason to bind a printer.
  const canPrint = effectiveRoleOf(user) !== 'waiter';
  const connection = useConnection();
  // Store servers are a restaurant feature; anyone already paired still needs
  // the row to check or forget it.
  const showStoreServer = user?.accountType === 'restaurant' || !!connection.registered;
  const storeServerDescription = !connection.registered
    ? 'Not set up · keep working without internet'
    : connection.mode === 'store'
      ? `Connected · ${serverLabel(connection.baseUrl)}`
      : connection.mode === 'unreachable'
        ? `Can't reach · ${serverLabel(connection.registered.baseUrl)}`
        : 'Using the cloud · used when in the shop';

  const [confirmLogout, setConfirmLogout] = useState(false);
  const [logoBroken, setLogoBroken] = useState(false);

  const ThemeIcon = THEME_ICONS[mode];

  const roleLabel =
    user?.role === 'store_owner'
      ? 'Store Owner'
      : user?.role === 'employee'
        ? 'Cashier'
        : (user?.role ?? '');

  return (
    <Screen scrollable>
      <SectionHeader title="Settings" subtitle="Manage your account and device" />

      <Card padding="xl">
        <View style={[styles.profile, { gap: theme.spacing.lg }]}>
          <Avatar name={user?.name} size={52} />
          <View style={{ flex: 1 }}>
            <Text variant="h2" numberOfLines={1}>
              {user?.name ?? 'Account'}
            </Text>
            <Text variant="small" color="mutedForeground" numberOfLines={1}>
              {user?.email}
            </Text>
            <Text
              variant="caption"
              style={{ color: theme.colors.primary, marginTop: theme.spacing.xxs }}
            >
              {roleLabel}
            </Text>
          </View>
        </View>

        {/*
          Which store this device is signed into — the quickest confirmation on
          a shared handset. Read-only here: uploading a logo needs an image
          picker, which would require adding expo-image-picker and a native
          rebuild, so it stays a web-only action for now.
        */}
        {user?.storeName ? (
          <View
            style={[
              styles.storeRow,
              { borderTopColor: theme.colors.border, marginTop: theme.spacing.lg },
            ]}
          >
            {user.logoUrl && !logoBroken ? (
              <Image
                source={{ uri: assetUrl(user.logoUrl) }}
                style={styles.logo}
                resizeMode="contain"
                // A logo whose file is gone shows the plain tile, not a blank.
                onError={() => setLogoBroken(true)}
              />
            ) : (
              <View style={[styles.logo, { backgroundColor: theme.colors.muted }]} />
            )}
            <View style={{ flex: 1 }}>
              <Text variant="smallMedium" numberOfLines={1}>
                {user.storeName}
              </Text>
              <Text variant="caption" color="mutedForeground">
                {user.accountType === 'restaurant' ? 'Restaurant' : 'Store'}
              </Text>
            </View>
          </View>
        ) : null}
      </Card>

      <View style={{ gap: theme.spacing.md }}>
        <Text variant="overline" color="mutedForeground">
          Account
        </Text>

        <Card padding="none">
          <SettingsRow
            icon={<Lock size={18} color={theme.colors.accent} />}
            color={theme.colors.accent}
            label="Change Password"
            description="Update the password you sign in with"
            onPress={() => navigation.navigate('ChangePassword')}
            trailing={<ChevronRight size={18} color={theme.colors.mutedForeground} />}
          />
        </Card>
      </View>

      {showStoreServer && (
        <View style={{ gap: theme.spacing.md }}>
          <Text variant="overline" color="mutedForeground">
            Shop network
          </Text>

          <Card padding="none">
            <SettingsRow
              icon={
                <Server
                  size={18}
                  color={
                    connection.mode === 'unreachable'
                      ? theme.colors.destructive
                      : theme.colors.info
                  }
                />
              }
              color={
                connection.mode === 'unreachable' ? theme.colors.destructive : theme.colors.info
              }
              label="Store Server"
              description={storeServerDescription}
              onPress={() => navigation.navigate('ConnectStoreServer')}
              trailing={<ChevronRight size={18} color={theme.colors.mutedForeground} />}
            />
          </Card>
        </View>
      )}

      {/*
        Waiters never print: tickets come out at the kitchen station and
        receipts at the till, so a printer they can pair would only cause
        orders to print in the wrong place.
      */}
      {canPrint && (
        <View style={{ gap: theme.spacing.md }}>
          <Text variant="overline" color="mutedForeground">
            Receipt printing
          </Text>

          <Card padding="none">
            <SettingsRow
              icon={<Printer size={18} color={theme.colors.primary} />}
              label="Printer Setup"
              description={
                printer.device
                  ? `${printer.device.name} · ${printer.paperWidth}mm`
                  : 'No printer connected'
              }
              onPress={() => navigation.navigate('PrinterSetup')}
              trailing={<ChevronRight size={18} color={theme.colors.mutedForeground} />}
            />
          </Card>
        </View>
      )}

      <View style={{ gap: theme.spacing.md }}>
        <Text variant="overline" color="mutedForeground">
          Appearance
        </Text>

        <Card padding="xl">
          <View style={[styles.themeHeader, { gap: theme.spacing.md }]}>
            <ThemeIcon size={18} color={theme.colors.primary} />
            <Text variant="bodyMedium" style={{ flex: 1 }}>
              Theme
            </Text>
          </View>
          <FilterPillRow
            options={THEME_OPTIONS}
            value={mode}
            onChange={setMode}
            scrollable={false}
            style={{ marginTop: theme.spacing.lg }}
          />
        </Card>
      </View>

      <View style={{ gap: theme.spacing.md }}>
        <Text variant="overline" color="mutedForeground">
          About
        </Text>
        <Card padding="none">
          <SettingsRow
            icon={<ShieldCheck size={18} color={theme.colors.info} />}
            color={theme.colors.info}
            label="Privacy policy"
            description="What TapNtrade stores, and why"
            divided
            onPress={() => void openPage(PRIVACY_URL)}
            trailing={<ChevronRight size={18} color={theme.colors.mutedForeground} />}
          />
          <SettingsRow
            icon={<UserX size={18} color={theme.colors.destructive} />}
            color={theme.colors.destructive}
            label="Delete account"
            description="How to have your account and data removed"
            onPress={() => void openPage(DELETE_ACCOUNT_URL)}
            trailing={<ChevronRight size={18} color={theme.colors.mutedForeground} />}
          />
        </Card>
        <Text variant="caption" color="mutedForeground" align="center">
          TapNtrade {Constants.expoConfig?.version ?? ''}
        </Text>
      </View>

      <Button
        label="Log out"
        variant="outline"
        fullWidth
        icon={<LogOut size={18} color={theme.colors.destructive} />}
        onPress={() => setConfirmLogout(true)}
      />

      <ConfirmDialog
        open={confirmLogout}
        title="Log out"
        description="Are you sure you want to log out of your account?"
        confirmLabel="Log out"
        declineLabel="Stay"
        onConfirm={async () => {
          setConfirmLogout(false);
          await logout();
        }}
        onDecline={() => setConfirmLogout(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  storeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
  logo: { width: 36, height: 36, borderRadius: 8 },
  profile: { flexDirection: 'row', alignItems: 'center' },
  themeHeader: { flexDirection: 'row', alignItems: 'center' },
});
