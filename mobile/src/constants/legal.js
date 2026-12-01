import { Linking } from 'react-native';

export const SITE_URL = 'https://habitpaw.app';
export const PRIVACY_URL = `${SITE_URL}/privacy`;
export const TERMS_URL = `${SITE_URL}/terms`;
export const DELETE_ACCOUNT_URL = `${SITE_URL}/delete-account`;
export const SUPPORT_EMAIL = 'destek@habitpaw.app';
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
