/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): the bottom half. One tap swaps keyboard, pad and touch.
 */

import { t } from '../../i18n/i18n.js';
import { TouchPadState } from '../../stream/TouchPadState.js';
import { DuoSheet } from './DuoSheet.js';
import { DuoAppsSheet } from './DuoAppsSheet.js';
import { DUO_MODES } from './duoLayout.js';
import { DuoKeyboard } from './DuoKeyboard.js';
import { DuoPadView } from './DuoPad.js';
import { readTrackSettings } from './duoSettings.js';
import { createStreamTouch, scalePointerDelta, takeWholeCounts } from './duoTrackpad.js';

const MODE_LABEL = { keys: 'duo.keys', pad: 'duo.pad', touch: 'duo.touch' };

/**
 * @param {HTMLElement} parent the stream overlay
 * @param {{
 *   mode: string,
 *   sendKey: (msg: object) => void,
 *   move: (dx: number, dy: number) => void,
 *   button: (button: number, down: boolean) => void,
 *   wheel: (dx: number, dy: number) => void,
 *   abs: (x: number, y: number) => void,
 *   onMode: (mode: string) => void,
 *   onPad: (state: import('../../stream/TouchPadState.js').TouchPadState|null) => void,
 *   onQuality?: (patch: object) => void,
 *   storage?: Storage|null,
 * }} sink
 */
export class DuoPanel {
    constructor(parent, sink) {
        this._parent = parent;
        this._sink = sink;
        this._mode = DUO_MODES.includes(sink.mode) ? sink.mode : 'touch';
        this._el = null;
        this._body = null;
        this._keyboard = null;
        this._padView = null;
        this._padState = null;
        this._wheelX = 0;
        this._wheelY = 0;
        this._moveCarry = { x: 0, y: 0 };
        this._picture = null;
        this._onPicture = (e) => this._pictureEvent(e);
        this._storage = sink.storage || null;
        const track = readTrackSettings(this._storage);
        this._gain = track.gain;
        this._accel = track.accel;
        this._sheet = null;
        this._apps = null;
    }

    get mode() {
        return this._mode;
    }

