import {
    createElementWithContent,
    generateQuickGuid,
    getBrowserName,
    htmlEncode,
    rotateInput,
    setSanitizedContent,
} from '../common/utils.js';
import { SETTINGS_TO_CONF } from '../../common/config.js';
import { RUNTIME, runtime } from '../common/runtime.js';
import KeyboardUtils from '../common/keyboardUtils';
import Mode from '../common/mode';
import createClipboard from '../common/clipboard.js';
import createOmnibar from './omnibar.js';
import { createKeyConfig } from '../common/keyconfig.js';

const Front = (function() {
    const clipboard = createClipboard();
    Mode.init();

    const self = new Mode("Front");
    self._actions = {};
    self.topSize = [0, 0];
    let destroyListeners = [];
    self.addDestroyListener = (task) => {
        destroyListeners.push(task);
    };

    const omnibar = createOmnibar(self, clipboard);
    const keyConfig = createKeyConfig({omnibar});

    var _actions = self._actions,
        _callbacks = {};

    self.contentCommand = function(args, successById) {
        args.toContent = true;
        args.id = generateQuickGuid();
        if (successById) {
            args.ack = true;
            _callbacks[args.id] = successById;
        }
        top.postMessage({surfingkeys_uihost_data: args}, self.topOrigin);
    };

    self.postMessage = function(args) {
        top.postMessage({surfingkeys_uihost_data: args}, self.topOrigin);
    };

    var _display;
    self.addEventListener('keydown', function(event) {
        if (Mode.isSpecialKeyOf("<Esc>", event.sk_keyName)) {
            self.hidePopup();
            event.sk_stopPropagation = true;
        }
    });

    var _state;
    function State(pointerEvents, frameHeight, onEnter) {
        this.enter = function() {
            onEnter && onEnter();
            _state = this;
            top.postMessage({surfingkeys_uihost_data: {
                action: 'setFrontFrame',
                pointerEvents: pointerEvents,
                frameHeight: frameHeight
            }}, self.topOrigin);
        };
        this.nextState = function() {
            const visibleDivs = Array.from(document.body.querySelectorAll("body>div")).filter(function(n) {
                return n.style.display !== "none";
            });
            let pointerEvents = visibleDivs.map(function(d) {
                const id = d.id;
                const divNoPointerEvents = ["sk_keystroke", "sk_banner"];
                if (divNoPointerEvents.indexOf(id) !== -1) {
                    return false;
                } else if (id === "sk_status") {
                    return self.statusBar.querySelector('input') !== null;
                } else {
                    return !d.noPointerEvents;
                }
            });
            pointerEvents.push(false);
            pointerEvents = pointerEvents.reduce(function(a, b) {
                return a || b;
            });
            let ns;
            if (pointerEvents) {
                ns = stateInteractive;
            } else if (visibleDivs.length > 0) {
                ns = stateVisible;
            } else {
                ns = stateInvisible;
            }
            if (this !== ns) {
                ns.enter();
            }
        };
    }
    const stateInvisible = new State("none", "0px");
    const stateVisible = new State("none", "100%");
    const stateInteractive = new State("all", "100%", function() {
        window.focus();
    });
    _state = stateInvisible;

    self.flush = function() {
        _state.nextState();
    };

    const _omnibar = document.getElementById('sk_omnibar');
    self.statusBar = document.getElementById('sk_status');
    const _usage = document.getElementById('sk_usage');
    const _popup = document.getElementById('sk_popup');
    const _banner = document.getElementById('sk_banner');
    const _bubble = document.getElementById('sk_bubble');
    const sk_bubble_content = _bubble.querySelector("div.sk_bubble_content");
    const sk_bubble_arrow = _bubble.querySelector('div.sk_arrow');
    const sk_bubbleClassList = sk_bubble_content.classList;
    function clearScrollerIndicator() {
        sk_bubbleClassList.remove("sk_scroller_indicator_top");
        sk_bubbleClassList.remove("sk_scroller_indicator_middle");
        sk_bubbleClassList.remove("sk_scroller_indicator_bottom");
    }
    sk_bubble_content.onscroll = function() {
        clearScrollerIndicator();
        if (this.scrollTop === 0) {
            sk_bubbleClassList.add("sk_scroller_indicator_top");
        } else if (this.scrollTop + this.offsetHeight >= this.scrollHeight) {
            sk_bubbleClassList.add("sk_scroller_indicator_bottom");
        } else {
            sk_bubbleClassList.add("sk_scroller_indicator_middle");
        }
    };
    const keystroke = document.getElementById('sk_keystroke');

    _actions['hidePopup'] = function() {
        if (_display && _display.style.display !== "none") {
            _display.style.display = "none";
            self.flush();
            _display.onHide && _display.onHide();
            self.exit();
        }
    };
    self.hidePopup = _actions['hidePopup'];

    function setDisplay(td, render) {
        if (_display && _display.style.display !== "none") {
            _display.style.display = "none";
            _display.onHide && _display.onHide();
        }
        _display = td;
        _display.style.display = "";
        render && render();
    }

    function showElement(td, render, onHit) {
        self.enter(0, true);
        td.onHit = onHit;
        setDisplay(td, render);
        self.flush();
    }

    function localizeAnnotation(locale, annotation) {
        if (annotation.constructor.name === "Array") {
            const fmt = annotation[0];
            return fmt.format(...annotation.slice(1));
        }
        return annotation;
    }

    function buildUsage(metas, cb) {
        const feature_groups = [
            'Help',
            'Hints',
            'Scroll Page / Element',
            'Tabs',
            'Page Navigation',
            'Sessions',
            'Search selected with',
            'Clipboard',
            'Omnibar',
            'Visual Mode',
            'vim-like marks',
            'Settings',
            'Chrome URLs',
            'Proxy',
            'Misc',
            'Insert Mode',
            'Lurk Mode',
            'Regional Hints Mode',
        ];
        const locale = (str) => str;
        const help_groups = feature_groups.map(function() { return []; });
        metas = metas.concat(omnibar.mappings ? omnibar.mappings.getMetas(() => true) : []);
        metas.forEach(function(meta) {
            const w = KeyboardUtils.decodeKeystroke(meta.word);
            const annotation = localizeAnnotation(locale, meta.annotation);
            if (meta.feature_group === undefined || !help_groups[meta.feature_group]) {
                return;
            }
            const item = `<div><span class=kbd-span><kbd>${htmlEncode(w)}</kbd></span><span class=annotation>${annotation}</span></div>`;
            help_groups[meta.feature_group].push(item);
        });
        const html = help_groups.map(function(g, i) {
            if (g.length) {
                return "<div><div class=feature_name><span>{0}</span></div>{1}</div>".format(locale(feature_groups[i]), g.join(''));
            }
            return "";
        }).join("");
        cb(html);
    }

    _actions['showUsage'] = function(message) {
        showElement(_usage, () => {
            buildUsage(message.metas, function(usage) {
                setSanitizedContent(_usage, usage);
            });
        });
    };

    _actions['getUsage'] = function(message) {
        delete message.ack;
        buildUsage(message.metas, function(usage) {
            top.postMessage({surfingkeys_uihost_data: {
                data: usage,
                toContent: true,
                id: message.id
            }}, self.topOrigin);
        });
    };

    _actions['applyConfig'] = function(message) {
        const config = message.config;
        if (!config) {
            return;
        }
        if (config.settings) {
            for (const key of Object.keys(SETTINGS_TO_CONF)) {
                if (config.settings.hasOwnProperty(key) && runtime.conf.hasOwnProperty(SETTINGS_TO_CONF[key])) {
                    runtime.conf[SETTINGS_TO_CONF[key]] = config.settings[key];
                }
            }
        }
        if (config.styleContents && config.styleContents.theme !== undefined) {
            const themeEl = document.getElementById("sk_theme");
            if (themeEl) {
                themeEl.textContent = config.styleContents.theme;
            }
        }
        if (config.keys) {
            keyConfig.apply(config, {});
        }
    };

    _actions['addMapkey'] = function() {
        // user-defined JS snippets are not part of the personal config
    };

    self.showUsage = self.hidePopup;

    function showPopup(content) {
        setSanitizedContent(_popup, content);
        showElement(_popup);
    }

    _actions['showPopup'] = function(message) {
        showPopup(message.content);
    };

    _actions['showDialog'] = function(message) {
        showElement(_popup, () => {
            setSanitizedContent(_popup, htmlEncode(message.question) +
                '<div class="sk_dialog_buttons"><button id="sk_dialog_ok">Ok</button> <button id="sk_dialog_cancel">Cancel</button></div>');
            const ok = document.getElementById('sk_dialog_ok');
            const cancel = document.getElementById('sk_dialog_cancel');
            if (ok) {
                ok.onclick = () => {
                    self.contentCommand({action: 'dialogResponse', result: 'Ok'});
                    self.hidePopup();
                };
            }
            if (cancel) {
                cancel.onclick = () => {
                    self.contentCommand({action: 'dialogResponse', result: 'Cancel'});
                    self.hidePopup();
                };
            }
        });
    };

    _actions['openOmnibar'] = function(message) {
        showElement(_omnibar, () => {
            _omnibar.onShow(message);
            const style = message.style || "";
            setSanitizedContent(_omnibar.querySelector('style'), `#sk_omnibar {${style}}`);
        });
    };
    self.openOmnibar = _actions['openOmnibar'];

    _actions['openFinder'] = function() {
        Find.open();
    };

    function showBanner(content, linger_time) {
        _banner.style.cssText = "";
        _banner.style.display = "";
        _banner.style.top = "0px";
        setSanitizedContent(_banner, htmlEncode(content));
        self.flush();

        const timems = linger_time || 1600;
        setTimeout(function() {
            _banner.style.cssText = "";
            _banner.style.display = "none";
            self.flush();
        }, timems);
    }
    _actions['showBanner'] = function(message) {
        showBanner(message.content, message.linger_time);
    };

    _actions['showBubble'] = function(message) {
        const pos = message.position;
        pos.left += pos.winX;
        pos.top += pos.winY;
        _bubble.style.top = "0px";
        _bubble.style.left = "0px";
        setSanitizedContent(sk_bubble_content, message.content);
        sk_bubble_content.style.maxWidth = (pos.winWidth - 32) + "px";
        sk_bubble_content.scrollTop = 0;
        clearScrollerIndicator();
        _bubble.style.display = "";
        var w = _bubble.offsetWidth,
            h = _bubble.offsetHeight;
        var left = [pos.left - 11 - w / 2, w / 2];
        if (left[0] < pos.winX) {
            left[1] += left[0] - pos.winX;
            left[0] = pos.winX;
        } else if ((left[0] + w) > pos.winWidth) {
            left[1] += left[0] - pos.winX - pos.winWidth + w;
            left[0] = pos.winX + pos.winWidth - w;
        }
        sk_bubble_arrow.style.left = (left[1] + pos.width / 2 - 2) + "px";
        _bubble.style.left = left[0] + "px";
        _bubble.noPointerEvents = message.noPointerEvents;

        if (pos.top + pos.height / 2 > pos.winHeight / 2) {
            sk_bubble_arrow.setAttribute("dir", "down");
            sk_bubble_arrow.style.top = "100%";
            sk_bubble_content.style.maxHeight = (pos.top - 12 - 32) + "px";
            h = _bubble.offsetHeight;
            _bubble.style.top = (pos.top - h - 12) + "px";
        } else {
            sk_bubble_arrow.setAttribute("dir", "up");
            sk_bubble_arrow.style.top = "-12px";
            sk_bubble_content.style.maxHeight = (pos.winHeight - (pos.top + pos.height + 12) - 32) + "px";
            h = _bubble.offsetHeight;
            _bubble.style.top = pos.top + pos.height + 12 + "px";
        }
        if (sk_bubble_content.scrollHeight > sk_bubble_content.offsetHeight) {
            _bubble.noPointerEvents = false;
            sk_bubbleClassList.add("sk_scroller_indicator_top");
        }
        self.flush();
        if (!_bubble.noPointerEvents) {
            setDisplay(_bubble);
            self.enter(0, true);
        }
    };

    _actions['hideBubble'] = function() {
        _bubble.style.display = "none";
        self.flush();
    };

    _actions['visualUpdated'] = function() {
        const input = self.statusBar.querySelector('input');
        if (input) {
            input.focus();
        }
    };

    _actions['showStatus'] = function(message) {
        StatusBar.show(message.contents, message.duration);
    };

    self.toggleStatus = function(visible) {
        if (visible) {
            self.statusBar.style.display = "";
        } else {
            self.statusBar.style.display = "none";
        }
    };
    _actions['toggleStatus'] = function(message) {
        self.toggleStatus(message.visible);
    };

    var _pendingHint;
    function clearPendingHint() {
        if (_pendingHint) {
            clearTimeout(_pendingHint);
            _pendingHint = undefined;
        }
    }

    _actions['hideKeystroke'] = function() {
        if (keystroke.style.display !== "none") {
            keystroke.classList.remove("expandRichHints");
            setSanitizedContent(keystroke, "");
            keystroke.style.display = "none";
            self.flush();
        }
        if (runtime.conf.richHintsForKeystroke > 0 && runtime.conf.richHintsForKeystroke < 10000) {
            clearPendingHint();
        }
    };

    function showRichHints(keyHints) {
        const words = keyHints.accumulated;
        const cc = keyHints.candidates;
        const html = Object.keys(cc).sort().map(function(w) {
            const annotation = localizeAnnotation((str) => str, cc[w].annotation);
            if (annotation) {
                const nextKey = w.substr(keyHints.accumulated.length);
                return `<div><span class=kbd-span><kbd>${htmlEncode(KeyboardUtils.decodeKeystroke(keyHints.accumulated))}<span class=candidates>${htmlEncode(KeyboardUtils.decodeKeystroke(nextKey))}</span></kbd></span><span class=annotation>${annotation}</span></div>`;
            }
            return "";
        }).join("");
        if (html.length > 0 && _pendingHint) {
            setSanitizedContent(keystroke, html);
            keystroke.classList.add("expandRichHints");
            self.flush();
        }
    }
    _actions['showKeystroke'] = function(message) {
        if (keystroke.style.display !== "none" && keystroke.classList.contains("expandRichHints")) {
            showRichHints(message.keyHints);
        } else {
            clearPendingHint();
            keystroke.style.display = "";
            self.flush();
            const keys = keystroke.innerHTML + htmlEncode(KeyboardUtils.decodeKeystroke(message.keyHints.key));
            setSanitizedContent(keystroke, keys);

            if (runtime.conf.richHintsForKeystroke > 0 && runtime.conf.richHintsForKeystroke < 10000) {
                _pendingHint = setTimeout(function() {
                    showRichHints(message.keyHints);
                }, runtime.conf.richHintsForKeystroke);
            }
        }
    };

    _actions['initFrontend'] = function(message) {
        self.topOrigin = message.origin;
        self.topSize = message.winSize;
        return new Date().getTime();
    };
    _actions['destroyFrontend'] = function() {
        if (_display && _display.style.display !== "none") {
            return false;
        }
        for (const task of destroyListeners) {
            task();
        }
        return true;
    };

    window.addEventListener('message', function(event) {
        const _message = event.data && event.data.surfingkeys_frontend_data;
        if (_message === undefined) {
            return;
        }
        if (_callbacks[_message.id]) {
            const f = _callbacks[_message.id];
            if (!f(_message)) {
                delete _callbacks[_message.id];
            }
        } else if (_message.action && _actions.hasOwnProperty(_message.action)) {
            const ret = _actions[_message.action](_message);
            if (_message.ack) {
                top.postMessage({surfingkeys_uihost_data: {
                    data: ret,
                    action: _message.action + "Ack",
                    toContent: true,
                }}, self.topOrigin);
            }
        }
    }, true);

    return self;
})();

