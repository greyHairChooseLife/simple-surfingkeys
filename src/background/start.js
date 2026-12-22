import { parse as parseToml } from 'smol-toml';
import { mergeConfig, DEFAULT_CONFIG, configToConf } from '../common/config.js';
import { filterByTitleOrUrl, NATIVE_HOST_NAME } from '../common/utils.js';

const isMV3 = chrome.runtime.getManifest().manifest_version === 3;
const actionApi = isMV3 ? chrome.action : chrome.browserAction;

function storageGet(key) {
    return new Promise((resolve) => {
        chrome.storage.local.get(key, (result) => resolve(result || {}));
    });
}

function storageSet(obj) {
    return new Promise((resolve) => {
        chrome.storage.local.set(obj, () => resolve());
    });
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function safeOrigin(url) {
    try {
        const u = new URL(url);
        if (u.protocol === "chrome-extension:" || u.protocol === "moz-extension:" || u.protocol === "safari-web-extension:") {
            return null;
        }
        return u.origin;
    } catch (e) {
        return null;
    }
}

function senderUrl(sender) {
    return sender.url || (sender.tab && sender.tab.url) || "";
}

function senderOrigin(sender) {
    return safeOrigin(senderUrl(sender));
}

function sendTabMessage(tabId, frameId, message) {
    const opts = (frameId === -1) ? undefined : {frameId};
    try {
        if (opts) {
            chrome.tabs.sendMessage(tabId, message, opts, () => void chrome.runtime.lastError);
        } else {
            chrome.tabs.sendMessage(tabId, message, () => void chrome.runtime.lastError);
        }
    } catch (e) {
        // tab is gone or the frame has no content script
    }
}

function broadcast(message) {
    try {
        chrome.tabs.query({}, (tabs) => {
            if (!tabs) return;
            tabs.forEach((tab) => sendTabMessage(tab.id, -1, message));
        });
    } catch (e) {
        // ignore
    }
}

// ---------------------------------------------------------------------------
// Native host and configuration
// ---------------------------------------------------------------------------

let hostPort = null;
let hostPending = new Map();
let nextHostId = 1;

function rejectHostPending(reason) {
    const pending = Array.from(hostPending.values());
    hostPending.clear();
    pending.forEach((entry) => {
        clearTimeout(entry.timer);
        entry.reject(new Error(reason));
    });
}

function ensureHostPort() {
    if (hostPort) {
        return;
    }
    hostPort = chrome.runtime.connectNative(NATIVE_HOST_NAME);
    hostPort.onMessage.addListener((message) => {
        if (!message || message.id === undefined) {
            return;
        }
        const entry = hostPending.get(message.id);
        if (entry) {
            hostPending.delete(message.id);
            clearTimeout(entry.timer);
            entry.resolve(message);
        }
    });
    hostPort.onDisconnect.addListener(() => {
        const err = chrome.runtime.lastError;
        hostPort = null;
        rejectHostPending(err ? err.message : "native host disconnected");
    });
}

function hostRequest(payload, timeoutMs = 1500) {
    return new Promise((resolve, reject) => {
        try {
            ensureHostPort();
        } catch (e) {
            reject(e);
            return;
        }
        const id = nextHostId++;
        const timer = setTimeout(() => {
            hostPending.delete(id);
            reject(new Error("native host timeout"));
        }, timeoutMs);
        hostPending.set(id, {resolve, reject, timer});
        try {
            hostPort.postMessage(Object.assign({id}, payload));
        } catch (e) {
            clearTimeout(timer);
            hostPending.delete(id);
            reject(e);
        }
    });
}

let config = clone(DEFAULT_CONFIG);
let styleContents = {theme: "", hints: "", visual: ""};
let configStamp = null;
let configCacheLoaded = false;
let configStoredCache = false;
let configPrimed = false;
let configError = "";
let configLoadPromise = null;
let lastStatAt = 0;

async function ensureConfigCacheLoaded() {
    if (configCacheLoaded) {
        return;
    }
    configCacheLoaded = true;
    try {
        const stored = await storageGet("surfingkeysConfigCache");
        const cache = stored.surfingkeysConfigCache;
        if (cache) {
            if (cache.config) {
                config = mergeConfig(cache.config);
                configStoredCache = true;
            }
            if (cache.styles) {
                styleContents = {
                    theme: cache.styles.theme || "",
                    hints: cache.styles.hints || "",
                    visual: cache.styles.visual || "",
                };
            }
            configStamp = cache.stamp !== undefined ? cache.stamp : null;
        }
    } catch (e) {
        // use code defaults
    }
}

function currentConfigResponse() {
    return {
        config: Object.assign({}, config, {styleContents}),
        error: configError,
    };
}

const CONFIG_STAT_TTL_MS = 5000;

async function refreshConfig(force) {
    await ensureConfigCacheLoaded();
    if (!force && configLoadPromise) {
        return configLoadPromise;
    }
    if (!force && lastStatAt && Date.now() - lastStatAt < CONFIG_STAT_TTL_MS) {
        return;
    }
    configLoadPromise = (async () => {
        try {
            const stat = await hostRequest({type: "stat"});
            lastStatAt = Date.now();
            if (!stat || !stat.ok) {
                throw new Error((stat && stat.error) || "native host stat failed");
            }
            if (stat.stamp !== configStamp) {
                const resp = await hostRequest({type: "read"});
                if (!resp || !resp.ok) {
                    throw new Error((resp && resp.error) || "native host read failed");
                }
                let parsed = {};
                if (resp.config_toml && resp.config_toml.trim()) {
                    parsed = parseToml(resp.config_toml);
                }
                const nextConfig = mergeConfig(parsed);
                const nextStyles = {
                    theme: (resp.styles && resp.styles.theme) || "",
                    hints: (resp.styles && resp.styles.hints) || "",
                    visual: (resp.styles && resp.styles.visual) || "",
                };
                const changed = JSON.stringify(nextConfig) !== JSON.stringify(config)
                    || JSON.stringify(nextStyles) !== JSON.stringify(styleContents);
                config = nextConfig;
                styleContents = nextStyles;
                configStamp = stat.stamp;
                configError = "";
                await storageSet({
                    surfingkeysConfigCache: {
                        config,
                        styles: styleContents,
                        stamp: configStamp,
                    },
                });
                if (changed) {
                    broadcast({subject: "settingsUpdated", configChanged: true});
                }
            } else {
                configError = "";
            }
        } catch (e) {
            configError = (e && e.message) ? e.message : String(e);
        }
    })();
    try {
        await configLoadPromise;
    } finally {
        configLoadPromise = null;
        configPrimed = true;
    }
}

// ---------------------------------------------------------------------------
// Background state
// ---------------------------------------------------------------------------

let tabMessages = {};
let tabIconStatus = {};

function normalizeURL(url) {
    if (!/^view-source:|^javascript:/.test(url) && /^(?:https?:\/\/)?(?:[^@\/\n]+@)?(?:www\.)?([^:\/\n]+)/im.test(url)) {
        if (!/^[\w-]+?:/i.test(url)) {
            url = "http://" + url;
        }
    }
    return url;
}

function getActiveTab(cb) {
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        if (tabs && tabs.length > 0) {
            cb(tabs[0]);
        }
    });
}

