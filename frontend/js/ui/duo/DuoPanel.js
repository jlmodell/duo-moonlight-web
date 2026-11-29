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
import { DUO_MODES } from './duoLayout.js';
import { DuoKeyboard } from './DuoKeyboard.js';
import { DuoPadView } from './DuoPad.js';
import { readTrackSettings } from './duoSettings.js';
import { createAbsoluteSession, createTrackpadSession, scalePointerDelta } from './duoTrackpad.js';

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
        this._mode = DUO_MODES.includes(sink.mode) ? sink.mode : 'keys';
        this._el = null;
        this._body = null;
        this._keyboard = null;
        this._padView = null;
        this._padState = null;
        this._trackpad = null;
        this._session = null;
        this._wheelX = 0;
        this._wheelY = 0;
        this._onTrack = (e) => this._track(e);
        this._picture = null;
        this._onPicture = (e) => this._pictureEvent(e);
        this._storage = sink.storage || null;
        const track = readTrackSettings(this._storage);
        this._gain = track.gain;
        this._accel = track.accel;
        this._sheet = null;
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
        bar.setAttribute('role', 'tablist');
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
            bar.appendChild(btn);
        }
        const gear = document.createElement('button');
        gear.type = 'button';
        gear.className = 'duo-mode-gear';
        gear.textContent = '⚙';
        gear.setAttribute('aria-label', t('duo.gear'));
        gear.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (this._sheet) this._sheet.toggle();
        });
        bar.appendChild(gear);
        const body = document.createElement('div');
        body.className = 'duo-body';
        el.append(bar, body);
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
        });
        this._sheet.mount();
        this._show(this._mode);
    }

    destroy() {
        if (this._sheet) this._sheet.destroy();
        this._sheet = null;
        this._clearBody();
        this._unbindPicture();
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

    /** The pad's stage changed size. */
    relayout() {
        if (this._padView) this._padView.relayout();
    }

    /** @param {HTMLElement|null} picture the video area, for touch mode */
    bindPicture(picture) {
        this._picture = picture;
        this._syncPicture();
    }

    _show(mode) {
        this._mark();
        if (mode === 'pad') this._showPad();
        else this._showKeys(mode === 'keys');
        this._syncPicture();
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
    }

    _showKeys(withTrackpad) {
        const track = withTrackpad ? DuoKeyboard.trackpadElement() : null;
        this._keyboard = new DuoKeyboard(this._body, (msg) => this._sink.sendKey(msg));
        this._keyboard.mount(track);
        if (!track) return;
        this._trackpad = track;
        this._session = createTrackpadSession();
        track.addEventListener('pointerdown', this._onTrack);
        track.addEventListener('pointermove', this._onTrack);
        track.addEventListener('pointerup', this._onTrack);
        track.addEventListener('pointercancel', this._onTrack);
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
        this._session = null;
        this._trackpad = null;
        if (this._body) this._body.replaceChildren();
    }

    _track(e) {
        if (!this._session) return;
        e.preventDefault();
        e.stopPropagation();
        const x = e.clientX;
        const y = e.clientY;
        let actions = [];
        if (e.type === 'pointerdown') {
            try {
                this._trackpad.setPointerCapture(e.pointerId);
            } catch (err) {
                /* still get the moves while the pointer stays inside */
            }
            actions = this._session.down(e.pointerId, x, y);
        } else if (e.type === 'pointermove') {
            if (e.pointerType === 'mouse' && !e.buttons) return;
            actions = this._session.move(e.pointerId, x, y);
        } else {
            actions =
                e.type === 'pointercancel' ? this._session.cancel() : this._session.up(e.pointerId);
        }
        this._apply(actions, null);
    }

    _syncPicture() {
        if (!this._picture) return;
        const on = this._mode === 'touch';
        this._picture.classList.toggle('duo-touch-target', on);
        if (on && !this._pictureBound) {
            this._abs = createAbsoluteSession();
            this._picture.addEventListener('pointerdown', this._onPicture);
            this._picture.addEventListener('pointermove', this._onPicture);
            this._picture.addEventListener('pointerup', this._onPicture);
            this._picture.addEventListener('pointercancel', this._onPicture);
            this._pictureBound = true;
        } else if (!on && this._pictureBound) {
            this._unbindPicture();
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
        if (this._abs) this._apply(this._abs.cancel(), null);
        this._abs = null;
    }

    _pictureEvent(e) {
        if (!this._abs || this._mode !== 'touch') return;
        const panel = e.target.closest && e.target.closest('.duo-panel, .stream-header, button');
        if (panel) return;
        e.preventDefault();
        e.stopPropagation();
        let actions = [];
        if (e.type === 'pointerdown') {
            try {
                this._picture.setPointerCapture(e.pointerId);
            } catch (err) {
                /* the picture still receives the gesture while the finger stays */
            }
            actions = this._abs.down(e.pointerId, e.clientX, e.clientY);
        } else if (e.type === 'pointermove') {
            actions = this._abs.move(e.pointerId, e.clientX, e.clientY);
        } else {
            actions = e.type === 'pointercancel' ? this._abs.cancel() : this._abs.up(e.pointerId);
        }
        this._apply(actions, e);
    }

    _apply(actions, e) {
        for (const a of actions) {
            if (a.type === 'move') {
                const s = scalePointerDelta(a.dx, a.dy, this._gain, this._accel);
                this._sink.move(s.dx, s.dy);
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
