/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
 * FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along with
 * this program. If not, see <https://www.gnu.org/licenses/>.
 *
 * Duo layout (fork): a portrait split for the iPhone Duo. The picture stays in
 * the top half; the bottom half is a keyboard, a trackpad or an Xbox pad.
 */

import { PAD } from '../../stream/TouchPadState.js';

/** Bottom-panel modes. `keys` is the keyboard and trackpad. */
export const DUO_MODES = ['keys', 'pad', 'touch'];

/** localStorage: which bottom panel was used last. */
export const DUO_MODE_KEY = 'mw_duo_panel';

/**
 * localStorage: `auto` follows the unfolded aspect, `on` forces the split in
 * any portrait, `off` keeps the ordinary full-screen overlay.
 */
export const DUO_FORCE_KEY = 'mw_duo_force';

/**
 * Unfolded Duo, held portrait with the fold horizontal, is about 1.4:1
 * (164.6 mm tall, 117.8 mm wide). A folded phone is about 2.1:1. Landscape
 * is below 1 and never splits.
 */
export const DUO_ASPECT_MIN = 1.22;
export const DUO_ASPECT_MAX = 1.6;

/** Fallback height of the stream header when it is not on screen yet, CSS px. */
export const DUO_HEADER_CONTENT_PX = 36;

const FORCES = ['auto', 'on', 'off'];

/**
 * Portrait aspect that matches an unfolded Duo, not a normal phone and not
 * landscape.
 * @param {number} width CSS px
 * @param {number} height CSS px
 */
export function isUnfoldedDuo(width, height) {
    if (!(width > 0) || !(height > width)) return false;
    const ratio = height / width;
    return ratio >= DUO_ASPECT_MIN && ratio <= DUO_ASPECT_MAX;
}

/**
 * Whether the stream should split. Landscape always uses the existing
 * full-screen overlay, including when the split was forced on.
 * @param {{width: number, height: number, force?: string}} box
 */
export function duoSplitActive({ width, height, force = 'auto' }) {
    if (!(width > 0) || !(height > 0) || height <= width) return false;
    if (force === 'off') return false;
    if (force === 'on') return true;
    return isUnfoldedDuo(width, height);
}

/** @param {Storage|null} [storage] */
export function readDuoForce(storage) {
    try {
        const v = storage ? storage.getItem(DUO_FORCE_KEY) : null;
        return FORCES.includes(v) ? v : 'auto';
    } catch (e) {
        return 'auto';
    }
}

/** @param {Storage|null} [storage] @param {string} force */
export function writeDuoForce(storage, force) {
    if (!storage || !FORCES.includes(force)) return;
    try {
        storage.setItem(DUO_FORCE_KEY, force);
    } catch (e) {
        /* private mode */
    }
}

/** auto → on → off → auto. */
export function cycleDuoForce(force) {
    if (force === 'on') return 'off';
    if (force === 'off') return 'auto';
    return 'on';
}

/** @param {Storage|null} [storage] */
export function readDuoMode(storage) {
    try {
        const v = storage ? storage.getItem(DUO_MODE_KEY) : null;
        return DUO_MODES.includes(v) ? v : 'keys';
    } catch (e) {
        return 'keys';
    }
}

/** @param {Storage|null} [storage] @param {string} mode */
export function writeDuoMode(storage, mode) {
    if (!storage || !DUO_MODES.includes(mode)) return;
    try {
        storage.setItem(DUO_MODE_KEY, mode);
    } catch (e) {
        /* private mode */
    }
}

/**
 * CSS pixels × devicePixelRatio, rounded to the nearest even integer.
 * Encoders want even dimensions; nearest-even keeps the virtual display
 * within a pixel of the pane instead of always rounding down.
 * @param {number} cssPx
 * @param {number} dpr
 */
export function evenDevicePx(cssPx, dpr) {
    if (!(cssPx > 0)) return 0;
    const scale = dpr > 0 ? dpr : 1;
    const n = Math.round((cssPx * scale) / 2) * 2;
    return n >= 2 ? n : 2;
}

/**
 * The header's CSS height. Its own padding already contains the top safe
 * area, so the video box subtracts this and not the inset a second time.
 * @param {number} [safeTop]
 */
export function estimateHeaderCss(safeTop) {
    return Math.max(48, Math.round(DUO_HEADER_CONTENT_PX + (safeTop || 0)));
}

/**
 * Top video pane and bottom panel, in CSS pixels. The video is the top half
 * under the header (letterboxed by the canvas). The panel is the bottom half
 * and never covers the video.
 * @param {{width: number, height: number,
 *   safe?: {top?: number, right?: number, bottom?: number, left?: number},
 *   header?: number}} box
 */
