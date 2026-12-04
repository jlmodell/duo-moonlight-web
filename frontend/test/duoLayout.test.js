/*
 * MoonlightWeb — TNR suite. Copyright (C) 2026 Bruno Martin.
 * GPLv3 — see repository LICENSE.
 *
 * Duo layout: unfolded split, the size Auto asks for, the keyboard, the
 * trackpad and the bottom-half pad.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PAD, TouchPadState, stickFromFinger } from '../js/stream/TouchPadState.js';
import { GamepadManager } from '../js/stream/GamepadManager.js';
import {
    cycleDuoForce,
    DUO_SPLIT_NUDGE,
    duoAutoSize,
    duoPadIds,
    duoPaneDeviceSize,
    duoPanes,
    syncDuoViewport,
    duoSplitActive,
    estimateHeaderCss,
    evenDevicePx,
    isUnfoldedDuo,
    layoutDuoPad,
    measureDuoPane,
    readDuoMode,
    triggerLevel,
    writeDuoMode,
} from '../js/ui/duo/duoLayout.js';
import { createStreamTouch, scalePointerDelta, takeWholeCounts } from '../js/ui/duo/duoTrackpad.js';
import { createPictureZoom, panToFollow, pictureFraction } from '../js/ui/duo/duoZoom.js';
import { isStreamDropError } from '../js/stream/ConnectionLost.js';
import {
    clampTrackGain,
    qualityPatchFromForm,
    readTrackSettings,
    writeTrackSettings,
} from '../js/ui/duo/duoSettings.js';
import {
    keyboardKeyCodes,
    keyboardRows,
    modFlags,
    releaseLatched,
    stepModifier,
} from '../js/ui/duo/duoKeys.js';
import { createAbsoluteSession, createTrackpadSession } from '../js/ui/duo/duoTrackpad.js';
import { DuoPadInput } from '../js/ui/duo/DuoPad.js';
import { DuoKeyboard } from '../js/ui/duo/DuoKeyboard.js';
import { DuoPadView } from '../js/ui/duo/DuoPad.js';
import {
    applyPadLayout,
    capturePadLayout,
    moveControls,
    padLayoutBucket,
    readPadStore,
    resizeControls,
    snapCenter,
} from '../js/ui/duo/duoPadEdit.js';
import { DuoPanel } from '../js/ui/duo/DuoPanel.js';

function memory() {
    const m = new Map();
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
    };
}

describe('unfolded Duo detection', () => {
    it('treats a 393×546 portrait as unfolded and a phone or a landscape as not', () => {
        expect(isUnfoldedDuo(393, 546)).toBe(true);
        expect(duoSplitActive({ width: 393, height: 546 })).toBe(true);
        // Folded: an ordinary tall phone.
        expect(duoSplitActive({ width: 390, height: 844 })).toBe(false);
        expect(duoSplitActive({ width: 280, height: 606 })).toBe(false);
        // Held sideways: the existing full-screen overlay.
        expect(duoSplitActive({ width: 546, height: 393 })).toBe(false);
        expect(duoSplitActive({ width: 844, height: 390, force: 'on' })).toBe(false);
    });

    it('lets a manual toggle force the split in portrait and turn it off', () => {
        expect(duoSplitActive({ width: 390, height: 844, force: 'on' })).toBe(true);
        expect(duoSplitActive({ width: 393, height: 546, force: 'off' })).toBe(false);
        expect(cycleDuoForce('auto')).toBe('on');
        expect(cycleDuoForce('on')).toBe('off');
        expect(cycleDuoForce('off')).toBe('auto');
    });

    it('remembers the bottom panel', () => {
        const store = memory();
        expect(readDuoMode(store)).toBe('touch');
        writeDuoMode(store, 'pad');
        expect(readDuoMode(store)).toBe('pad');
        writeDuoMode(store, 'nope');
        expect(readDuoMode(store)).toBe('pad');
    });
});

describe('Auto resolution for the top pane', () => {
    it('rounds the pane to the nearest even device pixels', () => {
        expect(evenDevicePx(393, 3)).toBe(1180);
        expect(evenDevicePx(225, 3)).toBe(676);
        expect(evenDevicePx(1, 1)).toBe(2);
    });

    it('asks for the top pane, taller than half, and only when Auto is split', () => {
        expect(estimateHeaderCss(0)).toBe(48);
        const panes = duoPanes({ width: 393, height: 546, header: 48 });
        const panel = 546 / 2 - DUO_SPLIT_NUDGE;
        expect(panes.panel.height).toBe(panel);
        expect(panes.video).toEqual({ width: 393, height: 546 - panel });
        expect(panes.video.height).toBeGreaterThan(546 / 2);
        // The floating header does not consume a row.
        expect(panes.video.height + panes.panel.height).toBe(546);
        const px = duoPaneDeviceSize(panes.video.width, panes.video.height, 3);
        expect(px).toEqual({ width: 1180, height: evenDevicePx(panes.video.height, 3) });
        const asked = duoAutoSize('auto', px);
        expect(asked).toMatchObject({
            height: px.height,
            aspect: px.width + ':' + px.height,
            matchDisplay: true,
            allowUpscale: true,
            followsScreen: true,
        });
        expect(duoAutoSize('fixed', px)).toBeNull();
        expect(duoAutoSize('auto', null)).toBeNull();
    });

    it('measures the live viewport when the split is on', () => {
        const store = memory();
        const win = {
            innerWidth: 393,
            innerHeight: 546,
            devicePixelRatio: 3,
            document,
            getComputedStyle: window.getComputedStyle.bind(window),
        };
        const panes = duoPanes({ width: 393, height: 546 });
        expect(measureDuoPane(win, store)).toEqual({
            width: evenDevicePx(panes.video.width, 3),
            height: evenDevicePx(panes.video.height, 3),
        });
        store.setItem('mw_duo_force', 'off');
        expect(measureDuoPane(win, store)).toBeNull();
    });
});

describe('visible viewport', () => {
    it('pins the overlay when the glass is shorter or shifted, and lets 100dvh track when they match', () => {
        const el = document.createElement('div');
        expect(syncDuoViewport(el, { height: 800, offsetTop: 0 }, 900)).toEqual({
            pinned: true,
            top: 0,
            height: 800,
        });
        expect(el.style.height).toBe('800px');
        expect(el.style.top).toBe('0px');
        expect(el.style.bottom).toBe('auto');

        expect(syncDuoViewport(el, { height: 700, offsetTop: 40 }, 900)).toEqual({
            pinned: true,
            top: 40,
            height: 700,
        });
        expect(el.style.top).toBe('40px');
        expect(el.style.height).toBe('700px');

        expect(syncDuoViewport(el, { height: 900, offsetTop: 0 }, 900)).toEqual({
            pinned: false,
            top: 0,
            height: 0,
        });
        expect(el.style.height).toBe('');
        expect(el.style.top).toBe('');
        expect(el.style.bottom).toBe('');
        expect(syncDuoViewport(null, { height: 10, offsetTop: 0 }, 10).pinned).toBe(false);
    });
});

describe('bottom-half Xbox pad', () => {
    it('places the mockup on a Duo-sized pane and keeps every shape apart', () => {
        const layout = layoutDuoPad({ width: 1024, height: 494 });
        const byId = Object.fromEntries(layout.controls.map((c) => [c.id, c]));
        for (const id of duoPadIds()) expect(byId[id]).toBeTruthy();
        expect(byId.lt.kind).toBe('trigger');
        expect(byId.guide.button).toBe(PAD.GUIDE);
        expect(byId.view.button).toBe(PAD.VIEW);
        expect(byId.menu.button).toBe(PAD.MENU);
        expect(byId.l3.buttons).toContain(PAD.L3);
        const at = (c, x, y) => {
            expect(c.cx ?? c.restX).toBeCloseTo((x / 100) * 1024, 0);
            expect(c.cy ?? c.restY).toBeCloseTo((y / 100) * 494, 0);
        };
        at(byId.lb, 32.5, 8.5);
        at(byId.lt, 12, 8.5);
        at(byId.rb, 67.5, 8.5);
        at(byId.rt, 88, 8.5);
        at(byId.guide, 50, 36);
        at(byId.xbox, 50, 58);
        at(byId.view, 35, 28);
        at(byId.menu, 63, 26);
        at(byId['stick-left'], 16, 38);
        at(byId['stick-right'], 66, 72);
        at(byId.dpad, 32, 76);
        at(byId.l3, 5.6, 56);
        at(byId.r3, 80, 88);
        expect(layout.controls.some((c) => c.kind === 'trackpad')).toBe(false);
        expect(layout.shells).toHaveLength(2);
        expect(byId.lt.kind).toBe('trigger');
        expect(byId.lt.pill).toBe(true);
        expect(byId.guide.button).toBe(PAD.GUIDE);
        expect(byId.xbox.button).toBe(PAD.GUIDE);
        expect(byId.xbox.orb).toBe(true);
        expect(byId.menu.label).toBe('MENU');
        expect(byId['stick-left'].radius * 2).toBeCloseTo(1024 * 0.15, 0);
        expect(byId.a.r * 2).toBeCloseTo(1024 * 0.082, 0);
        expect(byId.dpad.shape).toBe('ring');
        expect(byId.dpad.key).toBeCloseTo(1024 * 0.078, 0);
        expect(byId.dpad.key).toBeGreaterThan(byId.a.r * 2 * 0.9);
        expect(byId.dpad.gap).toBeGreaterThan(0);
        const leftShell = layout.shells[0];
        const rightShell = layout.shells[1];
        expect(byId.guide.x).toBeGreaterThan(leftShell.x + leftShell.w + 8);
        expect(byId.guide.x + byId.guide.w).toBeLessThan(rightShell.x - 8);
        expect(byId.xbox.cx - byId.xbox.r).toBeGreaterThan(leftShell.x + leftShell.w + 8);
        expect(byId.xbox.y).toBeGreaterThan(byId.guide.y + byId.guide.h);
        const stickRight = byId['stick-right'].restX + byId['stick-right'].radius;
        expect(byId.a.cx - byId.a.r).toBeGreaterThan(stickRight);
        assertPadClear(layout, 1024, 494);
        const phone = layoutDuoPad({ width: 390, height: 200 });
        const phonePad = phone.controls.find((c) => c.id === 'dpad');
        expect(phonePad.gap).toBeGreaterThan(0);
        expect(phonePad.key).toBeLessThan(byId.dpad.key);
        assertPadClear(phone, 390, 200);
    });

    it('keeps the sticks the same size and mirrors the shoulders', () => {
        const layout = layoutDuoPad({ width: 1024, height: 494 });
        const byId = Object.fromEntries(layout.controls.map((c) => [c.id, c]));
        expect(byId['stick-left'].radius).toBeCloseTo(byId['stick-right'].radius, 1);
        expect(byId.lb.cx).toBeCloseTo(1024 - byId.rb.cx, 0);
        expect(byId.lt.cx).toBeCloseTo(1024 - byId.rt.cx, 0);
        expect(byId['stick-right'].restX).toBeLessThan(1024 * 0.75);
    });

    it('moves a stick and a face button together, and the d-pad ring still diagonals', () => {
        const layout = layoutDuoPad({ width: 1024, height: 494 });
        const state = new TouchPadState();
        const pad = new DuoPadInput(state, layout);
        const stick = layout.controls.find((c) => c.id === 'stick-left');
        const a = layout.controls.find((c) => c.id === 'a');
        const up = layout.controls.find((c) => c.id === 'dpad');
        pad.down(1, stick.restX, stick.restY);
        pad.down(2, a.cx, a.cy);
        pad.move(1, stick.restX + stick.radius, stick.restY);
        expect(state.axes[0]).toBeGreaterThan(0.5);
        expect(state.buttons[PAD.A].pressed).toBe(true);
        const off = up.key / 2 + up.gap / 2;
        pad.down(4, up.cx, up.cy - off);
        expect(state.buttons[PAD.UP].pressed).toBe(true);
        expect(state.buttons[PAD.RIGHT].pressed).toBe(false);
        pad.down(5, up.cx, up.cy);
        expect(state.buttons[PAD.DOWN].pressed).toBe(false);
        pad.up(4);
        pad.up(5);
        const diag = off * 0.92;
        pad.down(6, up.cx + diag / Math.SQRT2, up.cy - diag / Math.SQRT2);
        expect(state.buttons[PAD.UP].pressed).toBe(true);
        expect(state.buttons[PAD.RIGHT].pressed).toBe(true);
    });

    it('holds a stick and a face button at the same time, and feathers LT', () => {
        const layout = layoutDuoPad({ width: 393, height: 220 });
        const state = new TouchPadState();
        const pad = new DuoPadInput(state, layout);
        const stick = layout.controls.find((c) => c.id === 'stick-left');
        const a = layout.controls.find((c) => c.id === 'a');
        const lt = layout.controls.find((c) => c.id === 'lt');
        pad.down(1, stick.restX, stick.restY);
        pad.down(2, a.cx, a.cy);
        pad.move(1, stick.restX + stick.radius, stick.restY);
        pad.down(3, lt.x + lt.w / 2, lt.y + lt.h - 1);
        expect(state.buttons[PAD.A].pressed).toBe(true);
        expect(state.axes[0]).toBeGreaterThan(0.5);
        expect(state.buttons[PAD.LT].value).toBe(1);
        pad.up(2);
        expect(state.buttons[PAD.A].pressed).toBe(false);
        expect(state.axes[0]).toBeGreaterThan(0.5);
        pad.up(3);
        expect(state.buttons[PAD.LT].value).toBe(0);
        pad.cancel();
        expect(state.axes[0]).toBe(0);
    });

    it('reaches the host as an Xbox pad through GamepadManager', () => {
        const send = vi.fn();
        const gm = new GamepadManager(send);
        gm.start();
        const state = new TouchPadState();
        gm.attachVirtual(state);
        state.setAnalog(PAD.RT, 0.5);
        gm.pokeVirtual();
        const snap = send.mock.calls.map((c) => c[0]).filter((m) => m.type === 'gamepad');
        expect(snap.at(-1).rt).toBe(128);
        gm.stop();
    });
});

describe('trackpad gestures', () => {
    it('moves, clicks, right-clicks, scrolls and drags', () => {
        let t = 0;
        const s = createTrackpadSession({ now: () => t, holdMs: 400, tapSlop: 8 });
        s.down(1, 0, 0);
        t = 10;
        expect(s.move(1, 30, 0)).toEqual([
            { type: 'tracking', on: true },
            { type: 'move', dx: 30, dy: 0, dt: 16 },
        ]);
        expect(s.up(1)).toEqual([{ type: 'tracking', on: false }]);

        s.down(1, 4, 6);
        expect(s.up(1)).toEqual([{ type: 'tap', x: 4, y: 6 }]);

        s.down(1, 0, 0);
        s.down(2, 20, 0);
        expect(s.up(1)).toEqual([]);
        expect(s.up(2)).toEqual([
            { type: 'button', button: 3, down: true },
            { type: 'button', button: 3, down: false },
        ]);

        s.down(1, 0, 0);
        s.down(2, 20, 0);
        const scroll = s.move(2, 20, 40);
        expect(scroll[0]).toMatchObject({ type: 'scroll' });
        expect(scroll[0].dy).toBeGreaterThan(0);
        s.cancel();

        const drag = createTrackpadSession({ now: () => t, holdMs: 400, tapSlop: 8 });
        t = 0;
        drag.down(1, 0, 0);
        t = 500;
        const started = drag.move(1, 0, 24);
        expect(started[0]).toEqual({ type: 'tracking', on: true });
        expect(started.some((a) => a.type === 'move')).toBe(true);
        expect(started.some((a) => a.type === 'button')).toBe(false);
        expect(drag.up(1)).toEqual([{ type: 'tracking', on: false }]);
    });

    it('treats the picture as a touchscreen', () => {
        let t = 0;
        const s = createStreamTouch({ now: () => t, holdMs: 500, slop: 14 });
        s.down(1, 10, 20);
        t = 40;
        expect(s.up(1)).toEqual([
            { type: 'abs', x: 10, y: 20 },
            { type: 'button', button: 1, down: true },
            { type: 'button', button: 1, down: false },
        ]);
        t = 0;
        s.down(1, 10, 20);
        t = 500;
        expect(s.hold()).toEqual([
            { type: 'abs', x: 10, y: 20 },
            { type: 'button', button: 3, down: true },
            { type: 'button', button: 3, down: false },
        ]);
        expect(s.up(1)).toEqual([]);
        s.down(1, 0, 0);
        const drag = s.move(1, 30, 8);
        expect(drag).toEqual([
            { type: 'abs', x: 30, y: 8 },
            { type: 'button', button: 1, down: true },
        ]);
        expect(s.move(1, 40, 12)).toEqual([{ type: 'abs', x: 40, y: 12 }]);
        expect(s.up(1)).toEqual([{ type: 'button', button: 1, down: false }]);
        s.down(1, 0, 0);
        s.down(2, 20, 0);
        expect(s.up(2)).toEqual([]);
        expect(s.up(1)).toEqual([
            { type: 'abs', x: 0, y: 0 },
            { type: 'button', button: 3, down: true },
            { type: 'button', button: 3, down: false },
        ]);
        s.down(1, 0, 0);
        s.down(2, 40, 0);
        const scroll = s.move(2, 40, 30);
        expect(scroll[0]).toMatchObject({ type: 'scroll' });
        expect(scroll[0].dy).toBeGreaterThan(0);
        expect(scroll.some((a) => a.type === 'abs')).toBe(false);
    });

    it('maps a finger on the picture to an absolute press', () => {
        const s = createAbsoluteSession();
        expect(s.down(1, 10, 20)).toEqual([
            { type: 'abs', x: 10, y: 20 },
            { type: 'button', button: 1, down: true },
        ]);
        expect(s.move(1, 12, 40)).toEqual([{ type: 'abs', x: 12, y: 40 }]);
        expect(s.up(1)).toEqual([{ type: 'button', button: 1, down: false }]);
    });
});

describe('laptop keyboard', () => {
    it('has a number row, modifiers, arrows and an Fn layer of F-keys', () => {
        const codes = keyboardKeyCodes();
        for (const vk of [
            0x1b, 0x09, 0x0d, 0x08, 0x20, 0x10, 0x11, 0x5b, 0x12, 0x25, 0x26, 0x27, 0x28,
        ]) {
            expect(codes.has(vk)).toBe(true);
        }
        for (let n = 1; n <= 12; n++) expect(codes.has(0x6f + n)).toBe(true);
        const number = keyboardRows(false).find((r) => r.id === 'number');
        expect(number.keys.map((k) => k.label)).toContain('1');
        const fn = keyboardRows(true).find((r) => r.id === 'number');
        expect(fn.keys.map((k) => k.label)).toContain('F12');
        expect(stepModifier('off', 'down').state).toBe('held');
        expect(stepModifier('held', 'up', { quick: true }).state).toBe('latched');
        expect(stepModifier('latched', 'down', { doubleTap: true }).state).toBe('locked');
        const mods = { shift: 'latched', ctrl: 'held', alt: 'off', meta: 'locked' };
        expect(modFlags(mods).shiftKey).toBe(true);
        expect(releaseLatched(mods)).toEqual(['shift']);
        expect(mods.ctrl).toBe('held');
        expect(mods.meta).toBe('locked');
    });

    it('sends a real key, and a latched Shift applies to the next letter', () => {
        const sent = [];
        const host = document.createElement('div');
        document.body.appendChild(host);
        const kb = new DuoKeyboard(host, (msg) => sent.push(msg));
        kb.mount();
        const shift = host.querySelector('[data-mod="shift"]');
        const a = host.querySelector('[data-char="a"]');
        const ptr = (type, id) => {
            const ev = new MouseEvent(type, { bubbles: true });
            Object.defineProperty(ev, 'pointerId', { value: id });
            return ev;
        };
        shift.dispatchEvent(ptr('pointerdown', 1));
        shift.dispatchEvent(ptr('pointerup', 1));
        sent.length = 0;
        a.dispatchEvent(ptr('pointerdown', 2));
        a.dispatchEvent(ptr('pointerup', 2));
        const down = sent.find((m) => m.type === 'keydown' && m.keyCode === 0x41);
        expect(down).toMatchObject({ shiftKey: true, char: 'A', chord: true });
        expect(sent.some((m) => m.type === 'keyup' && m.keyCode === 0x10)).toBe(true);
        kb.destroy();
        host.remove();
    });

    it('types a short tap and tracks a drag without typing it', () => {
        const sent = [];
        const gestures = [];
        const host = document.createElement('div');
        document.body.appendChild(host);
        const kb = new DuoKeyboard(
            host,
            (msg) => sent.push(msg),
            (actions) => gestures.push(...actions),
        );
        kb.mount();
        const a = host.querySelector('[data-char="a"]');
        const ptr = (type, id, x, y) => {
            const ev = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
            Object.defineProperty(ev, 'pointerId', { value: id });
            return ev;
        };
        a.dispatchEvent(ptr('pointerdown', 1, 10, 10));
        a.dispatchEvent(ptr('pointerup', 1, 12, 11));
        expect(sent.some((m) => m.type === 'keydown' && m.keyCode === 0x41)).toBe(true);
        expect(gestures).toEqual([]);
        sent.length = 0;
        a.dispatchEvent(ptr('pointerdown', 2, 10, 10));
        a.dispatchEvent(ptr('pointermove', 2, 40, 10));
        expect(sent).toEqual([]);
        expect(gestures).toEqual([]);
        expect(host.querySelector('.duo-kb').classList.contains('is-tracking')).toBe(false);
        kb.destroy();
        host.remove();

        const store = memory();
        store.setItem('mw_duo_swipe', '0');
        const host2 = document.createElement('div');
        document.body.appendChild(host2);
        const tracked = [];
        const kb2 = new DuoKeyboard(
            host2,
            () => {},
            (actions) => tracked.push(...actions),
            { storage: store },
        );
        kb2.mount();
        const b = host2.querySelector('[data-char="a"]');
        b.dispatchEvent(ptr('pointerdown', 3, 10, 10));
        b.dispatchEvent(ptr('pointermove', 3, 40, 10));
        expect(tracked.some((action) => action.type === 'move')).toBe(true);
        expect(host2.querySelector('.duo-kb').classList.contains('is-tracking')).toBe(true);
        kb2.destroy();
        host2.remove();
    });
});

describe('picture zoom and a dropped stream', () => {
    it('pinches, pans, and resets on a two-finger double tap', () => {
        let t = 0;
        const z = createPictureZoom({ now: () => t, max: 4 });
        z.down(1, 0, 0);
        expect(z.down(2, 100, 0)).toBe(true);
        z.move(2, 200, 0);
        expect(z.state.zoom).toBeGreaterThan(1);
        expect(z.state.zoom).toBeLessThanOrEqual(4);
        const before = z.state.panX;
        z.move(1, 0, 30);
        expect(z.state.panY).not.toBe(before);
        z.up(1);
        z.up(2);
        t = 100;
        z.down(1, 0, 0);
        z.down(2, 40, 0);
        z.up(1);
        expect(z.up(2)).toBe(false);
        t = 200;
        z.down(1, 0, 0);
        z.down(2, 40, 0);
        z.up(1);
        expect(z.up(2)).toBe(true);
        expect(z.state.zoom).toBe(1);
        const followed = panToFollow({ x: 1800, y: 200 }, 1920, 1080, 400, 300, 2, 0, 0);
        expect(followed.panX).toBeLessThan(0);
        expect(pictureFraction(50, 25, { left: 0, top: 0, width: 100, height: 100 })).toEqual({
            x: 0.5,
            y: 0.25,
        });
    });

    it('reads a PIN refusal as a dropped stream while the host is still paired', () => {
        const pin = { message: 'HTTP 401: PIN is not entered' };
        expect(isStreamDropError(pin, { isPaired: true })).toBe(true);
        expect(isStreamDropError(pin, { isPaired: false })).toBe(false);
        expect(isStreamDropError({ responseBody: { code: 'connection_lost' } })).toBe(true);
        expect(isStreamDropError({ message: 'Launch failed' }, { isPaired: true })).toBe(false);
    });
});

describe('pad editor', () => {
    it('keeps a saved d-pad, and an older save keeps the old button ratio', () => {
        const base = layoutDuoPad({ width: 720, height: 424 });
        const dpad = base.controls.find((c) => c.id === 'dpad');
        const saved = capturePadLayout(base, 720, 424);
        const again = applyPadLayout(base, saved, 720, 424);
        const back = again.controls.find((c) => c.id === 'dpad');
        expect(back.arm).toBeCloseTo(dpad.arm, 1);
        expect(back.w).toBeCloseTo(dpad.w, 1);
        const legacy = applyPadLayout(
            base,
            { controls: { dpad: { cx: dpad.cx / 720, cy: dpad.cy / 424, d: dpad.w / 720 } } },
            720,
            424,
        );
        const old = legacy.controls.find((c) => c.id === 'dpad');
        expect(old.w).toBeCloseTo(dpad.w, 1);
        expect(old.arm / old.w).toBeCloseTo(0.34, 2);
    });

    it('snaps a centre to the grid and to the mirror of another control', () => {
        const others = [{ cx: 255, cy: 160, w: 58, h: 58 }];
        const raw = snapCenter(136, 90, { w: 58, h: 58 }, others, 393, 196);
        expect(raw.cx).toBe(393 - 255);
        expect(raw.guides.some((g) => g.kind === 'mirror' && g.axis === 'x')).toBe(true);
        const grid = snapCenter(14, 14, { w: 20, h: 20 }, [], 393, 196);
        expect(grid.cx).toBe(10);
        expect(grid.cy).toBe(10);
    });

    it('keeps a fractional layout across a small size change, and snaps a resize', () => {
        const base = layoutDuoPad({ width: 393, height: 196 });
        const store = memory();
        const moved = moveControls(base, ['stick-left'], 12, 0, 393, 196, false);
        const captured = capturePadLayout(moved.layout, 393, 196);
        store.setItem(
            'mw_duo_pad_layout',
            JSON.stringify({
                v: 1,
                snap: true,
                opacity: 1,
                layouts: { [padLayoutBucket(393, 196)]: captured },
            }),
        );
        const again = applyPadLayout(
            layoutDuoPad({ width: 400, height: 200 }),
            readPadStore(store).layouts[padLayoutBucket(393, 196)],
            400,
            200,
        );
        const left = again.controls.find((c) => c.id === 'stick-left');
        const savedCx = moved.layout.controls.find((c) => c.id === 'stick-left').restX / 393;
        expect(left.restX / 400).toBeCloseTo(savedCx, 2);
        const grown = resizeControls(base, ['a'], 47, 393, 196, true);
        const a = grown.layout.controls.find((c) => c.id === 'a');
        expect(a.r * 2).toBe(50);
    });

    it('edits the pad without sending a button, then Done keeps it', () => {
        const host = document.createElement('div');
        host.style.width = '393px';
        host.style.height = '196px';
        document.body.appendChild(host);
        const state = new TouchPadState();
        const changes = [];
        const store = memory();
        const view = new DuoPadView(host, state, {
            storage: store,
            onChanged: () => changes.push(state.buttons.some((b) => b && b.pressed)),
        });
        view.mount();
        const layer = host.querySelector('.duo-pad-layer');
        layer.getBoundingClientRect = () => ({
            width: 393,
            height: 196,
            left: 0,
            top: 0,
            right: 393,
            bottom: 196,
        });
        view.relayout();
        const layout = layoutDuoPad({ width: 393, height: 196 });
        const a = layout.controls.find((c) => c.id === 'a');
        const fire = (type, id, x, y) => {
            const ev = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
            Object.defineProperty(ev, 'pointerId', { value: id });
            Object.defineProperty(ev, 'buttons', { value: type === 'pointerup' ? 0 : 1 });
            layer.dispatchEvent(ev);
        };
        view.startEdit();
        expect(host.querySelector('.duo-pad-toolbar')).toBeTruthy();
        expect(host.querySelector('.duo-pad-done')).toBeTruthy();
        fire('pointerdown', 1, a.cx, a.cy);
        fire('pointermove', 1, a.cx + 30, a.cy);
        expect(state.buttons[PAD.A].pressed).toBe(false);
        expect(changes.every((pressed) => pressed === false)).toBe(true);
        host.querySelector('.duo-pad-done').dispatchEvent(
            new MouseEvent('pointerdown', { bubbles: true }),
        );
        expect(view.editing).toBe(false);
        const saved = readPadStore(store);
        expect(saved.layouts[padLayoutBucket(393, 196)].controls.a).toBeTruthy();
        expect(saved.snap).toBe(true);
        view.destroy();
        host.remove();
    });

    it('moves a stick without reading layout on every move, and sends no absolute point', () => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        const state = new TouchPadState();
        const changes = [];
        const actions = [];
        const view = new DuoPadView(host, state, {
            storage: memory(),
            onChanged: () => changes.push(1),
            onTrack: (list) => actions.push(...list),
        });
        view.mount();
        const layer = host.querySelector('.duo-pad-layer');
        let reads = 0;
        layer.getBoundingClientRect = () => {
            reads += 1;
            return {
                width: 393,
                height: 196,
                left: 0,
                top: 0,
                right: 393,
                bottom: 196,
            };
        };
        view.relayout();
        reads = 0;
        const stick = layoutDuoPad({ width: 393, height: 196 }).controls.find(
            (c) => c.id === 'stick-left',
        );
        const fire = (type, x, y) => {
            const ev = new MouseEvent(type, {
                bubbles: true,
                cancelable: true,
                clientX: x,
                clientY: y,
            });
            Object.defineProperty(ev, 'pointerId', { value: 7 });
            Object.defineProperty(ev, 'pointerType', { value: 'touch' });
            Object.defineProperty(ev, 'buttons', { value: type === 'pointerup' ? 0 : 1 });
            layer.dispatchEvent(ev);
        };
        fire('pointerdown', stick.restX, stick.restY);
        fire('pointermove', stick.restX + 12, stick.restY + 4);
        fire('pointermove', stick.restX + 20, stick.restY + 9);
        fire('pointerup', stick.restX + 20, stick.restY + 9);
        expect(reads).toBe(1);
        expect(actions.some((a) => a.type === 'abs')).toBe(false);
        expect(actions.some((a) => a.type === 'move')).toBe(false);
        const a = layoutDuoPad({ width: 393, height: 196 }).controls.find((c) => c.id === 'a');
        fire('pointerdown', a.cx, a.cy);
        expect(state.buttons[PAD.A].pressed).toBe(true);
        expect(changes.length).toBeGreaterThan(0);
        view.destroy();
        host.remove();
    });
});

describe('bottom panel', () => {
    let root;

    beforeEach(() => {
        root = document.createElement('div');
        root.className = 'stream-overlay';
        document.body.appendChild(root);
    });
    afterEach(() => {
        root.remove();
    });

    it('swaps modes with one tap and tells the pad owner', () => {
        const modes = [];
        let pad = null;
        const panel = new DuoPanel(root, {
            mode: 'keys',
            sendKey: () => {},
            move: () => {},
            button: () => {},
            wheel: () => {},
            abs: () => {},
            onMode: (mode) => modes.push(mode),
            onPad: (state) => {
                pad = state;
            },
        });
        panel.mount();
        expect(root.querySelector('.duo-clicks')).toBeNull();
        expect(root.querySelector('.duo-kb')).toBeTruthy();
        expect(root.querySelector('.duo-stream-touch')).toBeTruthy();
        root.querySelector('[data-mode="pad"]').dispatchEvent(
            new MouseEvent('pointerdown', { bubbles: true }),
        );
        expect(panel.mode).toBe('pad');
        expect(modes).toEqual(['pad']);
        expect(pad).toBeTruthy();
        expect(root.querySelector('.duo-pad-host')).toBeTruthy();
        expect(root.querySelector('.duo-clicks')).toBeNull();
        root.querySelector('[data-mode="touch"]').dispatchEvent(
            new MouseEvent('pointerdown', { bubbles: true }),
        );
        expect(panel.mode).toBe('touch');
        expect(root.querySelector('.duo-kb')).toBeNull();
        expect(root.querySelector('.duo-controller')).toBeTruthy();
        expect(root.classList.contains('is-stream-touch')).toBe(true);
        expect(pad).toBeNull();
        const picture = document.createElement('div');
        const area = document.createElement('div');
        area.appendChild(picture);
        root.appendChild(area);
        const abs = [];
        const buttons = [];
        panel.destroy();
        const touch = new DuoPanel(root, {
            mode: 'pad',
            sendKey: () => {},
            move: () => {},
            button: (b, down) => buttons.push([b, down]),
            wheel: () => {},
            abs: (x, y) => abs.push([x, y]),
            onMode: () => {},
            onPad: () => {},
        });
        touch.mount();
        touch.bindPicture(picture);
        const ptr = (type, id, x, y) => {
            const ev = new MouseEvent(type, {
                bubbles: true,
                cancelable: true,
                clientX: x,
                clientY: y,
            });
            Object.defineProperty(ev, 'pointerId', { value: id });
            picture.dispatchEvent(ev);
        };
        ptr('pointerdown', 1, 40, 50);
        ptr('pointerup', 1, 42, 51);
        expect(abs).toEqual([[40, 50]]);
        expect(buttons).toEqual([
            [1, true],
            [1, false],
        ]);
        const leak = document.createElement('div');
        leak.className = 'duo-panel';
        picture.appendChild(leak);
        abs.length = 0;
        buttons.length = 0;
        const leaked = new MouseEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            clientX: 8,
            clientY: 8,
        });
        Object.defineProperty(leaked, 'pointerId', { value: 2 });
        leak.dispatchEvent(leaked);
        expect(abs).toEqual([]);
        expect(buttons).toEqual([]);
        expect(leaked.defaultPrevented).toBe(false);
        touch.destroy();
    });

    it('opens the settings sheet over the pad and drops a held button', () => {
        const pads = [];
        const panel = new DuoPanel(root, {
            mode: 'pad',
            storage: memory(),
            sendKey: () => {},
            move: () => {},
            button: () => {},
            wheel: () => {},
            abs: () => {},
            onPad: (state) => pads.push(state),
        });
        panel.mount();
        const sheet = root.querySelector('.duo-sheet');
        const backdrop = root.querySelector('.duo-sheet-backdrop');
        expect(sheet.hidden).toBe(true);
        expect(backdrop.hidden).toBe(true);
        root.querySelector('.duo-mode-gear').dispatchEvent(
            new MouseEvent('pointerdown', { bubbles: true }),
        );
        expect(sheet.hidden).toBe(false);
        expect(backdrop.hidden).toBe(false);
        const open = pads[pads.length - 1];
        expect(open.buttons.every((b) => !b.pressed && !(b.value > 0))).toBe(true);
        backdrop.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
        expect(sheet.hidden).toBe(true);
        expect(backdrop.hidden).toBe(true);
        root.querySelector('.duo-mode-gear').dispatchEvent(
            new MouseEvent('pointerdown', { bubbles: true }),
        );
        expect(sheet.hidden).toBe(false);
        root.querySelector('.duo-mode-gear').dispatchEvent(
            new MouseEvent('pointerdown', { bubbles: true }),
        );
        expect(sheet.hidden).toBe(true);
        panel.destroy();
    });
});

describe('trackpad gain and the shared stream settings', () => {
    it('raises the default and accelerates a flick without touching a slow drag much', () => {
        expect(clampTrackGain(undefined)).toBe(3.3);
        expect(clampTrackGain(9)).toBe(6);
        expect(clampTrackGain(0.1)).toBe(0.5);
        const slow = scalePointerDelta(2, 0, 3.3, true, 16);
        const flick = scalePointerDelta(40, 0, 3.3, true, 16);
        expect(slow.dx).toBeGreaterThan(3.3 * 2);
        expect(slow.dx).toBeLessThan(3.3 * 2 * 1.35);
        expect(flick.dx).toBeGreaterThan(slow.dx * 10);
        const plain = scalePointerDelta(3, 4, 2, false);
        expect(plain).toEqual({ dx: 6, dy: 8 });
        const carry = { x: 0, y: 0 };
        expect(takeWholeCounts(carry, 0.4, 0.4)).toEqual({ dx: 0, dy: 0 });
        expect(takeWholeCounts(carry, 0.7, 0.7)).toEqual({ dx: 1, dy: 1 });
        const store = memory();
        expect(readTrackSettings(store)).toEqual({ gain: 3.3, accel: true });
        writeTrackSettings(store, { gain: 3.25, accel: false });
        expect(readTrackSettings(store)).toEqual({ gain: 3.3, accel: false });
    });

    it('writes resolution, bitrate, fps and codec into the existing settings object', () => {
        const patch = qualityPatchFromForm({
            resolution: '1080',
            bitrateMbps: 20,
            bitrateAuto: false,
            fps: 60,
            codec: 'h264',
        });
        expect(patch).toEqual({
            stream_resolution: 'fixed',
            stream_height: 1080,
            stream_bitrate: 20000,
            stream_bitrate_auto: false,
            stream_fps: 60,
            video_codec: 'h264',
        });
        expect(
            qualityPatchFromForm({
                resolution: 'auto',
                bitrateMbps: 8,
                bitrateAuto: true,
                fps: 0,
                codec: 'auto',
            }).stream_resolution,
        ).toBe('auto');
    });
});

/** Clear distance between the rounded corners of two diagonal d-pad keys. */
function cornerGap(dpad) {
    const key = dpad.key;
    const rad = key * 0.28;
    const off = key / 2 + dpad.gap / 2;
    return (off - key + 2 * rad) * Math.SQRT2 - 2 * rad;
}

