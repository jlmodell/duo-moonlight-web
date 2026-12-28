/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): the laptop keyboard's key table. No DOM.
 */

/** Windows virtual-key codes for the modifier keys. */
export const MOD_VK = { shift: 0x10, ctrl: 0x11, alt: 0x12, meta: 0x5b };

const SYM = {
    '`': 0xc0,
    '-': 0xbd,
    '=': 0xbb,
    '[': 0xdb,
    ']': 0xdd,
    '\\': 0xdc,
    ';': 0xba,
    "'": 0xde,
    ',': 0xbc,
    '.': 0xbe,
    '/': 0xbf,
};

function key(label, vk, extra = {}) {
    return { label, vk, flex: extra.flex || 1, ...extra };
}

function letter(ch) {
    return key(ch, ch.toUpperCase().charCodeAt(0), { char: ch, letter: true });
}

/** Unshifted character → the legend Shift types. */
export const SHIFT_LEGEND = {
    '`': '~',
    1: '!',
    2: '@',
    3: '#',
    4: '$',
    5: '%',
    6: '^',
    7: '&',
    8: '*',
    9: '(',
    0: ')',
    '-': '_',
    '=': '+',
    '[': '{',
    ']': '}',
    '\\': '|',
    ';': ':',
    "'": '"',
    ',': '<',
    '.': '>',
    '/': '?',
};

/**
 * What a key face should read.
 * @param {{label: string, char?: string, letter?: boolean}} key
 * @param {{shift?: boolean, caps?: boolean}} state
 */
export function legendFor(key, state = {}) {
    const shift = !!state.shift;
    const caps = !!state.caps;
    if (key.letter && key.char) {
        const upper = shift !== caps;
        return upper ? key.char.toUpperCase() : key.char.toLowerCase();
    }
    if (shift && key.char && SHIFT_LEGEND[key.char]) return SHIFT_LEGEND[key.char];
    if (state.fn && key.fnLabel) return key.fnLabel;
    return key.label;
}

/** @param {Record<string, string>} mods @param {string} [tail] */
export function comboLabel(mods, tail) {
    const parts = [];
    if (mods.ctrl && mods.ctrl !== 'off') parts.push('Ctrl');
    if (mods.shift && mods.shift !== 'off') parts.push('Shift');
    if (mods.alt && mods.alt !== 'off') parts.push('Alt');
    if (mods.meta && mods.meta !== 'off') parts.push('Win');
    if (!parts.length) return '';
    parts.push(tail || '…');
    return parts.join(' + ');
}

function digit(ch) {
    return key(ch, ch.charCodeAt(0), { char: ch });
}

function symbol(label, ch) {
    return key(label, SYM[ch], { char: ch });
}

function fKey(n) {
    return key('F' + n, 0x6f + n);
}

/**
 * Rows of the 75% keyboard. F-keys stay on the slim top row. Fn turns the
 * arrow keys into Home, End, PgUp and PgDn. A tap on Ctrl, Alt, Shift or Win
 * latches; a second tap locks it.
 * @param {boolean|{fn?: boolean, swapEscCaps?: boolean}} [opts]
 */
export function keyboardRows(opts = false) {
    const swap = !!(opts && opts.swapEscCaps);
    const corner = swap
        ? key('Caps', 0x14, { flex: 1.15, caps: true, danger: true })
        : key('Esc', 0x1b, { flex: 1.15, danger: true });
    const homeLead = swap
        ? key('Esc', 0x1b, { flex: 1.45, danger: true })
        : key('Caps', 0x14, { flex: 1.45, caps: true, danger: true });
    const number = [
        symbol('`', '`'),
        ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map(digit),
        symbol('-', '-'),
        symbol('=', '='),
        key('Bksp', 0x08, { flex: 1.7, danger: true, repeat: true }),
    ];
    return [
        {
            id: 'fnrow',
            slim: true,
            keys: [
                corner,
                ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(fKey),
                key('Del', 0x2e, { flex: 1.15, repeat: true }),
            ],
        },
        { id: 'number', keys: number },
        {
            id: 'qwerty',
            keys: [
                key('Tab', 0x09, { flex: 1.35 }),
                ...'qwertyuiop'.split('').map(letter),
                symbol('[', '['),
                symbol(']', ']'),
                symbol('\\', '\\'),
            ],
        },
        {
            id: 'home',
            keys: [
                homeLead,
                ...'asdfghjkl'.split('').map(letter),
                symbol(';', ';'),
                symbol("'", "'"),
                key('Enter', 0x0d, { flex: 1.7, danger: true }),
            ],
        },
        {
            id: 'shift',
            keys: [
                key('Shift', MOD_VK.shift, { mod: 'shift', flex: 1.7, danger: true }),
                ...'zxcvbnm'.split('').map(letter),
                symbol(',', ','),
                symbol('.', '.'),
                symbol('/', '/'),
                key('↑', 0x26, { flex: 0.95, repeat: true, fnVk: 0x21, fnLabel: 'PgUp' }),
                key('Shift', MOD_VK.shift, { mod: 'shift', flex: 1.35, danger: true }),
            ],
        },
        {
            id: 'mods',
            keys: [
                key('Ctrl', MOD_VK.ctrl, { mod: 'ctrl', flex: 1.15 }),
                key('Win', MOD_VK.meta, { mod: 'meta', flex: 1.05 }),
                key('Alt', MOD_VK.alt, { mod: 'alt', flex: 1.05 }),
                key('Nav', 0, { nav: true, flex: 1.15 }),
                key('Space', 0x20, { char: ' ', flex: 3.6 }),
                key('Alt', MOD_VK.alt, { mod: 'alt', flex: 1.05 }),
                key('Fn', 0, { fn: true, flex: 0.95 }),
                key('←', 0x25, { flex: 0.9, repeat: true, fnVk: 0x24, fnLabel: 'Home' }),
                key('↓', 0x28, { flex: 0.9, repeat: true, fnVk: 0x22, fnLabel: 'PgDn' }),
                key('→', 0x27, { flex: 0.9, repeat: true, fnVk: 0x23, fnLabel: 'End' }),
            ],
        },
    ];
}