function focusTab(windowId, tabId) {
    if (windowId !== undefined) {
        chrome.windows.update(windowId, {focused: true}, () => {
            chrome.tabs.update(tabId, {active: true});
        });
    } else {
        chrome.tabs.update(tabId, {active: true});
    }
}

function getLatestHistoryItem(text, maxResults, cb, sortByMostUsed) {
    const endTimeStart = new Date().getTime();
    let results = [];
    const impl = (endTime) => {
        const prefetch = Math.max(maxResults, Math.min(200, maxResults * Math.pow(10, Math.min(2, (text || "").length))));
        chrome.history.search({
            startTime: 0,
            endTime,
            text: "",
            maxResults: prefetch,
        }, (items) => {
            if (!items) {
                cb(results.slice(0, maxResults));
                return;
            }
            const filtered = filterByTitleOrUrl(items, text, false);
            results = [...results, ...filtered];
            if (items.length < prefetch || results.length >= maxResults) {
                let out = results.slice(0, maxResults);
                if (sortByMostUsed) {
                    out = out.sort((a, b) => (b.visitCount || 0) - (a.visitCount || 0));
                }
                cb(out);
            } else {
                const nextEnd = items[items.length - 1].lastVisitTime - 0.01;
                if (!(nextEnd < endTime)) {
                    cb(results.slice(0, maxResults));
                } else {
                    impl(nextEnd);
                }
            }
        });
    };
    impl(endTimeStart);
}

