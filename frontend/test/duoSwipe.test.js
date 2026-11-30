/*
 * MoonlightWeb — TNR suite. Copyright (C) 2026 Bruno Martin.
 * GPLv3 — see repository LICENSE.
 *
 * Swipe typing: a few known paths decode to the expected word.
 */
import { describe, it, expect } from 'vitest';
import { decodeSwipe } from '../js/ui/duo/duoSwipe.js';

function qwertyCenters() {
    const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    const centers = {};
    rows.forEach((row, y) => {
        const offset = y * 0.35;
        for (let x = 0; x < row.length; x++) {
            centers[row[x]] = { x: (x + offset) * 40 + 20, y: y * 52 + 24 };
        }
    });
    return centers;
}

function stroke(word, centers) {
    const letters = word.split('');
    const pts = [];
    for (let i = 0; i < letters.length - 1; i++) {
        const a = centers[letters[i]];
        const b = centers[letters[i + 1]];
        for (let step = 0; step < 8; step++) {
            const u = step / 8;
            pts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
        }
    }
    pts.push(centers[letters[letters.length - 1]]);
    return pts;
}

describe('swipe decoder', () => {
    const centers = qwertyCenters();

    it('reads the, hello, word and cat from the shape of the stroke', () => {
        for (const word of ['the', 'hello', 'word', 'cat']) {
            const hits = decodeSwipe(stroke(word, centers), centers);
            expect(hits[0] && hits[0].word).toBe(word);
        }
    });

    it('does not treat a tap as a word', () => {
        const a = centers.a;
        expect(decodeSwipe([{ x: a.x, y: a.y }, { x: a.x + 2, y: a.y }], centers)).toEqual([]);
    });
});
