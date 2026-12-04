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
 * pointer. A quick tap is reported as a tap (the keyboard types it; it is
 * not a click). Two fingers scroll or right-click. A hold or a drag becomes
 * cursor movement and presses no button.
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
    let tracking = false;
    let mode = null; // 'move' | 'scroll'
    let lastX = 0;
    let lastY = 0;
    let lastMoveAt = 0;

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
            tracking = false;
            mode = null;
            lastMoveAt = 0;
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
        if (!mode && (age >= holdMs || moved)) {
            mode = 'move';
            if (!tracking) {
                tracking = true;
                actions.push({ type: 'tracking', on: true });
            }
        }
        if (mode === 'move' && (dx || dy)) {
            const t = now();
            const dt = lastMoveAt > 0 ? Math.max(1, t - lastMoveAt) : 16;
            lastMoveAt = t;
            actions.push({ type: 'move', dx, dy, dt });
        }
        return actions;
    };

    const up = (id) => {
        const f = fingers.get(id);
        if (!f) return [];
        fingers.delete(id);
        const actions = [];
        if (fingers.size > 0) return actions;
        if (tracking) {
            actions.push({ type: 'tracking', on: false });
            tracking = false;
        } else if (!moved && maxFingers >= 2) {
            actions.push({ type: 'button', button: 3, down: true });
            actions.push({ type: 'button', button: 3, down: false });
        } else if (!moved && maxFingers === 1) {
            actions.push({ type: 'tap', x: f.sx, y: f.sy });
        }
        mode = null;
        maxFingers = 0;
        moved = false;
        return actions;
    };

    const cancel = () => {
        const actions = [];
        if (tracking) actions.push({ type: 'tracking', on: false });
        fingers.clear();
        tracking = false;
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
        /** The stroke already moved before these fingers joined the session. */
        noteMoved() {
            moved = true;
        },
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
 * The picture as a touchscreen while the Duo panel is up.
 * A tap is a left click at that point. A long press, or a two-finger tap,
 * is a right click. A one-finger drag holds the left button and follows the
 * finger. A two-finger drag scrolls. Nothing here reads layout.
 * @param {{holdMs?: number, slop?: number, now?: () => number}} [opts]
 */
export function createStreamTouch(opts = {}) {
    const holdMs = opts.holdMs ?? 500;
    const slop = opts.slop ?? 14;
    const now =
        opts.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    /** @type {Map<number, {x: number, y: number, sx: number, sy: number}>} */
    const fingers = new Map();
    let maxFingers = 0;
    let moved = false;
    let scrolled = false;
    let rightSent = false;
    let dragging = false;
    let start = null;
    let downAt = 0;
    let lastMid = null;

    const click = (button, x, y) => [
        { type: 'abs', x, y },
        { type: 'button', button, down: true },
        { type: 'button', button, down: false },
    ];
    const mid = () => {
        let x = 0;
        let y = 0;
        for (const f of fingers.values()) {
            x += f.x;
            y += f.y;
        }
        const n = fingers.size || 1;
        return { x: x / n, y: y / n };
    };

    return {
        down(id, x, y) {
            if (fingers.size === 0) {
                maxFingers = 0;
                moved = false;
                scrolled = false;
                rightSent = false;
                dragging = false;
                start = { x, y };
                downAt = now();
                lastMid = null;
            }
            fingers.set(id, { x, y, sx: x, sy: y });
            maxFingers = Math.max(maxFingers, fingers.size);
            if (fingers.size >= 2) lastMid = mid();
            if (fingers.size >= 2 && dragging) {
                dragging = false;
                return [{ type: 'button', button: 1, down: false }];
            }
            return [];
        },
        move(id, x, y) {
            const f = fingers.get(id);
            if (!f) return [];
            f.x = x;
            f.y = y;
            if (Math.hypot(x - f.sx, y - f.sy) > slop) moved = true;
            if (fingers.size >= 2) {
                const here = mid();
                const dx = lastMid ? here.x - lastMid.x : 0;
                const dy = lastMid ? here.y - lastMid.y : 0;
                lastMid = here;
                if (!moved) return [];
                scrolled = true;
                if (!dx && !dy) return [];
                return [{ type: 'scroll', dx, dy }];
            }
            if (rightSent || !moved) return [];
            if (!dragging) {
                dragging = true;
                return [
                    { type: 'abs', x, y },
                    { type: 'button', button: 1, down: true },
                ];
            }
            return [{ type: 'abs', x, y }];
        },
        /** A still finger that has been down for holdMs is a right click. */
        hold() {
            if (fingers.size !== 1 || moved || rightSent || dragging || !start) return [];
            if (now() - downAt < holdMs) return [];
            rightSent = true;
            return click(3, start.x, start.y);
        },
        up(id) {
            if (!fingers.has(id)) return [];
            const f = fingers.get(id);
            fingers.delete(id);
            if (fingers.size > 0) {
                lastMid = mid();
                return [];
            }
            const actions = [];
            if (dragging) {
                actions.push({ type: 'button', button: 1, down: false });
            } else if (!rightSent && !scrolled && maxFingers >= 2 && !moved) {
                actions.push(...click(3, f.x, f.y));
            } else if (!rightSent && !scrolled && maxFingers < 2 && !moved && start) {
                actions.push(...click(1, start.x, start.y));
            }
            dragging = false;
            maxFingers = 0;
            return actions;
        },
        cancel() {
            const actions = [];
            if (dragging) actions.push({ type: 'button', button: 1, down: false });
            fingers.clear();
            dragging = false;
            maxFingers = 0;
            return actions;
        },
    };
}

/**
 * Scale a relative move. `gain` is the Duo trackpad multiplier (1 is the old
 * CSS-pixel speed). Acceleration uses finger speed in px/ms, so a slow drag
 * stays near the base gain and a flick goes further. Per-event distance is
 * the wrong input: a touch event is only a few pixels, and distance/16 is ~0.
 * Absolute touch positions are not passed through here.
 * @param {number} dx
 * @param {number} dy
 * @param {number} gain
 * @param {boolean} accelerate
 * @param {number} [dtMs] milliseconds since the previous sample
 */
export function scalePointerDelta(dx, dy, gain, accelerate, dtMs = 16) {
    const g = Number.isFinite(gain) && gain > 0 ? gain : 1;
    let m = g;
    if (accelerate) {
        const dt = dtMs > 0 ? dtMs : 16;
        const speed = Math.hypot(dx, dy) / dt;
        m *= 1 + Math.min(1.5, speed / 0.5);
    }
    return { dx: dx * m, dy: dy * m };
}

/**
 * Keep the fractional part of a scaled delta. The host's mouse packet stores
 * a short, and anything under 1px is dropped, so a slow finger never moves
 * until the leftover counts add up to a whole pixel.
 * @param {{x: number, y: number}} carry
 * @param {number} dx
 * @param {number} dy
 */
export function takeWholeCounts(carry, dx, dy) {
    const x = (carry.x || 0) + dx;
    const y = (carry.y || 0) + dy;
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    carry.x = x - ix;
    carry.y = y - iy;
    return { dx: ix, dy: iy };
}
