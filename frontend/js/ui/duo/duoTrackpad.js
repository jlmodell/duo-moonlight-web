/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): trackpad gestures, with no DOM. One finger moves the
 * pointer, a tap clicks, two fingers scroll or right-click, a hold drags.
 */

/**
 * @param {{holdMs?: number, tapSlop?: number, now?: () => number}} [opts]
 */
export function createTrackpadSession(opts = {}) {
    const holdMs = opts.holdMs || 380;
    const slop = opts.tapSlop || 10;
    const now = opts.now || (() => performance.now());
    /** @type {Map<number, {x: number, y: number, sx: number, sy: number}>} */
    const fingers = new Map();
    let maxFingers = 0;
    let moved = false;
    let dragging = false;
    let mode = null; // 'move' | 'scroll' | 'drag'
    let lastX = 0;
    let lastY = 0;

    const centroid = () => {
        let x = 0;
        let y = 0;
        for (const f of fingers.values()) {
            x += f.x;
            y += f.y;
        }
        const n = fingers.size || 1;
        return { x: x / n, y: y / n };
    };

    const down = (id, x, y) => {
        if (fingers.size === 0) {
            maxFingers = 0;
            moved = false;
            dragging = false;
            mode = null;
        }
        fingers.set(id, { x, y, sx: x, sy: y });
        maxFingers = Math.max(maxFingers, fingers.size);
        const c = centroid();
        lastX = c.x;
        lastY = c.y;
        if (fingers.size >= 2 && mode === 'move') mode = 'scroll';
        return [];
    };

    const move = (id, x, y) => {
        const f = fingers.get(id);
        if (!f) return [];
        f.x = x;
        f.y = y;
        const c = centroid();
        const dx = c.x - lastX;
        const dy = c.y - lastY;
        lastX = c.x;
        lastY = c.y;
        if (Math.hypot(x - f.sx, y - f.sy) > slop) moved = true;
        const actions = [];
        if (fingers.size >= 2) {
            mode = 'scroll';
            if (dx || dy) actions.push({ type: 'scroll', dx, dy });
            return actions;
        }
        if (mode === 'scroll') return actions;
        const age = now() - (f.downAt === undefined ? now() : f.downAt);
        if (!mode && age >= holdMs) {
            mode = 'drag';
            dragging = true;
            actions.push({ type: 'button', button: 1, down: true });
        } else if (moved && !mode) {
            mode = 'move';
        }
        if ((mode === 'move' || mode === 'drag') && (dx || dy)) {
            actions.push({ type: 'move', dx, dy });
        }
        return actions;
    };

    const up = (id) => {
        const f = fingers.get(id);
        if (!f) return [];
        fingers.delete(id);
        const actions = [];
        if (fingers.size > 0) return actions;
        if (dragging) {
            actions.push({ type: 'button', button: 1, down: false });
            dragging = false;
        } else if (!moved && maxFingers >= 2) {
            actions.push({ type: 'button', button: 3, down: true });
            actions.push({ type: 'button', button: 3, down: false });
        } else if (!moved && maxFingers === 1) {
            actions.push({ type: 'button', button: 1, down: true });
            actions.push({ type: 'button', button: 1, down: false });
        }
        mode = null;
        maxFingers = 0;
        moved = false;
        return actions;
    };

    const cancel = () => {
        const actions = [];
        if (dragging) actions.push({ type: 'button', button: 1, down: false });
        fingers.clear();
        dragging = false;
        mode = null;
        moved = false;
        maxFingers = 0;
        return actions;
    };

    return {
        down(id, x, y) {
            const actions = down(id, x, y);
            const f = fingers.get(id);
            if (f) f.downAt = now();
            return actions;
        },
        move(id, x, y) {
            const f = fingers.get(id);
            if (f && f.downAt === undefined) f.downAt = now();
            return move(id, x, y);
        },
        up,
        cancel,
    };
}

/**
 * Touches on the picture while the bottom panel is only the keyboard:
 * the finger is the pointer (absolute), a contact holds the left button,
 * two fingers scroll or right-click.
 * @param {{tapSlop?: number}} [opts]
 */
export function createAbsoluteSession(opts = {}) {
    const slop = opts.tapSlop || 12;
    const fingers = new Map();
    let maxFingers = 0;
    let moved = false;
    let leftDown = false;

    return {
        down(id, x, y) {
            if (fingers.size === 0) {
                maxFingers = 0;
                moved = false;
            }
            fingers.set(id, { x, y, sx: x, sy: y });
            maxFingers = Math.max(maxFingers, fingers.size);
            const actions = [];
            if (fingers.size === 1) {
                leftDown = true;
                actions.push({ type: 'abs', x, y });
                actions.push({ type: 'button', button: 1, down: true });
            } else if (leftDown) {
                leftDown = false;
                actions.push({ type: 'button', button: 1, down: false });
            }
            return actions;
        },
        move(id, x, y) {
            const f = fingers.get(id);
            if (!f) return [];
            const prevX = f.x;
            const prevY = f.y;
            f.x = x;
            f.y = y;
            if (Math.hypot(x - f.sx, y - f.sy) > slop) moved = true;
            if (fingers.size >= 2) {
                return [{ type: 'scroll', dx: x - prevX, dy: y - prevY }];
            }
            if (!leftDown) return [];
            return [{ type: 'abs', x, y }];
        },
        up(id) {
            if (!fingers.has(id)) return [];
            fingers.delete(id);
            const actions = [];
            if (fingers.size > 0) return actions;
            if (leftDown) {
                leftDown = false;
                actions.push({ type: 'button', button: 1, down: false });
            } else if (!moved && maxFingers >= 2) {
                actions.push({ type: 'button', button: 3, down: true });
                actions.push({ type: 'button', button: 3, down: false });
            }
            maxFingers = 0;
            moved = false;
            return actions;
        },
        cancel() {
            const actions = [];
            if (leftDown) actions.push({ type: 'button', button: 1, down: false });
            fingers.clear();
            leftDown = false;
            moved = false;
            maxFingers = 0;
            return actions;
        },
    };
}

/**
 * Scale a relative move. `gain` is the Duo trackpad multiplier (1 is the old
 * CSS-pixel speed). Acceleration lifts a flick and leaves a slow drag near
 * the base gain. Absolute touch positions are not passed through here.
 * @param {number} dx
 * @param {number} dy
 * @param {number} gain
 * @param {boolean} accelerate
 */
export function scalePointerDelta(dx, dy, gain, accelerate) {
    const g = Number.isFinite(gain) && gain > 0 ? gain : 1;
    let m = g;
    if (accelerate) {
        const speed = Math.hypot(dx, dy);
        m *= 1 + Math.min(1.5, speed / 16);
    }
    return { dx: dx * m, dy: dy * m };
}