function assertPadClear(layout, width, height) {
    const shapes = [];
    for (const c of layout.controls) {
        if (c.kind === 'dpad' && (c.shape === 'keys' || c.shape === 'ring')) {
            const off = c.key / 2 + c.gap / 2;
            for (const [dx, dy] of [
                [0, -1],
                [0, 1],
                [-1, 0],
                [1, 0],
            ]) {
                shapes.push({
                    kind: 'circle',
                    cx: c.cx + dx * off,
                    cy: c.cy + dy * off,
                    r: c.key / 2,
                });
            }
            continue;
        }
        shapes.push(padShape(c));
    }
    for (const shape of shapes) {
        const box = shapeBox(shape);
        expect(box.x).toBeGreaterThanOrEqual(-1);
        expect(box.y).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.w).toBeLessThanOrEqual(width + 1);
        expect(box.y + box.h).toBeLessThanOrEqual(height + 1);
    }
    for (let i = 0; i < shapes.length; i++) {
        for (let j = i + 1; j < shapes.length; j++) {
            expect(shapesClear(shapes[i], shapes[j], 2)).toBe(true);
        }
    }
}

function padShape(c) {
    if (c.kind === 'stick') return { kind: 'circle', cx: c.restX, cy: c.restY, r: c.radius };
    if (c.r) return { kind: 'circle', cx: c.cx, cy: c.cy, r: c.r };
    return { kind: 'box', x: c.x, y: c.y, w: c.w, h: c.h };
}

function shapeBox(shape) {
    if (shape.kind === 'circle') {
        return {
            x: shape.cx - shape.r,
            y: shape.cy - shape.r,
            w: shape.r * 2,
            h: shape.r * 2,
        };
    }
    return shape;
}

function shapesClear(a, b, minGap) {
    if (a.kind === 'circle' && b.kind === 'circle') {
        return Math.hypot(a.cx - b.cx, a.cy - b.cy) >= a.r + b.r + minGap - 0.01;
    }
    if (a.kind === 'circle' || b.kind === 'circle') {
        const circle = a.kind === 'circle' ? a : b;
        const box = a.kind === 'box' ? a : b;
        const ex = box.x - minGap;
        const ey = box.y - minGap;
        const cx = Math.max(ex, Math.min(circle.cx, ex + box.w + minGap * 2));
        const cy = Math.max(ey, Math.min(circle.cy, ey + box.h + minGap * 2));
        return Math.hypot(circle.cx - cx, circle.cy - cy) + 0.01 >= circle.r;
    }
    const gapX = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
    const gapY = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
    return gapX >= minGap - 0.01 || gapY >= minGap - 0.01;
}