export function duoPanes({ width, height, safe = {}, header = 0 }) {
    const left = Math.max(0, safe.left || 0);
    const right = Math.max(0, safe.right || 0);
    const bottom = Math.max(0, safe.bottom || 0);
    const innerW = Math.max(0, width - left - right);
    const half = height / 2;
    const videoH = Math.max(0, half - Math.max(0, header || 0));
    const panelH = Math.max(0, half - bottom);
    return {
        video: { width: innerW, height: videoH },
        panel: { width: innerW, height: panelH },
    };
}

/** @param {number} cssW @param {number} cssH @param {number} dpr */
export function duoPaneDeviceSize(cssW, cssH, dpr) {
    return { width: evenDevicePx(cssW, dpr), height: evenDevicePx(cssH, dpr) };
}

/**
 * Safe-area insets, in CSS pixels. `env()` is 0 where the device has none.
 * @param {Window} [win]
 */
export function readSafeInsets(win) {
    const empty = { top: 0, right: 0, bottom: 0, left: 0 };
    const doc = win && win.document;
    if (!doc || !doc.documentElement) return empty;
    let probe = doc.getElementById('duo-safe-probe');
    if (!probe) {
        probe = doc.createElement('div');
        probe.id = 'duo-safe-probe';
        probe.setAttribute('aria-hidden', 'true');
        probe.style.cssText = [
            'position:fixed',
            'visibility:hidden',
            'pointer-events:none',
            'padding-top:env(safe-area-inset-top)',
            'padding-right:env(safe-area-inset-right)',
            'padding-bottom:env(safe-area-inset-bottom)',
            'padding-left:env(safe-area-inset-left)',
        ].join(';');
        doc.documentElement.appendChild(probe);
    }
    const style = win.getComputedStyle(probe);
    const px = (v) => {
        const n = parseFloat(v);
        return n > 0 ? n : 0;
    };
    return {
        top: px(style.paddingTop),
        right: px(style.paddingRight),
        bottom: px(style.paddingBottom),
        left: px(style.paddingLeft),
    };
}

/**
 * The top pane in device pixels when the split is on, otherwise null.
 * Reads the live header once the stream overlay exists, so a notch that
 * grew the bar is part of the request.
 * @param {Window} [win]
 * @param {Storage|null} [storage]
 * @returns {{width: number, height: number}|null}
 */
export function measureDuoPane(win, storage) {
    const w = win || (typeof window !== 'undefined' ? window : null);
    if (!w || !(w.innerWidth > 0) || !(w.innerHeight > 0)) return null;
    const store = storage === undefined ? safeStorage(w) : storage;
    if (!duoSplitActive({ width: w.innerWidth, height: w.innerHeight, force: readDuoForce(store) }))
        return null;
    const safe = readSafeInsets(w);
    const live = w.document && w.document.querySelector('.stream-overlay.is-duo .stream-header');
    const header = live && live.offsetHeight > 0 ? live.offsetHeight : estimateHeaderCss(safe.top);
    const panes = duoPanes({
        width: w.innerWidth,
        height: w.innerHeight,
        safe: { left: safe.left, right: safe.right, bottom: safe.bottom, top: 0 },
        header,
    });
    const dpr = w.devicePixelRatio > 0 ? w.devicePixelRatio : 1;
    const px = duoPaneDeviceSize(panes.video.width, panes.video.height, dpr);
    if (!(px.width >= 2) || !(px.height >= 2)) return null;
    return px;
}

function safeStorage(win) {
    try {
        return win.localStorage || null;
    } catch (e) {
        return null;
    }
}

/**
 * What Auto asks the host for while the split is up: the top pane, pixel for
 * pixel, so a virtual display (Vibepollo / Apollo) is that size. Any other
 * resolution choice, and Auto with the split off, returns null and the
 * ordinary request stands.
 * @param {string} mode `stream_resolution`
 * @param {{width: number, height: number}|null} pane device pixels
 */
export function duoAutoSize(mode, pane) {
    if (mode !== 'auto' || !pane) return null;
    const width = pane.width & ~1;
    const height = pane.height & ~1;
    if (width < 2 || height < 2) return null;
    return {
        height,
        aspect: width + ':' + height,
        fitBox: true,
        allowUpscale: true,
        matchDisplay: true,
        followsScreen: true,
        fallback: null,
    };
}

/**
 * Analog trigger level from where the finger sits in the trigger's box.
 * The bottom quarter is a full pull, so a tap at the end of the trigger
 * still registers; the rest of the travel feathers.
 * @param {number} y
 * @param {{y: number, h: number}} box
 */
export function triggerLevel(y, box) {
    if (!box || !(box.h > 0)) return 1;
    const t = (y - box.y) / box.h;
    const v = Math.max(0, Math.min(1, t));
    return v >= 0.75 ? 1 : v;
}

