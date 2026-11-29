/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): trackpad feel, and the stream settings the gear writes
 * into the same localStorage object SettingsView already owns.
 */

/** Same key as SettingsView. Merging into it is how a change reaches launch. */
export const STREAM_SETTINGS_KEY = 'mw-streaming-settings';

export const TRACK_GAIN_KEY = 'mw_duo_track_sens';
export const TRACK_ACCEL_KEY = 'mw_duo_track_accel';

/**
 * One swipe across a ~393px pad is about two-thirds of a 1080p screen and
 * about half of a 1440p screen, before acceleration. The old 2.4× default
 * died in the host's integer mouse packet.
 */
export const TRACK_GAIN_DEFAULT = 3.3;
export const TRACK_GAIN_MIN = 0.5;
export const TRACK_GAIN_MAX = 6;

export const FIXED_HEIGHTS = [720, 1080, 1440, 2160];
export const FPS_CHOICES = [0, 30, 60, 90, 120];
export const CODECS = ['auto', 'h264', 'hevc', 'av1'];

/** @param {number} n */
export function clampTrackGain(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return TRACK_GAIN_DEFAULT;
    const clamped = Math.min(TRACK_GAIN_MAX, Math.max(TRACK_GAIN_MIN, v));
    return Math.round(clamped * 10) / 10;
}

/**
 * @param {Storage|null} storage
 * @returns {{gain: number, accel: boolean}}
 */
export function readTrackSettings(storage) {
    const fallback = { gain: TRACK_GAIN_DEFAULT, accel: true };
    if (!storage) return fallback;
    try {
        const rawGain = storage.getItem(TRACK_GAIN_KEY);
        const gain = clampTrackGain(
            rawGain == null || rawGain === '' ? TRACK_GAIN_DEFAULT : rawGain,
        );
        // Missing key means on. An explicit '0' stays off.
        const rawAccel = storage.getItem(TRACK_ACCEL_KEY);
        const accel = rawAccel == null ? true : rawAccel === '1';
        return { gain, accel };
    } catch (e) {
        return fallback;
    }
}

/**
 * @param {Storage|null} storage
 * @param {{gain: number, accel: boolean}} settings
 */
export function writeTrackSettings(storage, settings) {
    if (!storage) return;
    try {
        storage.setItem(TRACK_GAIN_KEY, String(clampTrackGain(settings.gain)));
        storage.setItem(TRACK_ACCEL_KEY, settings.accel ? '1' : '0');
    } catch (e) {
        /* private mode */
    }
}

/** @param {Storage|null} storage */
export function readStreamSettings(storage) {
    if (!storage) return {};
    try {
        const raw = storage.getItem(STREAM_SETTINGS_KEY);
        const obj = raw ? JSON.parse(raw) : {};
        return obj && typeof obj === 'object' ? obj : {};
    } catch (e) {
        return {};
    }
}

/**
 * Merge a patch into the existing streaming settings. Other keys stay.
 * @param {Storage|null} storage
 * @param {object} patch
 */
export function writeStreamSettings(storage, patch) {
    const next = { ...readStreamSettings(storage), ...patch };
    if (!storage) return next;
    try {
        storage.setItem(STREAM_SETTINGS_KEY, JSON.stringify(next));
    } catch (e) {
        /* private mode */
    }
    return next;
}

/**
 * What the gear sheet shows, read back from the shared settings object.
 * @param {object} obj
 */
export function formFromSettings(obj) {
    const stored = obj || {};
    const mode = stored.stream_resolution || 'auto';
    const height = Number(stored.stream_height) || 1080;
    const resolution =
        mode === 'fixed'
            ? String(FIXED_HEIGHTS.includes(height) ? height : 1080)
            : mode === 'device'
              ? 'device'
              : 'auto';
    const bitrateKbps = Number(stored.stream_bitrate) || 20000;
    const fps = Number(stored.stream_fps);
    const codec = CODECS.includes(stored.video_codec) ? stored.video_codec : 'auto';
    return {
        resolution,
        bitrateMbps: Math.max(1, Math.round(bitrateKbps / 1000)),
        bitrateAuto: stored.stream_bitrate_auto !== false,
        fps: FPS_CHOICES.includes(fps) ? fps : 0,
        codec,
    };
}

/**
 * The keys SettingsView writes for resolution, bitrate, frame rate and codec.
 * Auto resolution stays `auto`, which the Duo launch path turns into the top pane.
 * @param {{resolution: string, bitrateMbps: number, bitrateAuto: boolean, fps: number, codec: string}} form
 */
export function qualityPatchFromForm(form) {
    const fixed = FIXED_HEIGHTS.map(String).includes(form.resolution);
    const patch = {
        stream_resolution: fixed ? 'fixed' : form.resolution === 'device' ? 'device' : 'auto',
        stream_fps: FPS_CHOICES.includes(Number(form.fps)) ? Number(form.fps) : 0,
        video_codec: CODECS.includes(form.codec) ? form.codec : 'auto',
        stream_bitrate_auto: !!form.bitrateAuto,
    };
    if (fixed) patch.stream_height = Number(form.resolution);
    if (!form.bitrateAuto)
        patch.stream_bitrate = Math.max(1, Math.round(Number(form.bitrateMbps) * 1000));
    return patch;
}
