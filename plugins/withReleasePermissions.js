/**
 * Expo config plugin: ask for location only where Android really needs it.
 *
 * The app never reads a location. But Android 11 and older refuse to scan for
 * a Bluetooth printer without ACCESS_FINE_LOCATION, so it has to be declared
 * for them. Both Bluetooth libraries declare it for EVERY version, which would
 * tell Google Play (and the user) that the app uses location on a current
 * phone. This caps it at API 30; Android 12+ uses BLUETOOTH_SCAN, declared
 * `neverForLocation`.
 *
 * Permissions the app does not need at all are in `android.blockedPermissions`
 * in app.config.ts.
 */
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const LOCATION = ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION'];
const LAST_VERSION_NEEDING_LOCATION = '30';

function capLocationPermissions(androidManifest) {
  const manifest = androidManifest.manifest;
  const others = (list) => (list ?? []).filter((p) => !LOCATION.includes(p.$['android:name']));

  // One entry each, replacing whatever the other plugins added.
  // The Bluetooth library ships these under both tags; drop its second copy.
  manifest['uses-permission-sdk-23'] = [
    ...others(manifest['uses-permission-sdk-23']),
    ...LOCATION.map((name) => ({ $: { 'android:name': name, 'tools:node': 'remove' } })),
  ];
  manifest['uses-permission'] = [
    ...others(manifest['uses-permission']),
    ...LOCATION.map((name) => ({
      $: {
        'android:name': name,
        'android:maxSdkVersion': LAST_VERSION_NEEDING_LOCATION,
        // Two libraries declare it uncapped. Replacing only the attribute let
        // one of them through (build 20), so this replaces the whole entry.
        'tools:node': 'replace',
      },
    })),
  ];
  return androidManifest;
}

module.exports = (config) =>
  withAndroidManifest(config, (cfg) => {
    AndroidConfig.Manifest.ensureToolsAvailable(cfg.modResults);
    cfg.modResults = capLocationPermissions(cfg.modResults);
    return cfg;
  });
module.exports.capLocationPermissions = capLocationPermissions;
