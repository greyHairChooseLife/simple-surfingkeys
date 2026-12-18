import Trie from './trie';
import KeyboardUtils from './keyboardUtils';
import {
    constructSearchURL,
    parseAnnotation,
    tabOpenLink,
} from './utils.js';

// Internal mapping helpers. The personal fork has no user JavaScript config, so
// this exposes only what the built-in mappings need.
function createAPI(clipboard, insert, normal, hints, visual, front) {
    function createKeyTarget(code, annotation, feature, repeatIgnore) {
        const keybound = {code};
        if (repeatIgnore) {
            keybound.repeatIgnore = repeatIgnore;
        }
        if (annotation) {
            const ag = parseAnnotation({annotation});
            keybound.feature_group = ag.feature_group;
            keybound.annotation = ag.annotation;
        }
        if (feature) {
            keybound.feature = feature;
        }
        return keybound;
    }

    function _mapkey(mode, keys, annotation, jscode, options) {
        options = options || {};
        keys = KeyboardUtils.encodeKeystroke(keys);
        mode.mappings.remove(keys);
        const featureGroup = (mode === visual) ? 9 : 14;
        const keybound = createKeyTarget(
            jscode,
            annotation,
            options.feature,
            options.repeatIgnore
        );
        if (!keybound.feature_group) {
            keybound.feature_group = featureGroup;
        }
        mode.mappings.add(keys, keybound);
    }

    function mapkey(keys, annotation, jscode, options) {
        _mapkey(normal, keys, annotation, jscode, options);
    }

    function vmapkey(keys, annotation, jscode, options) {
        _mapkey(visual, keys, annotation, jscode, options);
    }

    function imapkey(keys, annotation, jscode, options) {
        _mapkey(insert, keys, annotation, jscode, options);
    }

    function unmap(keystroke) {
        const encoded = KeyboardUtils.encodeKeystroke(keystroke);
        normal.mappings.remove(encoded);
        visual.mappings.remove(encoded);
    }

    function vunmap(keystroke) {
        visual.mappings.remove(KeyboardUtils.encodeKeystroke(keystroke));
    }

    function searchSelectedWith(searchURL) {
        let query = window.getSelection().toString();
        const open = (q) => {
            if (!q || !q.trim()) {
                return;
            }
            tabOpenLink(constructSearchURL(searchURL, encodeURIComponent(q)));
        };
        if (query && query.trim()) {
            open(query);
        } else {
            clipboard.read(function(response) {
                open(response && response.data);
            });
        }
    }

    function addSearchAlias(alias, prompt, searchURL, searchLeaderKey) {
        if (!/^[\u0000-\u007f]*$/.test(alias)) {
            throw new Error(`Invalid alias ${alias}, which must be ASCII characters.`);
        }
        if (front && front.addSearchAlias) {
            front.addSearchAlias(alias, prompt, searchURL);
        }
        function ssw() {
            searchSelectedWith(searchURL);
        }
        const prefix = searchLeaderKey || 's';
        mapkey(prefix + alias, ['#6Search selected with {0}', prompt], ssw);
        vmapkey(prefix + alias, ['#6Search selected with {0}', prompt], ssw);
    }

    function removeSearchAlias(alias, searchLeaderKey) {
        if (front && front.removeSearchAlias) {
            front.removeSearchAlias(alias);
        }
        const prefix = searchLeaderKey || 's';
        unmap(prefix + alias);
        vunmap(prefix + alias);
    }

    return {
        mapkey,
        vmapkey,
        imapkey,
        addSearchAlias,
        removeSearchAlias,
    };
}

export default createAPI;