function flattenBookmarks(tree) {
    const out = [];
    function walk(node) {
        if (!node) return;
        if (node.url) {
            out.push(node);
        }
        if (Array.isArray(node.children)) {
            node.children.forEach(walk);
        }
    }
    (tree || []).forEach(walk);
    return out;
}

function findChildFolder(parent, name) {
    if (!parent || !Array.isArray(parent.children)) return null;
    const target = name.toLowerCase();
    return parent.children.find((c) => !c.url && (c.title || "").toLowerCase() === target) || null;
}

function resolveBookmarkFolder(path) {
    return new Promise((resolve, reject) => {
        chrome.bookmarks.getTree((tree) => {
            const roots = (tree && tree[0] && tree[0].children) || [];
            const parts = String(path || "").split("/").map((s) => s.trim()).filter(Boolean);
            if (parts.length === 0) {
                const def = roots.find((r) => r.id === "1") || roots[0];
                if (def) resolve(def); else reject(new Error("no bookmark folders"));
                return;
            }
            const first = parts[0].toLowerCase();
            let current = roots.find((r) => (r.title || "").toLowerCase() === first);
            if (!current) {
                // Well-known roots differ per browser: Chrome uses ids
                // "1"/"2"/"3" under "Bookmarks bar", Firefox uses
                // "toolbar_____"/"unfiled_____"/"mobile________".
                const aliases = {
                    "bookmarks bar": {ids: ["1", "toolbar_____"], titles: ["bookmarks bar", "bookmarks toolbar"]},
                    "bookmark bar": {ids: ["1", "toolbar_____"], titles: ["bookmarks bar", "bookmarks toolbar"]},
                    "bookmarks toolbar": {ids: ["1", "toolbar_____"], titles: ["bookmarks bar", "bookmarks toolbar"]},
                    "toolbar": {ids: ["toolbar_____"], titles: ["bookmarks toolbar", "toolbar"]},
                    "other bookmarks": {ids: ["2", "unfiled_____"], titles: ["other bookmarks", "unfiled"]},
                    "other": {ids: ["2", "unfiled_____"], titles: ["other bookmarks", "unfiled"]},
                    "bookmarks menu": {ids: ["menu________"], titles: ["bookmarks menu", "menu"]},
                    "menu": {ids: ["menu________"], titles: ["bookmarks menu", "menu"]},
                    "mobile bookmarks": {ids: ["3", "mobile________"], titles: ["mobile bookmarks", "mobile"]},
                    "mobile": {ids: ["3", "mobile________"], titles: ["mobile bookmarks", "mobile"]},
                };
                const alias = aliases[first];
                if (alias) {
                    current = roots.find((r) => alias.ids.includes(r.id)
                        || alias.titles.includes((r.title || "").toLowerCase()));
                }
            }
            if (!current) {
                reject(new Error("bookmark folder not found: " + parts[0]));
                return;
            }
            for (let i = 1; i < parts.length; i++) {
                current = findChildFolder(current, parts[i]);
                if (!current) {
                    reject(new Error("bookmark folder not found: " + parts.slice(0, i + 1).join("/")));
                    return;
                }
            }
            resolve(current);
        });
    });
}

function filterBookmarksByQuery(bookmarks, query, caseSensitive) {
    return bookmarks.filter((b) => {
        let title = b.title || "";
        let url = b.url;
        let q = query;
        if (!caseSensitive) {
            title = title.toLowerCase();
            url = url && url.toLowerCase();
            q = q.toLowerCase();
        }
        return title.indexOf(q) !== -1 || (url && url.indexOf(q) !== -1);
    });
}

function openUrlInNewTab(currentTab, url, message) {
    const createProperties = {
        url,
        active: message.tab.active,
        pinned: message.tab.pinned,
    };
    if (currentTab) {
        createProperties.index = currentTab.index + 1;
        createProperties.openerTabId = currentTab.id;
    }
    chrome.tabs.create(createProperties, (tab) => {
        if (tab && (message.scrollLeft || message.scrollTop)) {
            tabMessages[tab.id] = {
                scrollLeft: message.scrollLeft,
                scrollTop: message.scrollTop,
            };
        }
    });
}

