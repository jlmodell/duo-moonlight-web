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
 * Xbox-style pad for the bottom pane, matching the reference portrait.
 *
 * Top row: LT, LB, then View / Guide / Menu in the gap, then RB, RT. The
 * outer pair are the analog triggers and the inner pair the bumpers.
 * Middle: the left stick (full travel ring) on the left, the same size as the
 * right stick or a little larger, and ABXY on the right at about the
 * shoulder-button size.
 * Bottom: L3, the d-pad at 35% of the width, the right stick at 65%, R3.
 * Each d-pad direction is a circle the same size as one ABXY button, in the
 * same diamond, and shrinks only when that diamond would leave the pane.
 * That swap — stick above, d-pad below it and offset toward centre — is the
 * Xbox arrangement. Every stick `radius` is the travel radius
 * `stickFromFinger` uses, and the ring is drawn at that radius.
 * Shoulder buttons want about 64–70px on a 393-wide pane and shrink to fit
 * a short panel. ABXY matches them, then shrinks only enough to clear RB, RT
 * and R3.
 * @param {{width: number, height: number}} box
 */
function diamondClears(cx, cy, face, pitch, obstacles, margin, width, height) {
    const pts = [
        [cx, cy - pitch],
        [cx, cy + pitch],
        [cx - pitch, cy],
        [cx + pitch, cy],
    ];
    const gap = 3;
    for (const [x, y] of pts) {
        if (x - face < margin || y - face < margin) return false;
        if (x + face > width - margin || y + face > height - margin) return false;
        for (const o of obstacles) {
            if (o.r) {
                if (Math.hypot(x - o.cx, y - o.cy) < face + o.r + gap - 0.01) return false;
            } else {
                const ex = o.x - gap;
                const ey = o.y - gap;
                const nx = Math.max(ex, Math.min(x, ex + o.w + gap * 2));
                const ny = Math.max(ey, Math.min(y, ey + o.h + gap * 2));
                if (Math.hypot(x - nx, y - ny) + 0.01 < face) return false;
            }
        }
    }
    return true;
}

/**
 * Four circles the same size as one ABXY button, packed as that diamond
 * inside the dashed ring. `room` is the largest ring radius the bottom row
 * can hold. The buttons shrink together when the diamond does not fit.
 * @param {number} faceR
 * @param {number} room
 */
function fitDpadDiamond(faceR, room) {
    const solve = (r) => {
        const pitch = (r * 2 + 3) / Math.SQRT2;
        return { pitch, need: pitch + r + 4 };
    };
    let armR = faceR;
    let fit = solve(armR);
    while (fit.need > room + 0.75 && armR > 8) {
        armR *= 0.97;
        fit = solve(armR);
    }
    if (fit.need > room) {
        const k = 2 / Math.SQRT2 + 1;
        armR = Math.max(6, (room - 4 - 3 / Math.SQRT2) / k);
        fit = solve(armR);
    }
    return { arm: armR * 2, ring: Math.max(14, Math.min(room, fit.need)) };
}

/** Largest d-pad button radius whose diamond still fits in `room`. */
function maxDpadButtonR(room) {
    const k = 2 / Math.SQRT2 + 1;
    return Math.max(6, (room - 4 - 3 / Math.SQRT2) / k);
}

