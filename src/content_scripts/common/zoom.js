import Mode from './mode';
import Trie from './trie';
import KeyboardUtils from './keyboardUtils';
import { RUNTIME } from './runtime.js';

function createZoomMode() {
    const self = new Mode("Zoom");

    self.mappings = new Trie();
    self.map_node = self.mappings;
    self.repeats = "";

    function zoom(delta) {
        RUNTIME('setZoom', {zoomFactor: delta});
    }

    self.mappings.add("i", {
        annotation: "Zoom in",
        feature_group: 3,
        feature: "zoom_in",
        code: function() {
            zoom(0.1);
        }
    });
    self.mappings.add("o", {
        annotation: "Zoom out",
        feature_group: 3,
        feature: "zoom_out",
        code: function() {
            zoom(-0.1);
        }
    });
    self.mappings.add("r", {
        annotation: "Reset zoom",
        feature_group: 3,
        feature: "zoom_reset",
        code: function() {
            zoom(0);
        }
    });
    self.mappings.add(KeyboardUtils.encodeKeystroke("<Esc>"), {
        annotation: "Exit zoom mode",
        feature_group: 3,
        feature: "exit",
        code: function() {
            self.exit();
        }
    });

    self.addEventListener('keydown', function(event) {
        if (event.sk_keyName.length) {
            Mode.handleMapKey.call(self, event, function() {
                self.exit();
            });
            event.sk_stopPropagation = true;
            event.sk_suppressed = true;
        }
    });

    self.statusLine = "Zoom";

    self.enterWith = function(delta) {
        zoom(delta);
        self.enter();
    };

    return self;
}

export default createZoomMode;
