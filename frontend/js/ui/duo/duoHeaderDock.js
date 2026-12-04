/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * The Duo header used to sit in the status-bar band (top: 0, as tall as
 * the safe-area inset). iOS keeps taps there for the system, so the buttons
 * never reached the page. These controls move into the bottom mode row,
 * which already receives taps, and a press runs from pointerup / touchend
 * so a preventDefault on touchstart cannot swallow it.
 */

/** Duo, Share, Stop. Keys mode is the keyboard, so the header keyboard button stays put and is hidden. */
export const STREAM_CONTROL_SELECTORS = ['.stream-duo-btn', '.share-menu', '#btn-stream-quit'];

/**
 * @param {ParentNode|null} header
 * @param {HTMLElement|null} slot
 */
export function dockStreamControls(header, slot) {
    if (!slot) return;
    const scopes = [header, slot].filter(Boolean);
    // Keep keyboard, Duo, Share, Stop in that order, even when Share arrives late.
    let previous = null;
    for (const sel of STREAM_CONTROL_SELECTORS) {
        let node = null;
        for (const scope of scopes) {
            node = scope.querySelector(sel);
            if (node) break;
        }
        if (!node) continue;
        const next = previous ? previous.nextSibling : slot.firstChild;
        if (node !== next) slot.insertBefore(node, next);
        previous = node;
        armDirectTap(node);
    }
    const kbd =
        (header && header.querySelector('#btn-stream-keyboard')) ||
        (slot && slot.querySelector('#btn-stream-keyboard'));
    if (kbd) kbd.hidden = true;
}

/**
 * @param {HTMLElement|null} header
 * @param {HTMLElement|null} slot
 */
export function undockStreamControls(header, slot) {
    if (!header || !slot) return;
    for (const sel of STREAM_CONTROL_SELECTORS) {
        const node = slot.querySelector(sel);
        if (node) header.appendChild(node);
    }
    const kbd = header.querySelector('#btn-stream-keyboard');
    if (kbd) kbd.hidden = false;
}

/**
 * Run the button's click listeners from the finger lifting, once.
 * A trusted click that iOS still synthesises is swallowed so the action
 * does not run twice. A node that is not a button arms each button inside it.
 * @param {HTMLElement} node
 */
export function armDirectTap(node) {
    if (!node) return;
    const buttons =
        node.tagName === 'BUTTON' ? [node] : Array.from(node.querySelectorAll('button'));
    for (const el of buttons) armButton(el);
}

/** @param {HTMLElement} el */
function armButton(el) {
    if (el.dataset.directTap) return;
    el.dataset.directTap = '1';
    let pending = false;
    let skipTrusted = false;
    let origin = null;
    const pointOf = (e) => {
        const t = e.changedTouches && e.changedTouches[0];
        if (t) return { x: t.clientX, y: t.clientY };
        if (typeof e.clientX === 'number') return { x: e.clientX, y: e.clientY };
        return null;
    };
    const down = (e) => {
        if (e.button && e.button !== 0) return;
        const p = pointOf(e);
        if (!p) return;
        pending = true;
        origin = p;
        e.stopPropagation();
    };
    const up = (e) => {
        if (!pending) return;
        const p = pointOf(e);
        // touchend and pointerup both arrive. Whichever has coordinates
        // first runs the click; the other finds pending already clear.
        if (!p) return;
        pending = false;
        e.stopPropagation();
        const dx = origin ? p.x - origin.x : 0;
        const dy = origin ? p.y - origin.y : 0;
        origin = null;
        if (Math.hypot(dx, dy) > 14) return;
        skipTrusted = true;
        el.click();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('touchend', up);
    el.addEventListener(
        'click',
        (e) => {
            if (skipTrusted && e.isTrusted) {
                skipTrusted = false;
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        },
        true,
    );
}
