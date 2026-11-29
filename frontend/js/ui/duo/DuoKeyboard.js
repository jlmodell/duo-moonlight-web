/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): a laptop keyboard that sends real key events. It does
 * not open the iOS system keyboard.
 */

import { t } from '../../i18n/i18n.js';
import { MOD_VK, keyboardRows, modFlags, releaseLatched, stepModifier } from './duoKeys.js';
import { createTrackpadSession } from './duoTrackpad.js';

const HOLD_MS = 280;
const REPEAT_DELAY = 400;
const REPEAT_EVERY = 50;
const DOUBLE_TAP_MS = 320;

/**
 * @param {HTMLElement} parent
 * @param {(msg: object) => void} send keydown / keyup messages for StreamView
 * @param {(actions: Array<object>) => void} [onGesture] when set, the key grid
 *        is the trackpad: a quick tap types, a move or a hold does not
 */
export class DuoKeyboard {
    constructor(parent, send, onGesture) {
        this._parent = parent;
        this._send = send;
        this._onGesture = typeof onGesture === 'function' ? onGesture : null;
        this._mods = { shift: 'off', ctrl: 'off', alt: 'off', meta: 'off' };
        this._fnState = 'off';
        this._fn = false;
        this._quiet = false;
        this._downAt = {};
        this._latchAt = {};
        this._repeats = new Map();
        this._root = null;
        this._track = null;
        this._session = null;
        this._downBtn = null;
        this._onPointer = (e) => this._pointer(e);
        this._onSurface = (e) => this._surface(e);
    }

    mount(trackpad) {
        const root = document.createElement('div');
        root.className = 'duo-kb';
        this._root = root;
        this._paint();
        this._parent.appendChild(root);
        if (this._onGesture) {
            this._session = createTrackpadSession({ tapSlop: 10, holdMs: 380 });
            root.addEventListener('pointerdown', this._onSurface);
            root.addEventListener('pointermove', this._onSurface);
            root.addEventListener('pointerup', this._onSurface);
            root.addEventListener('pointercancel', this._onSurface);
        } else {
            root.addEventListener('pointerdown', this._onPointer);
            root.addEventListener('pointerup', this._onPointer);
            root.addEventListener('pointercancel', this._onPointer);
            root.addEventListener('lostpointercapture', this._onPointer);
        }
        if (trackpad) {
            this._track = trackpad;
            root.after(trackpad);
        }
    }

    destroy() {
        for (const id of Array.from(this._repeats.keys())) this._stopRepeat(id);
        this._releaseEverything();
        if (this._root) this._root.remove();
        this._root = null;
    }

    _paint() {
        const root = this._root;
        root.classList.toggle('is-fn', this._fn);
        root.replaceChildren();
        for (const layer of [false, true]) {
            if (!layer) {
                for (const row of keyboardRows(false)) {
                    if (row.id === 'number') continue;
                    root.appendChild(this._row(row, ''));
                }
            }
        }
        // Number row and its Fn replacement both stay mounted; CSS shows one.
        const base = keyboardRows(false).find((r) => r.id === 'number');
        const fn = keyboardRows(true).find((r) => r.id === 'number');
        const baseEl = this._row(base, 'is-base');
        const fnEl = this._row(fn, 'is-fn');
        root.prepend(fnEl);
        root.prepend(baseEl);
        this._syncModClasses();
    }