function sendScrollToTab(tabId) {
    if (tabMessages.hasOwnProperty(tabId)) {
        const message = tabMessages[tabId];
        sendTabMessage(tabId, 0, {
            subject: "setScrollPos",
            scrollLeft: message.scrollLeft,
            scrollTop: message.scrollTop,
        });
        delete tabMessages[tabId];
    }
}

// ---------------------------------------------------------------------------
// Message handlers
// ---------------------------------------------------------------------------

const self = {};

self.getConfig = function(message, sender, sendResponse) {
    // Respond from the storage cache first; the native refresh runs in the
    // background and broadcasts settingsUpdated if the files changed. Only
    // the first run ever, with no stored cache, waits for the native read so
    // the first applyConfig carries real settings and styles.
    ensureConfigCacheLoaded().then(async () => {
        if (!configStoredCache && !configPrimed) {
            await refreshConfig();
            _response(message, sendResponse, currentConfigResponse());
            return;
        }
        _response(message, sendResponse, currentConfigResponse());
        void refreshConfig();
    });
};

self.getState = function(message, sender, sendResponse) {
    storageGet({blocklist: {}}).then((data) => {
        const blocklist = data.blocklist || {};
        const origin = senderOrigin(sender);
        let state = "enabled";
        if (blocklist[".*"] || (origin && blocklist[origin])) {
            state = "disabled";
        }
        _response(message, sendResponse, {state});
    });
};

self.toggleBlocklist = function(message, sender, sendResponse) {
    storageGet({blocklist: {}}).then(async (data) => {
        const blocklist = data.blocklist || {};
        let origin = senderOrigin(sender);
        if (!origin) {
            origin = ".*";
        }
        if (blocklist.hasOwnProperty(origin)) {
            delete blocklist[origin];
        } else {
            blocklist[origin] = 1;
        }
        await storageSet({blocklist});
        const state = (blocklist[".*"] || blocklist[origin]) ? "disabled" : "enabled";
        _response(message, sendResponse, {
            state,
            blocklist,
            url: origin,
        });
        broadcast({subject: "settingsUpdated", blocklistChanged: true});
    });
};

self.addVIMark = function(message, sender, sendResponse) {
    storageGet({marks: {}}).then(async (data) => {
        const marks = data.marks || {};
        Object.assign(marks, message.mark);
        await storageSet({marks});
    });
};

self.jumpVIMark = function(message, sender, sendResponse) {
    storageGet({marks: {}}).then((data) => {
        const marks = data.marks || {};
        if (!marks.hasOwnProperty(message.mark)) {
            return;
        }
        const markInfo = marks[message.mark];
        chrome.tabs.query({}, (tabs) => {
            const matched = tabs.filter((t) => t.url === markInfo.url);
            if (matched.length === 0) {
                const linkMessage = Object.assign({}, markInfo, {
                    tab: {tabbed: true, active: true},
                    url: markInfo.url,
                });
                self.openLink(linkMessage, sender, sendResponse);
            } else {
                const target = matched[0];
                if (markInfo.scrollLeft || markInfo.scrollTop) {
                    tabMessages[target.id] = {
                        scrollLeft: markInfo.scrollLeft,
                        scrollTop: markInfo.scrollTop,
                    };
                }
                if (sender.tab && target.id === sender.tab.id) {
                    sendScrollToTab(target.id);
                } else {
                    focusTab(target.windowId, target.id);
                }
            }
        });
    });
};

self.getTabs = function(message, sender, sendResponse) {
    let queryInfo = Object.assign({}, message.queryInfo || {});
    if (queryInfo.currentWindow && sender.tab) {
        delete queryInfo.currentWindow;
        queryInfo.windowId = sender.tab.windowId;
    }
    chrome.tabs.query(queryInfo, (tabs) => {
        let list = (tabs || []).filter((t) => t.url);
        if (message.filter) {
            list = filterByTitleOrUrl(list, message.filter, false);
        }
        if (message.byIndex) {
            list.sort((a, b) => a.index - b.index);
        } else {
            list.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
        }
        _response(message, sendResponse, {tabs: list});
    });
};

self.download = function(message, sender, sendResponse) {
    try {
        chrome.downloads.download({
            url: message.url,
            filename: message.filename,
            saveAs: message.saveAs,
        }, () => void chrome.runtime.lastError);
    } catch (e) {
        // downloads API unavailable
    }
};

