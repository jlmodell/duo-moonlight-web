/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): watches the viewport, splits the stream overlay, and
 * remembers the bottom panel. Folded and landscape leave the overlay alone.
 */

import { t } from '../../i18n/i18n.js';
import {
    cycleDuoForce,
    duoSplitActive,
    measureDuoPane,
    readDuoForce,
    readDuoMode,
    writeDuoForce,
    writeDuoMode,
} from './duoLayout.js';
import { DuoPanel } from './DuoPanel.js';
import { createPictureZoom, panToFollow } from './duoZoom.js';
import { dockStreamControls, undockStreamControls } from './duoHeaderDock.js';
import { createHitDebug } from './duoHitDebug.js';
import { readHitDebug, writeHitDebug } from './duoSettings.js';
import { armLaunchMode, peekLaunchMode } from './singleApp.js';

/**
 * @param {import('../StreamView.js').StreamView} view
 */
export class DuoController {
    constructor(view) {
        this.view = view;
        this._active = false;
        this._attached = false;
        this._paneKey = '';
        this._panel = null;
        this._btn = null;
        this._timer = null;
        this._ready = false;
        this._onResize = () => this._schedule();
        this._zoom = null;
        this._zoomReset = null;
        this._cursor = null;
        this._onZoomPointer = (e) => this._zoomPointer(e);
    }

