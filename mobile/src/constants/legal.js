import { Linking } from 'react-native';

export const SITE_URL = 'https://semi-bicer.github.io/HabitPaw';
export const PRIVACY_URL = `${SITE_URL}/privacy.html`;
export const TERMS_URL = `${SITE_URL}/terms.html`;
export const DELETE_ACCOUNT_URL = `${SITE_URL}/delete-account.html`;
export const SUPPORT_EMAIL = 'habitpaw@harmony.engineer';
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;

export async function openExternalUrl(url, onError) {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    onError?.('Bağlantı bu cihazda açılamadı.');
    return false;
  }
}