self.getHistory = function(message, sender, sendResponse) {
    getLatestHistoryItem(message.query || "", message.maxResults || 100, (history) => {
        _response(message, sendResponse, {history});
    }, message.sortByMostUsed);
};

self.getBookmarks = function(message, sender, sendResponse) {
    chrome.bookmarks.getTree((tree) => {
        let bookmarks = flattenBookmarks(tree);
        if (message.query && message.query.length) {
            bookmarks = filterBookmarksByQuery(bookmarks, message.query, message.caseSensitive);
        }
        _response(message, sendResponse, {bookmarks});
    });
};

self.createBookmark = function(message, sender, sendResponse) {
    const page = Object.assign({
        url: sender.tab ? sender.tab.url : "",
        title: sender.tab ? sender.tab.title : "",
    }, message.page || {});
    if (!page.url) {
        _response(message, sendResponse, {error: "no page URL"});
        return;
    }
    const folderPath = (config.bookmarks && config.bookmarks.save_folder) || "Bookmarks bar";
    resolveBookmarkFolder(folderPath).then((folder) => {
        chrome.bookmarks.search({url: page.url}, (existing) => {
            const found = (existing || []).find((b) => b.url === page.url);
            if (found) {
                _response(message, sendResponse, {existed: true, bookmark: found, folder: folder.title});
                return;
            }
            chrome.bookmarks.create({
                parentId: folder.id,
                title: page.title || page.url,
                url: page.url,
            }, (bookmark) => {
                if (chrome.runtime.lastError) {
                    _response(message, sendResponse, {error: chrome.runtime.lastError.message});
                } else {
                    _response(message, sendResponse, {bookmark, folder: folder.title});
                }
            });
        });
    }, (err) => {
        _response(message, sendResponse, {error: err.message});
    });
};

self.deleteBookmark = function(message, sender, sendResponse) {
    const url = sender.tab ? sender.tab.url : message.url;
    if (!url) {
        _response(message, sendResponse, {error: "no page URL"});
        return;
    }
    chrome.bookmarks.search({url}, (matches) => {
        const found = (matches || []).filter((b) => b.url === url);
        if (found.length === 0) {
            _response(message, sendResponse, {removed: 0, folders: []});
            return;
        }
        let remaining = found.length;
        let removed = 0;
        const errors = [];
        const folders = [];
        found.forEach((b) => {
            folders.push(b.title || "");
            chrome.bookmarks.remove(b.id, () => {
                if (chrome.runtime.lastError) {
                    errors.push(chrome.runtime.lastError.message);
                } else {
                    removed++;
                }
                remaining--;
                if (remaining === 0) {
                    _response(message, sendResponse, {
                        removed,
                        folders,
                        error: errors.length ? errors.join("; ") : undefined,
                    });
                }
            });
        });
    });
};

self.openLink = function(message, sender, sendResponse) {
    const url = normalizeURL(message.url);
    if (url.startsWith("javascript:")) {
        if (sender.tab) {
            sendTabMessage(sender.tab.id, 0, {
                subject: "showBanner",
                message: "JavaScript URLs are not allowed in such operation.",
            });
        }
        return;
    }
    if (message.tab && message.tab.tabbed) {
        if (sender.tab) {
            openUrlInNewTab(sender.tab, url, message);
        } else {
            getActiveTab((tab) => openUrlInNewTab(tab, url, message));
        }
    } else if (sender.tab) {
        chrome.tabs.update(sender.tab.id, {url});
    } else {
        getActiveTab((tab) => chrome.tabs.update(tab.id, {url}));
    }
};

self.openLast = function(message, sender, sendResponse) {
    try {
        chrome.sessions.restore(() => void chrome.runtime.lastError);
    } catch (e) {
        // sessions API unavailable
    }
};

self.focusTab = function(message, sender, sendResponse) {
    if (message.windowId !== undefined && sender.tab && sender.tab.windowId !== message.windowId) {
        focusTab(message.windowId, message.tabId);
    } else {
        chrome.tabs.update(message.tabId, {active: true});
    }
};

self.nextTab = function(message, sender, sendResponse) {
    _nextTab(sender.tab, message.repeats || 1);
};

self.previousTab = function(message, sender, sendResponse) {
    _nextTab(sender.tab, -(message.repeats || 1));
};

function _fixTo(to, length) {
    if (to < 0) {
        return 0;
    }
    if (to >= length) {
        return length - 1;
    }
    return to;
}

