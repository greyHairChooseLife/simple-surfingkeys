import KeyboardUtils from './keyboardUtils';

// Applies the keys section of the TOML config to mappings tagged with meta.feature.
// Mappings keep their metadata when the config changes a key, so a feature can be
// unbound and rebound without losing its action.
export function createKeyConfig(modes) {
    const bindings = new Map();

    function scan(modeName) {
        const mode = modes[modeName];
        if (!mode || !mode.mappings) {
            return;
        }
        let map = bindings.get(modeName);
        if (!map) {
            map = new Map();
            bindings.set(modeName, map);
        }
        mode.mappings.getWords().forEach((word) => {
            const node = mode.mappings.find(word);
            const meta = node && node.meta;
            if (meta && meta.feature && !map.has(meta.feature)) {
                map.set(meta.feature, {
                    meta,
                    defaultKey: word,
                    currentKey: word,
                });
            }
        });
    }

    function apply(config, featureGroups) {
        Object.keys(modes).forEach(scan);
        const disabled = new Set();
        if (featureGroups && config.features) {
            Object.keys(featureGroups).forEach((featureName) => {
                if (config.features[featureName] === false) {
                    featureGroups[featureName].forEach((ref) => disabled.add(ref));
                }
            });
        }

        for (const [modeName, map] of bindings.entries()) {
            const mode = modes[modeName];
            if (!mode) continue;
            const keysConf = (config.keys && config.keys[modeName]) || {};
            for (const [feature, entry] of map.entries()) {
                let desired;
                if (disabled.has(modeName + "." + feature)) {
                    desired = false;
                } else if (Object.prototype.hasOwnProperty.call(keysConf, feature)) {
                    desired = keysConf[feature];
                } else {
                    desired = entry.defaultKey;
                }
                const encoded = (desired === false || desired === "") ? null : KeyboardUtils.encodeKeystroke(desired);
                if (encoded === entry.currentKey) {
                    continue;
                }
                if (entry.currentKey) {
                    mode.mappings.remove(entry.currentKey);
                }
                if (encoded) {
                    mode.mappings.add(encoded, entry.meta);
                    entry.currentKey = encoded;
                } else {
                    entry.currentKey = null;
                }
            }
        }
    }

    return {apply, scan};
}
