import { RUNTIME } from './runtime.js';
import { DEFAULT_CONFIG } from '../../common/config.js';
import {
    getCssSelectorsOfEditable,
    getLargeElements,
    getWordUnderCursor,
    showBanner,
} from './utils.js';

let registeredAliases = [];

export function applyAliases(api, aliases) {
    for (const key of registeredAliases) {
        api.removeSearchAlias(key);
    }
    registeredAliases = [];
    for (const name of Object.keys(aliases || {})) {
        const alias = aliases[name];
        if (!alias || !alias.key || !alias.url) {
            continue;
        }
        api.addSearchAlias(alias.key, alias.name || name, alias.url);
        registeredAliases.push(alias.key);
    }
}

function getTableColumnHeads() {
    const tds = [];
    document.querySelectorAll("table").forEach(function(t) {
        const tr = t.querySelector("tr");
        if (tr) {
            tds.push(...tr.children);
        }
    });
    return tds;
}

function markdownTitle(title, fallback) {
    return String(title || fallback || "").replace(/\s+/g, " ").trim().replace(/([\[\]])/g, "\\$1");
}

function markdownLink(title, url) {
    return `[${markdownTitle(title, url)}](${url})`;
}

function collectPageLinks() {
    const links = [];
    const seen = new Set();
    document.querySelectorAll('a[href]').forEach((a) => {
        const raw = (a.getAttribute('href') || "").trim();
        if (!raw || raw.startsWith("#")) {
            return;
        }
        let url;
        try {
            url = new URL(a.href, location.href).href;
        } catch (e) {
            return;
        }
        if (/^(javascript|data|blob):/i.test(url)) {
            return;
        }
        if (seen.has(url)) {
            return;
        }
        seen.add(url);
        const img = a.querySelector('img[alt]');
        const title = (a.innerText || a.textContent || a.title || (img && img.getAttribute('alt')) || "").replace(/\s+/g, " ").trim();
        links.push({title: title || url, url});
    });
    return links;
}

