/*
 * MoonlightWeb — Duo 75% keyboard (fork). A centered six-row keyboard that
 * sends real key events. It does not open the iOS system keyboard.
 */

import { t } from '../../i18n/i18n.js';
import { keyBuzz, keyClick, unlockKeyAudio } from './duoFeedback.js';
import { biasAllowed, pickKey } from './duoHit.js';
import {
    MOD_VK,
    comboLabel,
    keyboardRows,
    legendFor,
    modFlags,
    readModState,
    releaseLatched,
    stepModifier,
    writeModState,
} from './duoKeys.js';
import { readTypingSettings } from './duoSettings.js';
import { SPACE_SCRUB_PX, TAB_HOLD_MS, fnArrowVk, repeatGap, scrubTicks } from './duoPolish.js';
import { decodeSwipe } from './duoSwipe.js';

const HOLD_MS = 280;
const REPEAT_DELAY = 400;
const DOUBLE_TAP_MS = 320;
const SWIPE_SLOP = 14;
const HUD_FLASH_MS = 700;

/**
 * @param {HTMLElement} parent
 * @param {(msg: object) => void} send
 * @param {null} [_onGesture]
 * @param {{storage?: Storage|null}} [opts]
 */
export class DuoKeyboard {
    constructor(parent, send, _onGesture, opts = {}) {
        this._parent = parent;
        this._send = send;
        this._storage = opts.storage || null;
        const typing = readTypingSettings(this._storage);
        this._haptic = typing.haptic;
        this._click = typing.click;
        this._swipe = typing.swipe;
        this._swap = typing.swapEscCaps;
        this._bias = typing.nextLetter;
        this._mods = { shift: 'off', ctrl: 'off', alt: 'off', meta: 'off' };
        this._caps = false;
        this._fn = false;
        this._fnHeld = false;
        this._nav = false;
        this._tabTimer = 0;
        this._quiet = false;
        this._prev = '';
        this._downAt = {};
        this._latchAt = {};
        this._repeats = new Map();
        this._fingers = new Map();
        this._root = null;
        this._pop = null;
        this._hud = null;
        this._hint = null;
        this._hudTimer = 0;
        this._modsBeforeQuiet = null;
        this._onSurface = (e) => this._surface(e);
    }

    mount() {
        const root = document.createElement('div');
        root.className = 'duo-kb';
        this._root = root;
        this._paint();
        this._parent.appendChild(root);
        root.addEventListener('pointerdown', this._onSurface);
        root.addEventListener('pointermove', this._onSurface);
        root.addEventListener('pointerup', this._onSurface);
        root.addEventListener('pointercancel', this._onSurface);
        root.addEventListener('lostpointercapture', this._onSurface);
        this._restoreMods();
    }

    destroy() {
        for (const id of Array.from(this._repeats.keys())) this._stopRepeat(id);
        clearTimeout(this._hudTimer);
        clearTimeout(this._tabTimer);
        this._releaseEverything();
        if (this._hud) this._hud.remove();
        if (this._hint) this._hint.remove();
        this._hud = null;
        this._hint = null;
        if (this._root) this._root.remove();
        this._root = null;
    }

