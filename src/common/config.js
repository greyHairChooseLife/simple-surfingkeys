// Shared default configuration for the personal Surfingkeys fork.
// Everything here can be overridden in ~/.config/surfingkeys/config.toml.

export const DEFAULT_CONFIG = {
    settings: {
        rich_hints_for_keystroke: 500,
        omnibar_suggestion: false,
        mode_after_yank: "Normal",
        hint_align: "center",
        smooth_scroll: true,
        scroll_step_size: 70,
        smart_case: true,
        case_sensitive: false,
        omnibar_max_results: 10,
        omnibar_history_cache_size: 100,
        omnibar_position: "middle",
        focus_first_candidate: false,
        enable_auto_focus: true,
        steal_focus_on_load: true,
    },
    features: {
        dark_mode: true,
        block_elements: true,
        inline_translate: true,
        reddit_escape_block: true,
    },
    dark_mode: {
        default_domains: [
            "tasks.google.com",
            "mail.google.com",
            "stackoverflow.com",
            "medium.com",
            "superuser.com",
            "stackexchange.com",
            "archlinux.org",
            "papago.naver.com",
            "acmicpc.net",
        ],
    },
    translate: {
        target: "ko",
    },
    bookmarks: {
        save_folder: "Bookmarks bar",
    },
    aliases: {
        google: {
            key: "g",
            name: "google",
            url: "https://www.google.com/search?q=",
        },
        duckduckgo: {
            key: "d",
            name: "duckduckgo",
            url: "https://duckduckgo.com/?q=",
        },
        reddit: {
            key: "r",
            name: "reddit",
            url: "https://www.reddit.com/search/?q=",
        },
        youtube: {
            key: "y",
            name: "youtube",
            url: "https://www.youtube.com/results?search_query=",
        },
        wikipedia: {
            key: "w",
            name: "wikipedia",
            url: "https://en.wikipedia.org/wiki/",
        },
    },
    styles: {
        theme_file: "theme.css",
        hints_file: "hints.css",
        visual_file: "visual.css",
    },
    keys: {
        normal: {
            scroll_down: "j",
            scroll_up: "k",
            scroll_left: "h",
            scroll_right: "l",
            scroll_half_page_down: "d",
            scroll_half_page_up: "u",
            scroll_top: "gg",
            scroll_bottom: "G",
            scroll_target_cycle: "cs",
            hint_current_tab: "f",
            hint_new_tab: "F",
            hint_multiple_links_new_tab: "gf",
            hint_regional: "L",
            frame_switch: "w",
            page_previous: "[[",
            page_next: "]]",
            edit_box_hint: "i",
            visual_toggle: "v",
            find_open: "/",
            find_next: "n",
            find_previous: "N",
            find_selection: "*",
            mark_add: "m",
            mark_jump: "'",
            url_open_current: "o",
            url_edit_current: ";u",
            bookmarks_open: "b",
            add_bookmark: "ab",
            delete_bookmark: ";db",
            history_open: "H",
            tab_previous: "<Alt-h>",
            tab_next: "<Alt-l>",
            history_back: "J",
            history_forward: "K",
            reload: "r",
            tab_close: "x",
            tab_restore: "X",
            tab_duplicate: "yt",
            tab_move_right: ">",
            tab_move_left: "<",
            tab_move_to_window: "W",
            tab_mute: ";m",
            suspend_inactive_tabs: ";sm",
            clipboard_url_open_new: "P",
            clipboard_url_open_current: "p",
            copy_url: "yy",
            copy_link_url: "ya",
            copy_element_text: "yv",
            copy_table_column: "yc",
            copy_table_columns: "ymc",
            copy_window_tab_urls: "yY",
            download_image: ";di",
            copy_page_markdown: "yl",
            copy_links_markdown: "yL",
            page_links_omnibar: "O",
            zoom_enter_in: "zi",
            zoom_enter_out: "zo",
            zoom_reset: "zr",
            fullscreen_toggle: "<Alt-Enter>",
            dark_mode_toggle: ";dm",
            usage_help: "?",
            pass_through: "<Alt-i>",
            site_toggle: "<Alt-s>",
            blocked_elements_unblock: ";bl",
        },
        visual: {
            goto_line_end: "gl",
            goto_line_start: "gh",
            translate_word: "q",
        },
        insert: {
            escape: ";j",
            line_end: "<Ctrl-e>",
            line_start: "<Ctrl-a>",
            line_start_alt: "<Home>",
            delete_to_line_start: "<Ctrl-u>",
            word_backward: "<Alt-b>",
            word_forward: "<Alt-f>",
            delete_word_backward: "<Alt-w>",
            delete_word_forward: "<Alt-d>",
            esc: "<Esc>",
        },
        omnibar: {
            next: "<Ctrl-n>",
            next_alt: "<Ctrl-j>",
            previous: "<Ctrl-p>",
            previous_alt: "<Ctrl-k>",
        },
        zoom_mode: {
            zoom_in: "i",
            zoom_out: "o",
            zoom_reset: "r",
            exit: "<Esc>",
        },
        regional: {
            exit: "<Esc>",
            copy_text: "ct",
            copy_html: "ch",
            delete: "d",
            select_parent: "p",
            block_element: "b",
        },
    },
};

