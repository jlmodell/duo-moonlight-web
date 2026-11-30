/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * A tap-target probe. elementFromPoint is what the page actually hit, which
 * is the check a desktop screenshot cannot make on a real iPhone.
 */

/** @param {Element|null} el */
export function describeHit(el) {
    if (!el) return 'nothing';
    const tag = el.tagName ? el.tagName.toLowerCase() : 'node';
    const id = el.id ? '#' + el.id : '';
    const raw = typeof el.className === 'string' ? el.className : '';
    const cls = raw
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 3)
        .map((c) => '.' + c)
        .join('');
    return tag + id + cls;
}

/**
 * @param {Document} doc
 * @param {HTMLElement} parent where the badge is appended
 */
export function createHitDebug(doc, parent) {
    const badge = doc.createElement('div');
    badge.className = 'duo-hit-debug';
    badge.hidden = true;
    parent.appendChild(badge);
    let enabled = false;

    const onDown = (e) => {
        if (!enabled) return;
        const x = e.clientX;
        const y = e.clientY;
        if (!(x >= 0) || !(y >= 0)) return;
        badge.hidden = true;
        const under = doc.elementFromPoint(x, y);
        badge.textContent = describeHit(under) + ' @ ' + Math.round(x) + ',' + Math.round(y);
        badge.hidden = false;
        badge.style.left = Math.round(x + 12) + 'px';
        badge.style.top = Math.max(8, Math.round(y - 36)) + 'px';
    };

    doc.addEventListener('pointerdown', onDown, true);
    doc.addEventListener('touchstart', onDown, true);

    return {
        setEnabled(on) {
            enabled = !!on;
            if (!enabled) {
                badge.hidden = true;
                badge.textContent = '';
            }
        },
        destroy() {
            doc.removeEventListener('pointerdown', onDown, true);
            doc.removeEventListener('touchstart', onDown, true);
            badge.remove();
        },
    };
}