export default function(api, clipboard, insert, normal, hints, visual, front, extra) {
    const {
        mapkey,
        vmapkey,
    } = api;
    extra = extra || {};
    const zoom = extra.zoom;
    const site = extra.site;
    const blocks = extra.blocks;

    function bind(mapFn, feature, key, annotation, code, options) {
        mapFn(key, annotation, code, Object.assign({feature}, options || {}));
    }
    const bindNormal = (feature, key, annotation, code, options) => bind(mapkey, feature, key, annotation, code, options);
    const bindVisual = (feature, key, annotation, code, options) => bind(vmapkey, feature, key, annotation, code, options);

    // --- Help ---------------------------------------------------------------
    bindNormal('usage_help', '?', '#0Show usage', function() {
        front.showUsage();
    });

    // --- Mode toggles -------------------------------------------------------
    bindNormal('pass_through', '<Alt-i>', '#0Enter PassThrough mode to temporarily suppress Surfingkeys', function() {
        normal.passThrough();
    });
    bindNormal('visual_toggle', 'v', '#9Toggle visual mode', function() {
        visual.toggle();
    }, {repeatIgnore: true});
    bindNormal('mark_add', 'm', '#10Add current URL to vim-like marks', normal.addVIMark);
    bindNormal('mark_jump', "'", '#10Jump to vim-like mark', normal.jumpVIMark);

    // --- Hints and page actions --------------------------------------------
    bindNormal('hint_current_tab', 'f', '#1Open a link in current tab', function() {
        hints.create("", hints.dispatchMouseClick);
    }, {repeatIgnore: true});
    bindNormal('hint_new_tab', 'F', '#1Open a link in new tab', function() {
        hints.create("", hints.dispatchMouseClick, {tabbed: true});
    });
    bindNormal('hint_multiple_links_new_tab', 'gf', '#1Open multiple links in new tabs', function() {
        hints.create("", hints.dispatchMouseClick, {multipleHits: true, statusLine: "Open multiple links in new tabs"});
    });
    bindNormal('hint_regional', 'L', '#1Enter regional Hints mode', function() {
        hints.create(getLargeElements(), () => {}, {regionalHints: true});
    });
    bindNormal('frame_switch', 'w', '#2Switch frames', function() {
        if (window === top) {
            hints.create("iframe", function(element) {
                element.scrollIntoView({
                    behavior: 'auto',
                    block: 'center',
                    inline: 'center'
                });
                normal.highlightElement(element);
                element.contentWindow.focus();
            }).then((hintsTotal) => {
                if (hintsTotal === 0) {
                    normal.rotateFrame();
                }
            });
        } else {
            normal.rotateFrame();
        }
    });
    bindNormal('page_previous', '[[', '#1Click on the previous link on current page', hints.previousPage);
    bindNormal('page_next', ']]', '#1Click on the next link on current page', hints.nextPage);
    bindNormal('edit_box_hint', 'i', '#1Go to edit box', function() {
        hints.create(getCssSelectorsOfEditable(), hints.dispatchMouseClick);
    });

    // --- Find / visual ------------------------------------------------------
    bindNormal('find_next', 'n', '#9Next found text', function() {
        visual.next(false);
    }, {repeatIgnore: true});
    bindNormal('find_previous', 'N', '#9Previous found text', function() {
        visual.next(true);
    }, {repeatIgnore: true});
    bindNormal('find_selection', '*', '#9Find selected text in current page', function() {
        visual.star();
        visual.toggle();
    });
    bindVisual('goto_line_end', 'gl', '#9Go to line end', function() {
        visual.feedkeys('$');
    });
    bindVisual('goto_line_start', 'gh', '#9Go to line start', function() {
        visual.feedkeys('0');
    });
    bindVisual('translate_word', 'q', '#9Translate selection or word under cursor', function() {
        const sel = window.getSelection();
        let text = sel ? sel.toString().trim() : "";
        if (!text) {
            text = getWordUnderCursor() || "";
        }
        if (!text) {
            return;
        }
        const b = visual.getCursorPixelPos();
        front.toggleTranslate(text, {
            top: b.top,
            left: b.left,
            height: b.height,
            width: b.width,
        });
    });

    // --- Omnibar ------------------------------------------------------------
    bindNormal('url_open_current', 'o', '#8Open URL in current tab', function() {
        front.openOmnibar({type: "URLs", tabbed: false});
    });
    bindNormal('bookmarks_open', 'b', '#8Open a bookmark', function() {
        front.openOmnibar({type: "Bookmarks", tabbed: false});
    });
    bindNormal('history_open', 'H', '#8Open URL from history', function() {
        front.openOmnibar({type: "History", tabbed: false});
    });
    bindNormal('add_bookmark', 'ab', '#8Bookmark current page', function() {
        RUNTIME('createBookmark', {
            page: {
                url: window.location.href,
                title: document.title,
            }
        }, function(resp) {
            if (resp && resp.error) {
                showBanner("Bookmark failed: " + resp.error);
            } else if (resp && resp.existed) {
                showBanner("Already bookmarked: " + (resp.folder || ""));
            } else if (resp && resp.bookmark) {
                showBanner("Bookmarked: " + (resp.folder || ""));
            }
        });
    });

    bindNormal('delete_bookmark', ';db', '#8Delete bookmark for current page', function() {
        RUNTIME('deleteBookmark', {}, function(resp) {
            if (resp && resp.error) {
                showBanner("Bookmark delete failed: " + resp.error);
            } else if (resp && resp.removed > 0) {
                showBanner("Removed bookmark" + (resp.folders && resp.folders.length ? ": " + resp.folders.join(", ") : ""));
            } else {
                showBanner("No bookmark for this page");
            }
        });
    });

    // --- Tabs and navigation -----------------------------------------------
    bindNormal('tab_previous', '<Alt-h>', '#3Go one tab left', function() {
        RUNTIME("previousTab", null, undefined);
    }, {repeatIgnore: true});
    bindNormal('tab_next', '<Alt-l>', '#3Go one tab right', function() {
        RUNTIME("nextTab", null, undefined);
    }, {repeatIgnore: true});
    bindNormal('history_back', 'J', '#4Go back in history', function() {
        history.go(-1);
    }, {repeatIgnore: true});
    bindNormal('history_forward', 'K', '#4Go forward in history', function() {
        history.go(1);
    }, {repeatIgnore: true});
    bindNormal('reload', 'r', '#4Reload the page', function() {
        RUNTIME("reloadTab", {nocache: false});
    });
    bindNormal('tab_close', 'x', '#3Close current tab', function() {
        RUNTIME("closeTab");
    });
    bindNormal('tab_restore', 'X', '#3Restore closed tab', function() {
        RUNTIME("openLast");
    });
    bindNormal('tab_duplicate', 'yt', '#3Duplicate current tab', function() {
        RUNTIME("duplicateTab");
    });
    bindNormal('tab_move_right', '>', '#3Move current tab to right', function() {
        RUNTIME('moveTab', {step: 1});
    });
    bindNormal('tab_move_left', '<', '#3Move current tab to left', function() {
        RUNTIME('moveTab', {step: -1});
    });
    bindNormal('tab_move_to_window', 'W', '#3Move current tab to another window', function() {
        front.openOmnibar({type: "Windows"});
    });
    bindNormal('tab_mute', ';m', '#3Mute/unmute current tab', function() {
        RUNTIME('muteTab', {}, function(resp) {
            if (resp && resp.error) {
                showBanner("Mute toggle failed: " + resp.error);
            } else if (resp) {
                showBanner(resp.muted ? "Tab muted" : "Tab unmuted");
            }
        });
    });

    bindNormal('suspend_inactive_tabs', ';sm', '#3Suspend inactive tabs in current window', function() {
        RUNTIME('suspendTabs', {}, function(resp) {
            if (resp && resp.error && !resp.count) {
                showBanner("Suspend failed: " + resp.error);
            } else if (resp && resp.count > 0) {
                showBanner("Suspended " + resp.count + " tabs");
            } else if (resp && resp.error) {
                showBanner("Suspend failed: " + resp.error);
            } else {
                showBanner("No inactive tabs to suspend");
            }
        });
    });

    // --- Clipboard ----------------------------------------------------------
    function openClipboardURL(tabbed) {
        clipboard.read(function(response) {
            const url = (response && response.data || "").trim();
            if (!url) {
                showBanner("Clipboard is empty.");
                return;
            }
            RUNTIME('openLink', {
                tab: {tabbed, active: true},
                url,
            });
        });
    }
    bindNormal('clipboard_url_open_new', 'P', '#7Open clipboard URL in new tab', function() {
        openClipboardURL(true);
    });
    bindNormal('clipboard_url_open_current', 'p', '#7Open clipboard URL in current tab', function() {
        openClipboardURL(false);
    });
    bindNormal('copy_url', 'yy', "#7Copy current page's URL", function() {
        if (RUNTIME.repeats > 1) {
            const num = RUNTIME.repeats;
            RUNTIME('getTabs', {queryInfo: {currentWindow: true}, byIndex: true}, function(response) {
                const start = Math.max(0, response.tabs.findIndex((t) => t.active));
                clipboard.write(response.tabs.slice(start, start + num).map((tab) => tab.url).join('\n'));
            });
            RUNTIME.repeats = 1;
        } else {
            clipboard.write(window.location.href);
        }
    });
    bindNormal('copy_link_url', 'ya', '#7Copy a link URL to the clipboard', function() {
        hints.create('*[href]', function(element) {
            clipboard.write(element.href);
        });
    });
    bindNormal('copy_element_text', 'yv', '#7Yank text of an element', function() {
        hints.create(extra.textAnchorPat || /(^[\n\r\s]*\S{3,}|\b\S{4,})/g, function(element) {
            clipboard.write(element[1] === 0 ? element[0].data.trim() : element[2].trim());
        });
    });
    bindNormal('copy_table_column', 'yc', '#7Copy a column of a table', function() {
        hints.create(getTableColumnHeads(), function(element) {
            const column = Array.from(element.closest("table").querySelectorAll("tr")).map(function(tr) {
                return tr.children.length > element.cellIndex ? tr.children[element.cellIndex].innerText : "";
            });
            clipboard.write(column.join("\n"));
        });
    });
    bindNormal('copy_table_columns', 'ymc', '#7Copy multiple columns of a table', function() {
        let rows = null;
        hints.create(getTableColumnHeads(), function(element) {
            const column = Array.from(element.closest("table").querySelectorAll("tr")).map(function(tr) {
                return tr.children.length > element.cellIndex ? tr.children[element.cellIndex].innerText : "";
            });
            if (!rows) {
                rows = column;
            } else {
                column.forEach(function(c, i) {
                    rows[i] += "\t" + c;
                });
            }
            clipboard.write(rows.join("\n"));
        }, {multipleHits: true});
    });
    bindNormal('download_image', ';di', '#7Download image', function() {
        hints.create('img', function(element) {
            RUNTIME('download', {url: element.src});
        });
    });
    bindNormal('copy_window_tab_urls', 'yY', "#7Copy all tabs' urls in current window", function() {
        RUNTIME('getTabs', {queryInfo: {currentWindow: true}, byIndex: true}, function(response) {
            clipboard.write(response.tabs.map((tab) => tab.url).join('\n'));
        });
    });
    bindNormal('copy_page_markdown', 'yl', '#7Copy current page as Markdown link', function() {
        clipboard.write(markdownLink(document.title, window.location.href), "Copied Markdown link");
    });

    bindNormal('copy_links_markdown', 'yL', '#7Copy all links on page as Markdown links', function() {
        const links = collectPageLinks();
        if (links.length === 0) {
            showBanner("No links found on this page.");
            return;
        }
        clipboard.write(links.map((l) => markdownLink(l.title, l.url)).join("\n"), "Copied " + links.length + " links");
    });

    bindNormal('page_links_omnibar', 'O', '#8Open page links in omnibar', function() {
        const links = collectPageLinks();
        if (links.length === 0) {
            showBanner("No links found on this page.");
            return;
        }
        front.openOmnibar({type: "PageLinks", extra: links, tabbed: false});
    });

    // --- Zoom ---------------------------------------------------------------
    bindNormal('zoom_enter_in', 'zi', '#3Zoom in', function() {
        if (zoom) {
            zoom.enterWith(0.1);
        }
    });
    bindNormal('zoom_enter_out', 'zo', '#3Zoom out', function() {
        if (zoom) {
            zoom.enterWith(-0.1);
        }
    });
    bindNormal('zoom_reset', 'zr', '#3Zoom reset', function() {
        RUNTIME('setZoom', {zoomFactor: 0});
    });

    // --- Misc ---------------------------------------------------------------
    bindNormal('fullscreen_toggle', '<Alt-Enter>', '#1Toggle fullscreen', function() {
        if (!document.fullscreenElement) {
            const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
            if (p && p.catch) p.catch(() => {});
        } else {
            const p = document.exitFullscreen && document.exitFullscreen();
            if (p && p.catch) p.catch(() => {});
        }
    });
    bindNormal('dark_mode_toggle', ';dm', '#12Toggle dark mode for current site', function() {
        if (site) {
            site.toggleDarkMode();
        }
    });
    bindNormal('blocked_elements_unblock', ';bl', '#12Unblock a blocked element on current site', function() {
        if (blocks) {
            blocks.showBlockedForUnblock(hints);
        }
    });

    applyAliases(api, DEFAULT_CONFIG.aliases);
}
