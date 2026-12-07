# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v58.0.0/ before writing any code.

# Expo SDK Policy (SDK 58)

This project tracks the Expo SDK supported by the App Store and Google Play builds of Expo Go (currently **SDK 58**, upgraded on 2026-12-06 with explicit project owner approval).

- Do not upgrade to a newer SDK than the one supported by Expo Go on the App Store / Play Store, or bump to a new major version, without asking the project owner first.
- Keep `expo`, `react`, `react-native`, and `expo-*` versions aligned exclusively via `npx expo install --fix`.
- Local release builds embed the EAS Update channel via `HABITPAW_UPDATE_CHANNEL` (default `production`, or `localtest` when `HABITPAW_ALLOW_CLEARTEXT=1`).

The historical rationale and conditions for SDK transitions live in `SDK-KARARI.md` at the repo root (gitignored, local only).
