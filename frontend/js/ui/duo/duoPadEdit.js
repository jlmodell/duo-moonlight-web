/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): saved pad positions, and the snap used while editing.
 * Positions are fractions of the panel, so a few pixels of chrome do not
 * throw a layout away. Snapping is on unless the editor turns it off.
 */

export const PAD_LAYOUT_KEY = 'mw_duo_pad_layout';
export const PAD_LAYOUT_VERSION = 1;
/** Cell size of the edit grid, in CSS pixels. Major lines are every 4 cells. */
export const PAD_GRID = 10;
export const PAD_SNAP_PX = 8;

export const FACE_IDS = ['a', 'b', 'x', 'y'];

export function padLayoutBucket(width, height) {
    const orient = width >= height ? 'l' : 'p';
    const bw = Math.max(24, Math.round(width / 24) * 24);
    const bh = Math.max(24, Math.round(height / 24) * 24);
    return orient + ':' + bw + 'x' + bh;
}

export function emptyPadStore() {
    return { v: PAD_LAYOUT_VERSION, snap: true, opacity: 1, layouts: {} };
}

function clampOpacity(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 1;
    return Math.min(1, Math.max(0.35, v));
}

/** @param {Storage|null} storage */
export function readPadStore(storage) {
    const blank = emptyPadStore();
    if (!storage) return blank;
    try {
        const raw = storage.getItem(PAD_LAYOUT_KEY);
        if (!raw) return blank;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== PAD_LAYOUT_VERSION) return blank;
        return {
            v: PAD_LAYOUT_VERSION,
            snap: parsed.snap !== false,
            opacity: clampOpacity(parsed.opacity),
            layouts: parsed.layouts && typeof parsed.layouts === 'object' ? parsed.layouts : {},
        };
    } catch (e) {
        return blank;
    }
}

/** @param {Storage|null} storage */
export function writePadStore(storage, store) {
    if (!storage) return;
    try {
        storage.setItem(
            PAD_LAYOUT_KEY,
            JSON.stringify({
                v: PAD_LAYOUT_VERSION,
                snap: store.snap !== false,
                opacity: clampOpacity(store.opacity),
                layouts: store.layouts || {},
            }),
        );
    } catch (e) {
        /* private mode */
    }
}

/** Centre and size of one control, in pixels. */
export function controlBox(c) {
    if (c.kind === 'stick') {
        return { cx: c.restX, cy: c.restY, w: c.radius * 2, h: c.radius * 2 };
    }
    if (c.kind === 'dpad') return { cx: c.cx, cy: c.cy, w: c.w, h: c.h };
    if (c.r) return { cx: c.cx, cy: c.cy, w: c.r * 2, h: c.r * 2 };
    return { cx: c.x + c.w / 2, cy: c.y + c.h / 2, w: c.w, h: c.h };
}

export function selectionBox(layout, ids) {
    const boxes = layout.controls.filter((c) => ids.includes(c.id)).map(controlBox);
    return unionBox(boxes);
}

function unionBox(boxes) {
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const b of boxes) {
        left = Math.min(left, b.cx - b.w / 2);
        top = Math.min(top, b.cy - b.h / 2);
        right = Math.max(right, b.cx + b.w / 2);
        bottom = Math.max(bottom, b.cy + b.h / 2);
    }
    return { cx: (left + right) / 2, cy: (top + bottom) / 2, w: right - left, h: bottom - top };
}

/**
 * Fractions of the panel. `d` is a diameter over the width. Pills store
 * width and height on their own.
 * @param {{controls: Array<any>}} layout
 */
export function capturePadLayout(layout, width, height) {
    const controls = {};
    const w = width || 1;
    const h = height || 1;
    for (const c of layout.controls) {
        const box = controlBox(c);
        if (c.pill) {
            controls[c.id] = { cx: box.cx / w, cy: box.cy / h, w: box.w / w, h: box.h / h };
        } else if (c.kind === 'dpad') {
            // `arm` is the button diameter over the cluster. Saves from
            // before that field keep the old 0.34 ratio.
            controls[c.id] = {
                cx: box.cx / w,
                cy: box.cy / h,
                d: box.w / w,
                arm: box.w > 0 ? (c.arm || 0) / box.w : 0.34,
            };
        } else if (c.kind === 'trackpad') {
            controls[c.id] = { cx: box.cx / w, cy: box.cy / h, w: box.w / w, h: box.h / h };
        } else {
            controls[c.id] = { cx: box.cx / w, cy: box.cy / h, d: box.w / w };
        }
    }
    return { controls };
}

