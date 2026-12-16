// Expo SDK 54 detects the pnpm workspace automatically: its default watchFolders include
// packages/shared, so `@cm/shared` (TypeScript source) is bundled without overrides.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
