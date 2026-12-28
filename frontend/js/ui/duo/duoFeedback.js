/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Key feedback. `vibrate` is missing on iOS Safari, so a click on a real
 * (not display:none) switch checkbox is also tried: iOS 18 plays a haptic
 * for that during the gesture. The click sound is off unless the user asks.
 */

let audioCtx = null;

/** @param {boolean} on @param {HTMLElement|null} [root] */
export function keyBuzz(on, root) {
    if (!on) return;
    try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(10);
        }
    } catch (e) {
        /* no haptic actuator */
    }
    try {
        const label = root && root.querySelector('.duo-haptic-switch');
        if (label) label.click();
    } catch (e) {
        /* the switch is only a haptic trick */
    }
}

/** Resume the click context from a user gesture. Safe to call more than once. */
export function unlockKeyAudio() {
    if (typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
        if (!audioCtx) audioCtx = new AC();
        if (audioCtx.state === 'suspended') {
            const resumed = audioCtx.resume();
            if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
        }
    } catch (e) {
        /* autoplay or a missing destination */
    }
}

/** A short, quiet mechanical tick. No audio file. @param {boolean} on */
export function keyClick(on) {
    if (!on || typeof window === 'undefined') return;
    unlockKeyAudio();
    if (!audioCtx) return;
    try {
        const t = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1650, t);
        osc.frequency.exponentialRampToValueAtTime(380, t + 0.028);
        filter.type = 'highpass';
        filter.frequency.value = 700;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.028, t + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.034);
    } catch (e) {
        /* autoplay or a missing destination */
    }
}
