/*
 * MoonlightWeb — TNR suite. Copyright (C) 2026 Bruno Martin.
 * GPLv3 — see repository LICENSE.
 *
 * A finger on the Duo pad must not become the picture's trackpad. That path
 * places the host cursor from the middle of the frame and then clicks it.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { StreamView } from '../js/ui/StreamView.js';

const P = StreamView.prototype;

function view() {
    const sent = [];
    return {
        sent,
        buttons: [],
        _touchScreen: false,
        _tvCursor: false,
        _scrollSamples: [],
        _panSamples: [],
        _touchLongPressMs: 500,
        _touchTapThreshold: 15,
        _touchTapTimeThreshold: 300,
        _touchActive: false,
        _touchSensitivity: 1,
        _zoom: 1,
        _uiTouchX: 0,
        _uiTouchY: 0,
        webrtc: { send: (m) => sent.push(m) },
        _mediaRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
        _clientCursorPlacedAt() {},
        _clientCursorSteers: () => true,
        _clientCursorSteer(dx, dy) {
            sent.push({ type: 'steer', dx, dy });
        },
        _stopScrollMomentum() {},
        _stopPanMomentum() {},
        _startScrollMomentum() {},
        _sendMouseButton(b, down) {
            this.buttons.push([b, down]);
        },
        _sendAbsTouch: P._sendAbsTouch,
        _duo: { active: () => true },
        handleTouchStart: P.handleTouchStart,
        handleTouchMove: P.handleTouchMove,
        handleTouchEnd: P.handleTouchEnd,
        _emitScroll: P._emitScroll,
        _clearLongPress: P._clearLongPress,
        _tvTapOffPicture: P._tvTapOffPicture,
    };
}

function touch(type, x, y, target, down) {
    const t = { clientX: x, clientY: y };
    return {
        type,
        target,
        touches: down ? [t] : [],
        changedTouches: [t],
        preventDefault() {
            this.defaultPrevented = true;
        },
    };
}

describe('a finger on the Duo pad', () => {
    let panel;
    let pad;
    let button;

    afterEach(() => {
        if (panel) panel.remove();
        panel = null;
    });

    function mount() {
        panel = document.createElement('div');
        panel.className = 'duo-panel';
        pad = document.createElement('div');
        pad.className = 'duo-pad-layer';
        button = document.createElement('button');
        button.className = 'duo-mode';
        panel.append(pad, button);
        document.body.appendChild(panel);
    }

    it('does not place the host cursor or click through the picture trackpad', () => {
        mount();
        const v = view();
        const start = touch('touchstart', 200, 500, pad, true);
        const move = touch('touchmove', 230, 510, pad, true);
        const end = touch('touchend', 230, 510, pad, false);
        v.handleTouchStart(start);
        v.handleTouchMove(move);
        v.handleTouchEnd(end);
        expect(v.sent).toEqual([]);
        expect(v.buttons).toEqual([]);
        expect(start.defaultPrevented).toBeFalsy();
        expect(move.defaultPrevented).toBeFalsy();
        expect(end.defaultPrevented).toBeFalsy();
    });

    it('still lets a panel button take the normal tap path', () => {
        mount();
        const v = view();
        v.handleTouchStart(touch('touchstart', 40, 20, button, true));
        expect(v.sent).toEqual([]);
        expect(v._uiTouchX).toBe(40);
        expect(v._uiTouchY).toBe(20);
    });
});
