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
 * Duo layout (fork): a portrait split for the iPhone Duo. The picture fills the
 * top pane; the bottom pane is a keyboard, a trackpad or an Xbox pad.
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

/**
 * How far the fold sits below the exact half, CSS px. The mode switch lives
 * in the bottom pane, so the picture keeps this much extra height.
 */
export const DUO_SPLIT_NUDGE = 44;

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
 * Top video pane and bottom panel, in CSS pixels. The header floats in the
 * status-bar band and does not take a row, so the picture is the whole top
 * pane under the top safe area. The bottom pane starts `DUO_SPLIT_NUDGE`
 * below the half and never covers the video.
 * @param {{width: number, height: number,
 *   safe?: {top?: number, right?: number, bottom?: number, left?: number},
 *   header?: number}} box
 */
export function duoPanes({ width, height, safe = {}, header = 0 }) {
    const left = Math.max(0, safe.left || 0);
    const right = Math.max(0, safe.right || 0);
    const bottom = Math.max(0, safe.bottom || 0);
    const top = Math.max(0, safe.top || 0);
    const innerW = Math.max(0, width - left - right);
    // Kept so a caller can still pass the live bar. It overlays; it does not
    // shrink the picture.
    void header;
    const panelH = Math.max(0, height / 2 - DUO_SPLIT_NUDGE - bottom);
    const topH = Math.max(0, height - panelH - bottom);
    const videoH = Math.max(0, topH - top);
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
 * Uses the live picture box once the overlay exists, so Auto matches the
 * pixels under the status bar rather than a header row.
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
    const live = livePictureCss(w);
    const panes = live
        ? { video: live }
        : duoPanes({
              width: w.innerWidth,
              height: w.innerHeight,
              safe,
          });
    const dpr = w.devicePixelRatio > 0 ? w.devicePixelRatio : 1;
    const px = duoPaneDeviceSize(panes.video.width, panes.video.height, dpr);
    if (!(px.width >= 2) || !(px.height >= 2)) return null;
    return px;
}

