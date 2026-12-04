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
        return DUO_MODES.includes(v) ? v : 'touch';
    } catch (e) {
        return 'touch';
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
 * Keep the Duo overlay on the glass the user can see.
 *
 * `inset: 0` follows the layout viewport. On iOS that viewport (`100vh`) is
 * often a different height from the visible area, and the bar then sits above
 * a strip of page background. CSS uses `100dvh` for the common case. When the
 * visual viewport disagrees with the layout height — toolbars, the keyboard,
 * or a page shifted inside the layout viewport — pin the overlay to that
 * visible box. When they agree, drop the inline size so `100dvh` still tracks
 * the toolbars.
 *
 * @param {HTMLElement|null} el
 * @param {{height?: number, offsetTop?: number}|null|undefined} vv
 * @param {number} [layoutHeight]
 * @returns {{pinned: boolean, top: number, height: number}}
 */
export function syncDuoViewport(el, vv, layoutHeight) {
    const clear = { pinned: false, top: 0, height: 0 };
    if (!el) return clear;
    const visible = vv && vv.height > 0 ? vv.height : 0;
    const top = vv && vv.offsetTop > 0 ? vv.offsetTop : 0;
    const layout = layoutHeight > 0 ? layoutHeight : 0;
    const differs = visible > 0 && (top > 1 || (layout > 0 && Math.abs(visible - layout) > 1));
    if (!differs) {
        el.style.top = '';
        el.style.bottom = '';
        el.style.height = '';
        return clear;
    }
    el.style.bottom = 'auto';
    el.style.top = top + 'px';
    el.style.height = visible + 'px';
    return { pinned: true, top, height: visible };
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
    'xbox',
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
 * Default pad for the bottom pane: two Joy-Con shells and an Xbox button
 * set. The shells are decoration. Centres are percentages of the panel.
 * Round sizes are percentages of the width; pill height is a percentage of
 * the height. On a panel too small for that they scale down together so
 * nothing leaves the pane or overlaps.
 * Reset draws this. A saved layout is applied on top and is not rewritten
 * here. There is no pad trackpad: the picture is the touchscreen.
 *
 * SHARE sends the guide bit (the virtual Xbox pad's capture button). The
 * orb in the gap sends that same bit. VIEW is Back/Select. MENU is Start.
 * @param {{width: number, height: number}} box
 */
/**
 * Corner radius of a d-pad key, as a fraction of the key. Matches the
 * border-radius DuoPad paints (`--duo-key-radius`).
 */
export const DUO_DPAD_CORNER = 0.28;

/**
 * Centre offset of one key from the cluster centre, so the quarter-circle
 * corners of diagonal neighbours sit `cornerGap` apart.
 * @param {number} key
 * @param {number} cornerGap
 */
export function dpadKeyOffset(key, cornerGap) {
    const rad = DUO_DPAD_CORNER * key;
    return key - 2 * rad + (cornerGap + 2 * rad) / Math.SQRT2;
}

export function layoutDuoPad({ width, height }) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    let scale = 1;
    let layout = placePad(w, h, scale);
    for (let i = 0; i < 48 && !padFits(layout, w, h); i++) {
        scale *= 0.96;
        layout = placePad(w, h, scale);
    }
    return layout;
}

function px(pct, basis, scale) {
    return (pct / 100) * basis * scale;
}

function placePad(w, h, scale) {
    const cx = (pct) => (pct / 100) * w;
    const cy = (pct) => (pct / 100) * h;
    const dStick = px(15, w, scale);
    const dFace = px(8.2, w, scale);
    // Close diamond: a hair more than a button, so the four stay clear of each other.
    const pitch = Math.max(px(9.05, w, scale), dFace + 3 * scale);
    const dSmall = px(6.4, w, scale);
    const dClick = px(6.0, w, scale);
    // D-pad keys are just under the face buttons, with room for a faint ring.
    const dKey = px(7.8, w, scale);
    // Diagonal neighbors are closer than facing ones. The gap has to stay
    // above 2px even on a 390-wide pane, where shrinking the scale would
    // only make that gap smaller.
    const keyGap = px(4.2, w, scale);
    const dGuide = px(7.2, w, scale);
    const pillW = px(17, w, scale);
    const pillH = px(11, h, scale);

    /** @type {Array<any>} */
    const controls = [];
    const circle = (id, xPct, yPct, d, button, extra = {}) => {
        const r = d / 2;
        const x = cx(xPct);
        const y = cy(yPct);
        controls.push({
            id,
            kind: 'button',
            ...extra,
            button,
            x: x - r,
            y: y - r,
            w: d,
            h: d,
            cx: x,
            cy: y,
            r,
            buttons: [button],
        });
    };
    const pill = (id, xPct, yPct, button, extra = {}) => {
        const x = cx(xPct);
        const y = cy(yPct);
        controls.push({
            id,
            kind: 'button',
            pill: true,
            ...extra,
            button,
            x: x - pillW / 2,
            y: y - pillH / 2,
            w: pillW,
            h: pillH,
            cx: x,
            cy: y,
            buttons: [button],
        });
    };
    pill('lt', 12, 8.5, PAD.LT, { kind: 'trigger', label: 'LT' });
    pill('lb', 32.5, 8.5, PAD.LB, { label: 'LB' });
    pill('rb', 67.5, 8.5, PAD.RB, { label: 'RB' });
    pill('rt', 88, 8.5, PAD.RT, { kind: 'trigger', label: 'RT' });

    const faceCx = cx(81);
    // Below the shoulder pills. Higher than this, Y runs into RT.
    const faceCy = cy(44);
    circle('y', 0, 0, dFace, PAD.Y, { face: 'y', label: 'Y' });
    circle('a', 0, 0, dFace, PAD.A, { face: 'a', label: 'A' });
    circle('x', 0, 0, dFace, PAD.X, { face: 'x', label: 'X' });
    circle('b', 0, 0, dFace, PAD.B, { face: 'b', label: 'B' });
    const faceAt = { y: [0, -1], a: [0, 1], x: [-1, 0], b: [1, 0] };
    for (const c of controls) {
        const face = faceAt[c.id];
        if (!face) continue;
        c.cx = faceCx + face[0] * pitch;
        c.cy = faceCy + face[1] * pitch;
        c.x = c.cx - c.r;
        c.y = c.cy - c.r;
    }

    const stick = (id, side, xPct, yPct, d) => {
        const rad = d / 2;
        const x = cx(xPct);
        const y = cy(yPct);
        controls.push({
            id,
            kind: 'stick',
            side,
            x: x - rad,
            y: y - rad,
            w: d,
            h: d,
            radius: rad,
            restX: x,
            restY: y,
        });
    };
    stick('stick-left', 'left', 16, 38, dStick);
    stick('stick-right', 'right', 66, 72, dStick);

    circle('view', 35, 28, dSmall, PAD.VIEW, { label: 'VIEW' });
    circle('menu', 63, 26, dSmall, PAD.MENU, { label: 'MENU' });
    circle('l3', 5.6, 56, dClick, PAD.L3, { label: 'L3' });
    circle('r3', 80, 88, dClick, PAD.R3, { label: 'R3' });

    const dpadCx = cx(32);
    const dpadCy = cy(76);
    const cluster = dKey + keyGap + dKey;
    controls.push({
        id: 'dpad',
        kind: 'dpad',
        shape: 'ring',
        x: dpadCx - cluster / 2,
        y: dpadCy - cluster / 2,
        w: cluster,
        h: cluster,
        cx: dpadCx,
        cy: dpadCy,
        reach: cluster / 2,
        key: dKey,
        gap: keyGap,
        arm: dKey,
    });

    // SHARE is the capture bit. The orb below it sends the same bit: the
    // virtual pad has one guide button, and both faces of it should press.
    const shareW = px(6.6, w, scale);
    const shareH = px(9, h, scale);
    const shareX = cx(50);
    const shareY = cy(36);
    controls.push({
        id: 'guide',
        kind: 'button',
        pill: true,
        button: PAD.GUIDE,
        label: 'SHARE',
        x: shareX - shareW / 2,
        y: shareY - shareH / 2,
        w: shareW,
        h: shareH,
        cx: shareX,
        cy: shareY,
        buttons: [PAD.GUIDE],
    });
    circle('xbox', 50, 58, dGuide, PAD.GUIDE, { orb: true });

    // A wide center gap so Share and Guide sit clear of both shells.
    const shell = (id, xPct) => ({
        id,
        x: cx(xPct),
        y: cy(1.2),
        w: px(42, w, scale),
        h: px(96.5, h, scale),
    });
    const left = controls.find((c) => c.id === 'stick-left');
    const a = controls.find((c) => c.id === 'a');
    return {
        d: a.r * 2,
        radius: left.radius,
        controls,
        shells: [shell('left', 1.2), shell('right', 56.8)],
    };
}

function padFits(layout, w, h) {
    const margin = 1;
    const shapes = [];
    for (const c of layout.controls) {
        if (c.kind === 'dpad' && (c.shape === 'keys' || c.shape === 'ring')) {
            const off = c.key / 2 + c.gap / 2;
            const half = c.key / 2;
            for (const [dx, dy] of [
                [0, -1],
                [0, 1],
                [-1, 0],
                [1, 0],
            ]) {
                // The drawn key is a rounded square. A circle of this diameter
                // stays inside it, and is what the gap above keeps apart.
                shapes.push({ kind: 'circle', cx: c.cx + dx * off, cy: c.cy + dy * off, r: half });
            }
            continue;
        }
        if (c.kind === 'stick') {
            shapes.push({ kind: 'circle', cx: c.restX, cy: c.restY, r: c.radius });
            continue;
        }
        if (c.r) shapes.push({ kind: 'circle', cx: c.cx, cy: c.cy, r: c.r });
        else shapes.push({ kind: 'box', x: c.x, y: c.y, w: c.w, h: c.h });
    }
    for (const s of shapes) {
        const b =
            s.kind === 'circle' ? { x: s.cx - s.r, y: s.cy - s.r, w: s.r * 2, h: s.r * 2 } : s;
        if (b.x < -margin || b.y < -margin) return false;
        if (b.x + b.w > w + margin || b.y + b.h > h + margin) return false;
    }
    for (let i = 0; i < shapes.length; i++) {
        for (let j = i + 1; j < shapes.length; j++) {
            if (!shapeClear(shapes[i], shapes[j], 2)) return false;
        }
    }
    return true;
}

function shapeClear(a, b, minGap) {
    if (a.kind === 'circle' && b.kind === 'circle') {
        return Math.hypot(a.cx - b.cx, a.cy - b.cy) >= a.r + b.r + minGap - 0.05;
    }
    if (a.kind === 'circle' || b.kind === 'circle') {
        const circle = a.kind === 'circle' ? a : b;
        const box = a.kind === 'box' ? a : b;
        const ex = box.x - minGap;
        const ey = box.y - minGap;
        const nx = Math.max(ex, Math.min(circle.cx, ex + box.w + minGap * 2));
        const ny = Math.max(ey, Math.min(circle.cy, ey + box.h + minGap * 2));
        return Math.hypot(circle.cx - nx, circle.cy - ny) + 0.05 >= circle.r;
    }
    const gapX = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
    const gapY = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
    return gapX >= minGap - 0.05 || gapY >= minGap - 0.05;
}
