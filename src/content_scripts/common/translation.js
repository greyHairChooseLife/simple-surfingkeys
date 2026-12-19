// Shared translation state between the visual mode and the front command relay.
let state = {
    active: false,
    pending: false,
    text: "",
    token: 0,
};

export function isTranslationActive() {
    return state.active;
}

export function getTranslationText() {
    return (state.active && !state.pending) ? state.text : "";
}

export function startTranslation() {
    state.active = true;
    state.pending = true;
    state.text = "";
    state.token++;
    return state.token;
}

export function completeTranslation(token, text, error) {
    if (token !== state.token || !state.active) {
        return false;
    }
    state.pending = false;
    state.text = error ? "" : (text || "");
    return true;
}

export function endTranslation() {
    state.active = false;
    state.pending = false;
    state.text = "";
    state.token++;
}