    _row(row, extra) {
        const el = document.createElement('div');
        el.className = 'duo-kb-row' + (extra ? ' ' + extra : '');
        for (const k of row.keys) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'duo-key' + (k.mod ? ' is-mod' : '') + (k.fn ? ' is-fn-key' : '');
            btn.textContent = k.label;
            btn.style.flex = String(k.flex || 1);
            btn.tabIndex = -1;
            if (k.fn) btn.dataset.fn = '1';
            else if (k.mod) btn.dataset.mod = k.mod;
            else btn.dataset.vk = String(k.vk);
            if (k.char) btn.dataset.char = k.char;
            btn.setAttribute('aria-label', k.label);
            el.appendChild(btn);
        }
        return el;
    }

    _syncModClasses() {
        if (!this._root) return;
        for (const btn of this._root.querySelectorAll('[data-mod]')) {
            const state = this._mods[btn.dataset.mod];
            btn.classList.toggle('is-held', state === 'held');
            btn.classList.toggle('is-latched', state === 'latched');
            btn.classList.toggle('is-locked', state === 'locked');
            btn.setAttribute('aria-pressed', state && state !== 'off' ? 'true' : 'false');
        }
        const fnBtn = this._root.querySelector('[data-fn]');
        if (fnBtn) {
            fnBtn.classList.toggle('is-held', this._fnState === 'held');
            fnBtn.classList.toggle(
                'is-latched',
                this._fnState === 'latched' || this._fnState === 'locked',
            );
            fnBtn.setAttribute('aria-pressed', this._fn ? 'true' : 'false');
        }
    }

    _applyFn() {
        this._fn = this._fnState !== 'off';
        if (this._root) this._root.classList.toggle('is-fn', this._fn);
        this._syncModClasses();
    }

    /** Settings sheet is open. A finger already down stops moving the cursor. */
    setQuiet(on) {
        this._quiet = !!on;
        if (!on || !this._session) return;
        const actions = this._session.cancel() || [];
        if (this._root) this._root.classList.remove('is-tracking');
        const rest = actions.filter((a) => a.type !== 'tap' && a.type !== 'tracking');
        if (rest.length && this._onGesture) this._onGesture(rest);
        this._releaseEverything();
    }

    _surface(e) {
        if (!this._session || !this._root) return;
        e.preventDefault();
        e.stopPropagation();
        if (this._quiet) return;
        let actions = [];
        if (e.type === 'pointerdown') {
            const btn = e.target.closest ? e.target.closest('button') : null;
            this._downBtn = btn && this._root.contains(btn) ? btn : null;
            try {
                this._root.setPointerCapture(e.pointerId);
            } catch (err) {
                /* the grid still receives the gesture */
            }
            actions = this._session.down(e.pointerId, e.clientX, e.clientY);
        } else if (e.type === 'pointermove') {
            actions = this._session.move(e.pointerId, e.clientX, e.clientY);
        } else if (e.type === 'pointercancel') {
            actions = this._session.cancel();
        } else {
            actions = this._session.up(e.pointerId);
        }
        const rest = [];
        for (const action of actions) {
            if (action.type === 'tap') this._typeButton(this._downBtn);
            else if (action.type === 'tracking')
                this._root.classList.toggle('is-tracking', !!action.on);
            else rest.push(action);
        }
        if (rest.length) this._onGesture(rest);
    }

    /** A quick tap: press and release the key that went down. */
    _typeButton(btn) {
        if (!btn) return;
        this._press(btn, 0);
        this._release(btn, 0);
    }

    _pointer(e) {
        if (this._quiet) {
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        const btn = e.target.closest ? e.target.closest('button') : null;
        if (!btn || !this._root || !this._root.contains(btn)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'pointerdown') {
            try {
                btn.setPointerCapture(e.pointerId);
            } catch (err) {
                /* the button can still receive the up */
            }
            this._press(btn, e.pointerId);
            return;
        }
        this._release(btn, e.pointerId);
    }

    _press(btn, pointerId) {
        if (btn.dataset.fn) {
            const now = performance.now();
            const step = stepModifier(this._fnState, 'down', {
                doubleTap: now - (this._latchAt.fn || 0) <= DOUBLE_TAP_MS,
            });
            this._fnState = step.state;
            this._downAt.fn = now;
            if (step.state === 'latched' || step.state === 'locked') this._latchAt.fn = now;
            this._applyFn();
            return;
        }
        const mod = btn.dataset.mod;
        if (mod) {
            const now = performance.now();
            const step = stepModifier(this._mods[mod], 'down', {
                doubleTap: now - (this._latchAt[mod] || 0) <= DOUBLE_TAP_MS,
            });
            this._mods[mod] = step.state;
            this._downAt[mod] = now;
            if (step.send === 'down') this._emit('keydown', MOD_VK[mod], null);
            if (step.send === 'up') this._emit('keyup', MOD_VK[mod], null);
            if (step.state === 'latched' || step.state === 'locked') this._latchAt[mod] = now;
            this._syncModClasses();
            return;
        }
        const vk = Number(btn.dataset.vk);
        this._emit('keydown', vk, btn.dataset.char || '');
        this._armRepeat(pointerId, vk, btn.dataset.char || '');
    }

    _release(btn, pointerId) {
        this._stopRepeat(pointerId);
        if (btn.dataset.fn) {
            const quick = performance.now() - (this._downAt.fn || 0) <= HOLD_MS;
            const step = stepModifier(this._fnState, 'up', { quick });
            this._fnState = step.state;
            if (step.state === 'latched') this._latchAt.fn = performance.now();
            this._applyFn();
            return;
        }
        const mod = btn.dataset.mod;
        if (mod) {
            const quick = performance.now() - (this._downAt[mod] || 0) <= HOLD_MS;
            const step = stepModifier(this._mods[mod], 'up', { quick });
            this._mods[mod] = step.state;
            if (step.state === 'latched') this._latchAt[mod] = performance.now();
            if (step.send === 'up') this._emit('keyup', MOD_VK[mod], null);
            this._syncModClasses();
            return;
        }
        const vk = Number(btn.dataset.vk);
        this._emit('keyup', vk, btn.dataset.char || '');
        this._dropLatched();
    }

    _emit(type, vk, ch) {
        const flags = modFlags(this._mods);
        /** @type {Record<string, unknown>} */
        const msg = { type, keyCode: vk, code: '', key: '', ...flags };
        if (ch) {
            const shifted = flags.shiftKey && ch.length === 1 && ch !== ' ' ? ch.toUpperCase() : ch;
            msg.char = shifted;
            msg.key = shifted;
            const chord = flags.ctrlKey || flags.altKey || flags.metaKey || flags.shiftKey;
            if (chord && /[a-z0-9]/i.test(ch)) msg.chord = true;
        }
        this._send(msg);
    }

    _dropLatched() {
        const names = releaseLatched(this._mods);
        for (const name of names) this._emit('keyup', MOD_VK[name], null);
        if (names.length) this._syncModClasses();
    }

    _armRepeat(pointerId, vk, ch) {
        this._stopRepeat(pointerId);
        const delay = setTimeout(() => {
            const tick = setInterval(() => this._emit('keydown', vk, ch), REPEAT_EVERY);
            this._repeats.set(pointerId, { delay: null, tick });
        }, REPEAT_DELAY);
        this._repeats.set(pointerId, { delay, tick: null });
    }

    _stopRepeat(pointerId) {
        const r = this._repeats.get(pointerId);
        if (!r) return;
        clearTimeout(r.delay);
        clearInterval(r.tick);
        this._repeats.delete(pointerId);
    }

    _releaseEverything() {
        for (const name of Object.keys(this._mods)) {
            if (this._mods[name] && this._mods[name] !== 'off') {
                this._mods[name] = 'off';
                this._emit('keyup', MOD_VK[name], null);
            }
        }
    }

    /** Shown under the keys. The element is built here so the keyboard owns it. */
    static trackpadElement() {
        const el = document.createElement('div');
        el.className = 'duo-trackpad';
        el.setAttribute('role', 'application');
        el.setAttribute('aria-label', t('duo.trackpad'));
        return el;
    }
}