    mount() {
        const el = document.createElement('div');
        el.className = 'duo-panel';
        el.addEventListener('touchstart', stop, { passive: false });
        el.addEventListener('touchmove', stop, { passive: false });
        el.addEventListener('touchend', stop, { passive: false });
        const bar = document.createElement('div');
        bar.className = 'duo-modes';
        const tabs = document.createElement('div');
        tabs.className = 'duo-mode-tabs';
        tabs.setAttribute('role', 'tablist');
        for (const mode of DUO_MODES) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'duo-mode';
            btn.dataset.mode = mode;
            btn.textContent = t(MODE_LABEL[mode]);
            btn.setAttribute('role', 'tab');
            btn.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.setMode(mode);
            });
            tabs.appendChild(btn);
        }
        const chip = document.createElement('div');
        chip.className = 'duo-stream-touch';
        const dot = document.createElement('span');
        dot.className = 'duo-stream-touch-dot';
        const chipText = document.createElement('span');
        chipText.textContent = t('duo.streamTouch');
        chip.append(dot, chipText);
        const appsBtn = document.createElement('button');
        appsBtn.type = 'button';
        appsBtn.className = 'duo-apps-btn';
        appsBtn.textContent = t('duo.apps');
        appsBtn.setAttribute('aria-label', t('duo.appsTitle'));
        appsBtn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (this._sheet && this._sheet.open) this._sheet.close();
            if (this._apps) this._apps.toggle();
        });
        const gear = document.createElement('button');
        gear.type = 'button';
        gear.className = 'duo-mode-gear';
        gear.textContent = '⚙';
        gear.setAttribute('aria-label', t('duo.gear'));
        gear.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (this._apps && this._apps.open) this._apps.close();
            if (this._sheet) this._sheet.toggle();
        });
        const slot = document.createElement('div');
        slot.className = 'duo-stream-ctrls';
        bar.append(tabs, chip, appsBtn, slot, gear);
        this.controlSlot = slot;
        const body = document.createElement('div');
        body.className = 'duo-body';
        const controller = document.createElement('button');
        controller.type = 'button';
        controller.className = 'duo-controller';
        controller.textContent = t('duo.controller');
        controller.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.setMode('pad');
        });
        el.append(controller, body, bar);
        this._el = el;
        this._body = body;
        this._parent.appendChild(el);
        this._sheet = new DuoSheet(el, {
            storage: this._storage,
            onTrack: (next) => {
                this._gain = next.gain;
                this._accel = next.accel;
            },
            onQuality: (patch) => {
                if (this._sink.onQuality) this._sink.onQuality(patch);
            },
            onCustomize: () => this._customizePad(),
            onShow: (open) => this._quiet(open),
            onTyping: (next) => {
                if (this._keyboard) this._keyboard.applyTyping(next);
            },
            hitDebug: !!this._sink.hitDebug,
            onHitDebug: (on) => {
                if (this._sink.onHitDebug) this._sink.onHitDebug(on);
            },
        });
        this._sheet.mount();
        this._apps = new DuoAppsSheet(this._parent, {
            list: () => (this._sink.apps ? this._sink.apps() : null),
            onSwitch: (id) => {
                if (this._sink.onSwitchApp) this._sink.onSwitchApp(id);
            },
            onQuit: () => {
                if (this._sink.onQuitApp) this._sink.onQuitApp();
            },
            onShow: (open) => this._quiet(open),
        });
        this._apps.mount();
        this._show(this._mode);
    }

    destroy() {
        if (this._sheet) this._sheet.destroy();
        this._sheet = null;
        if (this._apps) this._apps.destroy();
        this._apps = null;
        this._clearBody();
        this._unbindPicture();
        this._clearStreamHold();
        clearTimeout(this._hintFlash);
        if (this._hint) this._hint.remove();
        this._hint = null;
        if (this._parent && this._parent.classList)
            this._parent.classList.remove('is-stream-touch');
        if (this._el) this._el.remove();
        this._el = null;
        if (this._padState) this._sink.onPad(null);
        this._padState = null;
    }

    setMode(mode) {
        if (!DUO_MODES.includes(mode) || mode === this._mode) {
            this._mark();
            return;
        }
        this._clearBody();
        this._mode = mode;
        this._show(mode);
        this._sink.onMode(mode);
    }

    _customizePad() {
        const open = () => {
            if (!this._padView) return;
            this._padView.relayout();
            this._padView.startEdit();
        };
        if (this._mode !== 'pad') {
            this.setMode('pad');
            requestAnimationFrame(open);
            return;
        }
        open();
    }

    /** The pad's stage changed size. */
    relayout() {
        if (this._padView) this._padView.relayout();
    }

    /** @param {HTMLElement|null} picture the video area. It is a touchscreen in every mode. */
    bindPicture(picture) {
        this._picture = picture;
        this._mountHint();
        this._syncPicture();
        this._flashHint();
    }

    _show(mode) {
        this._mark();
        if (mode === 'pad') this._showPad();
        else if (mode === 'keys') this._showKeys();
        this._syncPicture();
        this._flashHint();
    }

    _mark() {
        if (!this._el) return;
        for (const btn of this._el.querySelectorAll('.duo-mode')) {
            const on = btn.dataset.mode === this._mode;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        }
        this._el.dataset.mode = this._mode;
        this._el.classList.toggle('is-pad', this._mode === 'pad');
        this._el.classList.toggle('is-touch', this._mode === 'touch');
        if (this._parent && this._parent.classList) {
            this._parent.classList.toggle('is-stream-touch', this._mode === 'touch');
        }
    }

    _showKeys() {
        this._keyboard = new DuoKeyboard(this._body, (msg) => this._sink.sendKey(msg), null, {
            storage: this._storage,
        });
        this._keyboard.mount();
    }

    _clickRow() {
        const row = document.createElement('div');
        row.className = 'duo-clicks';
        for (const [button, key] of [
            [1, 'duo.mouseLeft'],
            [2, 'duo.mouseMiddle'],
            [3, 'duo.mouseRight'],
        ]) {
            const el = document.createElement('button');
            el.type = 'button';
            el.className = 'duo-click';
            el.dataset.mouse = String(button);
            el.textContent = t(key);
            this._bindClick(el, button);
            row.appendChild(el);
        }
        return row;
    }

    /** Left holds the button and drags. Middle and Right are clicks. */
    _bindClick(el, button) {
        let down = false;
        let last = null;
        const end = () => {
            if (!down) return;
            down = false;
            last = null;
            this._sink.button(button, false);
        };
        el.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            try {
                el.setPointerCapture(e.pointerId);
            } catch (err) {
                /* the button still receives the up */
            }
            down = true;
            last = { x: e.clientX, y: e.clientY, t: performance.now() };
            this._sink.button(button, true);
        });
        el.addEventListener('pointermove', (e) => {
            if (!down || button !== 1 || !last) return;
            const now = performance.now();
            this._apply(
                [
                    {
                        type: 'move',
                        dx: e.clientX - last.x,
                        dy: e.clientY - last.y,
                        dt: now - last.t,
                    },
                ],
                e,
            );
            last = { x: e.clientX, y: e.clientY, t: now };
        });
        el.addEventListener('pointerup', end);
        el.addEventListener('pointercancel', end);
    }

    _showPad() {
        const host = document.createElement('div');
        host.className = 'duo-pad-host';
        this._body.appendChild(host);
        this._padState = new TouchPadState({
            onLateChange: () => this._sink.onPad(this._padState),
        });
        this._padView = new DuoPadView(host, this._padState, {
            onChanged: () => this._sink.onPad(this._padState),
            onTrack: (actions) => this._apply(actions, null),
            storage: this._storage,
        });
        this._padView.mount();
        this._sink.onPad(this._padState);
        requestAnimationFrame(() => {
            if (this._padView) this._padView.relayout();
        });
    }

    _clearBody() {
        if (this._keyboard) this._keyboard.destroy();
        this._keyboard = null;
        if (this._padView) this._padView.destroy();
        this._padView = null;
        if (this._padState) {
            this._padState.releaseAll();
            this._sink.onPad(null);
            this._padState = null;
        }
        if (this._body) this._body.replaceChildren();
    }

    /** Sheet is up. The pad and the keyboard send nothing while it is. */
    _quiet(open) {
        if (this._padView) this._padView.setSuspended(open);
        if (this._keyboard) this._keyboard.setQuiet(open);
    }

    cancelPicture() {
        if (this._abs) this._apply(this._abs.cancel(), null);
    }

    _syncPicture() {
        if (!this._picture) return;
        this._picture.classList.add('duo-touch-target');
        if (!this._pictureBound) {
            this._abs = createStreamTouch();
            this._picture.addEventListener('pointerdown', this._onPicture);
            this._picture.addEventListener('pointermove', this._onPicture);
            this._picture.addEventListener('pointerup', this._onPicture);
            this._picture.addEventListener('pointercancel', this._onPicture);
            this._pictureBound = true;
        }
    }

    _unbindPicture() {
        if (this._picture && this._pictureBound) {
            this._picture.removeEventListener('pointerdown', this._onPicture);
            this._picture.removeEventListener('pointermove', this._onPicture);
            this._picture.removeEventListener('pointerup', this._onPicture);
            this._picture.removeEventListener('pointercancel', this._onPicture);
            this._picture.classList.remove('duo-touch-target');
        }
        this._pictureBound = false;
        this._clearStreamHold();
        if (this._abs) this._apply(this._abs.cancel(), null);
        this._abs = null;
    }

    _pictureEvent(e) {
        if (!this._abs) return;
        const target = e.target;
        const blocked =
            target &&
            target.closest &&
            target.closest('.duo-panel, .stream-header, .duo-combo-hud, .duo-kb-settings, button');
        if (blocked) return;
        e.stopPropagation();
        let actions = [];
        if (e.type === 'pointerdown') {
            if (e.cancelable) e.preventDefault();
            try {
                this._picture.setPointerCapture(e.pointerId);
            } catch (err) {
                /* the picture still receives the gesture while the finger stays */
            }
            actions = this._abs.down(e.pointerId, e.clientX, e.clientY);
            this._armStreamHold();
        } else if (e.type === 'pointermove') {
            actions = this._abs.move(e.pointerId, e.clientX, e.clientY);
        } else {
            this._clearStreamHold();
            actions = e.type === 'pointercancel' ? this._abs.cancel() : this._abs.up(e.pointerId);
        }
        this._apply(actions, e);
    }

    _armStreamHold() {
        this._clearStreamHold();
        this._holdTimer = setTimeout(() => {
            this._holdTimer = 0;
            if (this._abs) this._apply(this._abs.hold(), null);
        }, 500);
    }

    _clearStreamHold() {
        if (this._holdTimer) clearTimeout(this._holdTimer);
        this._holdTimer = 0;
    }

    _mountHint() {
        if (this._hint || !this._picture || !this._picture.parentElement) return;
        const hint = document.createElement('div');
        hint.className = 'duo-touch-hint';
        const title = document.createElement('strong');
        title.textContent = t('duo.touchEnabled');
        const sub = document.createElement('span');
        sub.textContent = t('duo.touchEnabledHint');
        hint.append(title, sub);
        this._picture.parentElement.appendChild(hint);
        this._hint = hint;
    }

    _flashHint() {
        const hint = this._hint;
        if (!hint) return;
        hint.classList.remove('is-out');
        hint.classList.add('is-on');
        clearTimeout(this._hintFlash);
        this._hintFlash = setTimeout(() => hint.classList.add('is-out'), 3200);
    }

    _apply(actions, e) {
        for (const a of actions) {
            if (a.type === 'move') {
                const s = scalePointerDelta(a.dx, a.dy, this._gain, this._accel, a.dt);
                const whole = takeWholeCounts(this._moveCarry, s.dx, s.dy);
                if (whole.dx || whole.dy) this._sink.move(whole.dx, whole.dy);
            } else if (a.type === 'button') this._sink.button(a.button, a.down);
            else if (a.type === 'abs') this._sink.abs(a.x, a.y);
            else if (a.type === 'scroll') {
                const s = scalePointerDelta(a.dx, a.dy, this._gain, this._accel);
                this._scroll(s.dx, s.dy);
            }
        }
        void e;
    }

    _scroll(dx, dy) {
        this._wheelX += dx;
        this._wheelY += dy;
        const ix = Math.trunc(this._wheelX);
        const iy = Math.trunc(this._wheelY);
        this._wheelX -= ix;
        this._wheelY -= iy;
        if (ix || iy) this._sink.wheel(ix, iy);
    }
}

function stop(e) {
    e.stopPropagation();
}
