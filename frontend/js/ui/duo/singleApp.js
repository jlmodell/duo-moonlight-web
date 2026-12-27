/*
 * MoonlightWeb — Duo single-app launcher (fork).
 * Which host entry is the desktop, which mode a single app opens in, and the
 * one-shot mode a launch asks the stream to start in.
 */

import { DUO_MODES } from './duoLayout.js';

/** localStorage: Keys, Touch, or Pad for the next single-app launch. */
export const SINGLE_APP_MODE_KEY = 'mw_duo_single_app_mode';

/** sessionStorage: the mode this stream was asked to open in. Cleared when it ends. */
export const LAUNCH_MODE_KEY = 'mw_duo_launch_mode';

const DESKTOP_NAME =
    /^(full\s+)?desktop(\s+mode)?$|^(this\s+)?pc'?s\s+screen$|^windows\s+desktop$/i;

/**
 * The host's desktop entry. Sunshine and Rubylight usually call it Desktop.
 * A display card ("This PC's screen") counts too. Anything else is a single app.
 * @param {{name?: string, displayName?: string}|null|undefined} app
 */
export function isDesktopApp(app) {
    if (!app) return false;
    const name = String(app.name || app.displayName || '')
        .trim()
        .replace(/\s+/g, ' ');
    return DESKTOP_NAME.test(name);
}

/**
 * Desktop card first, then the other apps in the order they arrived.
 * @param {Array<{name?: string, displayName?: string}>} apps
 */
export function splitLauncherApps(apps) {
    const list = Array.isArray(apps) ? apps : [];
    const desktop = list.find((app) => isDesktopApp(app)) || null;
    const singles = list.filter((app) => app !== desktop);
    return { desktop, singles };
}

/** @param {Storage|null|undefined} storage */
export function readSingleAppMode(storage) {
    try {
        const v = storage ? storage.getItem(SINGLE_APP_MODE_KEY) : null;
        return DUO_MODES.includes(v) ? v : 'keys';
    } catch (e) {
        return 'keys';
    }
}

/** @param {Storage|null|undefined} storage @param {string} mode */
export function writeSingleAppMode(storage, mode) {
    if (!storage || !DUO_MODES.includes(mode)) return;
    try {
        storage.setItem(SINGLE_APP_MODE_KEY, mode);
    } catch (e) {
        /* private mode */
    }
}

function sessionStore() {
    try {
        return sessionStorage;
    } catch (e) {
        return null;
    }
}

/** Ask the next stream panel to open in this mode. Survives a relaunch of the same stream. */
export function armLaunchMode(mode) {
    const store = sessionStore();
    if (!store || !DUO_MODES.includes(mode)) return;
    try {
        store.setItem(LAUNCH_MODE_KEY, mode);
    } catch (e) {
        /* private mode */
    }
}

/** The armed mode, or null when this launch should use the last panel mode. */
export function peekLaunchMode() {
    const store = sessionStore();
    if (!store) return null;
    try {
        const v = store.getItem(LAUNCH_MODE_KEY);
        return DUO_MODES.includes(v) ? v : null;
    } catch (e) {
        return null;
    }
}

export function clearLaunchMode() {
    const store = sessionStore();
    if (!store) return;
    try {
        store.removeItem(LAUNCH_MODE_KEY);
    } catch (e) {
        /* private mode */
    }
}

/**
 * A user launch picks the opening mode. A single app uses the Auto-open
 * choice (Keys until the user picks another). Full Desktop leaves the last
 * panel mode alone.
 * @param {{name?: string, displayName?: string}|null} app
 * @param {Storage|null|undefined} storage
 */
export function armLaunchForApp(app, storage) {
    if (isDesktopApp(app)) {
        clearLaunchMode();
        return null;
    }
    const mode = readSingleAppMode(storage);
    armLaunchMode(mode);
    return mode;
}
