/*
 * 75% Duo keyboard: hit testing, legends, swap, and sticky modifiers.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DuoKeyboard } from '../js/ui/duo/DuoKeyboard.js';
import { biasAllowed, pickKey, THUMB_OFFSET_Y } from '../js/ui/duo/duoHit.js';
import { keyboardRows, legendFor } from '../js/ui/duo/duoKeys.js';
import { readTypingSettings, writeTypingSettings } from '../js/ui/duo/duoSettings.js';
import { fnArrowVk, repeatGap, scrubTicks } from '../js/ui/duo/duoPolish.js';

function memory() {
    const m = new Map();
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
    };
}

function keyBox(id, left, top, size, extra = {}) {
    return {
        id,
        left,
        top,
        right: left + size,
        bottom: top + size,
        cx: left + size / 2,
        cy: top + size / 2,
        ...extra,
    };
}

function ptr(type, id, x, y) {
    const ev = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
    Object.defineProperty(ev, 'pointerId', { value: id });
    return ev;
}

function layoutKeys(host) {
    const keys = [...host.querySelectorAll('.duo-key')];
    keys.forEach((btn, i) => {
        const col = i % 14;
        const row = Math.floor(i / 14);
        const left = 10 + col * 40;
        const top = 10 + row * 40;
        btn.getBoundingClientRect = () => ({
            left,
            top,
            right: left + 36,
            bottom: top + 36,
            width: 36,
            height: 36,
            x: left,
            y: top,
        });
    });
    return keys;
}

describe('nearest-key hit testing', () => {
    const a = keyBox('a', 0, 0, 40, { letter: 'a' });
    const s = keyBox('s', 48, 0, 40, { letter: 's' });

    it('picks the nearest key inside a gap and lifts the point for the thumb', () => {
        expect(THUMB_OFFSET_Y).toBeGreaterThanOrEqual(4);
        expect(THUMB_OFFSET_Y).toBeLessThanOrEqual(6);
        const gap = pickKey([a, s], 44, 20, { offsetY: 0 });
        expect(gap.id).toBe('a');
        const lower = keyBox('low', 0, 50, 40);
        const upper = keyBox('up', 0, 0, 40);
        // A touch on the lower key, lifted by the thumb offset, still lands on it
        // when the offset is smaller than the key, and a touch just below the
        // upper key is pulled up onto it.
        expect(pickKey([upper, lower], 20, 46).id).toBe('up');
        expect(pickKey([upper, lower], 20, 46, { offsetY: 0 }).id).toBe('low');
    });

    it('keeps a graze off Enter, Backspace, Esc and Shift', () => {
        const letter = keyBox('l', 0, 0, 40, { letter: 'l' });
        const enter = keyBox('enter', 44, 0, 40, { danger: true });
        // Just inside Enter, nearer Enter's center than the letter's, but on the border.
        const graze = pickKey([letter, enter], 43, 20, { offsetY: 0 });
        expect(graze.id).toBe('l');
        const direct = pickKey([letter, enter], 64, 20, { offsetY: 0 });
        expect(direct.id).toBe('enter');
    });

    it('biases a border toward the likely next letter and yields to modifiers', () => {
        const t = keyBox('t', 0, 0, 40, { letter: 't' });
        const y = keyBox('y', 44, 0, 40, { letter: 'y' });
        // After q, u is likely; after t, h is likely. Border between t and y:
        // y is not a likely follower of t, t is not either... use h and j after t.
        const h = keyBox('h', 0, 0, 40, { letter: 'h' });
        const j = keyBox('j', 44, 0, 40, { letter: 'j' });
        const border = pickKey([h, j], 43, 20, { bias: true, prev: 't', offsetY: 0 });
        expect(border.id).toBe('h');
        const plain = pickKey([h, j], 43, 20, { bias: false, prev: 't', offsetY: 0 });
        expect(plain.id).toBe('j');
        const center = pickKey([h, j], 64, 20, { bias: true, prev: 't', offsetY: 0 });
        expect(center.id).toBe('j');
        expect(biasAllowed({ enabled: true, prev: 't' })).toBe(true);
        expect(biasAllowed({ enabled: false, prev: 't' })).toBe(false);
        expect(biasAllowed({ enabled: true, prev: 't', ctrl: true })).toBe(false);
        expect(biasAllowed({ enabled: true, prev: 't', alt: true })).toBe(false);
        expect(biasAllowed({ enabled: true, prev: 't', meta: true })).toBe(false);
        expect(biasAllowed({ enabled: true, prev: 't', motion: true })).toBe(false);
        expect(biasAllowed({ enabled: true, prev: '1' })).toBe(false);
        expect(t.id).toBe('t');
        expect(y.id).toBe('y');
    });
});

describe('legends, swap, and settings', () => {
    it('flips letters with Shift or Caps and symbols with Shift only', () => {
        expect(legendFor({ label: 'a', char: 'a', letter: true }, {})).toBe('a');
        expect(legendFor({ label: 'a', char: 'a', letter: true }, { shift: true })).toBe('A');
        expect(legendFor({ label: 'a', char: 'a', letter: true }, { caps: true })).toBe('A');
        expect(legendFor({ label: '1', char: '1' }, { shift: true })).toBe('!');
        expect(legendFor({ label: '1', char: '1' }, { caps: true })).toBe('1');
        expect(legendFor({ label: '/', char: '/' }, { shift: true })).toBe('?');
    });

    it('swaps Esc and Caps labels and key positions', () => {
        const normal = keyboardRows(false);
        expect(normal[0].keys[0].label).toBe('Esc');
        expect(normal[3].keys[0].label).toBe('Caps');
        const swapped = keyboardRows({ swapEscCaps: true });
        expect(swapped[0].keys[0]).toMatchObject({ label: 'Caps', vk: 0x14 });
        expect(swapped[3].keys[0]).toMatchObject({ label: 'Esc', vk: 0x1b });
    });

    it('persists the Vim swap and defaults next-letter bias on', () => {
        const store = memory();
        expect(readTypingSettings(store).nextLetter).toBe(true);
        expect(readTypingSettings(store).swapEscCaps).toBe(false);
        writeTypingSettings(store, {
            haptic: true,
            click: false,
            swipe: true,
            swapEscCaps: true,
            nextLetter: false,
        });
        expect(readTypingSettings(store).swapEscCaps).toBe(true);
        expect(readTypingSettings(store).nextLetter).toBe(false);
        expect(readTypingSettings(store).click).toBe(false);
    });
});

describe('space scrub, Shift+Tab, repeat, and Fn arrows', () => {
    it('turns a horizontal Space drag into arrow ticks and speeds repeats up', () => {
        expect(scrubTicks(10, 10 + 18 * 2 + 3).ticks).toBe(2);
        expect(scrubTicks(40, 40 - 18).vk).toBe(0x25);
        expect(repeatGap(200)).toBeGreaterThan(repeatGap(1200));
        expect(repeatGap(1200)).toBeGreaterThan(repeatGap(2000));
        expect(fnArrowVk(0x25, true)).toBe(0x24);
        expect(fnArrowVk(0x27, true)).toBe(0x23);
        expect(fnArrowVk(0x26, true)).toBe(0x21);
        expect(fnArrowVk(0x28, true)).toBe(0x22);
        expect(fnArrowVk(0x25, false)).toBe(0x25);
    });

    it('scrubs on Space, sends Shift+Tab after a hold, and maps Fn arrows', async () => {
        const sent = [];
        const host = document.createElement('div');
        document.body.appendChild(host);
        const kb = new DuoKeyboard(host, (msg) => sent.push(msg));
        kb.mount();
        layoutKeys(host);
        const space = host.querySelector('[data-char=" "]');
        const sr = space.getBoundingClientRect();
        space.dispatchEvent(ptr('pointerdown', 1, sr.left + 8, sr.top + 18));
        space.dispatchEvent(ptr('pointermove', 1, sr.left + 8 + 40, sr.top + 18));
        space.dispatchEvent(ptr('pointerup', 1, sr.left + 48, sr.top + 18));
        expect(sent.some((m) => m.keyCode === 0x20)).toBe(false);
        expect(sent.some((m) => m.type === 'keydown' && m.keyCode === 0x27)).toBe(true);

        sent.length = 0;
        const tab = host.querySelector('[data-vk="9"]');
        const tr = tab.getBoundingClientRect();
        tab.dispatchEvent(ptr('pointerdown', 2, tr.left + 8, tr.top + 18));
        await new Promise((resolve) => setTimeout(resolve, 420));
        tab.dispatchEvent(ptr('pointerup', 2, tr.left + 8, tr.top + 18));
        expect(sent.some((m) => m.type === 'keydown' && m.keyCode === 0x09 && m.shiftKey)).toBe(
            true,
        );
        expect(host.querySelector('.duo-combo-hud').textContent).toContain('Shift + Tab');

        sent.length = 0;
        const fn = host.querySelector('[data-fn]');
        const fr = fn.getBoundingClientRect();
        fn.dispatchEvent(ptr('pointerdown', 3, fr.left + 8, fr.top + 18));
        fn.dispatchEvent(ptr('pointerup', 3, fr.left + 8, fr.top + 18));
        expect(host.querySelector('[data-vk="37"] .duo-key-face').textContent).toBe('Home');
        const left = host.querySelector('[data-vk="37"]');
        const lr = left.getBoundingClientRect();
        left.dispatchEvent(ptr('pointerdown', 4, lr.left + 8, lr.top + 18));
        left.dispatchEvent(ptr('pointerup', 4, lr.left + 8, lr.top + 18));
        expect(sent.some((m) => m.type === 'keydown' && m.keyCode === 0x24)).toBe(true);
        kb.destroy();
        host.remove();
    });
});

describe('keyboard gestures and sticky combos', () => {
    const hosts = [];
    afterEach(() => {
        for (const host of hosts) host.remove();
        hosts.length = 0;
    });

    function mount(storage) {
        const sent = [];
        const host = document.createElement('div');
        document.body.appendChild(host);
        hosts.push(host);
        const kb = new DuoKeyboard(host, (msg) => sent.push(msg), null, { storage });
        kb.mount();
        layoutKeys(host);
        return { kb, host, sent };
    }

    it('commits the first finger when a second finger lands', () => {
        const { kb, host, sent } = mount();
        const a = host.querySelector('[data-char="a"]');
        const s = host.querySelector('[data-char="s"]');
        const ar = a.getBoundingClientRect();
        const sr = s.getBoundingClientRect();
        a.dispatchEvent(ptr('pointerdown', 1, ar.left + 8, ar.top + 18));
        expect(sent.some((m) => m.keyCode === 0x41)).toBe(false);
        s.dispatchEvent(ptr('pointerdown', 2, sr.left + 8, sr.top + 18));
        expect(sent.some((m) => m.type === 'keydown' && m.keyCode === 0x41)).toBe(true);
        expect(sent.some((m) => m.keyCode === 0x53)).toBe(false);
        s.dispatchEvent(ptr('pointerup', 2, sr.left + 8, sr.top + 18));
        expect(sent.some((m) => m.type === 'keydown' && m.keyCode === 0x53)).toBe(true);
        kb.destroy();
    });

    it('latches a tapped modifier, locks a double tap, and clears from the HUD', () => {
        const { kb, host, sent } = mount();
        const shift = host.querySelector('[data-mod="shift"]');
        const ctrl = host.querySelector('[data-mod="ctrl"]');
        const tap = (btn, id) => {
            const r = btn.getBoundingClientRect();
            btn.dispatchEvent(ptr('pointerdown', id, r.left + 8, r.top + 18));
            btn.dispatchEvent(ptr('pointerup', id, r.left + 8, r.top + 18));
        };
        tap(ctrl, 1);
        tap(shift, 2);
        const hud = host.querySelector('.duo-combo-hud');
        expect(hud.hidden).toBe(false);
        expect(hud.textContent).toContain('Ctrl + Shift');
        expect(host.querySelector('[data-char="a"] .duo-key-face').textContent).toBe('A');
        expect(host.querySelector('[data-char="1"] .duo-key-face').textContent).toBe('!');
        const a = host.querySelector('[data-char="a"]');
        const ar = a.getBoundingClientRect();
        a.dispatchEvent(ptr('pointerdown', 3, ar.left + 8, ar.top + 18));
        a.dispatchEvent(ptr('pointerup', 3, ar.left + 8, ar.top + 18));
        expect(sent.some((m) => m.type === 'keyup' && m.keyCode === 0x10)).toBe(true);
        expect(sent.some((m) => m.type === 'keyup' && m.keyCode === 0x11)).toBe(true);

        sent.length = 0;
        tap(host.querySelector('[data-mod="alt"]'), 4);
        tap(host.querySelector('[data-mod="alt"]'), 5);
        expect(host.querySelector('[data-mod="alt"]').classList.contains('is-locked')).toBe(true);
        const tab = host.querySelector('[data-vk="9"]');
        const tr = tab.getBoundingClientRect();
        tab.dispatchEvent(ptr('pointerdown', 6, tr.left + 8, tr.top + 18));
        tab.dispatchEvent(ptr('pointerup', 6, tr.left + 8, tr.top + 18));
        expect(sent.some((m) => m.type === 'keyup' && m.keyCode === 0x12)).toBe(false);
        host.querySelector('.duo-combo-clear').dispatchEvent(ptr('pointerdown', 7, 0, 0));
        expect(sent.some((m) => m.type === 'keyup' && m.keyCode === 0x12)).toBe(true);
        kb.destroy();
    });

    it('repaints Esc onto the home row when the Vim swap is applied', () => {
        const store = memory();
        const { kb, host } = mount(store);
        kb.applyTyping({
            haptic: true,
            click: false,
            swipe: true,
            swapEscCaps: true,
            nextLetter: true,
        });
        const rows = host.querySelectorAll('.duo-kb-row');
        expect(rows[0].querySelector('.duo-key .duo-key-face').textContent).toBe('Caps');
        expect(rows[3].querySelector('.duo-key .duo-key-face').textContent).toBe('Esc');
        kb.destroy();
    });
});
