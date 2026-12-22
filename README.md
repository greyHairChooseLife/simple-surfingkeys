# Surfingkeys Personal

A personal, feature-reduced fork of [brookhong/Surfingkeys](https://github.com/brookhong/Surfingkeys) (base 1.19.5, MIT).
It keeps keyboard-driven page navigation, hints, the omnibar, tabs, marks, visual/find, zoom, clipboard tools, dark mode and a native-host fed TOML config.

## What was removed

- PDF viewer (pdf.js)
- LLM chat and translation tools
- Proxy support
- Page tools: markdown preview, page capture, text extraction
- Tab groups, tab search and tab chooser
- Session save/restore
- Safari support
- Neovim integration (native host is now a tiny config reader)
- Options page, snippet editor, gist loader and settings sync
- Ace editor and emoji completion
- Form/mouse-over tools, detected links from text
- Original default mappings that the new keymap replaces

## Install

```sh
# build
npm install
npm run build:prod                      # dist/production/chrome
browser=firefox npm run build:prod      # dist/production/firefox

# native messaging host + config files
./scripts/install-native-host.sh
```

The native host script:

- installs `~/.local/share/surfingkeys/` (host script + wrapper)
- creates `~/.config/surfingkeys/` with `config.toml`, `theme.css`, `hints.css`, `visual.css` if they are missing
- writes native messaging manifests for Chrome, Chromium, Brave and Firefox

Load unpacked:

- Chrome/Brave: `chrome://extensions` -> Developer mode -> Load unpacked -> `dist/production/chrome`
- Firefox: `about:debugging` -> This Firefox -> Load Temporary Add-on -> `dist/production/firefox/manifest.json`

Extension IDs:

- Chrome/Brave: `ieiaikieedoajiobdkgifoapjoijjhbc` (from the public key in the manifest)
- Firefox: `surfingkeys-personal@local`

## Configuration

Main file: `~/.config/surfingkeys/config.toml`.
The full default configuration is documented in `examples/config.toml` with every
line commented out. Uncomment a line to override it.

Format:

```toml
[keys.normal]
dark_mode_toggle = ";dm"      # feature = key
history_back = false         # unbind

[features]
block_elements = true        # feature = on/off

[aliases.reddit]
key = "r"
name = "reddit"
url = "https://www.reddit.com/search/?q="
```

### Styles

- `theme.css`: contents of the frontend `#sk_theme` style tag
- `hints.css`: two optional sections marked `/* click */` and `/* text */`
- `visual.css`: two optional sections marked `/* marks */` and `/* cursor */`

The config file and CSS files are served by the native host. On each page load the
extension asks the host for a stamp and reloads the config only when a file changed.

### Bookmarks

- `b` shows all bookmarks from every folder in one flat list; no folder tree or grouping
- `ab` saves the current page into the browser's native bookmarks at `[bookmarks] save_folder`
  (default `"Bookmarks bar"`; nested names like `"Bookmarks bar/Dev"` are allowed)
- `;db` removes all bookmarks for the current URL
- bookmarks stay in the browser's native bookmark store, so browser sync covers mobile and other systems

### Search aliases

- `sg`, `sd`, `sr`, `sy`, `sw`: search current selection/clipboard with google/duckduckgo/reddit/youtube/wikipedia
- `o`, then type alias and press space inside the omnibar: switch the omnibar to that search engine
  (for example `o`, `r`, <kbd>Space</kbd>, `query`)
- `o` lists open tabs (selecting focuses the tab), and typing a non-URL query falls back to Google

Direct `or`/`oy`/`ow` normal mappings are omitted because `o` itself opens the URL omnibar;
the omnibar alias expansion gives the same flow without a prefix conflict.

## Keymap

Normal mode:

| Key | Action |
|---|---|
| `j` `k` `h` `l` | scroll line down/up/left/right |
| `d` `u` | half page down/up |
| `gg` `G` | top/bottom |
| `cs` | change scroll target |
| `f` `F` `gf` | hints: current tab, new tab, multiple links in new tabs |
| `L` | regional hints (`ct` copy text, `ch` copy html, `d` delete, `b` block, `p` parent) |
| `w` | frame switch |
| `[[` `]]` | previous/next page link |
| `i` | edit box hints |
| `v` | visual mode |
| `/` `n` `N` `*` | find, next, previous, find selection |
| `m` `'` | vim mark add/jump |
| `o` | omnibar: open tabs, or typed URL/query |
| `;u` | omnibar: edit current URL (Enter current tab, Shift+Enter new tab) |
| `O` | omnibar: all links on current page |
| `b` `H` | flat bookmarks / history omnibar (Enter current tab, Shift+Enter new tab) |
| `ab` | bookmark current page into the configured folder |
| `;db` | remove bookmark(s) for current page |
| `Alt-h` `Alt-l` | previous/next tab |
| `J` `K` | history back/forward |
| `r` | reload |
| `x` `X` `yt` | close tab, restore closed tab, duplicate tab |
| `>` `<` `W` | move tab order, move tab to window |
| `;m` | mute/unmute current tab |
| `;sm` | suspend inactive tabs in current window |
| `P` `p` | open clipboard URL in new tab/current tab |
| `yy` `ya` `yv` | copy URL, link URL, element text |
| `yl` `yL` | copy page link or all page links as Markdown |
| `yc` `ymc` | copy table column / columns |
| `yY` | copy URLs of all tabs in current window |
| `;di` | download image (hint select) |
| `zi` `zo` | enter zoom mode (repeat `i`/`o`, `r` reset, `Esc` exit) |
| `zr` | reset zoom |
| `Alt-Enter` | fullscreen toggle |
| `;dm` | toggle site dark mode (saved in localStorage) |
| `;bl` | unblock a blocked element on current site |
| `Alt-i` | pass-through mode until Esc |
| `Alt-s` | enable/disable Surfingkeys on current site |
| `?` | show usage |

Visual mode: `gl` line end, `gh` line start, `q` translate.

Translation (`q` in visual mode):
- If text is selected, the whole selection is translated; otherwise the word under cursor (including Korean/Unicode words).
- Source is auto-detected. If it matches `[translate] target` (default `ko`), it is translated into the opposite language (`en`, or `ko` when target is `en`).
- Select text with the mouse and press `v` then `q`; or press `v`, pick the text hint, and press `q`.
- `q` toggles the translation bubble: press `q` again to hide it and keep moving the selection.
- While the translated bubble is shown, `y` copies the translated text instead of the original selection.
- The translation bubble has a cream background and no visible scrollbar.
- `Esc` exits visual mode, clears the selection, and closes the translation bubble so a fresh `v` selection can be started.

Insert mode: `;j` Escape, plus `Ctrl-e`, `Ctrl-a`/`Home`, `Ctrl-u`, `Alt-b/f/w/d`, `Esc`.

Omnibar: `Ctrl-n`/`Ctrl-j` next, `Ctrl-p`/`Ctrl-k` previous, `Esc` close.

Block elements:

- `L` -> select an element -> `b` blocks it with a CSS selector saved per site in localStorage
- `;bl` reveals blocked elements with hints; selecting one unblocks it

## Development

- `src/background/start.js`: config host client, TOML loading, tabs/history/bookmarks/translate handlers
- `src/common/config.js`: shared defaults and TOML merge helpers
- `src/content_scripts/common/default.js`: default keymap
- `src/content_scripts/common/keyconfig.js`: applies TOML key overrides
- `src/content_scripts/common/{normal,hints,visual,insert,zoom}.js`: modes
- `src/content_scripts/common/{block,site}.js`: block elements, dark mode, reddit Escape guard
- `src/content_scripts/ui/{frontend,omnibar}.js`: iframe frontend
- `native/surfingkeys_host.py`: native messaging host
- `examples/`: config template and CSS
