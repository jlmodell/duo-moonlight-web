/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): the bottom-half Xbox pad. Fingers update a TouchPadState,
 * which GamepadManager forwards like any other virtual pad.
 */

import { t } from '../../i18n/i18n.js';
import { PAD, buttonsAt, stickAt } from '../../stream/TouchPadState.js';
import { DUO_DPAD_CORNER, layoutDuoPad, triggerLevel } from './duoLayout.js';
import { createTrackpadSession } from './duoTrackpad.js';
import {
    applyPadLayout,
    capturePadLayout,
    hitPadControl,
    moveControls,
    padLayoutBucket,
    readPadStore,
    resizeControls,
    selectionBox,
    writePadStore,
} from './duoPadEdit.js';

/**
 * Multitouch over a layoutDuoPad result. Each finger is independent, so a
 * stick and a button can be held at once.
 */
export class DuoPadInput {
    /**
     * @param {import('../../stream/TouchPadState.js').TouchPadState} state
     * @param {{controls: Array<any>}} layout
     */
    constructor(state, layout, onTrack) {
        this._state = state;
        this._controls = layout.controls;
        this._onTrack = onTrack || null;
        this._track = createTrackpadSession();
        /** @type {Set<number>} fingers that belong to the trackpad, not the pad */
        this._trackIds = new Set();
        /** @type {Map<number, {buttons: number[], side: string|null, trigger: any}>} */
        this._fingers = new Map();
    }

    /** @param {{controls: Array<any>}} layout */
    setLayout(layout) {
        this.cancel();
        this._controls = layout.controls;
    }

    down(id, x, y) {
        if (this._fingers.has(id) || this._trackIds.has(id)) this.up(id);
        if (trackAt(this._controls, x, y)) {
            this._trackIds.add(id);
            this._emit(this._track.down(id, x, y));
            return 'track';
        }
        const finger = { buttons: [], side: null, trigger: null };
        this._fingers.set(id, finger);
        const trigger = triggerAt(this._controls, x, y);
        if (trigger) {
            finger.trigger = trigger;
            this._state.setAnalog(trigger.button, triggerLevel(y, trigger));
            return 'pad';
        }
        const buttons = buttonsAt(this._controls, x, y);
        if (buttons && buttons.length) {
            this._hold(finger, buttons);
            return 'pad';
        }
        const zone = stickAt(this._controls, x, y);
        if (zone && this._state.stickDown(zone.side, x, y, zone.radius)) finger.side = zone.side;
        return 'pad';
    }

    move(id, x, y) {
        if (this._trackIds.has(id)) {
            this._emit(this._track.move(id, x, y));
            return 'track';
        }
        const finger = this._fingers.get(id);
        if (!finger) return 'pad';
        if (finger.trigger) {
            this._state.setAnalog(finger.trigger.button, triggerLevel(y, finger.trigger));
            return 'pad';
        }
        if (finger.side) {
            this._state.stickMove(finger.side, x, y);
            return 'pad';
        }
        this._hold(finger, buttonsAt(this._controls, x, y) || []);
        return 'pad';
    }

    up(id) {
        if (this._trackIds.has(id)) {
            this._trackIds.delete(id);
            this._emit(this._track.up(id));
            return 'track';
        }
        const finger = this._fingers.get(id);
        if (!finger) return 'pad';
        this._fingers.delete(id);
        if (finger.trigger) this._state.setAnalog(finger.trigger.button, 0);
        if (finger.side) this._state.stickUp(finger.side);
        this._hold(finger, []);
        return 'pad';
    }

    cancel() {
        for (const id of Array.from(this._trackIds)) this.up(id);
        for (const id of Array.from(this._fingers.keys())) this.up(id);
        this._emit(this._track.cancel());
    }

    /** A tap on the pad trackpad is a left click. The keyboard's tap is not. */
    _emit(actions) {
        if (!this._onTrack || !actions || !actions.length) return;
        const out = [];
        for (const a of actions) {
            if (a.type === 'tap') {
                out.push({ type: 'button', button: 1, down: true });
                out.push({ type: 'button', button: 1, down: false });
            } else if (a.type !== 'tracking') out.push(a);
        }
        if (out.length) this._onTrack(out);
    }