export function layoutDuoPad({ width, height }) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const margin = 3;
    const gap = 4;
    const usableH = Math.max(48, h - margin * 2 - gap * 2);

    let btn = Math.min(70, w * 0.168);
    let pillH = Math.min(btn * 0.58, 30);
    let pillW = pillH * 1.7;
    let guideR = pillH * 0.58;
    let clusterW = pillW * 2 + guideR * 2 + gap * 2;
    const shoulderBudget = w - margin * 2 - gap * 4 - clusterW;
    btn = Math.min(btn, Math.max(26, shoulderBudget / 4));

    // On a short pane the top band stays 30%. On a tall one the shoulders
    // don't need that much, and the spare height goes to the d-pad.
    let topH = usableH * 0.3;
    let midH = usableH * 0.38;
    let botH = usableH - topH - midH;
    if (topH > btn + 16) {
        topH = btn + 16;
        const rest = usableH - topH;
        midH = rest * 0.4;
        botH = rest - midH;
    }

    const l3R = Math.min(btn * 0.46, botH / 2);
    const l3Cx = margin + l3R;
    const r3Cx = w - margin - l3R;
    const dpadCx = w * 0.35;
    const rightCx = w * 0.65;
    let dpadR = Math.min(botH / 2, dpadCx - (l3Cx + l3R) - gap);
    let rightR = Math.min(botH / 2, r3Cx - l3R - gap - rightCx);
    const between = rightCx - dpadCx - gap;
    if (dpadR + rightR > between) {
        const spare = between / (dpadR + rightR);
        dpadR *= spare;
        rightR *= spare;
    }
    dpadR = Math.max(14, dpadR);
    rightR = Math.max(14, rightR);
    // A stick as tall as the whole bottom band crowds out the d-pad diamond
    // and the left stick above it. Cap it so both still fit.
    const stickCap = Math.min(botH / 2, midH * 0.46);
    rightR = Math.min(rightR, Math.max(28, stickCap));

    const topCy = margin + topH / 2;
    const ltCx = margin + btn / 2;
    const lbCx = ltCx + btn + gap;
    const rtCx = w - margin - btn / 2;
    const rbCx = rtCx - btn - gap;
    const slotL = lbCx + btn / 2 + gap;
    const slotR = rbCx - btn / 2 - gap;
    const slot = Math.max(20, slotR - slotL);
    if (clusterW > slot) {
        const k = slot / clusterW;
        pillW *= k;
        pillH *= k;
        guideR *= k;
        clusterW = slot;
    }
    const clusterCx = (slotL + slotR) / 2;
    const viewCx = clusterCx - clusterW / 2 + pillW / 2;
    const guideCx = clusterCx;
    const menuCx = clusterCx + clusterW / 2 - pillW / 2;

    const midTop = margin + topH + gap;
    const midCy = midTop + midH / 2;
    const botCy = h - margin - botH / 2;

    // ABXY matches a shoulder circle. The diamond is centred in the
    // middle-right of the pane and shrinks only until it clears the shoulders,
    // R3 and the other controls. Pitch keeps a 3px gap on the diagonal.
    const obstacles = [
        { cx: ltCx, cy: topCy, r: btn / 2 },
        { cx: lbCx, cy: topCy, r: btn / 2 },
        { cx: rbCx, cy: topCy, r: btn / 2 },
        { cx: rtCx, cy: topCy, r: btn / 2 },
        { cx: guideCx, cy: topCy, r: guideR },
        { cx: l3Cx, cy: botCy, r: l3R },
        { cx: r3Cx, cy: botCy, r: l3R },
        { cx: rightCx, cy: botCy, r: rightR },
        { cx: dpadCx, cy: botCy, r: dpadR },
        { x: viewCx - pillW / 2, y: topCy - pillH / 2, w: pillW, h: pillH },
        { x: menuCx - pillW / 2, y: topCy - pillH / 2, w: pillW, h: pillH },
    ];
    // Match the d-pad when the bottom row can hold nearly a shoulder-sized
    // diamond. A short pane cannot, and ABXY stays at the shoulder size.
    const dpadCap = maxDpadButtonR(dpadR);
    let face = btn / 2;
    if (dpadCap < face && dpadCap >= face * 0.85) face = dpadCap;
    let pitch = (face * 2 + 3) / Math.SQRT2;
    let faceCx = w * 0.78;
    let faceCy = midCy;
    let placed = false;
    while (face >= 16) {
        pitch = (face * 2 + 3) / Math.SQRT2;
        const half = pitch + face;
        const x0 = Math.max(w * 0.5 + half, margin + half);
        const x1 = w - margin - half;
        const y0 = margin + half;
        const y1 = h - margin - half;
        let best = null;
        const targetX = w * 0.78;
        const targetY = midCy;
        if (x0 <= x1 && y0 <= y1) {
            for (let x = x0; x <= x1 + 0.01; x += 3) {
                for (let y = y0; y <= y1 + 0.01; y += 3) {
                    if (!diamondClears(x, y, face, pitch, obstacles, margin, w, h)) continue;
                    const score = Math.hypot(x - targetX, y - targetY);
                    if (!best || score < best.score) best = { x, y, score };
                }
            }
        }
        if (best) {
            faceCx = best.x;
            faceCy = best.y;
            placed = true;
            break;
        }
        face *= 0.98;
    }
    if (!placed) {
        face = 16;
        pitch = (face * 2 + 3) / Math.SQRT2;
        faceCx = w - margin - (pitch + face);
        faceCy = midCy;
    }
    const halfSpan = pitch + face;

    // D-pad buttons match ABXY. The dashed ring hugs that diamond and stays
    // inside the bottom-row slot reserved above (dpadR).
    const dpadFit = fitDpadDiamond(face, dpadR);
    const dpadRing = dpadFit.ring;
    const dpadArm = dpadFit.arm;

    // A little larger than the right stick when the middle-left area allows,
    // so the stick and the d-pad balance ABXY and the right stick.
    const areaRight = Math.min(w * 0.5, faceCx - halfSpan - gap);
    const stickBlocks = [
        { cx: dpadCx, cy: botCy, r: dpadRing },
        { cx: rightCx, cy: botCy, r: rightR },
        { cx: l3Cx, cy: botCy, r: l3R },
        { cx: r3Cx, cy: botCy, r: l3R },
        { cx: ltCx, cy: topCy, r: btn / 2 },
        { cx: lbCx, cy: topCy, r: btn / 2 },
        { cx: rbCx, cy: topCy, r: btn / 2 },
        { cx: rtCx, cy: topCy, r: btn / 2 },
        { cx: guideCx, cy: topCy, r: guideR },
        { cx: faceCx, cy: faceCy - pitch, r: face },
        { cx: faceCx, cy: faceCy + pitch, r: face },
        { cx: faceCx - pitch, cy: faceCy, r: face },
        { cx: faceCx + pitch, cy: faceCy, r: face },
    ];
    let stickR = rightR * 1.1;
    let stickCx = (margin + areaRight) / 2;
    const placeStick = (r) =>
        Math.max(margin + r, Math.min((margin + areaRight) / 2, areaRight - r));
    const stickClears = (cx, r) => {
        if (cx - r < margin || midCy - r < margin) return false;
        if (cx + r > w - margin || midCy + r > h - margin) return false;
        for (const o of stickBlocks) {
            if (Math.hypot(cx - o.cx, midCy - o.cy) < r + o.r + gap - 0.01) return false;
        }
        return true;
    };
    stickCx = placeStick(stickR);
    while (stickR > rightR + 0.05 && !stickClears(stickCx, stickR)) {
        stickR = Math.max(rightR, stickR * 0.98);
        stickCx = placeStick(stickR);
    }
    if (!stickClears(stickCx, stickR)) {
        while (stickR > 14 && !stickClears(stickCx, stickR)) {
            stickR *= 0.98;
            stickCx = placeStick(stickR);
        }
    }
    // About 26px further left at 720px wide, so the stick is not crowded
    // against the d-pad. Walk back toward centre if that would clip the edge
    // or the d-pad.
    const leftNudge = (26 * w) / 720;
    let nudged = Math.max(margin + stickR, stickCx - leftNudge);
    while (nudged < stickCx && !stickClears(nudged, stickR)) nudged += 1;
    if (stickClears(nudged, stickR)) stickCx = nudged;

    /** @type {Array<any>} */
    const controls = [];
    const circle = (id, cx, cy, r, button, extra = {}) => {
        controls.push({
            id,
            kind: extra.kind || 'button',
            button,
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
    circle('lt', ltCx, topCy, btn / 2, PAD.LT, { kind: 'trigger' });
    circle('lb', lbCx, topCy, btn / 2, PAD.LB);
    circle('rb', rbCx, topCy, btn / 2, PAD.RB);
    circle('rt', rtCx, topCy, btn / 2, PAD.RT, { kind: 'trigger' });

    controls.push({
        id: 'view',
        kind: 'button',
        pill: true,
        x: viewCx - pillW / 2,
        y: topCy - pillH / 2,
        w: pillW,
        h: pillH,
        buttons: [PAD.VIEW],
    });
    circle('guide', guideCx, topCy, guideR, PAD.GUIDE, { guide: true });
    controls.push({
        id: 'menu',
        kind: 'button',
        pill: true,
        x: menuCx - pillW / 2,
        y: topCy - pillH / 2,
        w: pillW,
        h: pillH,
        buttons: [PAD.MENU],
    });

    circle('y', faceCx, faceCy - pitch, face, PAD.Y);
    circle('a', faceCx, faceCy + pitch, face, PAD.A);
    circle('x', faceCx - pitch, faceCy, face, PAD.X);
    circle('b', faceCx + pitch, faceCy, face, PAD.B);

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
    stick('stick-left', 'left', stickCx, midCy, stickR);
    // About 26px lower at 720px wide, opening a gap above the A button.
    // Clamped so the ring stays inside the pane and clear of R3.
    const drop = (26 * w) / 720;
    let rightCy = Math.min(h - margin - rightR, botCy + drop);
    const r3Clear = Math.hypot(rightCx - r3Cx, rightCy - botCy);
    if (r3Clear < rightR + l3R + gap) {
        rightCy = botCy;
    }
    stick('stick-right', 'right', rightCx, rightCy, rightR);

    controls.push({
        id: 'dpad',
        kind: 'dpad',
        x: dpadCx - dpadRing,
        y: botCy - dpadRing,
        w: dpadRing * 2,
        h: dpadRing * 2,
        cx: dpadCx,
        cy: botCy,
        reach: dpadRing,
        // Same diameter as one ABXY circle, in the same diamond.
        arm: dpadArm,
    });
    circle('l3', l3Cx, botCy, l3R, PAD.L3);
    circle('r3', r3Cx, botCy, l3R, PAD.R3);

    return { d: face * 2, radius: stickR, controls };
}
