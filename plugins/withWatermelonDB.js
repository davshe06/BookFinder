// Expo config plugin: injects the WatermelonDB simdjson pod dependency into the
// generated iOS Podfile. WatermelonDB declares a dependency on `simdjson` but
// ships its own vendored copy at node_modules/@nozbe/simdjson without telling
// CocoaPods where to find it. Without this line, `pod install` fails with:
//   "Unable to find a specification for `simdjson` depended upon by `WatermelonDB`"
//
// The Podfile is regenerated on every `expo prebuild`, so this plugin re-applies
// the fix automatically rather than relying on a manual edit.
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SIMDJSON_LINE =
  "  pod 'simdjson', :path => '../node_modules/@nozbe/simdjson'";

module.exports = function withWatermelonDB(config) {
  return withDangerousMod(config, [
    'ios',
    (cfg) => {
      const podfilePath = path.join(
        cfg.modRequest.platformProjectRoot,
        'Podfile',
      );

      let contents = fs.readFileSync(podfilePath, 'utf-8');

      if (!contents.includes("pod 'simdjson'")) {
        contents = contents.replace(
          /use_expo_modules!/,
          `use_expo_modules!\n${SIMDJSON_LINE}`,
        );
        fs.writeFileSync(podfilePath, contents);
      }

      return cfg;
    },
  ]);
};