/** Content box of the picture, or null before the split is on screen. */
function livePictureCss(win) {
    const canvas =
        win.document && win.document.querySelector('.stream-overlay.is-duo .stream-canvas-area');
    if (!canvas || !(canvas.clientWidth > 0) || !(canvas.clientHeight > 0)) return null;
    const style = win.getComputedStyle(canvas);
    const pad = (name) => {
        const n = parseFloat(style[name]);
        return n > 0 ? n : 0;
    };
    return {
        width: Math.max(0, canvas.clientWidth - pad('paddingLeft') - pad('paddingRight')),
        height: Math.max(0, canvas.clientHeight - pad('paddingTop') - pad('paddingBottom')),
    };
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
    'l3',
    'r3',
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

/**
 * Emulator-style pad for the bottom pane. L2/L1/L3 stack on the far left and
 * R2/R1/R3 on the far right, where a thumb holding the phone can reach them.
 * The middle keeps the reference: left stick, View, Guide, Menu and the ABXY
 * diamond above; d-pad and right stick below. L2 and R2 stay analog triggers.
 * Each stick's `radius` is the travel radius `stickFromFinger` uses, and the
 * ring is drawn at that radius so a full throw lands on the ring edge.
 * @param {{width: number, height: number}} box
 */
export function layoutDuoPad({ width, height }) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const gap = 5;
    const edge = 3;
    const controls = [];
    // Wide enough to hit while holding the phone, narrow enough that the
    // middle row still has a stick, three centre buttons and a face diamond.
    const colW = Math.min(56, Math.max(46, w * 0.132));
    const pillH = Math.max(8, (h - edge * 2 - gap * 2) / 3);
    const yAt = (i) => edge + i * (pillH + gap);
    const pill = (id, x, i, kind, button) => {
        controls.push({
            id,
            kind,
            button,
            pill: true,
            edge: true,
            x,
            y: yAt(i),
            w: colW,
            h: pillH,
            buttons: [button],
        });
    };
    pill('lt', edge, 0, 'trigger', PAD.LT);
    pill('lb', edge, 1, 'button', PAD.LB);
    pill('l3', edge, 2, 'button', PAD.L3);
    const rightX = w - edge - colW;
    pill('rt', rightX, 0, 'trigger', PAD.RT);
    pill('rb', rightX, 1, 'button', PAD.RB);
    pill('r3', rightX, 2, 'button', PAD.R3);

    const innerL = edge + colW + gap;
    const innerR = rightX - gap;
    const innerW = Math.max(80, innerR - innerL);
    // Upper row, left to right: stick, View, Guide, Menu, ABXY. The shares
    // are of the width after the four gaps, so none of them can eat the rest.
    const gaps = gap * 4;
    const usable = Math.max(40, innerW - gaps);
    const radius = Math.max(16, usable * 0.155);
    const smallR = Math.max(11, usable * 0.05);
    const guideR = Math.max(14, smallR * 1.22);
    let faceR = Math.max(15, usable * 0.074);
    let pitch = faceR * 1.62;
    const rowW = radius * 2 + smallR * 4 + guideR * 2 + pitch * 2 + faceR * 2 + gaps;
    const fit = rowW > innerW ? innerW / rowW : 1;
    const stickR = radius * fit;
    const viewR = smallR * fit;
    const gR = guideR * fit;
    faceR *= fit;
    pitch *= fit;

    const faceCy = edge + pitch + faceR;
    const upperY = Math.max(edge + stickR, faceCy);
    let x = innerL;
    const leftRestX = x + stickR;
    x += stickR * 2 + gap;
    const viewCx = x + viewR;
    x += viewR * 2 + gap;
    const guideCx = x + gR;
    x += gR * 2 + gap;
    const menuCx = x + viewR;
    x += viewR * 2 + gap;
    const faceCx = x + pitch + faceR;

    // Lower row: d-pad under the left stick, right stick beside it. Both stay
    // clear of the face diamond, which hangs down from the upper row.
    const faceBottom = faceCy + pitch + faceR;
    const lowerTop = faceBottom + gap;
    const lowerRoom = Math.max(24, h - edge - lowerTop);
    const dpadSize = Math.min(lowerRoom, stickR * 2.35, innerW * 0.34);
    const dpadCx = innerL + dpadSize / 2;
    const dpadCy = h - edge - dpadSize / 2;
    let rightR = Math.min(stickR, (h - edge - dpadCy) * 0.5 + stickR, lowerRoom / 2);
    rightR = Math.max(16 * fit, rightR);
    let rightRestX = dpadCx + dpadSize / 2 + gap + rightR;
    if (rightRestX + rightR > innerR) {
        rightR = Math.max(14, (innerR - (dpadCx + dpadSize / 2 + gap)) / 2);
        rightRestX = dpadCx + dpadSize / 2 + gap + rightR;
    }
    const rightRestY = dpadCy;

    const circle = (id, cx, cy, r, button, extra = {}) => {
        controls.push({
            id,
            kind: 'button',
            x: cx - r,
            y: cy - r,
            w: r * 2,
            h: r * 2,
            cx,
            cy,
            r,
            buttons: [button],
            ...extra,
        });
    };
    circle('view', viewCx, upperY, viewR, PAD.VIEW);
    circle('guide', guideCx, upperY, gR, PAD.GUIDE, { guide: true });
    circle('menu', menuCx, upperY, viewR, PAD.MENU);
    circle('y', faceCx, faceCy - pitch, faceR, PAD.Y);
    circle('a', faceCx, faceCy + pitch, faceR, PAD.A);
    circle('x', faceCx - pitch, faceCy, faceR, PAD.X);
    circle('b', faceCx + pitch, faceCy, faceR, PAD.B);
    controls.push({
        id: 'dpad',
        kind: 'dpad',
        x: dpadCx - dpadSize / 2,
        y: dpadCy - dpadSize / 2,
        w: dpadSize,
        h: dpadSize,
        cx: dpadCx,
        cy: dpadCy,
        reach: dpadSize * 0.5,
    });
    const stick = (id, side, restX, restY, rad) => {
        controls.push({
            id,
            kind: 'stick',
            side,
            x: restX - rad,
            y: restY - rad,
            w: rad * 2,
            h: rad * 2,
            radius: rad,
            restX,
            restY,
        });
    };
    stick('stick-left', 'left', leftRestX, upperY, stickR);
    stick('stick-right', 'right', rightRestX, rightRestY, rightR);
    return { d: faceR * 2, radius: stickR, controls };
}