function _nextTab(tab, step) {
    if (!tab) {
        getActiveTab((t) => _nextTab(t, step));
        return;
    }
    chrome.tabs.query({windowId: tab.windowId}, (tabs) => {
        if (!tabs || tabs.length === 0) {
            return;
        }
        let index = tab.index + step;
        index = ((index % tabs.length) + tabs.length) % tabs.length;
        chrome.tabs.update(tabs[index].id, {active: true});
    });
}

self.nextFrame = function(message, sender, sendResponse) {
    if (!sender.tab) {
        return;
    }
    const tid = sender.tab.id;
    const done = (framesInTab) => {
        let ids = (framesInTab || []).map((res) => (res && res.result !== undefined) ? res.result : res).filter((id) => id);
        if (ids.length === 0) {
            return;
        }
        let i = 0;
        for (i = 0; i < ids.length; i++) {
            if (ids[i] === message.frameId) {
                break;
            }
        }
        i = (i === ids.length - 1) ? 0 : i + 1;
        sendTabMessage(tid, -1, {
            subject: "focusFrame",
            frameId: ids[i],
        });
    };
    try {
        if (chrome.scripting && chrome.scripting.executeScript) {
            chrome.scripting.executeScript({
                target: {allFrames: true, tabId: tid},
                func: () => (typeof getFrameId === 'function' ? getFrameId() : 0),
            }, done);
        } else if (chrome.tabs.executeScript) {
            chrome.tabs.executeScript(tid, {
                allFrames: true,
                code: "typeof getFrameId === 'function' ? getFrameId() : 0",
            }, done);
        }
    } catch (e) {
        // scripting not available
    }
};

self.moveTab = function(message, sender, sendResponse) {
    if (!sender.tab) {
        return;
    }
    chrome.tabs.query({windowId: sender.tab.windowId}, (tabs) => {
        if (!tabs) return;
        const to = _fixTo(sender.tab.index + message.step * (message.repeats || 1), tabs.length);
        chrome.tabs.move(sender.tab.id, {index: to});
    });
};

self.duplicateTab = function(message, sender, sendResponse) {
    if (!sender.tab) {
        return;
    }
    const done = () => {
        if (message.active === false) {
            chrome.tabs.update(sender.tab.id, {active: true});
        }
    };
    if (typeof chrome.tabs.duplicate === "function") {
        chrome.tabs.duplicate(sender.tab.id, done);
    } else {
        chrome.tabs.create({url: sender.tab.url, index: sender.tab.index + 1}, done);
    }
};

self.reloadTab = function(message, sender, sendResponse) {
    if (sender.tab) {
        chrome.tabs.reload(sender.tab.id, {bypassCache: !!message.nocache});
    }
};

self.closeTab = function(message, sender, sendResponse) {
    if (sender.tab) {
        chrome.tabs.remove(sender.tab.id);
    }
};

self.getWindows = function(message, sender, sendResponse) {
    chrome.windows.getAll({populate: true}, (windows) => {
        const list = [];
        (windows || []).forEach((w) => {
            if (sender.tab && w.id === sender.tab.windowId) {
                return;
            }
            list.push({
                id: String(w.id),
                tabs: (w.tabs || []).map((t) => ({title: t.title, url: t.url})),
            });
        });
        _response(message, sendResponse, {windows: list});
    });
};

self.moveToWindow = function(message, sender, sendResponse) {
    if (!sender.tab) {
        return;
    }
    if (message.windowId === -1) {
        chrome.windows.create({tabId: sender.tab.id});
    } else {
        chrome.tabs.move(sender.tab.id, {windowId: message.windowId, index: -1}, () => {
            focusTab(message.windowId, sender.tab.id);
        });
    }
};

self.setZoom = function(message, sender, sendResponse) {
    if (!sender.tab) {
        return;
    }
    const tabId = sender.tab.id;
    const zoomFactor = (message.zoomFactor || 0) * (message.repeats || 1);
    if (zoomFactor === 0) {
        chrome.tabs.getZoomSettings(tabId, (settings) => {
            const defaultZoom = (settings && settings.defaultZoomFactor) ? settings.defaultZoomFactor : 1;
            chrome.tabs.setZoom(tabId, defaultZoom);
        });
    } else {
        chrome.tabs.getZoom(tabId, (zf) => {
            chrome.tabs.setZoom(tabId, (zf || 1) + zoomFactor);
        });
    }
};