/**
 * The status bar displays the status of Surfingkeys current mode: Normal, visual, etc.
 */
var StatusBar = (function() {
    var self = {};
    var timerHide = null;
    var ui = Front.statusBar;

    self.show = function(contents, duration) {
        if (timerHide) {
            clearTimeout(timerHide);
            timerHide = null;
        }
        var span = ui.querySelectorAll('span');
        for (var i = 0; i < contents.length; i++) {
            if (contents[i] !== undefined) {
                setSanitizedContent(span[i], contents[i]);
            }
        }
        var lastSpan = -1;
        for (var j = 0; j < span.length; j++) {
            if (span[j].innerHTML.length) {
                lastSpan = j;
                span[j].style.padding = "0px 8px";
                span[j].style.borderRight = "1px solid #999";
            } else {
                span[j].style.padding = "";
                span[j].style.borderRight = "";
            }
        }
        if (lastSpan === -1) {
            ui.style.display = 'none';
        } else {
            span[lastSpan].style.borderRight = "";
            ui.style.display = 'block';
        }
        Front.flush();
        if (duration) {
            timerHide = setTimeout(function() {
                self.show(["", "", "", ""]);
            }, duration);
        }
    };
    return self;
})();

var Find = (function() {
    var self = new Mode("Find", "/");

    self.addEventListener('keydown', function(event) {
        event.sk_suppressed = true;
    }).addEventListener('mousedown', function(event) {
        if (event.target !== input) {
            reset();
        }
        event.sk_suppressed = true;
    });

    let input;
    let historyInc = 0;
    let userInput = "";
    let findHistory = [];

    function reset() {
        input = null;
        StatusBar.show(["", ""]);
        self.exit();
    }

    self.open = function() {
        StatusBar.show(["/", '<input id="sk_find" class="sk_theme"/>']);
        input = Front.statusBar.querySelector("input");
        input.oninput = function() {
            if (input.value.length && input.value !== ".") {
                Front.visualCommand({
                    action: 'visualUpdate',
                    query: input.value
                });
                input.focus();
                input.setSelectionRange(input.value.length, input.value.length);
            }
        };
        RUNTIME('getInputHistory', {key: 'find'}, function(response) {
            userInput = "";
            findHistory = (response && response.history) || [];
            historyInc = findHistory.length;
        });
        input.onkeydown = function(event) {
            if (Mode.isSpecialKeyOf("<Esc>", event.sk_keyName)) {
                reset();
                Front.visualCommand({
                    action: 'visualClear'
                });
            } else if (event.keyCode === KeyboardUtils.keyCodes.enter) {
                let query = input.value;
                if (query.length && query !== ".") {
                    if (event.ctrlKey) {
                        query = '\\b' + query + '\\b';
                    }
                    reset();
                    RUNTIME('updateInputHistory', {find: query});
                    Front.visualCommand({
                        action: 'visualEnter',
                        query: query
                    });
                }
            } else if (event.keyCode === KeyboardUtils.keyCodes.upArrow || event.keyCode === KeyboardUtils.keyCodes.downArrow) {
                if (findHistory.length) {
                    [input.value, historyInc] = rotateInput(findHistory, (event.keyCode === KeyboardUtils.keyCodes.downArrow), historyInc, userInput);
                    Front.visualCommand({
                        action: 'visualUpdate',
                        query: input.value
                    });
                    event.preventDefault();
                }
            } else {
                userInput = input.value;
                historyInc = findHistory.length;
            }
        };
        input.focus();
        self.enter();
    };
    return self;
})();

// The content script's front.js routes visual commands to the page's visual mode
// when the usage popup is not open. The frontend itself only carries the fin bar.
Front.visualCommand = function(args) {
    if (args.action === 'visualUpdate') {
        const usage = document.getElementById('sk_usage');
        if (usage && usage.style.display !== "none") {
            // find inside usage is not supported in the lean frontend
            return;
        }
    }
    Front.contentCommand(args);
};
