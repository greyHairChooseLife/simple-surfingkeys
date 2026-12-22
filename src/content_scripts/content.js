import { RUNTIME, dispatchSKEvent, runtime, skEventName } from './common/runtime.js';
import { configToConf } from '../common/config.js';
import Mode from './common/mode.js';
import createNormal from './common/normal.js';
import startScrollNodeObserver from './common/observer.js';
import createInsert from './common/insert.js';
import createVisual from './common/visual.js';
import createHints from './common/hints.js';
import createClipboard from './common/clipboard.js';
import createFront from './front.js';
import createAPI from './common/api.js';
import createDefaultMappings, {applyAliases} from './common/default.js';
import createZoomMode from './common/zoom.js';
import { createKeyConfig } from './common/keyconfig.js';
import { createSiteFeatures } from './common/site.js';
import { createBlocks } from './common/block.js';
import {
    generateQuickGuid,
    getRealEdit,
    isEditable,
    isInUIFrame,
    showBanner,
} from './common/utils.js';

function parseCssSections(text, names) {
    const result = {};
    names.forEach((name) => { result[name] = ""; });
    if (!text) {
        return result;
    }
    const re = new RegExp('/\\*\\s*(' + names.join('|') + ')\\s*\\*/', 'ig');
    if (!re.test(text)) {
        names.forEach((name) => { result[name] = text.trim(); });
        return result;
    }
    re.lastIndex = 0;
    let current = null;
    let lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
        if (current) {
            result[current] = text.slice(lastIndex, match.index).trim();
        }
        current = match[1].toLowerCase();
        lastIndex = re.lastIndex;
    }
    if (current) {
        result[current] = text.slice(lastIndex).trim();
    }
    return result;
}

function applyRuntimeSettings(config) {
    const conf = configToConf(config);
    for (const key of Object.keys(conf)) {
        runtime.conf[key] = conf[key];
    }
    runtime.conf.translateTarget = (config.translate && config.translate.target) || "ko";
}

function applyConfig(modes, config) {
    applyRuntimeSettings(config);

    const featureGroups = {
        dark_mode: ["normal.dark_mode_toggle"],
        block_elements: ["normal.blocked_elements_unblock", "regional.block_element"],
        inline_translate: ["visual.translate_word"],
    };
    modes.keyConfig.apply(config, featureGroups);

    const siteToggleKey = config.keys && config.keys.normal ? config.keys.normal.site_toggle : "<Alt-s>";
    if (siteToggleKey === false || siteToggleKey === "") {
        Mode.specialKeys["<Alt-s>"] = [];
    } else {
        Mode.specialKeys["<Alt-s>"] = [siteToggleKey || "<Alt-s>"];
    }
    runtime.conf.siteToggleKey = siteToggleKey;

    applyAliases(modes.api, config.aliases);

    const contents = config.styleContents || {};
    if (contents.hints) {
        const hintsSections = parseCssSections(contents.hints, ["click", "text"]);
        if (hintsSections.click !== undefined) {
            modes.hints.style(hintsSections.click);
        }
        if (hintsSections.text !== undefined) {
            modes.hints.style(hintsSections.text, "text");
        }
    }
    if (contents.visual) {
        const parsed = parseCssSections(contents.visual, ["marks", "cursor"]);
        if (parsed.marks) {
            modes.visual.style("marks", parsed.marks);
        }
        if (parsed.cursor) {
            modes.visual.style("cursor", parsed.cursor);
        }
    }

    modes.site.init(config);
    modes.blocks.setEnabled(config.features.block_elements !== false);
    modes.front.applyConfig(config);
}

function applyState(modes) {
    RUNTIME('getState', null, function(resp) {
        if (resp && resp.state === "disabled") {
            modes.normal.disable();
        } else {
            modes.normal.enable();
            Mode.showStatus();
        }
        if (window === top) {
            RUNTIME('setSurfingkeysIcon', {
                status: (resp && resp.state === "disabled") ? "disabled" : "enabled",
            });
        }
    });
}

function loadConfig(modes) {
    RUNTIME('getConfig', null, function(resp) {
        if (resp && resp.config) {
            applyConfig(modes, resp.config);
        }
        applyState(modes);
    });
}

function _initModules() {
    const blocks = createBlocks();
    blocks.apply();
    const site = createSiteFeatures();
    const zoom = createZoomMode();
    const clipboard = createClipboard();
    const insert = createInsert();
    const normal = createNormal(insert);
    normal.enter();
    startScrollNodeObserver(normal);
    const hints = createHints(insert, normal, clipboard, blocks);
    const visual = createVisual(clipboard, hints);
    const front = createFront(insert, normal, hints, visual);
    const api = createAPI(clipboard, insert, normal, hints, visual, front, {});

    createDefaultMappings(api, clipboard, insert, normal, hints, visual, front, {
        zoom,
        site,
        blocks,
        textAnchorPat: runtime.conf.textAnchorPat,
    });

    const modesMap = {
        normal,
        visual,
        insert,
        zoom_mode: zoom,
        regional: hints.regional,
    };
    const keyConfig = createKeyConfig(modesMap);

    const modes = {
        normal,
        insert,
        visual,
        hints,
        front,
        api,
        zoom,
        site,
        blocks,
        keyConfig,
    };
    loadConfig(modes);
    return modes;
}

function _initContent(modes) {
    window.frameId = generateQuickGuid();
    runtime.on('settingsUpdated', function(msg) {
        if (msg.configChanged) {
            loadConfig(modes);
        } else if (msg.blocklistChanged) {
            applyState(modes);
        }
    });

    if (runtime.conf.stealFocusOnLoad && !isInUIFrame()
        && document.body && document.body.childElementCount > 1) {
        var elm = getRealEdit();
        elm && elm.blur();
    }
}

window.getFrameId = function () {
    if (!window.frameId && window.innerWidth > 16 && window.innerHeight > 16
        && document.body && document.body.childElementCount > 0
        && runtime.conf.ignoredFrameHosts.indexOf(window.origin) === -1
        && (!window.frameElement || (parseInt("0" + getComputedStyle(window.frameElement).zIndex) >= 0
            && window.frameElement.offsetWidth > 16 && window.frameElement.offsetHeight > 16))
    ) {
        _initContent(_initModules());
    }
    return window.frameId;
};

Mode.init(window === top ? undefined : () => {
    window.addEventListener("focus", () => {
        getFrameId();
    }, {once: true});
});

function start() {
    if (window === top) {
        const modes = _initModules();
        _initContent(modes);
        // Start the frontend iframe now for the visible tab. The background's
        // tabActivated message can arrive before this listener exists on a new
        // tab, which would defer iframe creation until the first keypress.
        if (document.visibilityState === 'visible') {
            modes.front.attach();
        }
        runtime.on('tabActivated', function() {
            modes.front.attach();
        });
        runtime.on('tabDeactivated', function() {
            modes.front.detach();
        });
        runtime.on('setScrollPos', function(msg) {
            setTimeout(() => {
                document.scrollingElement.scrollLeft = msg.scrollLeft;
                document.scrollingElement.scrollTop = msg.scrollTop;
            }, 1000);
        });
        runtime.on('showBanner', function(msg) {
            showBanner(msg.message, 3000);
        });
        document.addEventListener(skEventName("ensureFrontEnd"), function() {
            modes.front.attach();
        });
    } else {
        document.addEventListener(skEventName("iframeBoot"), () => {
            _initContent(_initModules());
        }, {once: true});
    }
}

export { start };