self.muteTab = function(message, sender, sendResponse) {
    if (!sender.tab) {
        _response(message, sendResponse, {error: "no tab"});
        return;
    }
    chrome.tabs.get(sender.tab.id, (tab) => {
        if (chrome.runtime.lastError || !tab) {
            _response(message, sendResponse, {error: chrome.runtime.lastError ? chrome.runtime.lastError.message : "tab not found"});
            return;
        }
        const muted = !(tab.mutedInfo && tab.mutedInfo.muted);
        chrome.tabs.update(tab.id, {muted}, (updated) => {
            if (chrome.runtime.lastError) {
                _response(message, sendResponse, {error: chrome.runtime.lastError.message});
            } else {
                _response(message, sendResponse, {muted});
            }
        });
    });
};

self.suspendTabs = function(message, sender, sendResponse) {
    if (!sender.tab) {
        _response(message, sendResponse, {error: "no tab"});
        return;
    }
    if (typeof chrome.tabs.discard !== "function") {
        _response(message, sendResponse, {error: "tab discard API unavailable"});
        return;
    }
    chrome.tabs.query({windowId: sender.tab.windowId}, (tabs) => {
        const targets = (tabs || []).filter((t) => !t.active && !t.discarded);
        if (targets.length === 0) {
            _response(message, sendResponse, {count: 0});
            return;
        }
        let pending = targets.length;
        let count = 0;
        const errors = [];
        targets.forEach((tab) => {
            chrome.tabs.discard(tab.id, () => {
                if (chrome.runtime.lastError) {
                    errors.push(chrome.runtime.lastError.message);
                } else {
                    count++;
                }
                pending--;
                if (pending === 0) {
                    _response(message, sendResponse, {
                        count,
                        error: errors.length ? errors.join("; ") : undefined,
                    });
                }
            });
        });
    });
};

self.setSurfingkeysIcon = function(message, sender, sendResponse) {
    if (!sender.tab) {
        return;
    }
    const tabId = sender.tab.id;
    if (tabIconStatus[tabId] === message.status) {
        return;
    }
    const icon = message.status === "disabled" ? "icons/48-x.png" : "icons/48.png";
    actionApi.setIcon({path: icon, tabId}, () => void chrome.runtime.lastError);
    tabIconStatus[tabId] = message.status;
};

self.relayToUiHost = function(message, sender, sendResponse) {
    if (!sender.tab || typeof sender.frameId !== "number" || sender.frameId === 0) {
        return;
    }
    sendTabMessage(sender.tab.id, 0, {
        subject: "relayToUiHost",
        message: message.message,
        frameId: sender.frameId,
        documentId: sender.documentId,
    });
};

self.relayToFrame = function(message, sender, sendResponse) {
    if (!sender.tab || sender.frameId !== 0 || typeof message.frameId !== "number") {
        return;
    }
    const target = message.documentId ? {documentId: message.documentId} : {frameId: message.frameId};
    try {
        chrome.tabs.sendMessage(sender.tab.id, {
            subject: "relayToFrame",
            message: message.message,
        }, target, () => void chrome.runtime.lastError);
    } catch (e) {
        // frame gone
    }
};

self.getTopURL = function(message, sender, sendResponse) {
    return {url: sender.tab ? sender.tab.url : ""};
};

function parseTranslation(data) {
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
        return "";
    }
    return data[0].map((seg) => (seg && seg[0]) ? seg[0] : "").join("").trim();
}

