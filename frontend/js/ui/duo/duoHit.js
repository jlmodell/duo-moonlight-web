/*
 * MoonlightWeb — Duo 75% keyboard (fork).
 * Gapless nearest-key targeting, thumb offset, edge protection, and a
 * gentle next-letter bias. No DOM.
 */

/** Upward correction for thumb parallax on glass, CSS px. */
export const THUMB_OFFSET_Y = 5;

/** Common English next letters. Missing pairs get no pull. */
const BIGRAMS = {
    a: 'nrtls',
    b: 'eulao',
    c: 'oheak',
    d: 'eiaou',
    e: 'rsdna',
    f: 'oriea',
    g: 'ehoar',
    h: 'eiaot',
    i: 'nstcl',
    j: 'uaoei',
    k: 'eiyoa',
    l: 'eiaoy',
    m: 'eaoip',
    n: 'gteod',
    o: 'nurtf',
    p: 'eroal',
    q: 'u',
    r: 'eoaits',
    s: 'tehoa',
    t: 'heioa',
    u: 'rnstl',
    v: 'eiaoy',
    w: 'haeio',
    x: 'eipty',
    y: 'eousa',
    z: 'eaoiy',
};

/**
 * @typedef {{
 *   id: string,
 *   left: number,
 *   top: number,
 *   right: number,
 *   bottom: number,
 *   cx: number,
 *   cy: number,
 *   danger?: boolean,
 *   letter?: string,
 * }} HitKey
 */

function inside(key, x, y) {
    return x >= key.left && x <= key.right && y >= key.top && y <= key.bottom;
}

/** Inner half of the key. A tap here is a direct hit and bias must not move it. */
function inCenter(key, x, y) {
    const hw = (key.right - key.left) * 0.28;
    const hh = (key.bottom - key.top) * 0.28;
    return Math.abs(x - key.cx) <= hw && Math.abs(y - key.cy) <= hh;
}

function nearEdge(key, x, y) {
    if (!inside(key, x, y)) return true;
    const inset = Math.min(x - key.left, key.right - x, y - key.top, key.bottom - y);
    const side = Math.min(key.right - key.left, key.bottom - key.top);
    return inset < side * 0.22;
}

/**
 * Pick the key under a touch. Gaps resolve to the nearest center. The point
 * is lifted by THUMB_OFFSET_Y before measuring. Dangerous keys lose a graze
 * on their border. Next-letter bias only pulls near a boundary, and never
 * off a direct center hit.
 *
 * @param {HitKey[]} keys
 * @param {number} x
 * @param {number} y
 * @param {{
 *   bias?: boolean,
 *   prev?: string,
 *   offsetY?: number,
 * }} [opts]
 * @returns {HitKey|null}
 */
export function pickKey(keys, x, y, opts = {}) {
    if (!keys || !keys.length) return null;
    const px = x;
    const py = y - (opts.offsetY == null ? THUMB_OFFSET_Y : opts.offsetY);
    let best = null;
    let bestScore = Infinity;
    const scored = [];
    for (const key of keys) {
        let score = Math.hypot(px - key.cx, py - key.cy);
        if (key.danger && nearEdge(key, px, py)) score *= 1.28;
        scored.push({ key, score });
        if (score < bestScore) {
            bestScore = score;
            best = key;
        }
    }
    if (!best) return null;
    if (inCenter(best, px, py)) return best;
    const prev = String(opts.prev || '').toLowerCase();
    const likely = opts.bias && /^[a-z]$/.test(prev) ? BIGRAMS[prev] || '' : '';
    if (!likely) return best;
    let chosen = best;
    let chosenScore = bestScore;
    for (const item of scored) {
        const letter = item.key.letter || '';
        if (!likely.includes(letter)) continue;
        if (item.score > bestScore * 1.2) continue;
        const pulled = item.score * 0.82;
        if (pulled < chosenScore) {
            chosen = item.key;
            chosenScore = pulled;
        }
    }
    return chosen;
}

/** Whether next-letter bias is allowed for this keystroke. */
export function biasAllowed(opts) {
    if (!opts || !opts.enabled) return false;
    if (opts.motion) return false;
    if (opts.ctrl || opts.alt || opts.meta) return false;
    return /^[a-z]$/.test(String(opts.prev || '').toLowerCase());
}