/** Every host key the keyboard can send, Fn layer included. */
export function keyboardKeyCodes() {
    const codes = new Set([0x14, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28]);
    for (const layer of [false, true]) {
        for (const row of keyboardRows(layer)) {
            for (const k of row.keys) {
                if (k.vk) codes.add(k.vk);
            }
        }
    }
    for (const row of keyboardRows({ swapEscCaps: true })) {
        for (const k of row.keys) {
            if (k.vk) codes.add(k.vk);
        }
    }
    return codes;
}

/**
 * Modifier flags for a key that is about to go out.
 * @param {Record<string, string>} mods name → off | held | latched | locked
 */
export function modFlags(mods) {
    const on = (name) => mods[name] && mods[name] !== 'off';
    return {
        ctrlKey: !!on('ctrl'),
        shiftKey: !!on('shift'),
        altKey: !!on('alt'),
        metaKey: !!on('meta'),
    };
}

/**
 * What a modifier key does on pointer down and up.
 * Held while the finger is down; a short tap latches for the next key; a
 * second tap while latched locks it until it is tapped off.
 * @param {string} state off | held | latched | locked
 * @param {'down'|'up'} phase
 * @param {{quick?: boolean, doubleTap?: boolean}} [timing]
 * @returns {{state: string, send: 'down'|'up'|null}}
 */
export function stepModifier(state, phase, timing = {}) {
    if (phase === 'down') {
        if (state === 'locked') return { state: 'off', send: 'up' };
        if (state === 'latched') {
            if (timing.doubleTap) return { state: 'locked', send: null };
            return { state: 'off', send: 'up' };
        }
        if (state === 'held') return { state: 'held', send: null };
        return { state: 'held', send: 'down' };
    }
    if (state !== 'held') return { state, send: null };
    if (timing.quick) return { state: 'latched', send: null };
    return { state: 'off', send: 'up' };
}

/**
 * After a typing key, latched modifiers release. Held and locked ones stay.
 * @param {Record<string, string>} mods
 * @returns {string[]} names that must send keyup
 */
export function releaseLatched(mods) {
    const names = [];
    for (const name of Object.keys(mods)) {
        if (mods[name] === 'latched') {
            mods[name] = 'off';
            names.push(name);
        }
    }
    return names;
}

/** Latched and locked modifiers, so a remounted keyboard can light them again. */
export const MOD_STATE_KEY = 'mw_duo_mod_state';

/** @param {Storage|null} [storage] */
export function readModState(storage) {
    const empty = { shift: 'off', ctrl: 'off', alt: 'off', meta: 'off' };
    if (!storage) return empty;
    try {
        const raw = storage.getItem(MOD_STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (!parsed || typeof parsed !== 'object') return empty;
        for (const name of Object.keys(empty)) {
            if (parsed[name] === 'latched' || parsed[name] === 'locked') empty[name] = parsed[name];
        }
    } catch (e) {
        /* private mode or an old value */
    }
    return empty;
}

/** @param {Storage|null} [storage] @param {Record<string, string>} mods */
export function writeModState(storage, mods) {
    if (!storage) return;
    try {
        const keep = {};
        for (const name of Object.keys(mods)) {
            if (mods[name] === 'latched' || mods[name] === 'locked') keep[name] = mods[name];
        }
        if (Object.keys(keep).length) storage.setItem(MOD_STATE_KEY, JSON.stringify(keep));
        else storage.removeItem(MOD_STATE_KEY);
    } catch (e) {
        /* private mode */
    }
}