const REQUIRED = [
    'lt',
    'rt',
    'lb',
    'rb',
    'view',
    'menu',
    'guide',
    'dpad',
    'a',
    'b',
    'x',
    'y',
    'stick-left',
    'stick-right',
];

/** Ids the bottom-half pad always has. */
export function duoPadIds() {
    return REQUIRED.slice();
}

function clampControl(c, w, h) {
    c.w = Math.max(8, Math.min(c.w, w));
    c.h = Math.max(8, Math.min(c.h, h));
    c.x = Math.max(0, Math.min(c.x, w - c.w));
    c.y = Math.max(0, Math.min(c.y, h - c.h));
    if (c.cx !== undefined) c.cx = c.x + c.w / 2;
    if (c.cy !== undefined) c.cy = c.y + c.h / 2;
}

/**
 * Xbox pad fitted to the bottom half (a wide, short stage). Sticks sit in
 * the lower area, the d-pad and face buttons between them, shoulders and
 * View / Guide / Menu along the top. LT and RT are analog triggers.
 * @param {{width: number, height: number}} box
 */
export function layoutDuoPad({ width, height }) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const edge = 4;
    const controls = [];
    const shoulder = Math.min(Math.max(36, h * 0.3), h * 0.42);
    const d = Math.min(40, Math.max(26, shoulder - 8), w / 11);
    const sy = edge + d / 2;
    const round = (id, cx, cy, button) => {
        controls.push({
            id,
            kind: 'button',
            x: cx - d / 2,
            y: cy - d / 2,
            w: d,
            h: d,
            cx,
            cy,
            r: d * 0.56,
            buttons: [button],
        });
    };
    const tw = d * 1.15;
    const th = Math.max(d, shoulder - 4);
    const trigger = (id, x, button) => {
        controls.push({
            id,
            kind: 'trigger',
            button,
            x,
            y: 2,
            w: tw,
            h: th,
            buttons: [button],
        });
    };
    trigger('lt', edge, PAD.LT);
    round('lb', edge + tw + 6 + d / 2, sy, PAD.LB);
    trigger('rt', w - edge - tw, PAD.RT);
    round('rb', w - edge - tw - 6 - d / 2, sy, PAD.RB);

    const pillW = Math.max(36, d * 1.2);
    const pillH = Math.max(22, d * 0.62);
    const midY = 2 + th / 2;
    const pills = [
        ['view', PAD.VIEW],
        ['guide', PAD.GUIDE],
        ['menu', PAD.MENU],
    ];
    const gap = 4;
    let px = (w - (pills.length * pillW + (pills.length - 1) * gap)) / 2;
    for (const [id, button] of pills) {
        controls.push({
            id,
            kind: 'button',
            pill: true,
            x: px,
            y: midY - pillH / 2,
            w: pillW,
            h: pillH,
            buttons: [button],
        });
        px += pillW + gap;
    }

    const bodyTop = th + 8;
    const bodyH = Math.max(8, h - bodyTop - 2);
    // Small enough that the ring clears the d-pad on a 393-wide panel.
    const radius = Math.max(16, Math.min(bodyH * 0.36, w * 0.09, 44));
    const stickY = bodyTop + bodyH * 0.58;
    const dpadSize = Math.max(48, Math.min(bodyH * 0.9, d * 2.4));
    const dpadCx = w * 0.4;
    const dpadCy = bodyTop + bodyH * 0.5;
    controls.push({
        id: 'dpad',
        kind: 'dpad',
        x: dpadCx - dpadSize / 2,
        y: dpadCy - dpadSize / 2,
        w: dpadSize,
        h: dpadSize,
        cx: dpadCx,
        cy: dpadCy,
        reach: dpadSize / 2,
    });
    const pitch = d * 0.78;
    const faceCx = w - edge - d * 1.35;
    const faceCy = bodyTop + bodyH * 0.48;
    round('y', faceCx, faceCy - pitch, PAD.Y);
    round('a', faceCx, faceCy + pitch, PAD.A);
    round('x', faceCx - pitch, faceCy, PAD.X);
    round('b', faceCx + pitch, faceCy, PAD.B);

    controls.push({
        id: 'stick-left',
        kind: 'stick',
        side: 'left',
        x: 0,
        y: bodyTop,
        w: w * 0.28,
        h: h - bodyTop,
        radius,
        restX: edge + radius,
        restY: stickY,
    });
    controls.push({
        id: 'stick-right',
        kind: 'stick',
        side: 'right',
        x: w * 0.48,
        y: bodyTop,
        w: w * 0.26,
        h: h - bodyTop,
        radius,
        restX: w * 0.63,
        restY: stickY,
    });
    for (const c of controls) clampControl(c, w, h);
    return { d, radius, controls };
}
