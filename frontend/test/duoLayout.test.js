/*
 * MoonlightWeb — TNR suite. Copyright (C) 2026 Bruno Martin.
 * GPLv3 — see repository LICENSE.
 *
 * Duo layout: unfolded split, the size Auto asks for, the keyboard, the
 * trackpad and the bottom-half pad.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PAD, TouchPadState } from '../js/stream/TouchPadState.js';
import { GamepadManager } from '../js/stream/GamepadManager.js';
import {
    cycleDuoForce,
    duoAutoSize,
    duoPadIds,
    duoPaneDeviceSize,
    duoPanes,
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
        expect(readDuoMode(store)).toBe('keys');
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

    it('asks for the top pane under the header, and only when Auto is split', () => {
        const header = estimateHeaderCss(0);
        expect(header).toBe(48);
        const panes = duoPanes({ width: 393, height: 546, header });
        expect(panes.video).toEqual({ width: 393, height: 546 / 2 - 48 });
        expect(panes.panel.height).toBe(546 / 2);
        // The panel is the other half: it does not eat the video.
        expect(panes.video.height + header + panes.panel.height).toBe(546);
        const px = duoPaneDeviceSize(panes.video.width, panes.video.height, 3);
        expect(px).toEqual({ width: 1180, height: 676 });
        const asked = duoAutoSize('auto', px);
        expect(asked).toMatchObject({
            height: 676,
            aspect: '1180:676',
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
        expect(measureDuoPane(win, store)).toEqual({ width: 1180, height: 676 });
        store.setItem('mw_duo_force', 'off');
        expect(measureDuoPane(win, store)).toBeNull();
    });
});

describe('bottom-half Xbox pad', () => {
    it('fits every control inside the panel, triggers included', () => {
        const layout = layoutDuoPad({ width: 393, height: 220 });
        const ids = layout.controls.map((c) => c.id);
        for (const id of duoPadIds()) expect(ids).toContain(id);
        for (const c of layout.controls) {
            expect(c.x).toBeGreaterThanOrEqual(0);
            expect(c.y).toBeGreaterThanOrEqual(0);
            expect(c.x + c.w).toBeLessThanOrEqual(393 + 0.01);
            expect(c.y + c.h).toBeLessThanOrEqual(220 + 0.01);
        }
        const lt = layout.controls.find((c) => c.id === 'lt');
        const rt = layout.controls.find((c) => c.id === 'rt');
        expect(lt.kind).toBe('trigger');
        expect(rt.button).toBe(PAD.RT);
        const left = layout.controls.find((c) => c.id === 'stick-left');
        const right = layout.controls.find((c) => c.id === 'stick-right');
        const dpad = layout.controls.find((c) => c.id === 'dpad');
        const faceX = layout.controls.find((c) => c.id === 'x');
        expect(left.restX + layout.radius).toBeLessThan(dpad.x - 2);
        expect(right.restX - layout.radius).toBeGreaterThan(dpad.x + dpad.w + 2);
        expect(right.restX + layout.radius).toBeLessThan(faceX.cx - faceX.r);
        expect(triggerLevel(lt.y + lt.h - 1, lt)).toBe(1);
        expect(triggerLevel(lt.y + 1, lt)).toBeLessThan(0.2);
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
        expect(s.move(1, 30, 0)).toEqual([{ type: 'move', dx: 30, dy: 0 }]);
        expect(s.up(1)).toEqual([]);

        s.down(1, 0, 0);
        expect(s.up(1)).toEqual([
            { type: 'button', button: 1, down: true },
            { type: 'button', button: 1, down: false },
        ]);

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
        expect(started[0]).toEqual({ type: 'button', button: 1, down: true });
        expect(started.some((a) => a.type === 'move')).toBe(true);
        expect(drag.up(1)).toEqual([{ type: 'button', button: 1, down: false }]);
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
        expect(root.querySelector('.duo-trackpad')).toBeTruthy();
        expect(root.querySelector('.duo-kb')).toBeTruthy();
        root.querySelector('[data-mode="pad"]').dispatchEvent(
            new MouseEvent('pointerdown', { bubbles: true }),
        );
        expect(panel.mode).toBe('pad');
        expect(modes).toEqual(['pad']);
        expect(pad).toBeTruthy();
        expect(root.querySelector('.duo-pad-host')).toBeTruthy();
        expect(root.querySelector('.duo-trackpad')).toBeNull();
        root.querySelector('[data-mode="touch"]').dispatchEvent(
            new MouseEvent('pointerdown', { bubbles: true }),
        );
        expect(panel.mode).toBe('touch');
        expect(root.querySelector('.duo-kb')).toBeTruthy();
        expect(root.querySelector('.duo-trackpad')).toBeNull();
        expect(pad).toBeNull();
        panel.destroy();
    });
});
