const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// WatermelonDB needs .cjs files resolved
config.resolver.sourceExts.push('cjs');

// Ensure SQLite and WatermelonDB work correctly
config.resolver.assetExts = config.resolver.assetExts.filter(
  (ext) => ext !== 'svg',
);

module.exports = config;
