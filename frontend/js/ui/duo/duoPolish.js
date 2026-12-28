/*
 * MoonlightWeb — Duo 75% keyboard (fork).
 * Spacebar scrub steps, accelerated key repeat, and the Fn arrow layer.
 */

/** Horizontal travel that turns a Space hold into cursor scrubbing. */
export const SPACE_SCRUB_PX = 12;

/** Drag distance that sends one arrow tick while scrubbing. */
export const SPACE_STEP_PX = 18;

/** Tab hold that becomes Shift+Tab. */
export const TAB_HOLD_MS = 380;

/** Arrow virtual-key → Home, End, PageUp, PageDown while Fn is active. */
export const FN_ARROW = {
    0x25: 0x24,
    0x27: 0x23,
    0x26: 0x21,
    0x28: 0x22,
};

export const FN_ARROW_LABEL = {
    0x25: 'Home',
    0x27: 'End',
    0x26: 'PgUp',
    0x28: 'PgDn',
};

/**
 * Gap before the next repeat. Starts comfortable and tightens while held.
 * @param {number} heldMs
 */
export function repeatGap(heldMs) {
    const held = Math.max(0, Number(heldMs) || 0);
    if (held < 900) return 84;
    if (held < 1700) return 56;
    return 36;
}

/**
 * Arrow ticks produced by moving the scrub anchor toward x.
 * @param {number} anchor
 * @param {number} x
 * @param {number} [step]
 * @returns {{vk: number, anchor: number, ticks: number}}
 */
export function scrubTicks(anchor, x, step = SPACE_STEP_PX) {
    let next = anchor;
    let ticks = 0;
    let vk = 0;
    while (Math.abs(x - next) >= step) {
        vk = x > next ? 0x27 : 0x25;
        next += x > next ? step : -step;
        ticks += 1;
        if (ticks > 40) break;
    }
    return { vk, anchor: next, ticks };
}

/** @param {number} vk @param {boolean} fn */
export function fnArrowVk(vk, fn) {
    if (!fn) return vk;
    return FN_ARROW[vk] || vk;
}
