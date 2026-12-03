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
    return key(ch.toUpperCase(), ch.toUpperCase().charCodeAt(0), { char: ch });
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
 * Rows of the full-width keyboard. Fn swaps the number row for F1–F12 and
 * Del, and adds Home, End, PgUp and PgDn. It is a local layer, not a key
 * the host sees. A tap on Ctrl, Alt, Shift or Win latches; a second tap
 * locks it.
 * @param {boolean} [fn]
 */
export function keyboardRows(fn = false) {
    const number = fn
        ? [
              key('Esc', 0x1b, { flex: 1.15 }),
              ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(fKey),
              key('Del', 0x2e, { flex: 1.2 }),
          ]
        : [
              key('Esc', 0x1b, { flex: 1.15 }),
              key('Tab', 0x09, { flex: 1.25 }),
              symbol('`', '`'),
              ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map(digit),
              symbol('-', '-'),
              symbol('=', '='),
              key('Bksp', 0x08, { flex: 1.6 }),
          ];
    const rows = [
        { id: 'number', keys: number },
        {
            id: 'qwerty',
            keys: [
                ...'qwertyuiop'.split('').map(letter),
                symbol('[', '['),
                symbol(']', ']'),
                symbol('\\', '\\'),
            ],
        },
        {
            id: 'home',
            keys: [
                ...'asdfghjkl'.split('').map(letter),
                symbol(';', ';'),
                symbol("'", "'"),
                key('Enter', 0x0d, { flex: 1.7 }),
            ],
        },
        {
            id: 'shift',
            keys: [
                key('Shift', MOD_VK.shift, { mod: 'shift', flex: 1.7 }),
                ...'zxcvbnm'.split('').map(letter),
                symbol(',', ','),
                symbol('.', '.'),
                symbol('/', '/'),
                key('Shift', MOD_VK.shift, { mod: 'shift', flex: 1.7 }),
            ],
        },
        {
            id: 'mods',
            keys: [
                key('Fn', 0, { fn: true, flex: 0.9 }),
                key('Ctrl', MOD_VK.ctrl, { mod: 'ctrl', flex: 1.05 }),
                key('Alt', MOD_VK.alt, { mod: 'alt', flex: 0.95 }),
                key('Win', MOD_VK.meta, { mod: 'meta', flex: 0.95 }),
                key('Space', 0x20, { char: ' ', flex: 4.4 }),
                key('Win', MOD_VK.meta, { mod: 'meta', flex: 0.95 }),
                key('Alt', MOD_VK.alt, { mod: 'alt', flex: 0.95 }),
                key('←', 0x25, { flex: 0.8 }),
                key('↓', 0x28, { flex: 0.8 }),
                key('↑', 0x26, { flex: 0.8 }),
                key('→', 0x27, { flex: 0.8 }),
            ],
        },
    ];
    if (fn) {
        rows.splice(1, 0, {
            id: 'nav',
            keys: [
                key('Home', 0x24, { flex: 1.2 }),
                key('End', 0x23, { flex: 1.2 }),
                key('PgUp', 0x21, { flex: 1.2 }),
                key('PgDn', 0x22, { flex: 1.2 }),
            ],
        });
    }
    return rows;
}

/** Every host key the keyboard can send, Fn layer included. */
export function keyboardKeyCodes() {
    const codes = new Set();
    for (const layer of [false, true]) {
        for (const row of keyboardRows(layer)) {
            for (const k of row.keys) {
                if (k.vk) codes.add(k.vk);
            }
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
