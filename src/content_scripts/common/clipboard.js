import { RUNTIME } from './runtime.js';
import {
    actionWithSelectionPreserved,
    getBrowserName,
    setSanitizedContent,
    showBanner,
} from './utils.js';

function createClipboard() {
    const self = {};
    const holder = document.createElement('textarea');
    holder.contentEditable = true;
    holder.enableAutoFocus = true;
    holder.id = 'sk_clipboard';

    function copyWithExecCommand(text) {
        actionWithSelectionPreserved(function() {
            document.documentElement.appendChild(holder);
            holder.value = text;
            holder.select();
            document.execCommand('copy');
            holder.value = '';
            holder.remove();
        });
    }

    function pasteWithExecCommand() {
        let data = "";
        actionWithSelectionPreserved(function() {
            document.documentElement.appendChild(holder);
            holder.value = '';
            setSanitizedContent(holder, '');
            holder.focus();
            document.execCommand("paste");
            data = holder.value;
            if (data === "") {
                data = holder.innerHTML.replace(/<br>/gi, "\n");
            }
            holder.remove();
        });
        return data;
    }

    self.read = function(onReady) {
        if (navigator.clipboard && typeof navigator.clipboard.readText === "function") {
            navigator.clipboard.readText().then((data) => {
                setTimeout(() => onReady({data}), 0);
            }).catch(() => {
                onReady({data: pasteWithExecCommand()});
            });
        } else {
            onReady({data: pasteWithExecCommand()});
        }
    };

    self.write = function(text, notice) {
        const cb = () => {
            if (notice === null) {
                return;
            }
            showBanner(notice === undefined ? "Copied: " + text : notice);
        };
        if (getBrowserName() === "Firefox") {
            RUNTIME("writeClipboard", {text}, function(response) {
                if (response && response.error) {
                    copyWithExecCommand(text);
                }
                cb();
            });
            return;
        }
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(text).then(cb).catch(() => {
                copyWithExecCommand(text);
                cb();
            });
        } else {
            copyWithExecCommand(text);
            cb();
        }
    };

    return self;
}

export default createClipboard;