    mount() {
        const root = this.view._rootEl;
        if (!root || this._btn) return;
        this._btn = document.createElement('button');
        this._btn.type = 'button';
        this._btn.className = 'btn btn-secondary stream-duo-btn';
        this._btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._cycle();
        });
        const quit = root.querySelector('#btn-stream-quit');
        if (quit && quit.parentElement) quit.parentElement.insertBefore(this._btn, quit);
        else root.appendChild(this._btn);
        window.addEventListener('resize', this._onResize);
        window.addEventListener('orientationchange', this._onResize);
        if (window.visualViewport) window.visualViewport.addEventListener('resize', this._onResize);
        this.sync();
        this._ready = true;
        const header = root.querySelector('.stream-header');
        if (header && typeof MutationObserver !== 'undefined') {
            // Share and the keyboard button are created after the panel.
            this._headerWatch = new MutationObserver(() => {
                if (this._active) this.dockControls();
            });
            this._headerWatch.observe(header, { childList: true });
        }
        this._hit = createHitDebug(document, root);
        this._hit.setEnabled(readHitDebug(storage()));
    }

    destroy() {
        if (this._timer) clearTimeout(this._timer);
        window.removeEventListener('resize', this._onResize);
        window.removeEventListener('orientationchange', this._onResize);
        if (window.visualViewport)
            window.visualViewport.removeEventListener('resize', this._onResize);
        if (this._headerWatch) this._headerWatch.disconnect();
        this._headerWatch = null;
        this.undockControls();
        this._unbindZoom();
        this._detachPad();
        if (this._panel) this._panel.destroy();
        this._panel = null;
        if (this._hit) this._hit.destroy();
        this._hit = null;
        if (this._btn) this._btn.remove();
        this._btn = null;
        const root = this.view._rootEl;
        if (root) root.classList.remove('is-duo');
    }

    active() {
        return this._active;
    }

    mode() {
        return this._panel ? this._panel.mode : readDuoMode(storage());
    }

    /** The input channel and the gamepad manager now exist. */
    onInputReady() {
        if (this._panel && this._panel.mode === 'pad') this._panel.relayout();
        this._flushPad();
    }

    sync() {
        const root = this.view._rootEl;
        if (!root) return;
        const force = readDuoForce(storage());
        const was = this._active;
        this._active = duoSplitActive({
            width: window.innerWidth,
            height: window.innerHeight,
            force,
        });
        root.classList.toggle('is-duo', this._active);
        // Fit immediately. A viewport event also runs this, but turning the
        // split on does not fire one, and the keyboard path owns the box
        // while a field is focused.
        if (typeof this.view._handleViewportResize === 'function')
            this.view._handleViewportResize();
        this._paintButton(force);
        if (this._active) this._ensurePanel();
        else this._removePanel();
        const pane = measureDuoPane(window, storage());
        const key = pane ? pane.width + 'x' + pane.height : '';
        const changed = this._ready && (was !== this._active || (key && key !== this._paneKey));
        this._paneKey = key;
        if (changed && typeof this.view.onDuoLayoutChanged === 'function') {
            this.view.onDuoLayoutChanged();
        }
    }

    _schedule() {
        if (this._timer) clearTimeout(this._timer);
        this._timer = setTimeout(() => {
            this._timer = null;
            this.sync();
            if (this._panel) this._panel.relayout();
        }, 350);
    }

    _cycle() {
        const store = storage();
        const next = cycleDuoForce(readDuoForce(store));
        writeDuoForce(store, next);
        this.sync();
    }

    _paintButton(force) {
        const btn = this._btn;
        if (!btn) return;
        const portrait = window.innerHeight > window.innerWidth;
        btn.hidden = !portrait && force === 'auto' && !this._active;
        const label =
            force === 'on'
                ? t('duo.toggleOn')
                : force === 'off'
                  ? t('duo.toggleOff')
                  : t('duo.toggleAuto');
        btn.textContent = t('duo.toggle');
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.setAttribute('aria-pressed', this._active ? 'true' : 'false');
        btn.classList.toggle('is-on', this._active);
    }

    _ensurePanel() {
        if (this._panel) return;
        const root = this.view._rootEl;
        this._panel = new DuoPanel(root, {
            mode: peekLaunchMode() || readDuoMode(storage()),
            sendKey: (msg) => {
                if (typeof this.view._sendKeyEvent === 'function') this.view._sendKeyEvent(msg);
            },
            move: (dx, dy) => {
                if (typeof this.view._sendRelativeMouse === 'function')
                    this.view._sendRelativeMouse(dx, dy);
                this._follow(dx, dy);
            },
            button: (button, down) => {
                if (typeof this.view._sendMouseButton === 'function')
                    this.view._sendMouseButton(button, down);
            },
            wheel: (dx, dy) => {
                const send = this.view.webrtc && this.view.webrtc.send;
                if (!send) return;
                if (dy) send.call(this.view.webrtc, { type: 'mousewheel', delta: dy });
                if (dx) send.call(this.view.webrtc, { type: 'mousehwheel', delta: -dx });
            },
            abs: (x, y) => {
                // _sendAbsTouch reads _mediaRect(), and that rect is the
                // transformed picture, so a tap while zoomed hits the host
                // pixel under the finger.
                if (typeof this.view._sendAbsTouch === 'function') this.view._sendAbsTouch(x, y);
            },
            onMode: (mode) => {
                writeDuoMode(storage(), mode);
                // A single-app launch opened in its own mode. If the user
                // switches panels, a codec relaunch of this stream keeps that.
                if (peekLaunchMode()) armLaunchMode(mode);
                if (mode !== 'pad') this._detachPad();
                // The picture box changes with the mode. Drop the cached rect
                // so the next tap maps into the pane that is on screen.
                if (typeof this.view._invalidateMediaRect === 'function')
                    this.view._invalidateMediaRect();
            },
            onPad: (state) => this._onPad(state),
            onQuality: (patch) => {
                if (typeof this.view.onDuoQualityChange === 'function')
                    this.view.onDuoQualityChange(patch);
            },
            storage: storage(),
            hitDebug: readHitDebug(storage()),
            onHitDebug: (on) => {
                writeHitDebug(storage(), on);
                if (this._hit) this._hit.setEnabled(on);
            },
            apps: () =>
                this.view && typeof this.view.duoAppsList === 'function'
                    ? this.view.duoAppsList()
                    : null,
            onSwitchApp: (id) => {
                if (this.view && typeof this.view.onDuoSwitchApp === 'function')
                    this.view.onDuoSwitchApp(id);
            },
            onQuitApp: () => {
                if (this.view && typeof this.view.onDuoQuitApp === 'function')
                    this.view.onDuoQuitApp();
            },
        });
        this._panel.mount();
        this.dockControls();
        this._panel.bindPicture(this.view.inputEl || this.view.canvasArea);
        this._bindZoom();
        if (typeof this.view._syncTouchPad === 'function') this.view._syncTouchPad();
    }

    _removePanel() {
        this._unbindZoom();
        this._detachPad();
        // The buttons live in the panel. Put them back before it is removed.
        this.undockControls();
        if (this._panel) this._panel.destroy();
        this._panel = null;
        if (typeof this.view._syncTouchPad === 'function') this.view._syncTouchPad();
    }

    _onPad(state) {
        this._padState = state;
        if (!state) {
            this._detachPad();
            return;
        }
        const gm = this.view._gamepadManager;
        if (!gm) return;
        if (!this._attached) {
            gm.attachVirtual(state);
            this._attached = true;
        }
        if (typeof gm.pokeVirtual === 'function') gm.pokeVirtual();
    }

    /** Move keyboard, Duo, Share and Stop into the mode row. */
    dockControls() {
        const root = this.view._rootEl;
        const header = root && root.querySelector('.stream-header');
        const slot = this._panel && this._panel.controlSlot;
        dockStreamControls(header, slot);
    }

    /** Put those buttons back in the header, before the panel goes away. */
    undockControls() {
        const root = this.view._rootEl;
        const header = root && root.querySelector('.stream-header');
        const slot = this._panel && this._panel.controlSlot;
        undockStreamControls(header, slot);
    }

    _flushPad() {
        if (this._padState) this._onPad(this._padState);
    }

    _detachPad() {
        if (!this._attached) return;
        const gm = this.view._gamepadManager;
        if (gm) gm.detachVirtual();
        this._attached = false;
    }

    _bindZoom() {
        const area = this.view.canvasArea;
        if (!area || this._zoom) return;
        this._zoom = createPictureZoom({ max: 4 });
        this._cursor = null;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'duo-zoom-reset';
        btn.hidden = true;
        btn.setAttribute('aria-label', t('duo.zoomReset'));
        btn.textContent = t('duo.zoomReset');
        btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._zoom.reset();
            this._applyZoomState();
        });
        area.appendChild(btn);
        this._zoomReset = btn;
        for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
            area.addEventListener(type, this._onZoomPointer, true);
        }
    }

    _unbindZoom() {
        const area = this.view && this.view.canvasArea;
        if (area) {
            for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
                area.removeEventListener(type, this._onZoomPointer, true);
            }
        }
        if (this._zoomReset) this._zoomReset.remove();
        this._zoomReset = null;
        this._zoom = null;
        this._cursor = null;
        const view = this.view;
        if (view && view._zoom && view._zoom !== 1) {
            view._zoom = 1;
            view._panX = 0;
            view._panY = 0;
            if (typeof view._applyZoomTransform === 'function') view._applyZoomTransform();
        }
    }

    _zoomPointer(e) {
        if (!this._zoom) return;
        const target = e.target;
        if (target && target.closest && target.closest('button, .duo-panel, .stream-header'))
            return;
        if (e.type === 'pointerdown') {
            // A second finger is a scroll until the distance actually changes.
            // Stopping it here used to cancel the picture before a two-finger
            // drag could scroll.
            this._zoom.down(e.pointerId, e.clientX, e.clientY);
            return;
        }
        if (e.type === 'pointermove') {
            if (
                this._zoom.fingerCount() >= 2 &&
                this._zoom.move(e.pointerId, e.clientX, e.clientY) &&
                (this._zoom.pinched() || this._zoom.state.zoom > 1.02)
            ) {
                e.preventDefault();
                e.stopPropagation();
                if (
                    this._zoom.pinched() &&
                    this._panel &&
                    typeof this._panel.cancelPicture === 'function'
                )
                    this._panel.cancelPicture();
                this._applyZoomState();
            }
            return;
        }
        const reset = e.type === 'pointerup' && this._zoom.up(e.pointerId);
        if (reset) this._applyZoomState();
    }

    _applyZoomState() {
        const view = this.view;
        if (!view || !this._zoom) return;
        const s = this._zoom.state;
        view._zoom = s.zoom;
        view._panX = s.panX;
        view._panY = s.panY;
        if (typeof view._applyZoomTransform === 'function') view._applyZoomTransform();
        if (this._zoomReset) this._zoomReset.hidden = !(s.zoom > 1.01);
    }

    _follow(dx, dy) {
        const view = this.view;
        if (!view || !(view._zoom > 1) || typeof view._applyZoomTransform !== 'function') return;
        const parsed = /^(\d+)[×x](\d+)/.exec(String(view._resolution || ''));
        const frameW =
            (typeof view._pictureWidth === 'function' && view._pictureWidth()) ||
            (parsed ? parseInt(parsed[1], 10) : 1920);
        const frameH = parsed ? parseInt(parsed[2], 10) : 1080;
        if (!(frameW > 0) || !(frameH > 0)) return;
        if (!this._cursor) this._cursor = { x: frameW / 2, y: frameH / 2 };
        this._cursor.x = Math.min(frameW, Math.max(0, this._cursor.x + dx));
        this._cursor.y = Math.min(frameH, Math.max(0, this._cursor.y + dy));
        const box = view.canvasArea && view.canvasArea.getBoundingClientRect();
        if (!box) return;
        const pan = panToFollow(
            this._cursor,
            frameW,
            frameH,
            box.width,
            box.height,
            view._zoom,
            view._panX || 0,
            view._panY || 0,
        );
        view._panX = pan.panX;
        view._panY = pan.panY;
        view._applyZoomTransform();
    }
}

function storage() {
    try {
        return localStorage;
    } catch (e) {
        return null;
    }
}