/**
 * @param {{controls: Array<any>, radius: number, d: number}} base
 * @param {{controls?: object}|null} saved
 */
export function applyPadLayout(base, saved, width, height) {
    if (!saved || !saved.controls) return base;
    const controls = base.controls.map((c) => {
        const o = saved.controls[c.id];
        if (!o || !Number.isFinite(o.cx) || !Number.isFinite(o.cy)) return { ...c };
        return placeFromFraction(c, o, width, height);
    });
    return finish(base, controls);
}

function placeFromFraction(c, o, width, height) {
    const cx = o.cx * width;
    const cy = o.cy * height;
    if (c.kind === 'stick') {
        const rad = (Number(o.d) * width) / 2;
        return {
            ...c,
            restX: cx,
            restY: cy,
            radius: rad,
            x: cx - rad,
            y: cy - rad,
            w: rad * 2,
            h: rad * 2,
        };
    }
    if (c.pill) {
        const w = Number(o.w) * width;
        const h = Number(o.h) * height;
        return { ...c, x: cx - w / 2, y: cy - h / 2, w, h };
    }
    if (c.kind === 'trackpad') {
        const bw = Number(o.w) * width;
        const bh = Number(o.h) * height;
        return { ...c, cx, cy, x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
    }
    if (c.kind === 'dpad') {
        const d = Number(o.d) * width;
        const armRatio = Number.isFinite(Number(o.arm)) ? Number(o.arm) : 0.34;
        const arm = d * armRatio;
        const next = {
            ...c,
            cx,
            cy,
            x: cx - d / 2,
            y: cy - d / 2,
            w: d,
            h: d,
            reach: d / 2,
            arm,
        };
        if (c.shape === 'keys' || c.shape === 'ring') {
            next.key = arm;
            next.gap = Math.max(0, d - arm * 2);
        }
        return next;
    }
    const r = (Number(o.d) * width) / 2;
    return { ...c, cx, cy, r, x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
}

function finish(base, controls) {
    const left = controls.find((c) => c.id === 'stick-left');
    const a = controls.find((c) => c.id === 'a');
    return {
        ...base,
        controls,
        radius: left ? left.radius : base.radius,
        d: a && a.r ? a.r * 2 : base.d,
    };
}

function shift(c, dx, dy) {
    const n = { ...c, x: c.x + dx, y: c.y + dy };
    if (n.kind === 'stick') {
        n.restX += dx;
        n.restY += dy;
    } else if (n.cx != null) {
        n.cx += dx;
        n.cy += dy;
    }
    return n;
}

function setDiameter(c, d) {
    const box = controlBox(c);
    const n = { ...c };
    if (n.kind === 'stick') {
        const rad = d / 2;
        n.radius = rad;
        n.w = d;
        n.h = d;
        n.x = n.restX - rad;
        n.y = n.restY - rad;
        return n;
    }
    if (n.kind === 'trackpad') {
        const old = Math.max(box.w, box.h) || 1;
        const scale = d / old;
        n.w = box.w * scale;
        n.h = box.h * scale;
        n.cx = box.cx;
        n.cy = box.cy;
        n.x = box.cx - n.w / 2;
        n.y = box.cy - n.h / 2;
        return n;
    }
    if (n.kind === 'dpad') {
        const scale = n.w > 0 ? d / n.w : 1;
        n.w = d;
        n.h = d;
        n.x = box.cx - d / 2;
        n.y = box.cy - d / 2;
        n.cx = box.cx;
        n.cy = box.cy;
        n.reach = (n.reach || 0) * scale;
        n.arm = (n.arm || 0) * scale;
        if (n.shape === 'keys' || n.shape === 'ring') {
            n.key = (n.key || 0) * scale;
            n.gap = (n.gap || 0) * scale;
        }
        return n;
    }
    if (n.pill) {
        n.w = d;
        n.h = d;
        n.x = box.cx - d / 2;
        n.y = box.cy - d / 2;
        return n;
    }
    const r = d / 2;
    n.r = r;
    n.w = d;
    n.h = d;
    n.cx = box.cx;
    n.cy = box.cy;
    n.x = box.cx - r;
    n.y = box.cy - r;
    return n;
}

function scaleAround(c, ox, oy, scale) {
    const box = controlBox(c);
    const cx = ox + (box.cx - ox) * scale;
    const cy = oy + (box.cy - oy) * scale;
    const moved = shift(c, cx - box.cx, cy - box.cy);
    if (c.pill || c.kind === 'trackpad') {
        const w = Math.max(PAD_GRID * 2, c.w * scale);
        const h = Math.max(PAD_GRID * 2, c.h * scale);
        return { ...moved, w, h, cx, cy, x: cx - w / 2, y: cy - h / 2 };
    }
    const d = Math.max(PAD_GRID * 2, box.w * scale);
    return setDiameter(moved, d);
}

function clampDelta(box, dx, dy, panelW, panelH) {
    if (!(box.w < panelW) || !(box.h < panelH)) return { dx, dy };
    const left = box.cx - box.w / 2 + dx;
    const top = box.cy - box.h / 2 + dy;
    let ndx = dx;
    let ndy = dy;
    if (left < 1) ndx += 1 - left;
    if (top < 1) ndy += 1 - top;
    if (left + box.w > panelW - 1) ndx -= left + box.w - (panelW - 1);
    if (top + box.h > panelH - 1) ndy -= top + box.h - (panelH - 1);
    return { dx: ndx, dy: ndy };
}

/**
 * Snap a centre to the grid, and to another control, the panel centre, or
 * that control's mirror across the middle. Mirror wins when it is close.
 * @param {{w: number, h: number}} box size of the thing being moved
 * @param {Array<{cx: number, cy: number, w: number, h: number}>} others
 */
export function snapCenter(cx, cy, box, others, panelW, panelH) {
    const x = pickAxis(cx, box.w / 2, axisGuides(others, panelW, 'x'), 'x');
    const y = pickAxis(cy, box.h / 2, axisGuides(others, panelH, 'y'), 'y');
    return { cx: x.value, cy: y.value, guides: [...x.guides, ...y.guides] };
}

function axisGuides(others, span, axis) {
    const guides = [{ at: span / 2, kind: 'center' }];
    const center = axis === 'x' ? 'cx' : 'cy';
    const size = axis === 'x' ? 'w' : 'h';
    for (const o of others) {
        const c = o[center];
        const half = o[size] / 2;
        guides.push({ at: c, kind: 'center' });
        guides.push({ at: c - half, kind: 'edge' });
        guides.push({ at: c + half, kind: 'edge' });
        guides.push({ at: span - c, kind: 'mirror' });
        guides.push({ at: span - (c - half), kind: 'mirror' });
        guides.push({ at: span - (c + half), kind: 'mirror' });
    }
    return guides;
}

function pickAxis(pos, half, guides, axis) {
    const grid = Math.round(pos / PAD_GRID) * PAD_GRID;
    let best = {
        value: grid,
        score: Math.abs(grid - pos),
        guides: [],
    };
    for (const g of guides) {
        const bias = g.kind === 'mirror' ? 3 : g.kind === 'center' ? 1.5 : 1;
        const extra = g.kind === 'mirror' ? 2 : 0;
        const options = [g.at, g.at + half, g.at - half];
        for (const value of options) {
            const dist = Math.abs(value - pos);
            if (dist > PAD_SNAP_PX + extra) continue;
            const score = dist - bias;
            if (score < best.score - 0.01) {
                best = { value, score, guides: [{ axis, at: g.at, kind: g.kind }] };
            }
        }
    }
    return best;
}

export function snapSize(diameter, enabled) {
    if (!enabled) return diameter;
    return Math.max(PAD_GRID * 2, Math.round(diameter / PAD_GRID) * PAD_GRID);
}

/**
 * @param {{controls: Array<any>}} layout
 * @param {string[]} ids
 */
export function moveControls(layout, ids, dx, dy, panelW, panelH, snap) {
    const moving = layout.controls.filter((c) => ids.includes(c.id));
    if (!moving.length) return { layout, guides: [] };
    const box = unionBox(moving.map(controlBox));
    let ndx = dx;
    let ndy = dy;
    let guides = [];
    if (snap) {
        const others = layout.controls.filter((c) => !ids.includes(c.id)).map(controlBox);
        const snapped = snapCenter(box.cx + dx, box.cy + dy, box, others, panelW, panelH);
        ndx = snapped.cx - box.cx;
        ndy = snapped.cy - box.cy;
        guides = snapped.guides;
    }
    const limited = clampDelta(box, ndx, ndy, panelW, panelH);
    const controls = layout.controls.map((c) =>
        ids.includes(c.id) ? shift(c, limited.dx, limited.dy) : { ...c },
    );
    return { layout: finish(layout, controls), guides };
}

/**
 * @param {{controls: Array<any>}} layout
 * @param {string[]} ids
 * @param {number} diameter the new bounding size
 */
export function resizeControls(layout, ids, diameter, panelW, panelH, snap) {
    const moving = layout.controls.filter((c) => ids.includes(c.id));
    if (!moving.length) return { layout, guides: [] };
    const maxD = Math.min(panelW, panelH) * 0.92;
    const d = Math.min(maxD, Math.max(PAD_GRID * 2, snapSize(diameter, snap)));
    let controls;
    if (ids.length === 1 && !moving[0].pill) {
        controls = layout.controls.map((c) => (c.id === ids[0] ? setDiameter(c, d) : { ...c }));
    } else if (ids.length === 1 && moving[0].pill) {
        controls = layout.controls.map((c) => (c.id === ids[0] ? setDiameter(c, d) : { ...c }));
    } else {
        const box = unionBox(moving.map(controlBox));
        const old = Math.max(box.w, box.h) || 1;
        const scale = d / old;
        controls = layout.controls.map((c) =>
            ids.includes(c.id) ? scaleAround(c, box.cx, box.cy, scale) : { ...c },
        );
    }
    return { layout: finish(layout, controls), guides: [] };
}

/**
 * What a finger landed on. A face button is that button; the gap inside the
 * ABXY diamond is the whole group. The d-pad is one control.
 * @returns {{ids: string[], group: boolean}|null}
 */
export function hitPadControl(layout, x, y) {
    const controls = layout.controls;
    for (let i = controls.length - 1; i >= 0; i--) {
        const c = controls[i];
        if (!FACE_IDS.includes(c.id)) continue;
        if (insideControl(c, x, y)) return { ids: [c.id], group: false };
    }
    const faces = controls.filter((c) => FACE_IDS.includes(c.id));
    if (faces.length === 4) {
        const box = unionBox(faces.map(controlBox));
        const pad = 10;
        if (
            x >= box.cx - box.w / 2 - pad &&
            x <= box.cx + box.w / 2 + pad &&
            y >= box.cy - box.h / 2 - pad &&
            y <= box.cy + box.h / 2 + pad
        ) {
            return { ids: FACE_IDS.slice(), group: true };
        }
    }
    for (let i = controls.length - 1; i >= 0; i--) {
        const c = controls[i];
        if (FACE_IDS.includes(c.id)) continue;
        if (insideControl(c, x, y)) return { ids: [c.id], group: false };
    }
    return null;
}

function insideControl(c, x, y) {
    if (c.kind === 'stick') return Math.hypot(x - c.restX, y - c.restY) <= c.radius;
    if (c.kind === 'dpad') return Math.hypot(x - c.cx, y - c.cy) <= (c.reach || c.w / 2);
    if (c.r) return Math.hypot(x - c.cx, y - c.cy) <= c.r;
    return x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h;
}