    _hold(finger, buttons) {
        for (const b of buttons) {
            if (!finger.buttons.includes(b)) this._state.press(b);
        }
        for (const b of finger.buttons) {
            if (!buttons.includes(b)) this._state.release(b);
        }
        finger.buttons = buttons.slice();
    }
}

function trackAt(controls, x, y) {
    for (const c of controls) {
        if (c.kind !== 'trackpad') continue;
        if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return c;
    }
    return null;
}

function triggerAt(controls, x, y) {
    for (const c of controls) {
        if (c.kind !== 'trigger') continue;
        if (c.r) {
            if (Math.hypot(x - c.cx, y - c.cy) <= c.r) return c;
        } else if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return c;
    }
    return null;
}

const LABELS = {
    lt: 'LT',
    rt: 'RT',
    lb: 'LB',
    rb: 'RB',
    l3: 'L3',
    r3: 'R3',
    a: 'A',
    b: 'B',
    x: 'X',
    y: 'Y',
    guide: 'SHARE',
    view: 'VIEW',
    menu: 'MENU',
};

const ICONS = {
    view: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    guide: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 8l8 8M16 8l-8 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
};

/**
 * Draws layoutDuoPad and feeds DuoPadInput. Pointer events, so a mouse in a
 * device emulator and a finger on iOS both work, and two pointers at once
 * stay independent.
 */
export class DuoPadView {
    /**
     * @param {HTMLElement} parent
     * @param {import('../../stream/TouchPadState.js').TouchPadState} state
     * @param {{onChanged?: () => void, storage?: Storage|null}} [opts]
     */
    constructor(parent, state, opts = {}) {
        this._parent = parent;
        this._state = state;
        this._onChanged = opts.onChanged || null;
        this._onTrack = opts.onTrack || null;
        this._storage = opts.storage || null;
        this._layout = null;
        this._input = null;
        this._el = null;
        this._toolbar = null;
        this._rings = {};
        this._fills = {};
        this._size = null;
        this._bucket = '';
        this._editing = false;
        this._suspended = false;
        this._selected = null;
        this._snap = true;
        this._opacity = 1;
        this._gesture = null;
        this._guides = [];
        this._pointers = new Map();
        this._rect = null;
        this._hold = null;
        this._suppress = false;
        this._onPointer = (e) => this._pointer(e);
    }

    get editing() {
        return this._editing;
    }