    applyTyping(settings) {
        if (!settings) return;
        this._haptic = !!settings.haptic;
        this._click = !!settings.click;
        this._swipe = !!settings.swipe;
        const swap = !!settings.swapEscCaps;
        const bias = settings.nextLetter !== false;
        const relayout = swap !== this._swap;
        this._swap = swap;
        this._bias = bias;
        if (relayout && this._root) this._paint();
    }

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
            this._syncChrome();
            return;
        }
        this._modsBeforeQuiet = { ...this._mods };
        this._fingers.clear();
        this._clearPress();
        this._releaseEverything();
    }

    _paint() {
        const root = this._root;
        root.classList.toggle('is-fn', this._fnOn());
        root.classList.toggle('is-nav', this._nav);
        root.replaceChildren();
        const haptic = document.createElement('label');
        haptic.className = 'duo-haptic-switch';
        haptic.setAttribute('aria-hidden', 'true');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.setAttribute('switch', '');
        haptic.appendChild(box);
        root.appendChild(haptic);
        const pop = document.createElement('div');
        pop.className = 'duo-key-pop';
        this._pop = pop;
        if (this._nav) {
            root.appendChild(this._motion());
            root.appendChild(pop);
            this._syncHint(true);
            this._syncHud();
            this._syncFnLayer();
            return;
        }
        this._syncHint(false);
        for (const row of keyboardRows({ fn: this._fn, swapEscCaps: this._swap })) {
            root.appendChild(this._row(row));
        }
        root.appendChild(pop);
        this._syncChrome();
    }

    _row(row) {
        const el = document.createElement('div');
        el.className = 'duo-kb-row' + (row.slim ? ' is-slim' : '') + ' is-' + row.id;
        const clusterAt = row.id === 'shift' || row.id === 'mods' ? row.keys.length - 3 : -1;
        let cluster = null;
        row.keys.forEach((k, index) => {
            if (index === clusterAt) {
                cluster = document.createElement('div');
                cluster.className = 'duo-kb-cluster';
                el.appendChild(cluster);
            }
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className =
                'duo-key' +
                (k.mod ? ' is-mod' : '') +
                (k.fn ? ' is-fn-key' : '') +
                (k.nav ? ' is-nav-key' : '') +
                (k.letter ? ' is-letter' : '');
            btn.style.flex = cluster && index >= clusterAt ? '1' : String(k.flex || 1);
            btn.tabIndex = -1;
            if (k.fn) btn.dataset.fn = '1';
            else if (k.nav) btn.dataset.nav = '1';
            else if (k.mod) btn.dataset.mod = k.mod;
            else btn.dataset.vk = String(k.vk);
            if (k.char) btn.dataset.char = k.char;
            if (k.letter) btn.dataset.letter = k.char;
            if (k.caps) btn.dataset.caps = '1';
            if (k.danger) btn.dataset.danger = '1';
            if (k.repeat) btn.dataset.repeat = '1';
            if (k.char && !k.letter && k.char !== ' ') {
                const hint = document.createElement('span');
                hint.className = 'duo-key-hint';
                btn.appendChild(hint);
            }
            const face = document.createElement('span');
            face.className = 'duo-key-face';
            btn.appendChild(face);
            btn._duoKey = k;
            (cluster && index >= clusterAt ? cluster : el).appendChild(btn);
        });
        return el;
    }

    _motion() {
        const wrap = document.createElement('div');
        wrap.className = 'duo-motion';
        const left = document.createElement('div');
        left.className = 'duo-motion-wasd';
        const wasd = [
            ['w', '↑', 0x26, 'is-up'],
            ['a', '←', 0x25, 'is-left'],
            ['s', '↓', 0x28, 'is-down'],
            ['d', '→', 0x27, 'is-right'],
        ];
        for (const [badge, glyph, vk, place] of wasd) {
            left.appendChild(this._motionKey(badge, glyph, vk, 'is-wasd ' + place));
        }
        const right = document.createElement('div');
        right.className = 'duo-motion-hl';
        right.appendChild(this._motionKey('h', '←', 0x25, 'is-hl', t('duo.motionLeft')));
        right.appendChild(this._motionKey('l', '→', 0x27, 'is-hl', t('duo.motionRight')));
        const abc = document.createElement('button');
        abc.type = 'button';
        abc.className = 'duo-abc';
        abc.dataset.abc = '1';
        abc.textContent = t('duo.abcKeyboard');
        wrap.append(left, right, abc);
        return wrap;
    }

    _motionKey(badge, glyph, vk, extra, caption) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'duo-motion-key ' + extra;
        btn.dataset.vk = String(vk);
        btn.dataset.repeat = '1';
        btn.dataset.motion = '1';
        const mark = document.createElement('span');
        mark.className = 'duo-motion-badge';
        mark.textContent = badge.toUpperCase();
        const arrow = document.createElement('span');
        arrow.className = 'duo-motion-glyph';
        arrow.textContent = glyph;
        btn.append(mark, arrow);
        if (caption) {
            const cap = document.createElement('span');
            cap.className = 'duo-motion-cap';
            cap.textContent = caption;
            btn.appendChild(cap);
        }
        return btn;
    }

    _shiftOn() {
        return this._mods.shift && this._mods.shift !== 'off';
    }

    _syncChrome() {
        this._syncModClasses();
        this._syncLegends();
        this._syncHud();
    }

    _syncLegends() {
        if (!this._root || this._nav) return;
        const state = { shift: this._shiftOn(), caps: this._caps, fn: this._fnOn() };
        for (const btn of this._root.querySelectorAll('.duo-key')) {
            const k = btn._duoKey;
            if (!k) continue;
            const face = btn.querySelector('.duo-key-face');
            const text = legendFor(k, state);
            if (face) face.textContent = text;
            btn.setAttribute('aria-label', text);
            const hint = btn.querySelector('.duo-key-hint');
            if (hint) {
                const shifted = legendFor(k, { shift: true, caps: false });
                hint.textContent = state.shift ? '' : shifted !== k.label ? shifted : '';
            }
            if (k.caps) btn.classList.toggle('is-on', this._caps);
        }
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
            fnBtn.classList.toggle('is-latched', this._fnOn());
            fnBtn.setAttribute('aria-pressed', this._fnOn() ? 'true' : 'false');
        }
    }

    _fnOn() {
        return !!(this._fn || this._fnHeld);
    }

    _syncFnLayer() {
        if (this._root) this._root.classList.toggle('is-fn', this._fnOn());
        this._syncLegends();
        this._syncModClasses();
        if (!this._nav || !this._root) return;
        const glyph = { 0x25: '←', 0x27: '→', 0x26: '↑', 0x28: '↓' };
        const fnGlyph = { 0x25: 'Home', 0x27: 'End', 0x26: 'PgUp', 0x28: 'PgDn' };
        for (const btn of this._root.querySelectorAll('.duo-motion-key')) {
            const vk = Number(btn.dataset.vk);
            const face = btn.querySelector('.duo-motion-glyph');
            if (!face || !glyph[vk]) continue;
            face.textContent = this._fnOn() ? fnGlyph[vk] : glyph[vk];
        }
    }

    _pane() {
        const overlay =
            this._parent && this._parent.closest && this._parent.closest('.stream-overlay');
        return (overlay && overlay.querySelector('.stream-canvas-area')) || overlay || this._parent;
    }

    _syncHud(flash) {
        const label = this._nav ? '' : flash || comboLabel(this._mods);
        if (!label) {
            if (this._hud) this._hud.hidden = true;
            return;
        }
        if (!this._hud) {
            const hud = document.createElement('div');
            hud.className = 'duo-combo-hud';
            const text = document.createElement('span');
            text.className = 'duo-combo-text';
            const clear = document.createElement('button');
            clear.type = 'button';
            clear.className = 'duo-combo-clear';
            clear.textContent = '×';
            clear.setAttribute('aria-label', t('duo.comboClear'));
            const stop = (e) => {
                e.preventDefault();
                e.stopPropagation();
            };
            hud.addEventListener('pointerdown', stop);
            hud.addEventListener('pointerup', stop);
            clear.addEventListener('pointerdown', (e) => {
                stop(e);
                this._clearSticky();
            });
            hud.append(text, clear);
            this._pane().appendChild(hud);
            this._hud = hud;
        }
        this._hud.hidden = false;
        this._hud.querySelector('.duo-combo-text').textContent = label;
        this._hud.classList.toggle('is-flash', !!flash);
    }

    _syncHint(on) {
        if (!on) {
            if (this._hint) this._hint.hidden = true;
            return;
        }
        if (!this._hint) {
            const hint = document.createElement('div');
            hint.className = 'duo-motion-hint';
            hint.textContent = t('duo.motionHint');
            this._pane().appendChild(hint);
            this._hint = hint;
        }
        this._hint.hidden = false;
    }

    _clearSticky() {
        for (const name of Object.keys(this._mods)) {
            if (this._mods[name] && this._mods[name] !== 'off') {
                this._mods[name] = 'off';
                this._emit('keyup', MOD_VK[name], null);
            }
        }
        this._syncChrome();
        writeModState(this._storage, this._mods);
    }

    _boxes() {
        const keys = [];
        if (!this._root) return keys;
        const nodes = this._nav
            ? this._root.querySelectorAll('.duo-motion-key, .duo-abc')
            : this._root.querySelectorAll('.duo-key');
        let i = 0;
        for (const btn of nodes) {
            const r = btn.getBoundingClientRect();
            keys.push({
                id: String(i++),
                btn,
                left: r.left,
                top: r.top,
                right: r.right,
                bottom: r.bottom,
                cx: r.left + r.width / 2,
                cy: r.top + r.height / 2,
                danger: btn.dataset.danger === '1',
                letter: btn.dataset.letter || '',
            });
        }
        return keys;
    }

    _fromEvent(e) {
        const node = e && e.target;
        if (!node || !node.closest) return null;
        return node.closest('.duo-key, .duo-motion-key, .duo-abc');
    }

    _target(x, y, fallback) {
        const boxes = this._boxes();
        const sized = boxes.some((key) => key.right - key.left > 1 && key.bottom - key.top > 1);
        if (!sized) return fallback || null;
        const mods = this._mods;
        const bias = biasAllowed({
            enabled: this._bias,
            motion: this._nav,
            ctrl: mods.ctrl && mods.ctrl !== 'off',
            alt: mods.alt && mods.alt !== 'off',
            meta: mods.meta && mods.meta !== 'off',
            prev: this._prev,
        });
        const hit = pickKey(boxes, x, y, { bias, prev: this._prev });
        return hit ? hit.btn : fallback || null;
    }

    _surface(e) {
        if (!this._root) return;
        e.preventDefault();
        e.stopPropagation();
        if (this._quiet) return;
        unlockKeyAudio();
        const id = e.pointerId;
        if (e.type === 'pointerdown') {
            try {
                this._root.setPointerCapture(id);
            } catch (err) {
                /* the grid still receives the gesture */
            }
            if (this._fingers.size >= 1) this._rollover();
            const btn = this._target(e.clientX, e.clientY, this._fromEvent(e));
            const finger = {
                id,
                btn,
                x: e.clientX,
                y: e.clientY,
                sx: e.clientX,
                sy: e.clientY,
                moved: false,
                committed: false,
                swipe: !!(this._swipe && btn && btn.dataset.letter),
                space: !!(btn && btn.dataset.char === ' '),
                scrub: false,
                anchor: e.clientX,
                tab: !!(btn && btn.dataset.vk === '9'),
                tabFired: false,
                points: [{ x: e.clientX, y: e.clientY }],
            };
            this._fingers.set(id, finger);
            if (btn) {
                this._showPress(btn);
                this._feedback();
                if (finger.tab) this._armTab(finger);
                if (this._commitsOnDown(btn)) this._commitDown(finger);
            }
            return;
        }
        const finger = this._fingers.get(id);
        if (e.type === 'pointermove') {
            if (!finger) return;
            finger.x = e.clientX;
            finger.y = e.clientY;
            const dist = Math.hypot(e.clientX - finger.sx, e.clientY - finger.sy);
            if (finger.space) {
                this._scrubSpace(finger, e.clientX);
                return;
            }
            if (finger.swipe && dist > SWIPE_SLOP) {
                finger.moved = true;
                finger.points.push({ x: e.clientX, y: e.clientY });
                const near = this._target(e.clientX, e.clientY, finger.btn);
                if (near) this._showPress(near);
                return;
            }
            if (!finger.committed) {
                const next = this._target(e.clientX, e.clientY, finger.btn);
                if (next && next !== finger.btn) {
                    finger.btn = next;
                    finger.tab = false;
                    clearTimeout(this._tabTimer);
                    this._showPress(next);
                }
            }
            return;
        }
        if (e.type === 'pointercancel' || e.type === 'lostpointercapture') {
            clearTimeout(this._tabTimer);
            if (finger && finger.committed && finger.btn) this._releaseHeld(finger);
            this._endScrub(finger);
            this._fingers.delete(id);
            if (this._fingers.size === 0) this._clearPress();
            return;
        }
        if (!finger) return;
        this._fingers.delete(id);
        clearTimeout(this._tabTimer);
        if (finger.space) {
            this._endScrub(finger);
            if (!finger.scrub && finger.btn) this._tap(finger.btn);
        } else if (finger.tabFired) {
            /* Shift+Tab already went out */
        } else if (finger.swipe && finger.moved) this._finishSwipe(finger);
        else if (finger.committed) this._releaseHeld(finger);
        else if (finger.btn) this._tap(finger.btn);
        if (this._fingers.size === 0) this._clearPress();
    }

    _commitsOnDown(btn) {
        return !!(
            btn.dataset.mod ||
            btn.dataset.fn ||
            btn.dataset.nav ||
            btn.dataset.abc ||
            btn.dataset.repeat ||
            btn.dataset.caps
        );
    }

    _rollover() {
        for (const finger of this._fingers.values()) {
            if (finger.committed || !finger.btn) continue;
            if (finger.swipe && finger.moved) continue;
            if (finger.space && finger.scrub) continue;
            clearTimeout(this._tabTimer);
            finger.tab = false;
            this._tap(finger.btn);
            finger.committed = true;
        }
    }

    _commitDown(finger) {
        const btn = finger.btn;
        if (!btn) return;
        finger.committed = true;
        if (btn.dataset.nav) {
            this._nav = true;
            this._paint();
            return;
        }
        if (btn.dataset.abc) {
            this._nav = false;
            this._paint();
            return;
        }
        if (btn.dataset.fn) {
            this._fnHeld = true;
            finger.fnDownAt = performance.now();
            this._syncFnLayer();
            return;
        }
        if (btn.dataset.caps) {
            this._caps = !this._caps;
            this._emit('keydown', 0x14, null);
            this._emit('keyup', 0x14, null);
            this._prev = '';
            this._syncChrome();
            return;
        }
        if (btn.dataset.mod) {
            this._modDown(btn.dataset.mod);
            return;
        }
        const vk = this._outVk(Number(btn.dataset.vk));
        finger.sentVk = vk;
        this._emit('keydown', vk, btn.dataset.char || '');
        this._armRepeat(finger.id, vk, btn.dataset.char || '');
    }

    _releaseHeld(finger) {
        this._stopRepeat(finger.id);
        const btn = finger.btn;
        if (!btn) return;
        if (btn.dataset.mod) {
            this._modUp(btn.dataset.mod);
            return;
        }
        if (btn.dataset.fn) {
            const quick = performance.now() - (finger.fnDownAt || 0) <= HOLD_MS;
            this._fnHeld = false;
            if (quick) this._fn = !this._fn;
            this._syncFnLayer();
            return;
        }
        if (btn.dataset.repeat || btn.dataset.motion) {
            const vk = finger.sentVk || this._outVk(Number(btn.dataset.vk));
            this._emit('keyup', vk, '');
            this._dropLatched(btn);
        }
    }

    _outVk(vk) {
        return fnArrowVk(vk, this._fnOn());
    }

    _armTab(finger) {
        clearTimeout(this._tabTimer);
        this._tabTimer = setTimeout(() => {
            if (!finger.tab || finger.tabFired || finger.committed) return;
            finger.tabFired = true;
            finger.committed = true;
            this._sendShiftTab(finger.btn);
        }, TAB_HOLD_MS);
    }

    _sendShiftTab(btn) {
        const shiftHeld = this._shiftOn();
        const before = this._mods.shift;
        if (!shiftHeld) {
            this._mods.shift = 'held';
            this._emit('keydown', 0x10, null);
        }
        this._emit('keydown', 0x09, '');
        this._emit('keyup', 0x09, '');
        if (!shiftHeld) {
            this._emit('keyup', 0x10, null);
            this._mods.shift = before;
        }
        this._dropLatched(btn);
        if (btn) {
            this._showPress(btn);
            if (this._pop) {
                const rect = btn.getBoundingClientRect();
                const root = this._root.getBoundingClientRect();
                this._pop.style.left = rect.left - root.left + rect.width / 2 + 'px';
                this._pop.style.top = rect.top - root.top - 6 + 'px';
                this._pop.textContent = 'Shift + Tab';
                this._pop.classList.add('is-on');
            }
        }
        this._syncHud('Shift + Tab');
        clearTimeout(this._hudTimer);
        this._hudTimer = setTimeout(() => this._syncHud(), HUD_FLASH_MS);
    }

    _scrubSpace(finger, x) {
        if (!finger.scrub && Math.abs(x - finger.sx) < SPACE_SCRUB_PX) return;
        finger.scrub = true;
        finger.committed = true;
        if (finger.btn) finger.btn.classList.add('is-scrub');
        const step = scrubTicks(finger.anchor, x);
        finger.anchor = step.anchor;
        for (let i = 0; i < step.ticks; i++) {
            this._emit('keydown', step.vk, '');
            this._emit('keyup', step.vk, '');
        }
    }

    _endScrub(finger) {
        if (finger && finger.btn) finger.btn.classList.remove('is-scrub');
    }

    _tap(btn) {
        if (!btn) return;
        if (this._commitsOnDown(btn)) {
            const fake = { id: 0, btn, committed: false };
            this._commitDown(fake);
            this._releaseHeld(fake);
            return;
        }
        const vk = Number(btn.dataset.vk);
        const ch = btn.dataset.char || '';
        this._emit('keydown', vk, ch);
        this._emit('keyup', vk, ch);
        if (btn.dataset.letter) this._prev = btn.dataset.letter;
        else this._prev = '';
        this._dropLatched(btn);
    }

    _modDown(mod) {
        const now = performance.now();
        const step = stepModifier(this._mods[mod], 'down', {
            doubleTap: now - (this._latchAt[mod] || 0) <= DOUBLE_TAP_MS,
        });
        this._mods[mod] = step.state;
        this._downAt[mod] = now;
        if (step.send === 'down') this._emit('keydown', MOD_VK[mod], null);
        if (step.send === 'up') this._emit('keyup', MOD_VK[mod], null);
        if (step.state === 'latched' || step.state === 'locked') this._latchAt[mod] = now;
        this._syncChrome();
        writeModState(this._storage, this._mods);
    }

    _modUp(mod) {
        const quick = performance.now() - (this._downAt[mod] || 0) <= HOLD_MS;
        const step = stepModifier(this._mods[mod], 'up', { quick });
        this._mods[mod] = step.state;
        if (step.state === 'latched') this._latchAt[mod] = performance.now();
        if (step.send === 'up') this._emit('keyup', MOD_VK[mod], null);
        this._syncChrome();
        writeModState(this._storage, this._mods);
    }

    _dropLatched(btn) {
        const had = comboLabel(this._mods, this._comboTail(btn));
        const names = releaseLatched(this._mods);
        for (const name of names) this._emit('keyup', MOD_VK[name], null);
        if (names.length) {
            writeModState(this._storage, this._mods);
            this._syncChrome();
            if (had) {
                this._syncHud(had);
                clearTimeout(this._hudTimer);
                this._hudTimer = setTimeout(() => this._syncHud(), HUD_FLASH_MS);
            }
        } else {
            this._syncChrome();
        }
    }

    _comboTail(btn) {
        if (!btn) return '';
        if (btn.dataset.letter)
            return legendFor(
                btn._duoKey || {
                    label: btn.dataset.letter,
                    char: btn.dataset.letter,
                    letter: true,
                },
                { shift: true, caps: false },
            );
        const face = btn.querySelector && btn.querySelector('.duo-key-face');
        return (face && face.textContent) || btn.dataset.char || '';
    }

    _emit(type, vk, ch) {
        const flags = modFlags(this._mods);
        const msg = { type, keyCode: vk, code: '', key: '', ...flags };
        if (ch) {
            let shifted = ch;
            if (ch.length === 1 && ch !== ' ') {
                if (/[a-z]/i.test(ch))
                    shifted = this._shiftOn() !== this._caps ? ch.toUpperCase() : ch.toLowerCase();
                else if (this._shiftOn())
                    shifted = legendFor({ label: ch, char: ch }, { shift: true });
            }
            msg.char = shifted;
            msg.key = shifted;
            const chord = flags.ctrlKey || flags.altKey || flags.metaKey || flags.shiftKey;
            if (chord && /[a-z0-9]/i.test(ch)) msg.chord = true;
        }
        this._send(msg);
    }

    _finishSwipe(finger) {
        const hits = decodeSwipe(finger.points, this._letterCenters());
        if (!hits.length) {
            if (finger.btn) this._tap(finger.btn);
            return;
        }
        for (const ch of hits[0].word) this._tapChar(ch);
        this._tapVk(0x20);
        this._prev = hits[0].word.slice(-1);
    }

    _tapChar(ch) {
        const vk = ch.toUpperCase().charCodeAt(0);
        this._emit('keydown', vk, ch);
        this._emit('keyup', vk, ch);
        this._dropLatched(null);
    }

    _tapVk(vk) {
        this._emit('keydown', vk, '');
        this._emit('keyup', vk, '');
    }

    _letterCenters() {
        const map = {};
        if (!this._root) return map;
        for (const btn of this._root.querySelectorAll('[data-letter]')) {
            const r = btn.getBoundingClientRect();
            map[btn.dataset.letter] = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
        return map;
    }

    _showPress(btn) {
        if (!this._root) return;
        for (const el of this._root.querySelectorAll('.is-pressed'))
            el.classList.remove('is-pressed');
        btn.classList.add('is-pressed');
        const character = btn.dataset.char && btn.dataset.char !== ' ';
        if (!this._pop || !character || btn.dataset.mod) {
            if (this._pop) this._pop.classList.remove('is-on');
            return;
        }
        const rect = btn.getBoundingClientRect();
        const root = this._root.getBoundingClientRect();
        this._pop.style.left = rect.left - root.left + rect.width / 2 + 'px';
        this._pop.style.top = rect.top - root.top - 6 + 'px';
        const face = btn.querySelector('.duo-key-face');
        this._pop.textContent = (face && face.textContent) || btn.dataset.char;
        this._pop.classList.add('is-on');
    }

    _clearPress() {
        if (this._root) {
            for (const el of this._root.querySelectorAll('.is-pressed'))
                el.classList.remove('is-pressed');
        }
        if (this._pop) this._pop.classList.remove('is-on');
    }

    _restoreMods() {
        const saved = readModState(this._storage);
        for (const name of Object.keys(this._mods)) {
            if (saved[name] === 'latched' || saved[name] === 'locked') {
                this._mods[name] = saved[name];
                this._emit('keydown', MOD_VK[name], null);
            }
        }
        this._syncChrome();
    }

    _feedback() {
        keyBuzz(this._haptic, this._root);
        keyClick(this._click);
    }

    _armRepeat(pointerId, vk, ch) {
        this._stopRepeat(pointerId);
        const started = performance.now();
        const fire = () => {
            this._emit('keydown', vk, ch);
            const tick = setTimeout(fire, repeatGap(performance.now() - started));
            this._repeats.set(pointerId, { delay: null, tick });
        };
        const delay = setTimeout(fire, REPEAT_DELAY);
        this._repeats.set(pointerId, { delay, tick: null });
    }

    _stopRepeat(pointerId) {
        const r = this._repeats.get(pointerId);
        if (!r) return;
        clearTimeout(r.delay);
        clearTimeout(r.tick);
        this._repeats.delete(pointerId);
    }

    _releaseEverything() {
        for (const name of Object.keys(this._mods)) {
            if (this._mods[name] && this._mods[name] !== 'off') {
                this._mods[name] = 'off';
                this._emit('keyup', MOD_VK[name], null);
            }
        }
        this._syncChrome();
    }
}
