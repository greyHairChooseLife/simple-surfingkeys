import Trie from '../common/trie';
import KeyboardUtils from '../common/keyboardUtils';
import Mode from '../common/mode';
import {
    filterByTitleOrUrl,
    regexFromString,
} from '../../common/utils.js';
import {
    constructSearchURL,
    createElementWithContent,
    getBrowserName,
    htmlEncode,
    safeDecodeURI,
    safeDecodeURIComponent,
    setSanitizedContent,
    timeStampString,
    toggleQuote,
} from '../common/utils.js';
import { RUNTIME, runtime } from '../common/runtime.js';

const separator = '➤';
const separatorHtml = `<span class='separator'>${separator}</span>`;

function createOmnibar(front, clipboard) {
    var self = new Mode("Omnibar");

    self.addEventListener('keydown', function(event) {
        if (event.sk_keyName.length) {
            Mode.handleMapKey.call(self, event);
        }
        event.sk_suppressed = true;
    }).addEventListener('mousedown', function(event) {
        if (!ui.contains(event.target)) {
            front.hidePopup();
        }
        event.sk_suppressed = true;
    });

    self.mappings = new Trie();
    self.map_node = self.mappings;

    function getPosition() {
        let p = runtime.conf.omnibarPosition;
        if (handler && handler.omnibarPosition) {
            p = handler.omnibarPosition;
        }
        return p;
    }

    function reopen(cb) {
        front.hidePopup();
        setTimeout(cb, 100);
    }

    const searchEngine = SearchEngine(self, front);

    function addMapping(key, feature, annotation, code) {
        const meta = {
            annotation,
            feature_group: 8,
            code,
        };
        if (feature) {
            meta.feature = feature;
        }
        self.mappings.add(KeyboardUtils.encodeKeystroke(key), meta);
    }

    addMapping("<Tab>", null, "Forward cycle through the candidates.", function() {
        rotateResult(getPosition() === "bottom");
    });
    addMapping("<Shift-Tab>", null, "Backward cycle through the candidates.", function() {
        rotateResult(getPosition() !== "bottom");
    });
    addMapping("<Ctrl-n>", "next", "Forward cycle through candidates.", function() {
        rotateResult(getPosition() === "bottom");
    });
    addMapping("<Ctrl-j>", "next_alt", "Forward cycle through candidates.", function() {
        rotateResult(getPosition() === "bottom");
    });
    addMapping("<Ctrl-p>", "previous", "Backward cycle through candidates.", function() {
        rotateResult(getPosition() !== "bottom");
    });
    addMapping("<Ctrl-k>", "previous_alt", "Backward cycle through candidates.", function() {
        rotateResult(getPosition() !== "bottom");
    });
    addMapping("<Esc>", null, "Close Omnibar", function() {
        front.hidePopup();
    });
    addMapping("<Ctrl-'>", null, "Toggle quotes in an input element", toggleQuote);

    function rotateResult(backward) {
        const items = Array.from(self.resultsDiv.querySelectorAll('#sk_omnibarSearchResult>ul>li'));
        const total = items.length;
        if (total > 0) {
            const fi = self.resultsDiv.querySelector('li.focused');
            if (fi) {
                fi.classList.remove('focused');
            }
            const lastFocused = items.indexOf(fi);
            const from = (lastFocused === -1) ? total : lastFocused;
            const toFocus = (backward ? (from + total) : (from + total + 2)) % (total + 1);
            if (toFocus < total) {
                self.focusItem(items[toFocus]);
                handler.onTabKey && handler.onTabKey();
            }
        }
    }

    self.focusItem = function(fi) {
        if (typeof(fi) === 'string') {
            fi = self.resultsDiv.querySelector(fi);
        }
        if (fi) {
            fi.classList.add('focused');
            const fiRect = fi.getBoundingClientRect();
            const resultsRect = self.resultsDiv.getBoundingClientRect();
            if (fiRect.top < resultsRect.top || fiRect.bottom > resultsRect.bottom) {
                const alignToTop = fiRect.top < resultsRect.top;
                fi.scrollIntoView(alignToTop);
            }
        }
    };

    var ui = document.getElementById('sk_omnibar');
    self.promptSpan = ui.querySelector('#sk_omnibarSearchArea>span.prompt');
    var resultPageSpan = ui.querySelector('#sk_omnibarSearchArea>span.resultPage');
    self.resultsDiv = ui.querySelector('#sk_omnibarSearchResult');

    self.copy = function(text) {
        self.input.style.display = "none";
        clipboard.write(text);
        self.input.style.display = "";
    };

    var lastInput = "", handler, lastHandler = null;

    self.triggerInput = function() {
        var event = new Event('input', {
            'bubbles': true,
            'cancelable': true
        });
        self.input.dispatchEvent(event);
    };

    self.expandAlias = function(alias, val) {
        var eaten = false;
        if (handler !== searchEngine && alias.length && searchEngine.aliases.hasOwnProperty(alias)) {
            lastHandler = handler;
            handler = searchEngine;
            Object.assign(searchEngine, searchEngine.aliases[alias]);
            setSanitizedContent(self.resultsDiv, "");
            setSanitizedContent(self.promptSpan, handler.prompt);
            setSanitizedContent(resultPageSpan, "");
            _items = null;
            self.collapsingPoint = val;
            self.input.value = val;
            if (val.length) {
                self.triggerInput();
            }
            eaten = true;
        }
        return eaten;
    };

    self.collapseAlias = function() {
        var eaten = false, val = self.input.value;
        if (lastHandler && handler !== lastHandler && (val === self.collapsingPoint || val === "")) {
            handler = lastHandler;
            lastHandler = null;
            setSanitizedContent(self.promptSpan, handler.prompt);
            if (val.length) {
                self.input.value = val.substr(0, val.length - 1);
            }
            self.triggerInput();
            eaten = true;
        }
        return eaten;
    };

    function _onIput() {
        if (lastInput !== self.input.value) {
            lastInput = self.input.value;
        }
        handler.onInput && handler.onInput.call(this);
    }

    function _onKeyDown(evt) {
        if (handler && handler.onKeydown && handler.onKeydown.call(evt.target, evt)) {
            return;
        }
        if (Mode.isSpecialKeyOf("<Esc>", evt.sk_keyName)) {
            front.hidePopup();
            evt.preventDefault();
        } else if (evt.keyCode === KeyboardUtils.keyCodes.enter) {
            handler.activeTab = !evt.ctrlKey;
            handler.tabbed = self.tabbed ^ evt.shiftKey;
            handler.onEnter() && front.hidePopup();
        } else if (evt.keyCode === KeyboardUtils.keyCodes.space) {
            const cursor = self.input.selectionStart;
            const textBeforeCursor = self.input.value.substring(0, cursor);
            const newQuery = self.input.value.substring(cursor);
            self.expandAlias(textBeforeCursor, newQuery) && evt.preventDefault();
        } else if (evt.keyCode === KeyboardUtils.keyCodes.backspace) {
            self.collapseAlias() && evt.preventDefault();
        }
    }

    function _createInput() {
        var _input = document.createElement("input");
        _input.oninput = _onIput;
        _input.onkeydown = _onKeyDown;
        _input.addEventListener('compositionstart', function() {
            _input.oninput = null;
            _input.onkeydown = null;
        });
        _input.addEventListener('compositionend', function() {
            _input.oninput = _onIput;
            _input.onkeydown = _onKeyDown;
            _onIput();
        });
        return _input;
    }

    self.highlight = function(rxp, str) {
        return (rxp === null) ? str : str.replace(rxp, function(m) {
            return "<span class=omnibar_highlight>" + m + "</span>";
        });
    };

    self.createURLItem = function(b, rxp) {
        b.title = (b.title && b.title !== "") ? b.title : safeDecodeURI(b.url);
        var type = "", additional = "";
        if (b.hasOwnProperty('lastVisitTime')) {
            type = "🕜";
            additional = `<span class=omnibar_timestamp># ${timeStampString(b.lastVisitTime)}</span>`;
        } else if (b.hasOwnProperty('dateAdded')) {
            type = "⭐";
            additional = `<span class=omnibar_folder>@ ${b.folderTitle || ""}</span>`;
        } else if (b.id !== undefined && b.windowId !== undefined) {
            type = "▣";
        }
        var li = createElementWithContent('li', `<div class="icon">${type}</div>`);
        li.appendChild(createElementWithContent('div',
            `<div class="title">${self.highlight(rxp, htmlEncode(b.title))} ${additional}</div><div class="url">${self.highlight(rxp, htmlEncode(safeDecodeURIComponent(b.url)))}</div>`,
            {"class": "text-container"}));
        li.url = b.url;
        li._item = b;
        if (b.id !== undefined && b.windowId !== undefined) {
            li.tabInfo = {tabId: b.id, windowId: b.windowId};
        }
        return li;
    };

    self.createItemFromRawHtml = function({html, props}) {
        const li = createElementWithContent('li', html);
        if (typeof props === "object") {
            Object.assign(li, props);
        }
        return li;
    };

    self.detectAndInsertURLItem = function(str, toList) {
        var urlPat = /^(?:https?:\/\/)?(?:[^@\/\n]+@)?(?:www\.)?([^:\/\n\s]+)\.([^:\/\n\s]+)/i;
        var urlPat1 = /^https?:\/\/(?:[^@\/\n]+@)?([^:\/\n\s]+)/i;
        if (urlPat.test(str)) {
            var url = str;
            if (!/^https?:\/\//.test(str)) {
                url = "http://" + str;
            }
            toList.unshift({title: str, url});
        } else if (urlPat1.test(str)) {
            toList.unshift({title: str, url: str});
        }
    };

    var _items, _showFolder;

    self.listURLs = function(items, showFolder) {
        _items = items;
        _showFolder = showFolder;
        var query = self.input.value.trim();
        var rxp = null;
        if (query.length) {
            rxp = regexFromString(query, runtime.getCaseSensitive(query), true);
        }
        self.listResults(items, function(b) {
            var li;
            if (b.hasOwnProperty('url') && b.url !== undefined) {
                if (getBrowserName() === "Firefox" && /^(place|data):/i.test(b.url)) {
                    return null;
                }
                li = self.createURLItem(b, rxp);
            } else if (_showFolder) {
                li = createElementWithContent('li', `<div class="title">▷ ${self.highlight(rxp, htmlEncode(b.title || ""))}</div>`);
                li.folder_name = b.title;
                li.folderId = b.id;
            }
            return li;
        });
    };

    self.listResults = function(items, renderItem) {
        setSanitizedContent(self.resultsDiv, "");
        if (!items || items.length === 0) {
            return;
        }
        const list = items.slice(0, runtime.conf.omnibarMaxResults || 10);
        if (getPosition() === "bottom") {
            list.reverse();
        }
        var ul = document.createElement("ul");
        list.forEach(function(b) {
            var li = renderItem(b);
            if (li) {
                ul.append(li);
                li.onclick = () => {
                    if (li.tabInfo) {
                        RUNTIME("focusTab", {
                            windowId: li.tabInfo.windowId,
                            tabId: li.tabInfo.tabId
                        });
                    } else if (li.url) {
                        RUNTIME("openLink", {
                            tab: {
                                tabbed: true,
                                active: true,
                            },
                            url: li.url
                        });
                    } else if (li.folderId) {
                        handler.openFolder && handler.openFolder(li.folderId, li.folder_name);
                    }
                };
            }
        });
        self.resultsDiv.append(ul);
        const nodes = self.resultsDiv.querySelectorAll("#sk_omnibarSearchResult>ul>li");
        if (runtime.conf.focusFirstCandidate || handler.focusFirstCandidate) {
            const fi = (getPosition() === "bottom") ? nodes.length - 1 : 0;
            if (nodes[fi]) {
                nodes[fi].classList.add('focused');
            }
        }
    };

    self.isUrl = function(input) {
        if (input.match(/\s+/)) {
            return false;
        }
        if (input.match(/^https?:\/\//)) {
            return true;
        }
        const regex = /^(?:www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b(?:[-a-zA-Z0-9()@:%_\+.~#?&\/=]*)$/;
        return input.match(regex);
    };

    self.openURL = function(url, tabbed, active) {
        RUNTIME("openLink", {
            tab: {
                tabbed: tabbed,
                active: active
            },
            url
        });
    };

    self.openFocused = function() {
        let fi = self.resultsDiv.querySelector('li.focused');
        let url;
        const inputValue = self.input.value;
        if (fi && fi.tabInfo) {
            RUNTIME("focusTab", {
                windowId: fi.tabInfo.windowId,
                tabId: fi.tabInfo.tabId
            });
            return this.activeTab;
        }
        if (fi) {
            url = fi.url;
        }
        if (!url) {
            if (!fi && inputValue) {
                if (self.isUrl(inputValue)) {
                    url = inputValue;
                } else {
                    url = "https://www.google.com/search?q=" + encodeURIComponent(inputValue);
                }
            }
        }
        if (url && url.length) {
            self.openURL(url, this.tabbed, this.activeTab);
        }
        return this.activeTab;
    };

    self.listBookmarkFolders = function(cb) {
        RUNTIME('getBookmarkFolders', null, function(response) {
            const bookmarkFolders = {};
            (response.folders || []).forEach((f) => {
                bookmarkFolders[f.id] = f;
            });
            cb && cb(response, bookmarkFolders);
        });
    };

    var _savedArgs;
    ui.onShow = function(args) {
        handler = handlers[args.type];
        if (!self.input) {
            self.input = _createInput();
            document.querySelector("#sk_omnibarSearchArea").insertBefore(self.input, resultPageSpan);
        }
        _savedArgs = args;
        ui.classList.remove("sk_omnibar_middle");
        ui.classList.remove("sk_omnibar_bottom");
        ui.classList.add("sk_omnibar_" + getPosition());
        if (getPosition() === "bottom") {
            self.resultsDiv.remove();
            ui.insertBefore(self.resultsDiv, document.querySelector("#sk_omnibarSearchArea"));
        } else {
            self.resultsDiv.remove();
            ui.append(self.resultsDiv);
        }
        self.tabbed = (args.tabbed !== undefined) ? args.tabbed : false;
        self.input.focus();
        self.enter();
        if (args.pref) {
            self.input.value = args.pref;
        }
        self.resultsDiv.className = "";
        handler.onOpen && handler.onOpen(args.extra);
        lastHandler = handler;
        setSanitizedContent(self.promptSpan, handler.prompt);
        setSanitizedContent(resultPageSpan, "");
        ui.scrollTop = 0;
    };

    ui.onHide = function() {
        _items = null;
        lastInput = "";
        self.input.value = "";
        self.input.placeholder = "";
        setSanitizedContent(self.resultsDiv, "");
        lastHandler = null;
        handler && handler.onClose && handler.onClose();
        self.exit();
        handler = null;
    };

    var handlers = {};

    self.addHandler = function(name, hdl) {
        if (!hdl.onEnter) {
            hdl.onEnter = self.openFocused.bind(hdl);
        }
        handlers[name] = hdl;
    };

    self.addHandler('Bookmarks', OpenBookmarks(self));
    self.addHandler('History', OpenURLs(`history${separatorHtml}`, self, () => {
        return new Promise((resolve) => {
            RUNTIME('getHistory', {
                maxResults: self.getHistoryCacheSize(),
                query: self.input.value,
                sortByMostUsed: runtime.conf.historyMUOrder
            }, function(response) {
                resolve(response.history || []);
            });
        });
    }));
    self.addHandler('URLs', OpenURLs(separatorHtml, self, () => {
        return new Promise((resolve) => {
            RUNTIME('getTabs', {
                queryInfo: runtime.conf.omnibarTabsQuery
            }, function(response) {
                let results = response.tabs || [];
                results = filterByTitleOrUrl(results, self.input.value, runtime.getCaseSensitive(self.input.value));
                resolve(results);
            });
        });
    }));
    self.addHandler('SearchEngine', searchEngine);
    self.addHandler('Windows', OpenWindows(self, front));

    self.getHistoryCacheSize = () => runtime.conf.omnibarHistoryCacheSize;

    return self;
}

function OpenBookmarks(omnibar) {
    const self = {
        prompt: `bookmark${separatorHtml}`,
    };
    let currentFolderId;
    const inFolder = [];

    function onFolderUp() {
        const fl = inFolder.pop();
        if (fl && fl.folderId) {
            currentFolderId = fl.folderId;
        } else {
            currentFolderId = undefined;
        }
        self.prompt = fl ? fl.prompt : `bookmark${separatorHtml}`;
        setSanitizedContent(omnibar.promptSpan, self.prompt);
        RUNTIME('getBookmarks', {parentId: currentFolderId}, self.onResponse);
    }

    self.openFolder = function(folderId, folderName) {
        inFolder.push({prompt: self.prompt, folderId: currentFolderId});
        self.prompt = folderName + separator;
        setSanitizedContent(omnibar.promptSpan, self.prompt);
        omnibar.input.value = "";
        currentFolderId = folderId;
        RUNTIME('getBookmarks', {parentId: currentFolderId}, self.onResponse);
    };

    self.onEnter = function() {
        const fi = omnibar.resultsDiv.querySelector('li.focused');
        if (fi && fi.folderId) {
            self.openFolder(fi.folderId, fi.folder_name);
            return false;
        }
        return omnibar.openFocused.call(self);
    };

    self.onOpen = function() {
        omnibar.listBookmarkFolders(function() {
            RUNTIME('getBookmarks', null, self.onResponse);
            if (omnibar.input.value !== "") {
                self.onInput();
            }
        });
    };

    self.onClose = function() {
        inFolder.length = 0;
        self.prompt = `bookmark${separatorHtml}`;
        currentFolderId = undefined;
    };

    self.onKeydown = function(event) {
        if (event.keyCode === KeyboardUtils.keyCodes.backspace && inFolder.length && !omnibar.input.value.length) {
            onFolderUp();
            return true;
        }
        return false;
    };

    self.onInput = function() {
        const query = omnibar.input.value;
        RUNTIME('getBookmarks', {
            parentId: currentFolderId,
            caseSensitive: runtime.getCaseSensitive(query),
            query
        }, self.onResponse);
    };

    self.onResponse = function(response) {
        let items = response.bookmarks || [];
        omnibar.listURLs(items, true);
    };

    return self;
}

function OpenURLs(prompt, omnibar, queryFn) {
    var self = {prompt};
    let sequenceNumber = 0;

    function queryAndList() {
        let myseq = ++sequenceNumber;
        queryFn().then((urls) => {
            if (myseq === sequenceNumber) {
                var val = omnibar.input.value;
                omnibar.detectAndInsertURLItem(val, urls);
                omnibar.listURLs(urls, false);
            }
        });
    }
    self.onOpen = function(arg) {
        if (arg) {
            omnibar.input.value = arg;
        }
        sequenceNumber = 0;
        queryAndList();
    };
    let debounceTimer;
    self.onInput = function() {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(queryAndList, 150);
    };
    self.onClose = function() {
        clearTimeout(debounceTimer);
    };
    return self;
}

function OpenWindows(omnibar, front) {
    const self = {
        prompt: `Move current tab to window${separatorHtml}`
    };

    self.getResults = function() {
        omnibar.cachedPromise = new Promise((resolve) => {
            RUNTIME('getWindows', {}, function(response) {
                resolve(response.windows || []);
            });
        });
    };
    self.onEnter = function() {
        const fi = omnibar.resultsDiv.querySelector('li.focused');
        let windowId = -1;
        if (fi && fi.windowId !== undefined) {
            windowId = fi.windowId;
        }
        RUNTIME('moveToWindow', {windowId});
        return true;
    };
    self.onOpen = function() {
        omnibar.input.placeholder = "Press enter without focusing an item to move to a new window.";
        self.getResults();
        self.onInput();
    };
    self.onInput = function() {
        omnibar.cachedPromise.then((cached) => {
            if (cached.length === 0) {
                RUNTIME('moveToWindow', {windowId: -1});
                front.hidePopup();
                return;
            }
            let filtered = cached;
            const query = omnibar.input.value;
            let rxp = null;
            if (query && query.length) {
                rxp = regexFromString(query, runtime.getCaseSensitive(query), false);
                filtered = cached.filter(function(w) {
                    for (const t of w.tabs) {
                        if (rxp.test(t.title || "") || rxp.test(t.url || "")) {
                            return true;
                        }
                    }
                    return false;
                });
            }
            rxp = regexFromString(query, runtime.getCaseSensitive(query), true);
            omnibar.listResults(filtered, function(w) {
                const li = createElementWithContent('li');
                li.windowId = parseInt(w.id);
                li.classList.add('window');
                w.tabs.forEach((t) => {
                    const div = createElementWithContent('div', '', {class: "tab_in_window"});
                    div.appendChild(createElementWithContent('div', omnibar.highlight(rxp, t.title || ""), {class: "title"}));
                    try {
                        div.appendChild(createElementWithContent('div', omnibar.highlight(rxp, new URL(t.url).origin), {class: "url"}));
                    } catch (e) {
                        div.appendChild(createElementWithContent('div', t.url || "", {class: "url"}));
                    }
                    li.appendChild(div);
                });
                li.url = w.tabs.map((t) => t.url).join("\n");
                return li;
            });
        });
    };
    return self;
}

function SearchEngine(omnibar, front) {
    var self = {};
    self.aliases = {};

    self.onOpen = function(arg) {
        if (arg && self.aliases[arg]) {
            Object.assign(self, self.aliases[arg]);
        }
        var q = omnibar.input.value;
        if (q.length) {
            omnibar.triggerInput();
        }
    };
    self.onClose = function() {
        self.prompt = undefined;
        self.url = undefined;
    };
    self.onInput = function() {
        omnibar.listResults([], function() {});
    };
    self.onEnter = function() {
        const query = omnibar.input.value;
        if (!self.url) {
            return false;
        }
        const url = constructSearchURL(self.url, encodeURIComponent(query));
        omnibar.openURL(url, this.tabbed, this.activeTab);
        return this.activeTab;
    };

    front._actions['addSearchAlias'] = function(message) {
        self.aliases[message.alias] = {
            prompt: '' + message.prompt + separatorHtml,
            url: message.url,
        };
    };
    front._actions['removeSearchAlias'] = function(message) {
        delete self.aliases[message.alias];
    };

    return self;
}

export default createOmnibar;