    mount() {
        const el = document.createElement('div');
        el.className = 'touch-pad is-ignoring duo-pad-layer is-joy';
        this._el = el;
        this._parent.appendChild(el);
        for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
            el.addEventListener(type, this._onPointer);
        }
        // Passive on purpose. preventDefault on pointermove, on a page that is
        // showing <video>, makes WebKit wait to composite the frame. The pad
        // already has touch-action: none, so the move does not scroll.
        el.addEventListener('pointermove', this._onPointer, { passive: true });
        this.relayout();
    }

    destroy() {
        this._clearHold();
        if (this._input) this._input.cancel();
        if (this._toolbar) this._toolbar.remove();
        if (this._el) this._el.remove();
        this._el = null;
        this._toolbar = null;
        this._input = null;
    }

    relayout() {
        if (!this._el) return;
        this._rect = null;
        const rect = this._el.getBoundingClientRect();
        const width = rect.width || this._el.clientWidth;
        const height = rect.height || this._el.clientHeight;
        if (!(width > 0) || !(height > 0)) return;
        const base = layoutDuoPad({ width, height });
        const store = readPadStore(this._storage);
        this._bucket = padLayoutBucket(width, height);
        if (!this._editing) {
            this._snap = store.snap;
            this._opacity = store.opacity;
        }
        const saved =
            this._editing && this._layout && this._size
                ? capturePadLayout(this._layout, this._size.width, this._size.height)
                : store.layouts[this._bucket];
        this._size = { width, height };
        this._layout = applyPadLayout(base, saved, width, height);
        if (!this._input) this._input = new DuoPadInput(this._state, this._layout, this._onTrack);
        else this._input.setLayout(this._layout);
        this._applyOpacity();
        this._draw(this._layout);
    }

    /** Settings sheet is open. Drop whatever is held so the host sees nothing. */
    setSuspended(on) {
        this._suspended = !!on;
        if (!on) return;
        this._clearHold();
        if (this._input) this._input.cancel();
        if (this._state) {
            this._state.releaseAll();
            if (this._onChanged) this._onChanged();
        }
        this._render();
    }

    /** Gear menu, or a long press on empty pad. Nothing reaches the host. */
    startEdit(fromHold) {
        if (!this._layout || this._editing) return;
        this._editing = true;
        this._suppress = !!fromHold;
        this._selected = null;
        this._gesture = null;
        if (this._input) this._input.cancel();
        if (this._state) {
            this._state.releaseAll();
            if (this._onChanged) this._onChanged();
        }
        this._el.classList.add('is-editing');
        this._showToolbar();
        this._draw(this._layout);
    }

    stopEdit() {
        if (!this._editing) return;
        this._persist(true);
        this._editing = false;
        this._selected = null;
        this._gesture = null;
        this._suppress = false;
        if (this._el) this._el.classList.remove('is-editing');
        this._hideToolbar();
        if (this._layout) this._draw(this._layout);
    }

    resetEdit() {
        if (!this._size) return;
        const store = readPadStore(this._storage);
        delete store.layouts[this._bucket];
        writePadStore(this._storage, store);
        this._layout = layoutDuoPad(this._size);
        this._selected = null;
        this._gesture = null;
        if (this._input) this._input.setLayout(this._layout);
        if (this._layout) this._draw(this._layout);
    }

    _draw(layout) {
        this._el.replaceChildren();
        this._rings = {};
        this._fills = {};
        for (const shell of layout.shells || []) {
            const el = document.createElement('div');
            el.className = 'duo-joy-shell is-' + shell.id;
            place(el, shell.x, shell.y, shell.w, shell.h);
            this._el.appendChild(el);
        }
        this._drawFaceLinks(layout);
        const tracks = layout.controls.filter((c) => c.kind === 'trackpad');
        const rest = layout.controls.filter((c) => c.kind !== 'trackpad');
        for (const c of tracks) this._drawTrack(c);
        for (const c of rest) {
            if (c.kind === 'stick') this._drawStick(c, layout);
            else if (c.kind === 'dpad') this._drawDpad(c);
            else if (c.kind === 'trigger') this._drawTrigger(c);
            else this._drawButton(c);
        }
        this._drawHint();
        if (this._editing) this._drawEditChrome();
    }

    _drawFaceLinks(layout) {
        const byId = Object.fromEntries(layout.controls.map((c) => [c.id, c]));
        if (!byId.y || !byId.a || !byId.x || !byId.b) return;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'duo-face-links');
        svg.setAttribute('aria-hidden', 'true');
        for (const [from, to] of [
            ['y', 'x'],
            ['y', 'b'],
            ['a', 'x'],
            ['a', 'b'],
        ]) {
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', String(byId[from].cx));
            line.setAttribute('y1', String(byId[from].cy));
            line.setAttribute('x2', String(byId[to].cx));
            line.setAttribute('y2', String(byId[to].cy));
            svg.appendChild(line);
        }
        this._el.appendChild(svg);
    }

    _drawTrack(c) {
        const el = document.createElement('div');
        el.className = 'duo-pad-track';
        el.dataset.control = c.id;
        const title = document.createElement('div');
        title.className = 'duo-pad-track-title';
        title.textContent = t('duo.trackpad');
        const hint = document.createElement('div');
        hint.className = 'duo-pad-track-hint';
        hint.textContent = t('duo.trackpadHint');
        el.append(title, hint);
        place(el, c.x, c.y, c.w, c.h);
        this._el.appendChild(el);
    }

    _drawHint() {
        if (!this._storage || this._editing) return;
        let seen = false;
        let saved = false;
        try {
            seen = this._storage.getItem('mw_duo_joy_hint') === '1';
            const raw = this._storage.getItem('mw_duo_pad_layout');
            saved = !!(
                raw &&
                JSON.parse(raw).layouts &&
                Object.keys(JSON.parse(raw).layouts).length
            );
        } catch (e) {
            return;
        }
        if (seen || !saved) return;
        const hint = document.createElement('button');
        hint.type = 'button';
        hint.className = 'duo-pad-hint';
        hint.textContent = t('duo.padHint');
        hint.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
                this._storage.setItem('mw_duo_joy_hint', '1');
            } catch (err) {
                /* private mode */
            }
            hint.remove();
        });
        this._el.appendChild(hint);
    }

    _drawEditChrome() {
        const ids = this._selected;
        if (ids && ids.length && this._layout) {
            const box = selectionBox(this._layout, ids);
            const frame = document.createElement('div');
            frame.className = 'duo-pad-select';
            place(frame, box.cx - box.w / 2, box.cy - box.h / 2, box.w, box.h);
            this._el.appendChild(frame);
            const handle = document.createElement('div');
            handle.className = 'duo-pad-handle';
            handle.dataset.role = 'resize';
            place(handle, box.cx + box.w / 2 - 9, box.cy + box.h / 2 - 9, 18, 18);
            this._el.appendChild(handle);
            for (const el of this._el.querySelectorAll('[data-control]')) {
                if (ids.includes(el.dataset.control)) el.classList.add('is-selected');
            }
        }
        for (const guide of this._guides || []) {
            const line = document.createElement('div');
            line.className = 'duo-pad-guide is-' + guide.axis;
            if (guide.axis === 'x') place(line, guide.at, 0, 1, this._size.height);
            else place(line, 0, guide.at, this._size.width, 1);
            this._el.appendChild(line);
        }
    }

    _drawButton(c) {
        const el = document.createElement('div');
        el.className =
            'touch-pad-btn' +
            (c.r ? ' is-round' : '') +
            (c.pill ? ' is-pill' : '') +
            (c.guide ? ' is-guide' : '') +
            (c.edge ? ' is-edge' : '');
        el.dataset.control = c.id;
        if (c.face) el.classList.add('is-face', 'is-' + c.face);
        let word = '';
        if (c.orb) {
            el.classList.add('is-orb');
            el.innerHTML =
                '<svg viewBox="0 0 64 64" aria-hidden="true">' +
                '<defs>' +
                '<radialGradient id="duoJoyOrbRim" cx="50%" cy="32%" r="72%">' +
                '<stop offset="0%" stop-color="#8b919a"/>' +
                '<stop offset="38%" stop-color="#2c3138"/>' +
                '<stop offset="100%" stop-color="#07080a"/>' +
                '</radialGradient>' +
                '<radialGradient id="duoJoyOrbLit" cx="40%" cy="36%" r="64%">' +
                '<stop offset="0%" stop-color="#e7ffef"/>' +
                '<stop offset="26%" stop-color="#62e492"/>' +
                '<stop offset="64%" stop-color="#1c8f44"/>' +
                '<stop offset="100%" stop-color="#0b3018"/>' +
                '</radialGradient>' +
                '</defs>' +
                '<circle cx="32" cy="32" r="31" fill="url(#duoJoyOrbRim)"/>' +
                '<circle cx="32" cy="32" r="30.2" fill="none" stroke="rgba(255,255,255,0.42)" stroke-width="1.1"/>' +
                '<circle cx="32" cy="32" r="21.5" fill="url(#duoJoyOrbLit)"/>' +
                '<ellipse cx="24" cy="17" rx="11" ry="4.5" fill="rgba(255,255,255,0.34)"/>' +
                '<path d="M22 19 C28 33 33 37 44 47" fill="none" stroke="#f4fff8" stroke-width="2.8" stroke-linecap="round"/>' +
                '<path d="M44 19 C36 31 31 36 20 47" fill="none" stroke="#f4fff8" stroke-width="2.8" stroke-linecap="round"/>' +
                '</svg>';
            const cap = document.createElement('div');
            cap.className = 'duo-orb-caption';
            cap.textContent = 'GUIDE';
            const capW = Math.min(88, Math.max(48, this._size.width * 0.1));
            place(cap, c.cx - capW / 2, c.y + c.h + 3, capW, 14);
            this._el.appendChild(cap);
            word = 'GUIDE';
        } else {
            word = c.label || LABELS[c.id] || '';
            if (word) el.textContent = word;
            else if (ICONS[c.id]) el.innerHTML = ICONS[c.id];
            else el.textContent = c.id.toUpperCase();
        }
        const letters = word.length;
        const scale = letters > 2 ? 0.2 : 0.38;
        el.style.fontSize =
            Math.max(letters > 2 ? 8 : 11, Math.round(Math.min(c.w, c.h) * scale)) + 'px';
        place(el, c.x, c.y, c.w, c.h);
        this._el.appendChild(el);
    }

    _drawTrigger(c) {
        const el = document.createElement('div');
        el.className = 'touch-pad-btn duo-trigger' + (c.pill ? ' is-pill' : ' is-round');
        el.dataset.control = c.id;
        el.textContent = c.label || LABELS[c.id] || c.id.toUpperCase();
        el.style.fontSize = Math.max(11, Math.round(Math.min(c.w, c.h) * 0.34)) + 'px';
        place(el, c.x, c.y, c.w, c.h);
        this._el.appendChild(el);
    }

    _drawDpad(c) {
        if (c.shape === 'ring') {
            const el = document.createElement('div');
            el.className = 'touch-pad-dpad is-ring';
            el.dataset.control = c.id;
            place(el, c.x, c.y, c.w, c.h);
            const key = c.key || c.arm || c.w * 0.34;
            const gap = Number.isFinite(c.gap) ? c.gap : Math.max(0, c.w - key * 2);
            const off = key / 2 + gap / 2;
            const halo = document.createElement('div');
            halo.className = 'duo-dpad-halo';
            const haloR = off + key / 2 + 6;
            place(halo, c.w / 2 - haloR, c.h / 2 - haloR, haloR * 2, haloR * 2);
            el.appendChild(halo);
            for (const [name, arrow, dx, dy] of [
                ['up', '▲', 0, -1],
                ['down', '▼', 0, 1],
                ['left', '◀', -1, 0],
                ['right', '▶', 1, 0],
            ]) {
                const arm = document.createElement('div');
                arm.className = 'touch-pad-dpad-arm arm-' + name;
                arm.dataset.dir = name;
                arm.textContent = arrow;
                place(arm, c.w / 2 + dx * off - key / 2, c.h / 2 + dy * off - key / 2, key, key);
                el.appendChild(arm);
            }
            this._el.appendChild(el);
            return;
        }
        const el = document.createElement('div');
        el.className = 'touch-pad-dpad' + (c.shape === 'keys' ? ' is-keys' : '');
        el.dataset.control = c.id;
        place(el, c.x, c.y, c.w, c.h);
        if (c.shape === 'keys' && c.w) {
            const key = c.key || c.arm || c.w * 0.34;
            const gap = Number.isFinite(c.gap) ? c.gap : Math.max(0, c.w - key * 2);
            el.style.setProperty('--duo-key', (key / c.w) * 100 + '%');
            el.style.setProperty('--duo-off', ((key / 2 + gap / 2) / c.w) * 100 + '%');
            el.style.setProperty('--duo-key-radius', DUO_DPAD_CORNER * 100 + '%');
        } else if (c.arm && c.w) {
            el.style.setProperty('--duo-arm', (c.arm / c.w) * 100 + '%');
            const pitch = (c.arm + 3) / Math.SQRT2;
            el.style.setProperty('--duo-pitch', (pitch / c.w) * 100 + '%');
        }
        for (const [name, arrow] of [
            ['up', '▲'],
            ['down', '▼'],
            ['left', '◀'],
            ['right', '▶'],
        ]) {
            const arm = document.createElement('div');
            arm.className = 'touch-pad-dpad-arm arm-' + name;
            arm.dataset.dir = name;
            arm.textContent = arrow;
            el.appendChild(arm);
        }
        this._el.appendChild(el);
    }

    _drawStick(c, layout) {
        const zone = document.createElement('div');
        zone.className = 'touch-pad-zone';
        place(zone, c.x, c.y, c.w, c.h);
        this._el.appendChild(zone);
        // Diameter is twice the travel radius passed to stickDown / stickFromFinger.
        // The knob centre is the finger, clamped to that radius, so a full throw
        // sits on the ring edge rather than inside an arbitrary outline.
        const rad = c.radius || layout.radius;
        const size = rad * 2;
        const ring = document.createElement('div');
        ring.className = 'touch-pad-ring' + (c.side === 'right' ? ' is-right' : '');
        ring.dataset.control = c.id;
        place(ring, 0, 0, size, size);
        const knob = document.createElement('div');
        knob.className = 'touch-pad-knob';
        ring.appendChild(knob);
        const plus = document.createElement('i');
        plus.className = 'duo-stick-plus';
        ring.appendChild(plus);
        this._el.appendChild(ring);
        this._rings[c.side] = { ring, knob, control: c, radius: rad };
        this._drawRing(c.side);
    }

    _drawRing(side) {
        const r = this._rings[side];
        if (!r) return;
        const view = this._state.stickView(side);
        const restX = r.control.restX;
        const restY = r.control.restY;
        r.ring.classList.toggle('is-held', !!view);
        let kx = 0;
        let ky = 0;
        if (view) {
            kx = view.kx - restX;
            ky = view.ky - restY;
            const dist = Math.hypot(kx, ky);
            if (dist > r.radius && dist > 0) {
                kx *= r.radius / dist;
                ky *= r.radius / dist;
            }
        }
        // The whole dome follows the finger. The plus stays in its centre.
        r.ring.style.transform = `translate(${restX - r.radius + kx}px, ${restY - r.radius + ky}px)`;
    }

    _render() {
        for (const side of Object.keys(this._rings)) this._drawRing(side);
        const buttons = this._state.buttons;
        for (const index of Object.keys(this._fills)) {
            const b = buttons[Number(index)];
            this._fills[index].style.height = Math.round((b && b.value ? b.value : 0) * 100) + '%';
        }
        const dirs = { up: PAD.UP, down: PAD.DOWN, left: PAD.LEFT, right: PAD.RIGHT };
        for (const el of this._el.querySelectorAll('[data-control], [data-dir]')) {
            const dir = el.dataset.dir;
            if (dir) {
                const b = buttons[dirs[dir]];
                el.classList.toggle('is-down', !!(b && b.pressed));
                continue;
            }
            const c = this._layout.controls.find((item) => item.id === el.dataset.control);
            if (!c || !c.buttons) continue;
            const down = c.buttons.some((i) => {
                const b = buttons[i];
                return b && (b.pressed || b.value > 0.2);
            });
            el.classList.toggle('is-down', down);
        }
    }

    _local(e) {
        // One layout read per gesture. Reading it again on every pointermove
        // forces a style flush, and that flush is what stops the <video> frame
        // from being presented while a finger is down on the trackpad.
        if (e.type !== 'pointerdown' && this._rect) {
            return [e.clientX - this._rect.left, e.clientY - this._rect.top];
        }
        this._rect = this._el.getBoundingClientRect();
        return [e.clientX - this._rect.left, e.clientY - this._rect.top];
    }

    _pointer(e) {
        if (!this._input || !this._layout) return;
        // pointermove is a passive listener: preventDefault there is ignored,
        // and calling it is the WebKit path that freezes a playing video.
        if (e.type === 'pointerdown' && e.cancelable) e.preventDefault();
        e.stopPropagation();
        const [x, y] = this._local(e);
        if (e.type === 'pointerdown') {
            try {
                this._el.setPointerCapture(e.pointerId);
            } catch (err) {
                /* already captured */
            }
        }
        if (this._suspended) {
            if (e.type !== 'pointermove' && this._input) this._input.up(e.pointerId);
            return;
        }
        if (this._editing) {
            this._editPointer(e, x, y);
            return;
        }
        if (e.type === 'pointerdown' && !hitPadControl(this._layout, x, y)) this._armHold(x, y);
        else if (e.type === 'pointermove' && this._hold) {
            if (Math.hypot(x - this._hold.x, y - this._hold.y) > 12) this._clearHold();
        } else if (e.type !== 'pointermove') this._clearHold();
        let kind = 'pad';
        if (e.type === 'pointerdown') kind = this._input.down(e.pointerId, x, y);
        else if (e.type === 'pointermove') {
            if (!e.buttons && e.pointerType === 'mouse') return;
            kind = this._input.move(e.pointerId, x, y);
        } else kind = this._input.up(e.pointerId);
        // A trackpad drag changes no button and no stick. Rewriting the pad
        // DOM on each of those moves is the stall; the mouse events already
        // went out through onTrack.
        if (kind === 'track') return;
        this._render();
        if (this._onChanged) this._onChanged();
    }

    _editPointer(e, x, y) {
        if (e.type === 'pointerdown') {
            this._pointers.set(e.pointerId, { x, y });
            if (this._suppress) return;
            if (this._pointers.size >= 2 && this._selected) {
                this._beginPinch();
                return;
            }
            if (this._hitHandle(x, y)) {
                const box = selectionBox(this._layout, this._selected);
                this._gesture = {
                    type: 'resize',
                    ids: this._selected.slice(),
                    anchorX: box.cx - box.w / 2,
                    anchorY: box.cy - box.h / 2,
                };
                return;
            }
            const hit = hitPadControl(this._layout, x, y);
            if (!hit) {
                this._selected = null;
                this._gesture = null;
                this._guides = [];
                this._draw(this._layout);
                return;
            }
            const box = selectionBox(this._layout, hit.ids);
            this._selected = hit.ids;
            this._gesture = {
                type: 'drag',
                ids: hit.ids.slice(),
                grabDx: x - box.cx,
                grabDy: y - box.cy,
            };
            this._guides = [];
            this._draw(this._layout);
            return;
        }
        if (e.type === 'pointermove') {
            if (this._pointers.has(e.pointerId)) this._pointers.set(e.pointerId, { x, y });
            if (this._suppress || !this._gesture || !this._size) return;
            if (this._gesture.type === 'pinch') this._applyPinch();
            else if (this._gesture.type === 'drag') {
                const current = selectionBox(this._layout, this._gesture.ids);
                const moved = moveControls(
                    this._layout,
                    this._gesture.ids,
                    x - this._gesture.grabDx - current.cx,
                    y - this._gesture.grabDy - current.cy,
                    this._size.width,
                    this._size.height,
                    this._snap,
                );
                this._layout = moved.layout;
                this._guides = moved.guides;
                if (this._input) this._input.setLayout(this._layout);
                this._draw(this._layout);
            } else if (this._gesture.type === 'resize') {
                const w = x - this._gesture.anchorX;
                const h = y - this._gesture.anchorY;
                const diameter = Math.max(w, h);
                const resized = resizeControls(
                    this._layout,
                    this._gesture.ids,
                    diameter,
                    this._size.width,
                    this._size.height,
                    this._snap,
                );
                this._layout = resized.layout;
                this._guides = [];
                if (this._input) this._input.setLayout(this._layout);
                this._draw(this._layout);
            }
            return;
        }
        this._pointers.delete(e.pointerId);
        if (this._pointers.size < 2 && this._gesture && this._gesture.type === 'pinch') {
            this._gesture = null;
        }
        if (this._pointers.size === 0) {
            this._gesture = null;
            this._suppress = false;
            this._guides = [];
            if (this._layout) this._draw(this._layout);
        }
    }

    _hitHandle(x, y) {
        if (!this._selected || !this._layout) return false;
        const box = selectionBox(this._layout, this._selected);
        return Math.hypot(x - (box.cx + box.w / 2), y - (box.cy + box.h / 2)) <= 18;
    }

    _beginPinch() {
        const pts = Array.from(this._pointers.values());
        if (pts.length < 2 || !this._selected) return;
        const box = selectionBox(this._layout, this._selected);
        this._gesture = {
            type: 'pinch',
            ids: this._selected.slice(),
            startDist: Math.max(8, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
            startDiam: Math.max(box.w, box.h),
        };
    }

    _applyPinch() {
        const pts = Array.from(this._pointers.values());
        if (pts.length < 2 || !this._gesture || !this._size) return;
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const diameter = this._gesture.startDiam * (dist / this._gesture.startDist);
        const resized = resizeControls(
            this._layout,
            this._gesture.ids,
            diameter,
            this._size.width,
            this._size.height,
            this._snap,
        );
        this._layout = resized.layout;
        if (this._input) this._input.setLayout(this._layout);
        this._draw(this._layout);
    }

    _armHold(x, y) {
        this._clearHold();
        this._hold = {
            x,
            y,
            timer: setTimeout(() => {
                this._hold = null;
                this.startEdit(true);
            }, 480),
        };
    }

    _clearHold() {
        if (this._hold) clearTimeout(this._hold.timer);
        this._hold = null;
    }

    _applyOpacity() {
        if (this._el) this._el.style.setProperty('--touch-pad-opacity', String(this._opacity));
    }

    _persist(layoutToo) {
        const store = readPadStore(this._storage);
        store.snap = this._snap;
        store.opacity = this._opacity;
        if (layoutToo && this._layout && this._size) {
            store.layouts[this._bucket] = capturePadLayout(
                this._layout,
                this._size.width,
                this._size.height,
            );
        }
        writePadStore(this._storage, store);
    }

    _showToolbar() {
        this._hideToolbar();
        const bar = document.createElement('div');
        bar.className = 'duo-pad-toolbar';
        bar.addEventListener('pointerdown', (e) => e.stopPropagation());
        const snap = document.createElement('button');
        snap.type = 'button';
        snap.className = 'duo-pad-snap';
        snap.textContent = t('duo.editSnap');
        snap.setAttribute('aria-pressed', this._snap ? 'true' : 'false');
        snap.classList.toggle('is-on', this._snap);
        snap.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._snap = !this._snap;
            snap.classList.toggle('is-on', this._snap);
            snap.setAttribute('aria-pressed', this._snap ? 'true' : 'false');
            this._persist(false);
        });
        const opacity = document.createElement('label');
        opacity.className = 'duo-pad-opacity';
        opacity.textContent = t('duo.editOpacity');
        const range = document.createElement('input');
        range.type = 'range';
        range.min = '0.35';
        range.max = '1';
        range.step = '0.05';
        range.value = String(this._opacity);
        range.addEventListener('input', () => {
            this._opacity = Number(range.value);
            this._applyOpacity();
            this._persist(false);
        });
        opacity.appendChild(range);
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'duo-pad-reset';
        reset.textContent = t('duo.editReset');
        reset.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.resetEdit();
        });
        const done = document.createElement('button');
        done.type = 'button';
        done.className = 'duo-pad-done';
        done.textContent = t('duo.editDone');
        done.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.stopEdit();
        });
        bar.append(snap, opacity, reset, done);
        this._toolbar = bar;
        const panel = this._el && this._el.closest('.duo-panel');
        const modes = panel && panel.querySelector('.duo-modes');
        if (modes) modes.hidden = true;
        if (panel) panel.insertBefore(bar, panel.querySelector('.duo-body'));
        else if (this._el && this._el.parentElement) this._el.parentElement.appendChild(bar);
    }

    _hideToolbar() {
        const panel = this._el && this._el.closest('.duo-panel');
        const modes = panel && panel.querySelector('.duo-modes');
        if (modes) modes.hidden = false;
        if (this._toolbar) this._toolbar.remove();
        this._toolbar = null;
    }
}

function place(el, x, y, w, h) {
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
}
