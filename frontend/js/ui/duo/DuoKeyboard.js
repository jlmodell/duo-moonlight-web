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
 * not open the iOS system keyboard. One finger on a letter draws a word
 * when swipe is on. Two fingers are always the trackpad.
 */

import { t } from '../../i18n/i18n.js';
import { keyBuzz, keyClick } from './duoFeedback.js';
import {
    MOD_VK,
    keyboardRows,
    modFlags,
    readModState,
    releaseLatched,
    stepModifier,
    writeModState,
} from './duoKeys.js';
import { readTypingSettings, writeTypingSettings } from './duoSettings.js';
import { decodeSwipe } from './duoSwipe.js';
import { createTrackpadSession } from './duoTrackpad.js';

const HOLD_MS = 280;
const REPEAT_DELAY = 400;
const REPEAT_EVERY = 50;
const DOUBLE_TAP_MS = 320;
const SWIPE_SLOP = 10;
const SPACE_HOLD_MS = 480;
const SPACE_STEP_PX = 22;

/**
 * @param {HTMLElement} parent
 * @param {(msg: object) => void} send keydown / keyup messages for StreamView
 * @param {(actions: Array<object>) => void} [onGesture] when set, a one-finger
 *        slide that is not a swipe moves the cursor
 * @param {{storage?: Storage|null}} [opts]
 */
export class DuoKeyboard {
    constructor(parent, send, onGesture, opts = {}) {
        this._parent = parent;
        this._send = send;
        this._onGesture = typeof onGesture === 'function' ? onGesture : null;
        this._storage = opts.storage || null;
        const typing = readTypingSettings(this._storage);
        this._haptic = typing.haptic;
        this._click = typing.click;
        this._swipe = typing.swipe;
        this._mods = { shift: 'off', ctrl: 'off', alt: 'off', meta: 'off' };
        this._fnState = 'off';
        this._fn = false;
        this._quiet = false;
        this._downAt = {};
        this._latchAt = {};
        this._repeats = new Map();
        this._fingers = new Map();
        this._root = null;
        this._track = null;
        this._session = null;
        this._pop = null;
        this._trail = null;
        this._echo = null;
        this._echoText = '';
        this._suggest = null;
        this._lastWord = '';
        this._spaceTimer = null;
        this._modsBeforeQuiet = null;
        this._onSurface = (e) => this._surface(e);
    }

    mount(trackpad) {
        const root = document.createElement('div');
        root.className = 'duo-kb';
        this._root = root;
        this._paint();
        this._parent.appendChild(root);
        this._session = this._onGesture
            ? createTrackpadSession({ tapSlop: SWIPE_SLOP, holdMs: 380 })
            : null;
        root.addEventListener('pointerdown', this._onSurface);
        root.addEventListener('pointermove', this._onSurface);
        root.addEventListener('pointerup', this._onSurface);
        root.addEventListener('pointercancel', this._onSurface);
        root.addEventListener('lostpointercapture', this._onSurface);
        if (trackpad) {
            this._track = trackpad;
            root.after(trackpad);
        }
        this._restoreMods();
    }

    destroy() {
        for (const id of Array.from(this._repeats.keys())) this._stopRepeat(id);
        clearTimeout(this._spaceTimer);
        this._releaseEverything();
        if (this._root) this._root.remove();
        this._root = null;
    }

    /** The gear sheet changed haptics, the click, or swipe. */
    applyTyping(settings) {
        if (!settings) return;
        this._haptic = !!settings.haptic;
        this._click = !!settings.click;
        this._swipe = !!settings.swipe;
        this._syncSwipeLabel();
    }

