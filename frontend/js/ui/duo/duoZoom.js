/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * Duo layout (fork): pinch and pan the picture. No host input. Zoom stays
 * between 1× and 4×. A two-finger double tap resets.
 */

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;

/**
 * @param {{max?: number, now?: () => number, tapSlop?: number, doubleMs?: number}} [opts]
 */
export function createPictureZoom(opts = {}) {
    const max = opts.max || ZOOM_MAX;
    const now = opts.now || (() => performance.now());
    const tapSlop = opts.tapSlop || 14;
    const doubleMs = opts.doubleMs || 320;
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    const fingers = new Map();
    let maxFingers = 0;
    let moved = false;
    let startZoom = 1;
    let startMid = null;
    let lastDist = 0;
    let lastMid = null;
    let lastTwoTap = 0;

    const clampZoom = (z) => Math.min(max, Math.max(ZOOM_MIN, z));
    const pts = () => Array.from(fingers.values());
    const midOf = (list) => {
        let x = 0;
        let y = 0;
        for (const p of list) {
            x += p.x;
            y += p.y;
        }
        return { x: x / list.length, y: y / list.length };
    };
    const distOf = (list) => {
        if (list.length < 2) return 0;
        return Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y);
    };

    return {
        get state() {
            return { zoom, panX, panY };
        },
        fingerCount() {
            return fingers.size;
        },
        /** True once a two-finger gesture has changed the zoom, not just slid. */
        pinched() {
            return Math.abs(zoom - startZoom) > 0.06;
        },
        reset() {
            zoom = 1;
            panX = 0;
            panY = 0;
            return this.state;
        },
        down(id, x, y) {
            if (fingers.size === 0) {
                maxFingers = 0;
                moved = false;
                startZoom = zoom;
                startMid = null;
                lastDist = 0;
                lastMid = null;
            }
            fingers.set(id, { x, y });
            maxFingers = Math.max(maxFingers, fingers.size);
            if (fingers.size >= 2) {
                const list = pts();
                lastDist = distOf(list);
                lastMid = midOf(list);
                if (!startMid) startMid = lastMid;
            }
            return fingers.size >= 2;
        },
        move(id, x, y) {
            const f = fingers.get(id);
            if (!f || fingers.size < 2) return false;
            f.x = x;
            f.y = y;
            const list = pts();
            const d = distOf(list);
            const mid = midOf(list);
            if (lastDist > 8 && d > 8) {
                const next = clampZoom(zoom * (d / lastDist));
                if (next <= 1.001) {
                    zoom = 1;
                    panX = 0;
                    panY = 0;
                } else zoom = next;
            }
            if (lastMid && zoom > 1) {
                panX += mid.x - lastMid.x;
                panY += mid.y - lastMid.y;
            }
            if (startMid && Math.hypot(mid.x - startMid.x, mid.y - startMid.y) > tapSlop)
                moved = true;
            if (Math.abs(zoom - startZoom) > 0.08) moved = true;
            lastDist = d;
            lastMid = mid;
            return true;
        },
        up(id) {
            if (!fingers.has(id)) return false;
            fingers.delete(id);
            if (fingers.size > 0) return false;
            let reset = false;
            const t = now();
            if (maxFingers >= 2 && !moved && lastTwoTap > 0 && t - lastTwoTap <= doubleMs) {
                zoom = 1;
                panX = 0;
                panY = 0;
                lastTwoTap = 0;
                reset = true;
            } else if (maxFingers >= 2 && !moved) lastTwoTap = t;
            else lastTwoTap = 0;
            maxFingers = 0;
            moved = false;
            lastDist = 0;
            lastMid = null;
            return reset;
        },
    };
}

/**
 * Shift the pan so a host-pixel cursor stays inside the zoomed view.
 * @param {{x: number, y: number}} cursor
 */
export function panToFollow(cursor, frameW, frameH, viewW, viewH, zoom, panX, panY, margin = 24) {
    if (!(zoom > 1) || !(frameW > 0) || !(frameH > 0) || !(viewW > 0) || !(viewH > 0)) {
        return { panX, panY };
    }
    const fit = Math.min(viewW / frameW, viewH / frameH);
    const imgW = frameW * fit;
    const imgH = frameH * fit;
    const ox = (cursor.x / frameW - 0.5) * imgW * zoom + panX;
    const oy = (cursor.y / frameH - 0.5) * imgH * zoom + panY;
    const limX = Math.max(0, viewW / 2 - margin);
    const limY = Math.max(0, viewH / 2 - margin);
    let nextX = panX;
    let nextY = panY;
    if (ox > limX) nextX -= ox - limX;
    else if (ox < -limX) nextX -= ox + limX;
    if (oy > limY) nextY -= oy - limY;
    else if (oy < -limY) nextY -= oy + limY;
    return { panX: nextX, panY: nextY };
}

/**
 * Fraction of a picture rectangle. The rectangle is the transformed media
 * box (getBoundingClientRect already includes CSS zoom), so a tap maps to
 * the host pixel under the finger.
 */
export function pictureFraction(clientX, clientY, rect) {
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
    return {
        x: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)),
    };
}
