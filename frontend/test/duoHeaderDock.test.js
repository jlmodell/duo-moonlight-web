/**
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 */

import { describe, expect, it } from 'vitest';
import {
    armDirectTap,
    dockStreamControls,
    undockStreamControls,
} from '../js/ui/duo/duoHeaderDock.js';
import { describeHit } from '../js/ui/duo/duoHitDebug.js';

function button(id, className) {
    const el = document.createElement('button');
    el.id = id;
    el.className = className;
    el.type = 'button';
    return el;
}

describe('docking the stream buttons', () => {
    it('moves Duo, Share and Stop into the mode slot, and hides the keyboard button', () => {
        const header = document.createElement('div');
        const slot = document.createElement('div');
        const kbd = button('btn-stream-keyboard', 'btn btn-stream-kbd');
        const duo = button('', 'btn stream-duo-btn');
        const share = document.createElement('div');
        share.className = 'share-menu';
        share.appendChild(button('', 'btn share-btn'));
        const quit = button('btn-stream-quit', 'btn stream-quit-btn');
        header.append(quit, kbd, duo);
        dockStreamControls(header, slot);
        expect(header.contains(kbd)).toBe(true);
        expect(kbd.hidden).toBe(true);
        expect([...slot.children].map((n) => n.className)).toEqual([
            'btn stream-duo-btn',
            'btn stream-quit-btn',
        ]);
        header.appendChild(share);
        dockStreamControls(header, slot);
        expect([...slot.children].map((n) => n.className)).toEqual([
            'btn stream-duo-btn',
            'share-menu',
            'btn stream-quit-btn',
        ]);
        undockStreamControls(header, slot);
        expect(slot.childElementCount).toBe(0);
        expect(kbd.hidden).toBe(false);
        expect(header.querySelector('#btn-stream-quit')).toBe(quit);
        expect(header.querySelector('.share-menu')).toBe(share);
    });

    it('runs the click once from the finger lifting, and swallows the trusted click', () => {
        const el = button('btn-stream-quit', 'btn');
        document.body.appendChild(el);
        let clicks = 0;
        el.addEventListener('click', () => {
            clicks += 1;
        });
        armDirectTap(el);
        const at = (type, x, y) =>
            el.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
        at('pointerdown', 10, 10);
        // A touchend with no coordinates must not eat the gesture. pointerup does.
        el.dispatchEvent(new Event('touchend', { bubbles: true }));
        expect(clicks).toBe(0);
        at('pointerup', 12, 11);
        expect(clicks).toBe(1);
        at('pointerdown', 10, 10);
        at('pointerup', 40, 10);
        expect(clicks).toBe(1);
        el.remove();
    });
});

describe('tap probe', () => {
    it('names the element under the finger', () => {
        const el = document.createElement('button');
        el.id = 'btn-stream-quit';
        el.className = 'btn stream-quit-btn extra';
        expect(describeHit(el)).toBe('button#btn-stream-quit.btn.stream-quit-btn.extra');
        expect(describeHit(null)).toBe('nothing');
    });
});
