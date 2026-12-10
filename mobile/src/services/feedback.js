import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const SOUND_SOURCES = {
  complete: require('../../assets/sounds/complete.wav'),
  coin: require('../../assets/sounds/coin.wav'),
  celebrate: require('../../assets/sounds/celebrate.wav'),
};

const SOUND_VOLUME = 0.6;

let soundEnabled = true;
let hapticsEnabled = true;
let initialized = false;
let initPromise = null;
let coinTimer = null;
let streakTimer = null;
const players = {};

function warnDev(message, error) {
  if (__DEV__) {
    console.warn(message, error?.message ?? error ?? '');
  }
}

function ensurePlayersLoaded() {
  for (const [key, source] of Object.entries(SOUND_SOURCES)) {
    if (players[key]) continue;
    try {
      const player = createAudioPlayer(source);
      player.volume = SOUND_VOLUME;
      players[key] = player;
    } catch (error) {
      warnDev(`Ses dosyası yüklenemedi (${key}):`, error);
    }
  }
}

export async function initFeedback() {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await setAudioModeAsync({
        playsInSilentMode: false,
        interruptionMode: 'mixWithOthers',
        allowsRecording: false,
        shouldPlayInBackground: false,
      });
    } catch (error) {
      warnDev('Ses oturumu ayarlanamadı:', error);
    }
    ensurePlayersLoaded();
    initialized = true;
  })();

  return initPromise;
}

export function setSoundPreference(enabled) {
  soundEnabled = Boolean(enabled);
  if (!soundEnabled && coinTimer) {
    clearTimeout(coinTimer);
    coinTimer = null;
  }
  if (!soundEnabled && streakTimer) {
    clearTimeout(streakTimer);
    streakTimer = null;
  }
}

export function setHapticsPreference(enabled) {
  hapticsEnabled = Boolean(enabled);
}

async function playSound(key) {
  if (!soundEnabled) return;
  try {
    await initFeedback();
    const player = players[key];
    if (!player) return;
    if (player.currentTime > 0 || player.playing) {
      await player.seekTo(0);
    }
    player.play();
  } catch (error) {
    warnDev(`Ses çalınamadı (${key}):`, error);
  }
}

function triggerNotification(type) {
  if (!hapticsEnabled) return;
  Haptics.notificationAsync(type).catch((error) => {
    warnDev('Bildirim titreşimi tetiklenemedi:', error);
  });
}

function triggerImpact(style) {
  if (!hapticsEnabled) return;
  Haptics.impactAsync(style).catch((error) => {
    warnDev('Dokunsal titreşim tetiklenemedi:', error);
  });
}

function triggerSelection() {
  if (!hapticsEnabled) return;
  Haptics.selectionAsync().catch((error) => {
    warnDev('Seçim titreşimi tetiklenemedi:', error);
  });
}

export const feedback = {
  init: initFeedback,
  setSoundEnabled: setSoundPreference,
  setHapticsEnabled: setHapticsPreference,

  habitCompleted() {
    triggerNotification(Haptics.NotificationFeedbackType.Success);
    playSound('complete');
  },

  coinsEarned(delayMs = 200) {
    if (coinTimer) {
      clearTimeout(coinTimer);
      coinTimer = null;
    }
    if (!soundEnabled) return;
    if (delayMs <= 0) {
      playSound('coin');
      return;
    }
    coinTimer = setTimeout(() => {
      coinTimer = null;
      playSound('coin');
    }, delayMs);
  },

  /** Streak counter went up. Delayed so it does not stack on the completion haptic. */
  streakExtended(delayMs = 260) {
    if (streakTimer) clearTimeout(streakTimer);
    streakTimer = setTimeout(() => {
      streakTimer = null;
      triggerImpact(Haptics.ImpactFeedbackStyle.Medium);
      playSound('complete');
    }, Math.max(0, delayMs));
  },

  /** Light cue for the badge toast (no full celebration). */
  badgeEarned() {
    triggerNotification(Haptics.NotificationFeedbackType.Success);
    playSound('coin');
  },

  habitUncompleted() {
    triggerImpact(Haptics.ImpactFeedbackStyle.Light);
  },

  celebration() {
    triggerNotification(Haptics.NotificationFeedbackType.Success);
    playSound('celebrate');
  },

  purchaseSuccess() {
    triggerNotification(Haptics.NotificationFeedbackType.Success);
    playSound('coin');
  },

  selection() {
    triggerSelection();
  },

  playSampleSound() {
    playSound('complete');
  },

  playSampleHaptic() {
    triggerSelection();
  },
};

export default feedback;
