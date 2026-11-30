/*
 * MoonlightWeb — TNR suite. Copyright (C) 2026 Bruno Martin.
 * GPLv3 — see repository LICENSE.
 *
 * Crayon mode steps, and the phone's stable 720p / 60 / 7 Mbps launch.
 */
import { describe, it, expect } from 'vitest';
import {
    CRAYON_RUNGS_KBPS,
    crayonTrouble,
    createCrayonController,
} from '../js/ui/duo/crayon.js';
import { handheldStreamPlan } from '../js/ui/duo/touchDefaults.js';

describe('crayon mode', () => {
    it('steps down through 3, 1.5 and 0.75, then back up after a quiet stretch', () => {
        const crayon = createCrayonController();
        const bad = {
            packetsLostDelta: 8,
            packetsReceivedDelta: 100,
            framesDroppedDelta: 0,
            freezeCountDelta: 0,
            jitterBufferMs: 10,
            rttMs: 40,
        };
        let now = 1000;
        expect(crayon.sample({ ...bad, now }).changed).toBe(false);
        now += 2500;
        let step = crayon.sample({ ...bad, now });
        expect(step).toMatchObject({ changed: true, kbps: 3000, degraded: true });
        now += 2500;
        step = crayon.sample({ ...bad, now });
        expect(step.kbps).toBe(1500);
        now += 2500;
        step = crayon.sample({ ...bad, now });
        expect(step.kbps).toBe(750);
        now += 2500;
        expect(crayon.sample({ ...bad, now }).changed).toBe(false);
        expect(crayon.kbps).toBe(CRAYON_RUNGS_KBPS[3]);

        const calm = {
            packetsLostDelta: 0,
            packetsReceivedDelta: 200,
            framesDroppedDelta: 0,
            freezeCountDelta: 0,
            jitterBufferMs: 12,
            rttMs: 30,
        };
        now += 1000;
        expect(crayon.sample({ ...calm, now }).changed).toBe(false);
        now += 12000;
        step = crayon.sample({ ...calm, now });
        expect(step).toMatchObject({ changed: true, kbps: 1500, degraded: true });
    });

    it('treats loss, a fat jitter buffer, dropped frames, RTT and a freeze as trouble', () => {
        expect(crayonTrouble({ packetsLostDelta: 10, packetsReceivedDelta: 90 })).toBe(true);
        expect(crayonTrouble({ jitterBufferMs: 120 })).toBe(true);
        expect(crayonTrouble({ framesDroppedDelta: 4 })).toBe(true);
        expect(crayonTrouble({ rttMs: 200 })).toBe(true);
        expect(crayonTrouble({ freezeCountDelta: 1 })).toBe(true);
        expect(
            crayonTrouble({
                packetsLostDelta: 0,
                packetsReceivedDelta: 200,
                jitterBufferMs: 20,
                rttMs: 40,
            }),
        ).toBe(false);
    });
});

describe('handheld stream defaults', () => {
    it('asks for 720p, 60 fps and 7 Mbps until the user saves a value', () => {
        const plan = handheldStreamPlan({});
        expect(plan.size).toMatchObject({
            height: 720,
            aspect: '1280:720',
            followsScreen: false,
        });
        expect(plan.fps).toBe(60);
        expect(plan.bitrateKbps).toBe(7000);
        expect(plan.crayon).toBe(true);
    });

    it('keeps a resolution, a frame rate and a pinned bitrate the user set', () => {
        const plan = handheldStreamPlan({
            stream_resolution: 'fixed',
            stream_height: 1080,
            stream_fps: 30,
            stream_bitrate_auto: false,
            stream_bitrate: 12000,
        });
        expect(plan.size).toBeNull();
        expect(plan.fps).toBe(30);
        expect(plan.bitrateKbps).toBe(12000);
        expect(plan.crayon).toBe(false);
    });
});
