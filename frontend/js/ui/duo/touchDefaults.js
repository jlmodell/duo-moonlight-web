/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * A phone's first launch. Auto used to mean "measure the top pane again",
 * which changed the request whenever the viewport, the safe area or the
 * orientation moved, and that relaunch tore the keyboard down. Unless the
 * user has saved their own value, a phone asks for 1280×720, 60 fps and
 * 7 Mbps, and does not follow the pane.
 */

import { readResolutionChoice } from '../../util/StreamResolution.js';

export const HANDHELD_WIDTH = 1280;
export const HANDHELD_HEIGHT = 720;
export const HANDHELD_FPS = 60;
export const HANDHELD_BITRATE_KBPS = 7000;

/**
 * What this launch should ask for on a phone. `size` is null when the user
 * already chose a resolution. `crayon` is the adaptive bitrate, on only
 * while bitrate is still Auto.
 * @param {object} [settings]
 */
export function handheldStreamPlan(settings) {
    const stored = settings || {};
    const choice = readResolutionChoice(stored);
    const resolutionChosen = choice.mode !== 'auto';
    const fpsChosen = stored.stream_fps > 0;
    const bitratePinned = stored.stream_bitrate_auto === false;
    return {
        resolutionChosen,
        fpsChosen,
        bitratePinned,
        size: resolutionChosen
            ? null
            : {
                  height: HANDHELD_HEIGHT,
                  aspect: HANDHELD_WIDTH + ':' + HANDHELD_HEIGHT,
                  fitBox: true,
                  allowUpscale: false,
                  matchDisplay: false,
                  followsScreen: false,
                  fallback: null,
              },
        fps: fpsChosen ? stored.stream_fps : HANDHELD_FPS,
        bitrateKbps: bitratePinned ? stored.stream_bitrate : HANDHELD_BITRATE_KBPS,
        crayon: !bitratePinned,
    };
}