function fetchTranslation(query, target) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(query)}`;
    return fetch(url).then((res) => {
        if (!res.ok) {
            throw new Error("translate HTTP " + res.status);
        }
        return res.json();
    });
}

self.translate = function(message, sender, sendResponse) {
    const query = (message.query || "").trim();
    const target = (message.target || (config.translate && config.translate.target) || "ko").toLowerCase();
    if (!query) {
        _response(message, sendResponse, {error: "empty text"});
        return;
    }
    fetchTranslation(query, target).then((data) => {
        let text = parseTranslation(data);
        let detected = (Array.isArray(data) && data[2]) ? String(data[2]) : "";
        let usedTarget = target;
        const sameLanguage = detected && detected.toLowerCase().split("-")[0] === target.split("-")[0];
        if (sameLanguage) {
            const alt = target.startsWith("en") ? "ko" : "en";
            return fetchTranslation(query, alt).then((altData) => {
                const altText = parseTranslation(altData);
                if (altText) {
                    text = altText;
                    usedTarget = alt;
                    detected = (altData[2]) ? String(altData[2]) : detected;
                }
                return {text, target: usedTarget, detected};
            });
        }
        return {text, target: usedTarget, detected};
    }).then((result) => {
        if (!result.text) {
            _response(message, sendResponse, {error: "empty translation"});
        } else {
            _response(message, sendResponse, result);
        }
    }).catch((e) => {
        _response(message, sendResponse, {error: e && e.message ? e.message : String(e)});
    });
};

self.updateInputHistory = function(message, sender, sendResponse) {
    let key, value;
    for (const k in message) {
        if (k === "action" || k === "needResponse") continue;
        key = k + "History";
        value = message[k];
        break;
    }
    if (!key) {
        _response(message, sendResponse, {history: []});
        return;
    }
    storageGet(key).then(async (data) => {
        let curr = data[key] || [];
        if (Array.isArray(value)) {
            curr = value;
        } else if (typeof value === "string" && value.trim().length) {
            curr = curr.filter((c) => c.trim().length && c !== value && c !== ".");
            curr.unshift(value);
            if (curr.length > 50) curr.pop();
        }
        const update = {};
        update[key] = curr;
        await storageSet(update);
        _response(message, sendResponse, {history: curr});
    });
};

self.writeClipboard = function(message, sender, sendResponse) {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        _response(message, sendResponse, {error: "clipboard unavailable"});
        return;
    }
    navigator.clipboard.writeText(message.text || "").then(
        () => _response(message, sendResponse, {}),
        (err) => _response(message, sendResponse, {error: err && err.message ? err.message : String(err)})
    );
};

self.getInputHistory = function(message, sender, sendResponse) {
    const key = (message.key || "") + "History";
    storageGet(key).then((data) => {
        _response(message, sendResponse, {history: data[key] || []});
    });
};

// ---------------------------------------------------------------------------
// Startup and listener plumbing
// ---------------------------------------------------------------------------

let pendingPorts = [];

function _response(message, sendResponse, result) {
    const idx = pendingPorts.indexOf(message);
    if (idx !== -1) {
        pendingPorts.splice(idx, 1);
    }
    sendResponse(result);
}

function handleMessage(message, sender, sendResponse) {
    if (!message || !message.action) {
        return;
    }
    if (self.hasOwnProperty(message.action)) {
        const result = self[message.action](message, sender, sendResponse);
        if (message.needResponse) {
            if (result) {
                sendResponse(result);
                message.needResponse = false;
            } else {
                pendingPorts.push(message);
            }
            return message.needResponse;
        }
        if (result) {
            sendResponse(result);
        }
    } else {
        console.log("[unexpected runtime message] " + JSON.stringify(message));
    }
}

chrome.runtime.onMessage.addListener(handleMessage);

chrome.tabs.onRemoved.addListener((tabId) => {
    delete tabMessages[tabId];
    delete tabIconStatus[tabId];
});

let lastActiveTabId = null;
function notifyTabActivated(tabId) {
    if (lastActiveTabId !== tabId) {
        if (lastActiveTabId !== null) {
            sendTabMessage(lastActiveTabId, 0, {subject: "tabDeactivated"});
        }
        sendTabMessage(tabId, 0, {subject: "tabActivated"});
        lastActiveTabId = tabId;
    }
}

chrome.tabs.onActivated.addListener((activeInfo) => {
    notifyTabActivated(activeInfo.tabId);
});

// Browser-level tab shortcuts: these fire even when page content has no
// keyboard focus (for example a fresh new tab), unlike the page mappings.
if (chrome.commands && chrome.commands.onCommand) {
    chrome.commands.onCommand.addListener((command) => {
        if (command === "native_tab_previous") {
            getActiveTab((tab) => _nextTab(tab, -1));
        } else if (command === "native_tab_next") {
            getActiveTab((tab) => _nextTab(tab, 1));
        }
    });
}

// Warm the cache on startup, if possible.
ensureConfigCacheLoaded();

export const helpers = {
    configToConf,
    refreshConfig,
    currentConfigResponse,
    broadcast,
};
