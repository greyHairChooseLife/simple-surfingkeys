import { showBanner } from './utils.js';

export function createSiteFeatures() {
    const self = {};
    let config = null;
    let darkStyleEl = null;
    let redditAttached = false;

    function host() {
        return location.host;
    }

    function darkStorageKey() {
        return "surfingkeys.darkmode." + host();
    }

    function inDefaultList(domains) {
        const h = host();
        return domains.some((d) => h === d || h.endsWith("." + d));
    }

    function darkDesired() {
        try {
            const stored = localStorage.getItem(darkStorageKey());
            if (stored === "1") return true;
            if (stored === "0") return false;
        } catch (e) {
            // fall through to defaults
        }
        if (!config) return false;
        return inDefaultList(config.dark_mode.default_domains || []);
    }

    function darkActive() {
        return !!(darkStyleEl && darkStyleEl.isConnected);
    }

    function applyDark(enabled) {
        if (!enabled || !config || config.features.dark_mode === false) {
            if (darkStyleEl) {
                darkStyleEl.remove();
                darkStyleEl = null;
            }
            return;
        }
        if (!darkStyleEl) {
            darkStyleEl = document.createElement("style");
            darkStyleEl.id = "surfingkeys_dark_mode";
            darkStyleEl.textContent = "body { filter: invert(1) hue-rotate(180deg); background-color: #121212 !important; }";
            (document.head || document.documentElement).appendChild(darkStyleEl);
        }
    }

    function attachReddit() {
        if (redditAttached || !host().includes("reddit.com")) {
            return;
        }
        redditAttached = true;
        const fn = (ev) => {
            if (!config || config.features.reddit_escape_block === false) {
                return;
            }
            if (ev.key === "Escape") {
                ev.stopImmediatePropagation();
                ev.stopPropagation();
            }
        };
        window.addEventListener("keydown", fn, true);
        window.addEventListener("keyup", fn, true);
    }

    self.init = function(cfg) {
        config = cfg;
        const active = config.features.dark_mode !== false && darkDesired();
        applyDark(active);
        if (config.features.reddit_escape_block !== false) {
            attachReddit();
        }
    };

    self.toggleDarkMode = function() {
        if (!config || config.features.dark_mode === false) {
            showBanner("Dark mode is disabled in config.");
            return;
        }
        const next = !darkActive();
        try {
            localStorage.setItem(darkStorageKey(), next ? "1" : "0");
        } catch (e) {
            // ignore
        }
        applyDark(next);
        showBanner(next ? "Dark mode on" : "Dark mode off");
    };

    return self;
}
