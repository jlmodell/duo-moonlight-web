/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Crayon mode: when the link is unhealthy, step the bitrate down so the
 * picture gets soft or blocky instead of freezing. The steps are only a
 * decision. Applying one is the caller's job, and it must not relaunch
 * the stream. On MoonlightWeb's native host that is `clientbitrate`.
 * A GameStream host (Sunshine, Apollo, Vibepollo) takes its bitrate at
 * launch and ignores that message, so the caller leaves the encoder
 * alone rather than restarting.
 */

/** kbps, from the phone's 7 Mbps baseline down to a soft picture. */
export const CRAYON_RUNGS_KBPS = [7000, 3000, 1500, 750];

/** How long the trouble has to last before the next step down. */
export const CRAYON_STEP_DOWN_MS = 2500;

/** How long the link has to stay healthy before a step back up. */
export const CRAYON_STEP_UP_MS = 12000;

/**
 * One getStats sample is already trouble. The controller still waits
 * for that to hold before it steps.
 * @param {{
 *   packetsLostDelta?: number,
 *   packetsReceivedDelta?: number,
 *   framesDroppedDelta?: number,
 *   freezeCountDelta?: number,
 *   jitterBufferMs?: number,
 *   rttMs?: number,
 * }} sample
 */
export function crayonTrouble(sample) {
    const s = sample || {};
    const lost = s.packetsLostDelta > 0 ? s.packetsLostDelta : 0;
    const recv = s.packetsReceivedDelta > 0 ? s.packetsReceivedDelta : 0;
    const denom = lost + recv;
    const loss = denom > 20 ? lost / denom : 0;
    return (
        loss > 0.03 ||
        (s.jitterBufferMs || 0) > 80 ||
        (s.rttMs || 0) > 180 ||
        (s.framesDroppedDelta || 0) >= 4 ||
        (s.freezeCountDelta || 0) > 0
    );
}

/**
 * @param {{rungs?: number[], downMs?: number, upMs?: number}} [opts]
 */
export function createCrayonController(opts = {}) {
    const rungs = opts.rungs && opts.rungs.length ? opts.rungs : CRAYON_RUNGS_KBPS;
    const downMs = opts.downMs > 0 ? opts.downMs : CRAYON_STEP_DOWN_MS;
    const upMs = opts.upMs > 0 ? opts.upMs : CRAYON_STEP_UP_MS;
    let index = 0;
    let badSince = 0;
    let goodSince = 0;

    return {
        get index() {
            return index;
        },
        get kbps() {
            return rungs[index];
        },
        get degraded() {
            return index > 0;
        },
        /**
         * @param {{now: number}} sample
         * @returns {{kbps: number, degraded: boolean, changed: boolean, index: number}}
         */
        sample(sample) {
            const now = sample && sample.now > 0 ? sample.now : 0;
            const bad = crayonTrouble(sample);
            let changed = false;
            if (bad) {
                goodSince = 0;
                if (!badSince) badSince = now;
                if (index < rungs.length - 1 && now - badSince >= downMs) {
                    index += 1;
                    badSince = now;
                    changed = true;
                }
            } else {
                badSince = 0;
                if (index > 0) {
                    if (!goodSince) goodSince = now;
                    if (now - goodSince >= upMs) {
                        index -= 1;
                        goodSince = now;
                        changed = true;
                    }
                } else {
                    goodSince = 0;
                }
            }
            return { kbps: rungs[index], degraded: index > 0, changed, index };
        },
    };
}
