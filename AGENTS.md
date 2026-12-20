# AGENTS.md

This is a personal fork of Surfingkeys. Keep the code small and direct.

## Layout

- `src/common/config.js`: default TOML config and merge logic
- `src/background/start.js`: native-host config client, tabs/history/bookmarks/translate handlers
- `src/content_scripts/common/{default,keyconfig}.js`: keymap and TOML key overrides
- `src/content_scripts/common/{normal,hints,visual,insert,zoom}.js`: modes
- `src/content_scripts/common/{block,site}.js`: block elements, dark mode, reddit Escape guard
- `src/content_scripts/ui/{frontend,omnibar}.js`: iframe frontend
- `native/surfingkeys_host.py`: native messaging host reading config files
- `examples/`: commented default config and default CSS

## Rules

- Every configurable mapping must carry `meta.feature` matching `src/common/config.js` keys so TOML overrides work.
- Keep defaults in code and document them commented in `examples/config.toml`.
- The native host reads config.toml, theme.css, hints.css and visual.css from `~/.config/surfingkeys/`.
- Build: `npm run build:prod` and `browser=firefox npm run build:prod`.
- Do not add user JavaScript config back. The config file stays declarative TOML.

## Permanent Firefox install

- After changes, the user may ask to update the permanent Firefox install. Bump the version, build the Firefox XPI, and hand it to the user to install in Developer Edition.
