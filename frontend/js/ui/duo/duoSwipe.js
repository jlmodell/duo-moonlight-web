/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Swipe typing, with no DOM. A stroke is scored against the bundled word
 * list by its shape and where it sits on the keyboard, not by the keys it
 * happened to cross. Repeated letters add no length, so a path through
 * h-e-l-o still matches "hello".
 */

import { SWIPE_WORDS } from './duoWords.js';

const SAMPLES = 24;

let _words = null;

function wordList() {
    if (!_words) _words = SWIPE_WORDS.split('\n').filter((w) => w.length >= 2);
    return _words;
}

function resample(points, n) {
    if (!points.length) return [];
    if (points.length === 1)
        return Array.from({ length: n }, () => ({ x: points[0].x, y: points[0].y }));
    const seg = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
        const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
        seg.push(d);
        total += d;
    }
    if (total < 1) return Array.from({ length: n }, () => ({ x: points[0].x, y: points[0].y }));
    const out = [];
    for (let i = 0; i < n; i++) {
        const target = (total * i) / (n - 1);
        let acc = 0;
        let j = 1;
        while (j < points.length - 1 && acc + seg[j - 1] < target) {
            acc += seg[j - 1];
            j++;
        }
        const span = seg[j - 1] || 1;
        const t = span > 0 ? Math.min(1, (target - acc) / span) : 0;
        const a = points[j - 1];
        const b = points[j];
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    return out;
}

function normalize(points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
    }
    const s = Math.max(1, maxX - minX, maxY - minY);
    return points.map((p) => ({ x: (p.x - minX) / s, y: (p.y - minY) / s }));
}

function meanDist(a, b) {
    const n = Math.min(a.length, b.length);
    if (!n) return Infinity;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y);
    return sum / n;
}

function pathLength(points) {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
        total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return total;
}

function nearest(point, centers) {
    let best = '';
    let bestD = Infinity;
    for (const ch of Object.keys(centers)) {
        const c = centers[ch];
        const d = Math.hypot(c.x - point.x, c.y - point.y);
        if (d < bestD) {
            bestD = d;
            best = ch;
        }
    }
    return best;
}

function pitchOf(centers) {
    const keys = Object.keys(centers);
    let best = Infinity;
    for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) {
            const a = centers[keys[i]];
            const b = centers[keys[j]];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d > 1 && d < best) best = d;
        }
    }
    return best === Infinity ? 40 : best;
}

function neighborhood(ch, centers, pitch) {
    const set = new Set();
    if (ch) set.add(ch);
    const c = centers[ch];
    if (!c) return set;
    for (const other of Object.keys(centers)) {
        const p = centers[other];
        if (Math.hypot(p.x - c.x, p.y - c.y) <= pitch * 1.25) set.add(other);
    }
    return set;
}

/**
 * Rank words for a stroke drawn across letter keys.
 * @param {Array<{x:number,y:number}>} points
 * @param {Record<string, {x:number,y:number}>} centers letter → key center
 * @returns {Array<{word:string, score:number}>} best first, at most 4
 */
export function decodeSwipe(points, centers) {
    if (!points || points.length < 2 || !centers) return [];
    const letters = Object.keys(centers);
    if (letters.length < 8) return [];
    const pitch = pitchOf(centers);
    const length = pathLength(points);
    if (length < pitch * 0.55) return [];
    const start = nearest(points[0], centers);
    const end = nearest(points[points.length - 1], centers);
    const startSet = neighborhood(start, centers, pitch);
    const endSet = neighborhood(end, centers, pitch);
    // A letter step is often a diagonal, so the stroke is longer than
    // letters × pitch. Keep a wide window and let the shape break the tie.
    const reach = Math.max(2, Math.round(length / (pitch * 1.8)));
    const stroke = resample(points, SAMPLES);
    const strokeN = normalize(stroke);
    const words = wordList();
    const ranked = [];
    for (let i = 0; i < words.length; i++) {
        const word = words[i];
        if (word.length < Math.max(2, reach - 5) || word.length > reach + 5) continue;
        if (!startSet.has(word[0]) || !endSet.has(word[word.length - 1])) continue;
        const tmpl = [];
        for (const ch of word) {
            const c = centers[ch];
            if (!c) {
                tmpl.length = 0;
                break;
            }
            tmpl.push(c);
        }
        if (tmpl.length < 2) continue;
        const sampled = resample(tmpl, SAMPLES);
        const loc = meanDist(stroke, sampled);
        const shape = meanDist(strokeN, normalize(sampled));
        const freq = (i / words.length) * pitch * 0.22;
        ranked.push({ word, score: loc + shape * pitch * 0.85 + freq });
    }
    ranked.sort((a, b) => a.score - b.score);
    return ranked.slice(0, 4);
}
