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

import { PAD, buttonsAt, stickAt } from '../../stream/TouchPadState.js';
import { layoutDuoPad, triggerLevel } from './duoLayout.js';

/**
 * Multitouch over a layoutDuoPad result. Each finger is independent, so a
 * stick and a button can be held at once.
 */
export class DuoPadInput {
    /**
     * @param {import('../../stream/TouchPadState.js').TouchPadState} state
     * @param {{controls: Array<any>}} layout
     */
    constructor(state, layout) {
        this._state = state;
        this._controls = layout.controls;
        /** @type {Map<number, {buttons: number[], side: string|null, trigger: any}>} */
        this._fingers = new Map();
    }

    /** @param {{controls: Array<any>}} layout */
    setLayout(layout) {
        this.cancel();
        this._controls = layout.controls;
    }

    down(id, x, y) {
        if (this._fingers.has(id)) this.up(id);
        const finger = { buttons: [], side: null, trigger: null };
        this._fingers.set(id, finger);
        const trigger = triggerAt(this._controls, x, y);
        if (trigger) {
            finger.trigger = trigger;
            this._state.setAnalog(trigger.button, triggerLevel(y, trigger));
            return;
        }
        const buttons = buttonsAt(this._controls, x, y);
        if (buttons && buttons.length) {
            this._hold(finger, buttons);
            return;
        }
        const zone = stickAt(this._controls, x, y);
        if (zone && this._state.stickDown(zone.side, x, y, zone.radius)) finger.side = zone.side;
    }

    move(id, x, y) {
        const finger = this._fingers.get(id);
        if (!finger) return;
        if (finger.trigger) {
            this._state.setAnalog(finger.trigger.button, triggerLevel(y, finger.trigger));
            return;
        }
        if (finger.side) {
            this._state.stickMove(finger.side, x, y);
            return;
        }
        this._hold(finger, buttonsAt(this._controls, x, y) || []);
    }

    up(id) {
        const finger = this._fingers.get(id);
        if (!finger) return;
        this._fingers.delete(id);
        if (finger.trigger) this._state.setAnalog(finger.trigger.button, 0);
        if (finger.side) this._state.stickUp(finger.side);
        this._hold(finger, []);
    }

    cancel() {
        for (const id of Array.from(this._fingers.keys())) this.up(id);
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
     * @param {{onChanged?: () => void}} [opts]
     */
    constructor(parent, state, opts = {}) {
        this._parent = parent;
        this._state = state;
        this._onChanged = opts.onChanged || null;
        this._layout = null;
        this._input = null;
        this._el = null;
        this._rings = {};
        this._fills = {};
        this._onPointer = (e) => this._pointer(e);
    }

    mount() {
        const el = document.createElement('div');
        el.className = 'touch-pad is-ignoring duo-pad-layer';
        this._el = el;
        this._parent.appendChild(el);
        for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
            el.addEventListener(type, this._onPointer);
        }
        this.relayout();
    }

    destroy() {
        if (this._input) this._input.cancel();
        if (this._el) this._el.remove();
        this._el = null;
        this._input = null;
    }

    relayout() {
        if (!this._el) return;
        const rect = this._el.getBoundingClientRect();
        const width = rect.width || this._el.clientWidth;
        const height = rect.height || this._el.clientHeight;
        if (!(width > 0) || !(height > 0)) return;
        const layout = layoutDuoPad({ width, height });
        this._layout = layout;
        if (!this._input) this._input = new DuoPadInput(this._state, layout);
        else this._input.setLayout(layout);
        this._draw(layout);
    }

    _draw(layout) {
        this._el.replaceChildren();
        this._rings = {};
        this._fills = {};
        for (const c of layout.controls) {
            if (c.kind === 'stick') this._drawStick(c, layout);
            else if (c.kind === 'dpad') this._drawDpad(c);
            else if (c.kind === 'trigger') this._drawTrigger(c);
            else this._drawButton(c);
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
        if (ICONS[c.id]) el.innerHTML = ICONS[c.id];
        else el.textContent = LABELS[c.id] || c.id.toUpperCase();
        el.style.fontSize = Math.max(13, Math.round(Math.min(c.w, c.h) * 0.38)) + 'px';
        place(el, c.x, c.y, c.w, c.h);
        this._el.appendChild(el);
    }

    _drawTrigger(c) {
        const el = document.createElement('div');
        el.className = 'touch-pad-btn duo-trigger';
        el.dataset.control = c.id;
        const fill = document.createElement('div');
        fill.className = 'duo-trigger-fill';
        el.classList.add('is-round');
        const label = document.createElement('span');
        label.textContent = LABELS[c.id] || c.id.toUpperCase();
        el.style.fontSize = Math.max(13, Math.round(Math.min(c.w, c.h) * 0.38)) + 'px';
        el.append(fill, label);
        place(el, c.x, c.y, c.w, c.h);
        this._el.appendChild(el);
        this._fills[c.button] = fill;
    }

    _drawDpad(c) {
        const el = document.createElement('div');
        el.className = 'touch-pad-dpad';
        el.dataset.control = c.id;
        place(el, c.x, c.y, c.w, c.h);
        if (c.arm && c.w) el.style.setProperty('--duo-arm', (c.arm / c.w) * 100 + '%');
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
        const inner = document.createElement('div');
        inner.className = 'touch-pad-ring-inner';
        const knob = document.createElement('div');
        knob.className = 'touch-pad-knob';
        ring.append(inner, knob);
        this._el.appendChild(ring);
        this._rings[c.side] = { ring, knob, control: c, radius: rad };
        this._drawRing(c.side);
    }

    _drawRing(side) {
        const r = this._rings[side];
        if (!r) return;
        const view = this._state.stickView(side);
        const x = view ? view.x : r.control.restX;
        const y = view ? view.y : r.control.restY;
        r.ring.style.transform = `translate(${x - r.radius}px, ${y - r.radius}px)`;
        r.ring.classList.toggle('is-held', !!view);
        const kx = view ? view.kx - x : 0;
        const ky = view ? view.ky - y : 0;
        r.knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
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
        const rect = this._el.getBoundingClientRect();
        return [e.clientX - rect.left, e.clientY - rect.top];
    }

    _pointer(e) {
        if (!this._input) return;
        e.preventDefault();
        e.stopPropagation();
        const [x, y] = this._local(e);
        if (e.type === 'pointerdown') {
            try {
                this._el.setPointerCapture(e.pointerId);
            } catch (err) {
                /* already captured */
            }
            this._input.down(e.pointerId, x, y);
        } else if (e.type === 'pointermove') {
            if (!e.buttons && e.pointerType === 'mouse') return;
            this._input.move(e.pointerId, x, y);
        } else {
            this._input.up(e.pointerId);
        }
        this._render();
        if (this._onChanged) this._onChanged();
    }
}

function place(el, x, y, w, h) {
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
}
