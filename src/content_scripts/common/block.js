import { filterInvisibleElements, showBanner } from './utils.js';

const STORAGE_KEY = "surfingkeys.blockedElements";

function escapeSelector(value) {
    if (window.CSS && typeof CSS.escape === "function") {
        return CSS.escape(value);
    }
    return value.replace(/([^\w-])/g, "\\$1");
}

function isUniqueId(id) {
    try {
        return document.querySelectorAll("#" + escapeSelector(id)).length === 1;
    } catch (e) {
        return false;
    }
}

// Build a structural CSS path for the element. Prefer a unique id; otherwise walk
// up to body using tag names and nth-of-type. The path is stable while the page
// markup around the element is unchanged.
export function cssPathOf(el) {
    if (!(el instanceof Element) || el.getRootNode() !== document) {
        return null;
    }
    if (el === document.body || el === document.documentElement) {
        return null;
    }
    if (el.id && isUniqueId(el.id)) {
        return "#" + escapeSelector(el.id);
    }
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.body && node !== document.documentElement) {
        let part = node.localName;
        if (node.id && isUniqueId(node.id)) {
            part = "#" + escapeSelector(node.id);
            parts.unshift(part);
            node = node.parentElement;
            break;
        }
        const parent = node.parentElement;
        if (parent) {
            const sameTag = Array.from(parent.children).filter((c) => c.localName === node.localName);
            if (sameTag.length > 1) {
                part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
            }
        }
        parts.unshift(part);
        node = parent;
    }
    if (!node || (node !== document.body && node !== document.documentElement && !(node.id && isUniqueId(node.id)))) {
        return null;
    }
    if (parts.length === 0) {
        return null;
    }
    const prefix = node === document.body ? "body" : (node === document.documentElement ? "html" : parts.shift());
    return (prefix ? prefix + " > " : "") + parts.join(" > ");
}

export function createBlocks() {
    const self = {};
    let enabled = true;
    let styleEl = null;
    const host = location.host;

    function hostKey() {
        return host || location.origin || "";
    }

    function readAll() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function writeAll(all) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
        } catch (e) {
            // storage unavailable
        }
    }

    function selectors() {
        const all = readAll();
        const list = all[hostKey()];
        return Array.isArray(list) ? list.filter((s) => typeof s === "string" && s.length > 0) : [];
    }

    function saveSelectors(list) {
        const all = readAll();
        if (list.length === 0) {
            delete all[hostKey()];
        } else {
            all[hostKey()] = list;
        }
        writeAll(all);
    }

    function ensureStyle() {
        if (!styleEl) {
            styleEl = document.createElement("style");
            styleEl.id = "surfingkeys_blocked_elements";
            (document.head || document.documentElement).appendChild(styleEl);
        }
    }

    function buildCss(list) {
        return list.map((sel) => `${sel} { display: none !important; }`).join("\n");
    }

    function apply() {
        const list = selectors();
        if (!enabled || list.length === 0) {
            if (styleEl) {
                styleEl.textContent = "";
            }
            return;
        }
        ensureStyle();
        styleEl.textContent = buildCss(list);
    }

    self.setEnabled = function(value) {
        enabled = !!value;
        apply();
    };

    self.getSelectors = selectors;

    self.blockElement = function(el) {
        if (!enabled) {
            showBanner("Block elements is disabled in config.");
            return false;
        }
        const selector = cssPathOf(el);
        if (!selector) {
            showBanner("Could not block this element.");
            return false;
        }
        const list = selectors();
        if (list.indexOf(selector) === -1) {
            list.push(selector);
            saveSelectors(list);
        }
        apply();
        showBanner("Blocked element");
        return true;
    };

    self.showBlockedForUnblock = function(hints) {
        if (!enabled) {
            showBanner("Block elements is disabled in config.");
            return;
        }
        const list = selectors();
        if (list.length === 0) {
            showBanner("No blocked elements for this site.");
            return;
        }
        // Disable the hiding stylesheet, then collect the revealed elements.
        const previousCss = styleEl ? styleEl.textContent : "";
        if (styleEl) {
            styleEl.textContent = "";
        }
        const elements = [];
        list.forEach((sel) => {
            try {
                document.querySelectorAll(sel).forEach((el) => {
                    if (elements.indexOf(el) === -1) {
                        elements.push(el);
                    }
                });
            } catch (e) {
                // invalid selector from a previous version; ignore
            }
        });
        const visible = elements.filter((el) => el.offsetHeight > 0 || el.offsetWidth > 0);
        if (visible.length === 0) {
            if (styleEl) styleEl.textContent = previousCss;
            showBanner("No blocked elements found on this page.");
            return;
        }
        hints.create(visible, function(element) {
            const current = selectors();
            const selector = cssPathOf(element);
            let next = current;
            if (selector) {
                next = current.filter((s) => s !== selector);
            } else {
                // fall back to removing the first selector that matches the element
                for (const sel of current) {
                    try {
                        if (element.matches(sel)) {
                            next = current.filter((s) => s !== sel);
                            break;
                        }
                    } catch (e) {
                        // ignore
                    }
                }
            }
            saveSelectors(next);
            apply();
            showBanner("Unblocked element");
        }, {
            statusLine: "Select a blocked element to unblock",
            onClose: function() {
                apply();
            },
        });
    };

    self.apply = apply;
    return self;
}
