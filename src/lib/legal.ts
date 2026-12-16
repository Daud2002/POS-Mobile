import { Linking } from 'react-native';

/** Public pages on the website. Google Play lists the first two for the app. */
export const PRIVACY_URL = 'https://tapntrade.store/privacy';
export const DELETE_ACCOUNT_URL = 'https://tapntrade.store/delete-account';

export async function openPage(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