export const SETTINGS_TO_CONF = {
    rich_hints_for_keystroke: "richHintsForKeystroke",
    omnibar_suggestion: "omnibarSuggestion",
    mode_after_yank: "modeAfterYank",
    hint_align: "hintAlign",
    smooth_scroll: "smoothScroll",
    scroll_step_size: "scrollStepSize",
    smart_case: "smartCase",
    case_sensitive: "caseSensitive",
    omnibar_max_results: "omnibarMaxResults",
    omnibar_history_cache_size: "omnibarHistoryCacheSize",
    omnibar_position: "omnibarPosition",
    focus_first_candidate: "focusFirstCandidate",
    enable_auto_focus: "enableAutoFocus",
    steal_focus_on_load: "stealFocusOnLoad",
};

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Merge a parsed TOML object over DEFAULT_CONFIG. Unknown keys are ignored so a
// typo in the config file cannot break the extension.
export function mergeConfig(parsed) {
    const config = clone(DEFAULT_CONFIG);
    if (!isPlainObject(parsed)) {
        return config;
    }

    if (isPlainObject(parsed.settings)) {
        for (const key of Object.keys(config.settings)) {
            if (Object.prototype.hasOwnProperty.call(parsed.settings, key)) {
                config.settings[key] = parsed.settings[key];
            }
        }
    }

    if (isPlainObject(parsed.features)) {
        for (const key of Object.keys(config.features)) {
            if (typeof parsed.features[key] === "boolean") {
                config.features[key] = parsed.features[key];
            }
        }
    }

    if (isPlainObject(parsed.dark_mode) && Array.isArray(parsed.dark_mode.default_domains)) {
        config.dark_mode.default_domains = parsed.dark_mode.default_domains.filter((d) => typeof d === "string");
    }

    if (isPlainObject(parsed.translate) && typeof parsed.translate.target === "string") {
        config.translate.target = parsed.translate.target;
    }

    if (isPlainObject(parsed.bookmarks) && typeof parsed.bookmarks.save_folder === "string" && parsed.bookmarks.save_folder.trim()) {
        config.bookmarks.save_folder = parsed.bookmarks.save_folder;
    }

    if (isPlainObject(parsed.aliases)) {
        for (const name of Object.keys(parsed.aliases)) {
            const alias = parsed.aliases[name];
            if (!isPlainObject(alias)) {
                continue;
            }
            const entry = config.aliases[name] || {};
            if (typeof alias.key === "string") {
                entry.key = alias.key;
            }
            if (typeof alias.name === "string") {
                entry.name = alias.name;
            }
            if (typeof alias.url === "string") {
                entry.url = alias.url;
            }
            if (entry.key && entry.name && entry.url) {
                config.aliases[name] = entry;
            }
        }
    }

    if (isPlainObject(parsed.styles)) {
        for (const key of ["theme_file", "hints_file", "visual_file"]) {
            if (typeof parsed.styles[key] === "string") {
                config.styles[key] = parsed.styles[key];
            }
        }
    }

    if (isPlainObject(parsed.keys)) {
        for (const mode of Object.keys(config.keys)) {
            const section = parsed.keys[mode];
            if (!isPlainObject(section)) {
                continue;
            }
            for (const feature of Object.keys(config.keys[mode])) {
                if (Object.prototype.hasOwnProperty.call(section, feature)) {
                    const value = section[feature];
                    if (typeof value === "string" || value === false) {
                        config.keys[mode][feature] = value;
                    }
                }
            }
        }
    }

    return config;
}

export function configToConf(config) {
    const conf = {};
    for (const key of Object.keys(SETTINGS_TO_CONF)) {
        if (config.settings.hasOwnProperty(key)) {
            conf[SETTINGS_TO_CONF[key]] = config.settings[key];
        }
    }
    return conf;
}
