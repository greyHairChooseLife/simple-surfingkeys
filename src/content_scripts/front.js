import {
    createElementWithContent,
    generateQuickGuid,
    getAnnotations,
    getDocumentOrigin,
    getExtensionOrigin,
    htmlEncode,
    initSKFunctionListener,
} from './common/utils.js';
import { RUNTIME, dispatchSKEvent, runtime } from './common/runtime.js';
import createUiHost from './uiframe.js';
import {
    startTranslation,
    completeTranslation,
    endTranslation,
    isTranslationActive,
} from './common/translation.js';

function createFront(insert, normal, hints, visual) {
    var self = {};

    var frontendPromise;

    function newFrontEnd() {
        frontendPromise = new Promise(function (resolve) {
            createUiHost({}, (res) => {
                resolve(res);
                applyUserSettings();
            }, receiveFromUiHost);
        });
    }

    function withUiHost(message, cb) {
        if (!frontendPromise) {
            if (message.action === "hideKeystroke" || document.body === null) {
                return;
            }
            newFrontEnd();
        }
        frontendPromise.then(cb);
    }

    var _callbacks = {};
    self.command = function(args, successById) {
        args.toFrontend = true;
        args.origin = getDocumentOrigin();
        args.id = generateQuickGuid();
        if (successById) {
            args.ack = true;
            _callbacks[args.id] = successById;
        }
        sendToUiHost(args);
    };

    function sendToUiHost(message) {
        if (window === top) {
            withUiHost(message, (uiHost) => uiHost.receiveFromTop(message));
        } else {
            RUNTIME('relayToUiHost', {message});
        }
    }
    if (window === top) {
        runtime.on('relayToUiHost', function(msg) {
            withUiHost(msg.message, (uiHost) => uiHost.receiveFromFrame(msg.message, msg.frameId, msg.documentId));
        });
    } else {
        runtime.on('relayToFrame', function(msg) {
            receiveFromUiHost(msg.message);
        });
    }

    var _uiUserSettings = [];
    function applyUserSettings() {
        for (var cmd of _uiUserSettings) {
            self.command(cmd);
        }
    }

    function applyUICommand(cmd) {
        _uiUserSettings.push(cmd);
        if (frontendPromise) {
            frontendPromise.then(function() {
                self.command(cmd);
            });
        }
    }

    // Push the TOML config to the frontend iframe: settings, omnibar keys, theme.
    self.applyConfig = function(config) {
        applyUICommand({
            action: 'applyConfig',
            config: {
                keys: config.keys,
                settings: config.settings,
                styleContents: config.styleContents,
            },
        });
    };

    var _registeredAliases = [];
    self.addSearchAlias = function(alias, prompt, url) {
        _registeredAliases.push(alias);
        applyUICommand({
            action: 'addSearchAlias',
            alias,
            prompt,
            url,
        });
    };
    self.removeSearchAlias = function(alias) {
        const idx = _registeredAliases.indexOf(alias);
        if (idx !== -1) {
            _registeredAliases.splice(idx, 1);
        }
        applyUICommand({
            action: 'removeSearchAlias',
            alias,
        });
    };

    var _actions = {};

    function showBubble(pos, msg, noPointerEvents) {
        if (msg && msg.length > 0) {
            pos.winWidth = window.innerWidth;
            pos.winHeight = window.innerHeight;
            pos.winX = 0;
            pos.winY = 0;
            if (window.frameElement) {
                pos.winX = window.frameElement.offsetLeft;
                pos.winY = window.frameElement.offsetTop;
            }
            self.command({
                action: "showBubble",
                content: msg,
                position: pos,
                noPointerEvents: noPointerEvents,
            });
        }
    }

    self.toggleTranslate = function(word, pos) {
        if (isTranslationActive()) {
            endTranslation();
            self.command({action: 'hideBubble'});
            return;
        }
        const token = startTranslation();
        showBubble(pos, htmlEncode("Translating..."), true);
        RUNTIME('translate', {query: word, target: runtime.conf.translateTarget}, function(resp) {
            if (!completeTranslation(token, resp && resp.text, resp && resp.error)) {
                return;
            }
            if (resp && resp.error) {
                showBubble(pos, htmlEncode("Translation failed: " + resp.error), true);
            } else if (resp && resp.text) {
                showBubble(pos, htmlEncode(resp.text), true);
            } else {
                showBubble(pos, htmlEncode("No translation result."), true);
            }
        });
    };

    _actions["dialogResponse"] = function (message) {
        if (message.result === "Ok" && onDialogResponseOk) {
            onDialogResponseOk();
        } else {
            onDialogResponseOk = null;
        }
    };

    var onDialogResponseOk = null;

    self.executeCommand = function (cmd) {
        self.command({
            action: 'executeCommand',
            cmdline: cmd
        });
    };

    var frameElement = createElementWithContent('div', 'Hi, I\'m here now!', {id: "sk_frame"});
    frameElement.fromSurfingKeys = true;
    function highlightElement(sn) {
        document.documentElement.append(frameElement);
        var rect = sn.rect;
        frameElement.style.top = rect.top + "px";
        frameElement.style.left = rect.left + "px";
        frameElement.style.width = rect.width + "px";
        frameElement.style.height = rect.height + "px";
        frameElement.style.display = "";
        setTimeout(function() {
            frameElement.remove();
        }, sn.duration);
    }

    function getAllAnnotations() {
        let mappings = [ normal.mappings,
            visual.mappings,
            insert.mappings
        ];
        if (hints && hints.regional) {
            mappings.push(hints.regional.mappings);
        }
        return mappings.map(getAnnotations).reduce(function(a, b) {
            return a.concat(b);
        });
    }

    self.showUsage = function() {
        self.command({
            action: 'showUsage',
            metas: getAllAnnotations()
        });
    };

    self.getUsage = function(cb) {
        self.command({
            action: 'getUsage',
            metas: getAllAnnotations()
        }, function(response) {
            cb(response.data);
        });
    };

    function hidePopup() {
        self.command({
            action: 'hidePopup'
        });
    }

    self.openOmnibar = function(args) {
        args.action = 'openOmnibar';
        self.command(args);
    };

    self.showStatus = function (msgs, duration) {
        const waitForHostScripts = 0;
        setTimeout(() => {
            self.command({
                action: "showStatus",
                contents: msgs,
                duration: duration
            });
        }, waitForHostScripts);
    };
    self.toggleStatus = function (visible) {
        self.command({
            action: "toggleStatus",
            visible: visible
        });
    };

    var _keyHints = {
        accumulated: "",
        candidates: {},
        key: ""
    };

    initSKFunctionListener("front", {
        showPopup: (content) => {
            self.command({
                action: 'showPopup',
                content
            });
        },
        showDialog: (question, onOk) => {
            self.command({
                action: 'showDialog',
                question
            });
            onDialogResponseOk = onOk;
        },
        highlightElement,
        hidePopup,
        openFinder: () => {
            self.command({
                action: "openFinder"
            });
        },
        showBanner: (msg, linger_time) => {
            self.command({
                action: "showBanner",
                content: msg,
                linger_time: linger_time
            });
        },
        showBubble,
        hideBubble: () => {
            self.command({
                action: 'hideBubble'
            });
        },
        hideKeystroke: () => {
            _keyHints.accumulated = "";
            _keyHints.candidates = {};
            self.command({
                action: 'hideKeystroke'
            });
        },
        showKeystroke: (key, mode) => {
            _keyHints.accumulated += key;
            _keyHints.key = key;
            _keyHints.candidates = {};

            var root = mode.mappings.find(_keyHints.accumulated);
            if (root) {
                root.getMetas(function() {
                    return true;
                }).forEach(function(m) {
                    _keyHints.candidates[m.word] = {
                        annotation: m.annotation
                    };
                });
            }

            self.command({
                action: 'showKeystroke',
                keyHints: _keyHints
            });
        },
        openOmnibar: self.openOmnibar,
        showStatus: self.showStatus,
        toggleStatus: self.toggleStatus,
    });

    _actions['bookmarkTitleConfirmed'] = function(message) {
        RUNTIME('createBookmark', {page: {url: message.url, title: message.title}}, function(resp) {
            let content;
            if (resp && resp.error) {
                content = "Bookmark failed: " + resp.error;
            } else if (resp && resp.existed) {
                content = "Already bookmarked: " + (resp.folder || "");
            } else if (resp && resp.bookmark) {
                content = "Bookmarked: " + (resp.folder || "");
            }
            if (content) {
                self.command({action: 'showBanner', content});
            }
        });
    };

    _actions["visualUpdate"] = function(message) {
        clearPendingQuery();
        _pendingQuery = setTimeout(function() {
            visual.visualUpdate(message.query);
            self.command({
                action: "visualUpdated"
            });
        }, 500);
    };

    var _pendingQuery;
    function clearPendingQuery() {
        if (_pendingQuery) {
            clearTimeout(_pendingQuery);
            _pendingQuery = undefined;
        }
    }

    _actions["visualClear"] = function(message) {
        clearPendingQuery();
        visual.visualClear();
    };

    _actions["visualEnter"] = function(message) {
        clearPendingQuery();
        visual.visualEnter(message.query);
    };

    _actions["emptySelection"] = function(message) {
        visual.emptySelection();
    };

    _actions["getBackFocus"] = function(response) {
        window.focus();
        if (window === top && frontendPromise) {
            frontendPromise.then((uiHost) => {
                if (uiHost.shadowRoot.contains(document.activeElement)) {
                    document.activeElement.blur();
                }
            });
        }
    };

    _actions["getPageText"] = function() {
        return document.body ? document.body.innerText : "";
    };

    var _active = window === top;
    _actions['deactivated'] = function() {
        _active = false;
    };

    _actions['activated'] = function() {
        _active = true;
    };

    runtime.on('focusFrame', function(msg) {
        if (msg.frameId === window.frameId) {
            window.focus();
            document.body.scrollIntoView({
                behavior: 'auto',
                block: 'center',
                inline: 'center'
            });
            highlightElement({
                duration: 500,
                rect: {
                    top: 0,
                    left: 0,
                    width: window.innerWidth,
                    height: window.innerHeight
                }
            });
        }
    });

    function receiveFromUiHost(_message) {
        if (!_message) {
            return;
        }
        if (_message.action === "frontendDestroyed") {
            frontendPromise = undefined;
        } else if (_active) {
            if (_callbacks[_message.id]) {
                var f = _callbacks[_message.id];
                if (!f(_message)) {
                    delete _callbacks[_message.id];
                }
            } else if (_message.action && _actions.hasOwnProperty(_message.action)) {
                var ret = _actions[_message.action](_message);
                if (_message.ack && ret) {
                    if (!ret.then) {
                        ret = Promise.resolve(ret);
                    }
                    ret.then((data) => sendToUiHost({
                        data,
                        toFrontend: true,
                        origin: _message.origin,
                        id: _message.id
                    }));
                }
            }
        } else if (_message.action === "activated") {
            _actions['activated'](_message);
        }
    }

    var uiHostDetaching;
    self.attach = function() {
        if (uiHostDetaching) {
            clearTimeout(uiHostDetaching);
            uiHostDetaching = undefined;
        }
        if (!frontendPromise) {
            newFrontEnd();
        }
        if (normal && normal.statusLine) {
            ModeShowStatus();
        }
    };

    function ModeShowStatus() {
        // avoid importing Mode just for one call
        dispatchSKEvent("front", ['showStatus', [normal.statusLine]]);
    }

    self.detach = function() {
        if (frontendPromise) {
            frontendPromise.then((uiHost) => {
                uiHostDetaching = setTimeout(function() {
                    uiHost.tryDetach();
                }, 3000);
            });
        }
    };

    return self;
}

export default createFront;