    _paint() {
        const root = this._root;
        root.classList.toggle('is-fn', this._fn);
        root.replaceChildren();

        const echo = document.createElement('div');
        echo.className = 'duo-echo';
        const caps = document.createElement('span');
        caps.className = 'duo-caps';
        caps.textContent = 'CAPS';
        const text = document.createElement('span');
        text.className = 'duo-echo-text';
        echo.append(caps, text);
        this._echo = text;
        const suggest = document.createElement('div');
        suggest.className = 'duo-suggest';
        this._suggest = suggest;

        const pop = document.createElement('div');
        pop.className = 'duo-key-pop';
        this._pop = pop;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'duo-trail');
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        svg.appendChild(line);
        this._trail = line;

        const haptic = document.createElement('label');
        haptic.className = 'duo-haptic-switch';
        haptic.setAttribute('aria-hidden', 'true');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.setAttribute('switch', '');
        haptic.appendChild(box);

        root.append(echo, suggest, haptic);
        const base = keyboardRows(false).find((r) => r.id === 'number');
        const fn = keyboardRows(true).find((r) => r.id === 'number');
        root.append(this._row(base, 'is-base'), this._row(fn, 'is-fn'));

        const lower = document.createElement('div');
        lower.className = 'duo-kb-lower';
        const main = document.createElement('div');
        main.className = 'duo-kb-main';
        for (const row of keyboardRows(false)) {
            if (row.id === 'number') continue;
            if (row.id === 'arrows') {
                lower.appendChild(this._row(row, 'duo-arrows'));
                continue;
            }
            const el = this._row(row, '');
            if (row.id === 'bottom' || row.id === 'space') main.appendChild(el);
            else root.appendChild(el);
        }
        lower.prepend(main);
        root.append(lower, svg, pop);
        this._syncModClasses();
        this._syncSwipeLabel();
        if (this._echoText) this._echo.textContent = this._echoText;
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
            if (k.role) btn.dataset.role = k.role;
            else if (k.fn) btn.dataset.fn = '1';
            else if (k.mod) btn.dataset.mod = k.mod;
            else btn.dataset.vk = String(k.vk);
            if (k.char) btn.dataset.char = k.char;
            btn.setAttribute('aria-label', k.label);
            el.appendChild(btn);
        }
        return el;
    }

    _syncSwipeLabel() {
        const btn = this._root && this._root.querySelector('[data-role="swipe"]');
        if (!btn) return;
        btn.textContent = this._swipe ? t('duo.swipe') : t('duo.track');
        btn.classList.toggle('is-on', this._swipe);
        btn.setAttribute('aria-pressed', this._swipe ? 'true' : 'false');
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
        const caps = this._root.querySelector('.duo-caps');
        if (caps) {
            const on = this._mods.shift === 'latched' || this._mods.shift === 'locked';
            caps.classList.toggle('is-on', on);
        }
    }

    _applyFn() {
        this._fn = this._fnState !== 'off';
        if (this._root) this._root.classList.toggle('is-fn', this._fn);
        this._syncModClasses();
    }

    _saveMods() {
        writeModState(this._storage, this._mods);
    }

    _restoreMods() {
        const saved = readModState(this._storage);
        for (const name of Object.keys(this._mods)) {
            if (saved[name] === 'latched' || saved[name] === 'locked') {
                this._mods[name] = saved[name];
                this._emit('keydown', MOD_VK[name], null);
            }
        }
        this._syncModClasses();
    }

    /** Settings sheet is open. A finger already down stops moving the cursor. */
    setQuiet(on) {
        this._quiet = !!on;
        if (!on) {
            const saved = this._modsBeforeQuiet;
            this._modsBeforeQuiet = null;
            if (!saved) return;
            for (const name of Object.keys(this._mods)) {
                const state = saved[name];
                if ((state === 'latched' || state === 'locked') && this._mods[name] === 'off') {
                    this._mods[name] = state;
                    this._emit('keydown', MOD_VK[name], null);
                }
            }
            this._syncModClasses();
            return;
        }
        this._modsBeforeQuiet = { ...this._mods };
        clearTimeout(this._spaceTimer);
        this._fingers.clear();
        this._clearChrome();
        if (this._session) {
            const actions = this._session.cancel() || [];
            if (this._root) this._root.classList.remove('is-tracking');
            const rest = actions.filter((a) => a.type !== 'tap' && a.type !== 'tracking');
            if (rest.length && this._onGesture) this._onGesture(rest);
        }
        this._releaseEverything();
    }

    _surface(e) {
        if (!this._root) return;
        const alt = e.target.closest ? e.target.closest('.duo-alt') : null;
        if (alt && e.type === 'pointerdown') {
            e.preventDefault();
            e.stopPropagation();
            this._replaceWord(alt.dataset.word || '');
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (this._quiet) return;
        const id = e.pointerId;
        if (e.type === 'pointerdown') {
            const btn = e.target.closest ? e.target.closest('button') : null;
            const keyBtn = btn && this._root.contains(btn) ? btn : null;
            try {
                this._root.setPointerCapture(id);
            } catch (err) {
                /* the grid still receives the gesture */
            }
            const finger = {
                id,
                mode: this._fingerMode(keyBtn),
                x: e.clientX,
                y: e.clientY,
                sx: e.clientX,
                sy: e.clientY,
                anchor: e.clientX,
                btn: keyBtn,
                moved: false,
                heldToggle: false,
                points: [{ x: e.clientX, y: e.clientY }],
            };
            this._fingers.set(id, finger);
            if (keyBtn) {
                this._pressVisual(keyBtn);
                this._feedback();
            }
            if (this._fingers.size >= 2) {
                this._promote();
                return;
            }
            if (finger.mode === 'swipe') return;
            if (finger.mode === 'space') {
                this._spaceTimer = setTimeout(() => {
                    finger.heldToggle = true;
                    finger.moved = true;
                    this._toggleSwipe();
                }, SPACE_HOLD_MS);
                return;
            }
            if (finger.mode === 'toggle') return;
            if (this._session) this._applySession(this._session.down(id, e.clientX, e.clientY));
            else if (keyBtn) this._press(keyBtn, id);
            return;
        }
        const finger = this._fingers.get(id);
        if (e.type === 'pointermove') {
            if (!finger) {
                if (this._session) this._applySession(this._session.move(id, e.clientX, e.clientY));
                return;
            }
            finger.x = e.clientX;
            finger.y = e.clientY;
            if (finger.mode === 'swipe') {
                finger.points.push({ x: e.clientX, y: e.clientY });
                if (Math.hypot(e.clientX - finger.sx, e.clientY - finger.sy) > SWIPE_SLOP) {
                    finger.moved = true;
                    this._drawTrail(finger.points);
                    const near = this._nearestLetter(e.clientX, e.clientY) || finger.btn;
                    if (near) this._pressVisual(near);
                }
                return;
            }
            if (finger.mode === 'space') {
                if (Math.abs(e.clientX - finger.anchor) >= SPACE_STEP_PX) {
                    const vk = e.clientX > finger.anchor ? 0x27 : 0x25;
                    this._tapVk(vk, '');
                    finger.anchor = e.clientX;
                    finger.moved = true;
                    clearTimeout(this._spaceTimer);
                }
                return;
            }
            if (finger.mode === 'track' && this._session)
                this._applySession(this._session.move(id, e.clientX, e.clientY));
            return;
        }
        if (e.type === 'pointercancel') {
            this._fingers.clear();
            clearTimeout(this._spaceTimer);
            this._clearChrome();
            if (this._session) this._applySession(this._session.cancel());
            return;
        }
        this._fingers.delete(id);
        if (!finger) {
            if (this._session) this._applySession(this._session.up(id));
            this._clearChrome();
            return;
        }
        if (finger.mode === 'track' && this._session) {
            this._applySession(this._session.up(id));
        } else if (finger.mode === 'track' && finger.btn) {
            this._release(finger.btn, id);
        } else if (finger.mode === 'swipe') {
            if (finger.moved) this._finishSwipe(finger);
            else this._typeButton(finger.btn);
        } else if (finger.mode === 'space') {
            clearTimeout(this._spaceTimer);
            if (!finger.heldToggle && !finger.moved) this._typeButton(finger.btn);
        } else if (finger.mode === 'toggle') {
            this._toggleSwipe();
        }
        if (this._fingers.size === 0) this._clearChrome();
    }

    _fingerMode(btn) {
        if (!btn) return 'track';
        if (btn.dataset.role === 'swipe') return 'toggle';
        if (btn.dataset.char === ' ') return 'space';
        if (this._swipe && btn.dataset.vk && /^[a-z]$/i.test(btn.dataset.char || ''))
            return 'swipe';
        return 'track';
    }

    /** A second finger cancels a word and both fingers are the trackpad. */
    _promote() {
        clearTimeout(this._spaceTimer);
        this._clearTrail();
        if (!this._session) {
            for (const finger of this._fingers.values()) finger.mode = 'ignore';
            return;
        }
        let slid = false;
        for (const finger of this._fingers.values()) {
            if (finger.moved) slid = true;
            if (finger.mode !== 'track') {
                finger.mode = 'track';
                this._applySession(this._session.down(finger.id, finger.x, finger.y));
            }
        }
        if (slid) this._session.noteMoved();
    }

    _applySession(actions) {
        const rest = [];
        for (const action of actions || []) {
            if (action.type === 'tap') this._typeButton(this._visualBtn());
            else if (action.type === 'tracking')
                this._root.classList.toggle('is-tracking', !!action.on);
            else rest.push(action);
        }
        if (rest.length && this._onGesture) this._onGesture(rest);
    }

    _visualBtn() {
        const down = this._root && this._root.querySelector('.duo-key.is-down');
        return down || null;
    }

    _pressVisual(btn) {
        if (!this._root) return;
        for (const el of this._root.querySelectorAll('.duo-key.is-down')) {
            if (el !== btn) el.classList.remove('is-down');
        }
        btn.classList.add('is-down');
        this._showPop(btn);
    }

    _showPop(btn) {
        if (!this._pop || !this._root) return;
        const rect = btn.getBoundingClientRect();
        const root = this._root.getBoundingClientRect();
        this._pop.style.left = rect.left - root.left + rect.width / 2 + 'px';
        this._pop.style.top = rect.top - root.top - 4 + 'px';
        this._pop.textContent = (btn.dataset.char || btn.textContent || '').trim();
        this._pop.classList.add('is-on');
    }

    _clearChrome() {
        if (this._root) {
            for (const el of this._root.querySelectorAll('.duo-key.is-down')) {
                el.classList.remove('is-down');
            }
        }
        if (this._pop) this._pop.classList.remove('is-on');
        this._clearTrail();
    }

    _clearTrail() {
        if (this._trail) this._trail.setAttribute('points', '');
    }

    _drawTrail(points) {
        if (!this._trail || !this._root) return;
        const root = this._root.getBoundingClientRect();
        const svg = this._trail.ownerSVGElement;
        if (svg && root.width > 0 && root.height > 0) {
            svg.setAttribute('viewBox', '0 0 ' + root.width + ' ' + root.height);
            svg.setAttribute('width', String(root.width));
            svg.setAttribute('height', String(root.height));
        }
        this._trail.setAttribute(
            'points',
            points.map((p) => p.x - root.left + ',' + (p.y - root.top)).join(' '),
        );
    }

    _nearestLetter(x, y) {
        if (!this._root) return null;
        let best = null;
        let bestD = Infinity;
        for (const btn of this._root.querySelectorAll('[data-char]')) {
            if (!/^[a-z]$/i.test(btn.dataset.char || '')) continue;
            const r = btn.getBoundingClientRect();
            const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
            if (d < bestD) {
                bestD = d;
                best = btn;
            }
        }
        return best;
    }

    _letterCenters() {
        const map = {};
        if (!this._root) return map;
        for (const btn of this._root.querySelectorAll('[data-char]')) {
            const ch = (btn.dataset.char || '').toLowerCase();
            if (!/^[a-z]$/.test(ch)) continue;
            const r = btn.getBoundingClientRect();
            map[ch] = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
        return map;
    }

    _finishSwipe(finger) {
        const hits = decodeSwipe(finger.points, this._letterCenters());
        if (!hits.length) {
            this._typeButton(finger.btn);
            return;
        }
        this._commitWord(hits[0].word, hits.slice(1, 4));
    }

    _commitWord(word, alts) {
        this._lastWord = word;
        for (const ch of word) this._tapChar(ch);
        this._tapVk(0x20, ' ');
        this._showAlts(alts || []);
    }

    _replaceWord(word) {
        if (!word || !this._lastWord) return;
        const n = this._lastWord.length + 1;
        for (let i = 0; i < n; i++) this._tapVk(0x08, '');
        const rest = [];
        if (this._suggest) {
            for (const btn of this._suggest.querySelectorAll('.duo-alt')) {
                if (btn.dataset.word && btn.dataset.word !== word)
                    rest.push({ word: btn.dataset.word });
            }
        }
        this._commitWord(word, rest.slice(0, 3));
    }

    _showAlts(alts) {
        if (!this._suggest) return;
        this._suggest.replaceChildren();
        this._suggest.classList.toggle('has-items', alts.length > 0);
        for (const alt of alts) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'duo-alt';
            btn.dataset.word = alt.word;
            btn.textContent = alt.word;
            this._suggest.appendChild(btn);
        }
    }

    _toggleSwipe() {
        this._swipe = !this._swipe;
        const current = readTypingSettings(this._storage);
        writeTypingSettings(this._storage, { ...current, swipe: this._swipe });
        this._syncSwipeLabel();
        this._feedback();
    }

    _feedback() {
        keyBuzz(this._haptic, this._root);
        keyClick(this._click);
    }

    _tapChar(ch) {
        const btn = this._root && this._root.querySelector('[data-char="' + ch + '"]');
        const vk = btn ? Number(btn.dataset.vk) : ch.toUpperCase().charCodeAt(0);
        if (!vk) return;
        this._emit('keydown', vk, ch);
        this._emit('keyup', vk, ch);
        this._dropLatched();
    }

    _tapVk(vk, ch) {
        this._emit('keydown', vk, ch);
        this._emit('keyup', vk, ch);
        if (vk !== 0x08 && vk !== 0x20 && ch) this._dropLatched();
    }

    /** A quick tap: press and release the key that went down. */
    _typeButton(btn) {
        if (!btn || btn.dataset.role === 'swipe') return;
        this._press(btn, 0);
        this._release(btn, 0);
    }

    _press(btn, pointerId) {
        if (btn.dataset.role === 'swipe') return;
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
            this._saveMods();
            return;
        }
        const vk = Number(btn.dataset.vk);
        this._emit('keydown', vk, btn.dataset.char || '');
        this._armRepeat(pointerId, vk, btn.dataset.char || '');
    }

    _release(btn, pointerId) {
        this._stopRepeat(pointerId);
        if (btn.dataset.role === 'swipe') return;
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
            this._saveMods();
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
        if (type === 'keydown') {
            if (vk === 0x08) this._echoPop(1);
            else if (typeof msg.char === 'string' && msg.char.length === 1)
                this._echoPush(msg.char);
        }
    }

    _echoPush(s) {
        this._echoText = (this._echoText + s).slice(-40);
        if (this._echo) this._echo.textContent = this._echoText;
    }

    _echoPop(n) {
        this._echoText = this._echoText.slice(0, Math.max(0, this._echoText.length - n));
        if (this._echo) this._echo.textContent = this._echoText;
    }

    _dropLatched() {
        const names = releaseLatched(this._mods);
        for (const name of names) this._emit('keyup', MOD_VK[name], null);
        if (names.length) {
            this._syncModClasses();
            this._saveMods();
        }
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
        this._syncModClasses();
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
