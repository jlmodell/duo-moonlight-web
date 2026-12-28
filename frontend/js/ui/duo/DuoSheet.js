/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Duo layout (fork): the gear sheet. Sensitivity applies at once. Resolution,
 * bitrate, frame rate and codec go through the existing streaming settings.
 */

import { t } from '../../i18n/i18n.js';
import {
    CODECS,
    FIXED_HEIGHTS,
    FPS_CHOICES,
    TRACK_GAIN_MAX,
    TRACK_GAIN_MIN,
    clampTrackGain,
    formFromSettings,
    qualityPatchFromForm,
    readStreamSettings,
    readTrackSettings,
    readTypingSettings,
    writeStreamSettings,
    writeTrackSettings,
    writeTypingSettings,
} from './duoSettings.js';

const CODEC_LABEL = {
    auto: 'settings.codecAuto',
    h264: 'settings.codecH264',
    hevc: 'settings.codecHevc',
    av1: 'settings.codecAv1',
};

/**
 * @param {HTMLElement} parent the duo panel
 * @param {{
 *   storage: Storage|null,
 *   onTrack: (s: {gain: number, accel: boolean}) => void,
 *   onQuality: (patch: object) => void,
 *   onCustomize?: () => void,
 *   onShow?: (open: boolean) => void,
 * }} opts
 */
export class DuoSheet {
    constructor(parent, opts) {
        this._parent = parent;
        this._opts = opts;
        this._el = null;
        this._backdrop = null;
        this._kb = null;
        this._open = false;
    }

    mount() {
        const backdrop = document.createElement('div');
        backdrop.className = 'duo-sheet-backdrop';
        backdrop.hidden = true;
        backdrop.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.close();
        });
        this._backdrop = backdrop;
        const el = document.createElement('div');
        el.className = 'duo-sheet';
        el.hidden = true;
        el.addEventListener('pointerdown', (e) => e.stopPropagation());
        el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: false });
        this._el = el;
        this._parent.append(backdrop, el);
        this._render();
    }

    destroy() {
        if (this._backdrop) this._backdrop.remove();
        this._backdrop = null;
        if (this._el) this._el.remove();
        this._el = null;
        this._closeKeyboardSettings();
    }

    get open() {
        return this._open;
    }

    toggle() {
        this._setOpen(!this._open);
    }

    close() {
        this._setOpen(false);
    }

    _setOpen(open) {
        const was = this._open;
        this._open = !!open;
        if (!this._el) return;
        if (this._open) this._render();
        this._el.hidden = !this._open;
        if (this._backdrop) this._backdrop.hidden = !this._open;
        if (was !== this._open && this._opts.onShow) this._opts.onShow(this._open);
    }

    _render() {
        const el = this._el;
        if (!el) return;
        const track = readTrackSettings(this._opts.storage);
        const form = formFromSettings(readStreamSettings(this._opts.storage));
        el.replaceChildren();

        const title = document.createElement('div');
        title.className = 'duo-sheet-title';
        title.textContent = t('duo.settings');
        el.appendChild(title);

        const typing = readTypingSettings(this._opts.storage);
        el.appendChild(this._slider(track));
        el.appendChild(this._accel(track.accel));
        const flags = this._typingFlags(typing);
        flags.appendChild(this._hitDebug());
        el.appendChild(flags);
        el.appendChild(this._keyboardSettingsButton());
        el.appendChild(this._resolution(form.resolution));
        el.appendChild(this._bitrate(form));
        el.appendChild(this._fps(form.fps));
        el.appendChild(this._codec(form.codec));
        el.appendChild(this._customize());
        el.appendChild(this._actions());
    }

    _row(labelText) {
        const row = document.createElement('div');
        row.className = 'duo-sheet-row';
        const label = document.createElement('label');
        label.textContent = labelText;
        row.appendChild(label);
        return row;
    }

    _slider(track) {
        const row = this._row(t('duo.sensitivity'));
        const value = document.createElement('span');
        value.textContent = track.gain.toFixed(1) + '×';
        row.querySelector('label').append(' ', value);
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(TRACK_GAIN_MIN);
        input.max = String(TRACK_GAIN_MAX);
        input.step = '0.1';
        input.value = String(track.gain);
        input.addEventListener('input', () => {
            const gain = clampTrackGain(input.value);
            value.textContent = gain.toFixed(1) + '×';
            const accel = this._el.querySelector('#duo-accel');
            const next = { gain, accel: !!(accel && accel.checked) };
            writeTrackSettings(this._opts.storage, next);
            this._opts.onTrack(next);
        });
        row.appendChild(input);
        return row;
    }

    _accel(on) {
        const row = this._row(t('duo.accel'));
        const wrap = document.createElement('label');
        wrap.className = 'duo-sheet-inline';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = 'duo-accel';
        input.checked = on;
        input.addEventListener('change', () => {
            const range = this._el.querySelector('input[type="range"]');
            const next = {
                gain: clampTrackGain(range ? range.value : TRACK_GAIN_MIN),
                accel: input.checked,
            };
            writeTrackSettings(this._opts.storage, next);
            this._opts.onTrack(next);
        });
        const hint = document.createElement('span');
        hint.textContent = t('duo.accelHint');
        wrap.append(input, hint);
        row.appendChild(wrap);
        return row;
    }

    _typingFlags(typing) {
        const row = document.createElement('div');
        row.className = 'duo-sheet-row duo-sheet-flags';
        for (const [field, labelKey] of [
            ['haptic', 'duo.haptic'],
            ['click', 'duo.keyClick'],
        ]) {
            const label = document.createElement('label');
            label.className = 'duo-sheet-inline';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = !!typing[field];
            input.addEventListener('change', () => {
                const next = readTypingSettings(this._opts.storage);
                next[field] = input.checked;
                writeTypingSettings(this._opts.storage, next);
                if (this._opts.onTyping) this._opts.onTyping(next);
            });
            label.append(input, document.createTextNode(t(labelKey)));
            row.appendChild(label);
        }
        return row;
    }

    _keyboardSettingsButton() {
        const row = document.createElement('div');
        row.className = 'duo-sheet-actions';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary';
        btn.dataset.kbSettings = '1';
        btn.textContent = t('duo.kbSettings');
        btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.close();
            this._openKeyboardSettings();
        });
        row.appendChild(btn);
        return row;
    }

    _picture() {
        const overlay =
            this._parent && this._parent.closest && this._parent.closest('.stream-overlay');
        return (overlay && overlay.querySelector('.stream-canvas-area')) || this._parent;
    }

    _openKeyboardSettings() {
        this._closeKeyboardSettings();
        const card = document.createElement('div');
        card.className = 'duo-kb-settings';
        card.addEventListener('pointerdown', (e) => e.stopPropagation());
        const title = document.createElement('h2');
        title.textContent = t('duo.kbSettings');
        card.appendChild(title);
        const typing = readTypingSettings(this._opts.storage);
        card.appendChild(
            this._kbToggle(
                'swapEscCaps',
                typing.swapEscCaps,
                'duo.swapEscCaps',
                'duo.swapEscCapsHint',
            ),
        );
        card.appendChild(
            this._kbToggle(
                'nextLetter',
                typing.nextLetter,
                'duo.nextLetterBias',
                'duo.nextLetterBiasHint',
            ),
        );
        card.appendChild(this._kbToggle('click', typing.click, 'duo.keyClick', 'duo.keyClickHint'));
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'btn btn-secondary duo-kb-settings-close';
        close.textContent = t('duo.close');
        close.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._closeKeyboardSettings();
        });
        card.appendChild(close);
        this._picture().appendChild(card);
        this._kb = card;
    }

    _kbToggle(field, on, labelKey, hintKey) {
        const row = document.createElement('label');
        row.className = 'duo-kb-toggle';
        const text = document.createElement('span');
        text.className = 'duo-kb-toggle-copy';
        const name = document.createElement('strong');
        name.textContent = t(labelKey);
        const hint = document.createElement('span');
        hint.className = 'duo-kb-toggle-hint';
        hint.textContent = t(hintKey);
        text.append(name, hint);
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!on;
        input.dataset.kb = field;
        input.addEventListener('change', () => {
            const next = readTypingSettings(this._opts.storage);
            next[field] = input.checked;
            writeTypingSettings(this._opts.storage, next);
            if (this._opts.onTyping) this._opts.onTyping(next);
        });
        row.append(text, input);
        return row;
    }

    _closeKeyboardSettings() {
        if (this._kb) this._kb.remove();
        this._kb = null;
    }

    _hitDebug() {
        const label = document.createElement('label');
        label.className = 'duo-sheet-inline';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!this._opts.hitDebug;
        input.addEventListener('change', () => {
            this._opts.hitDebug = input.checked;
            if (this._opts.onHitDebug) this._opts.onHitDebug(input.checked);
        });
        label.append(input, document.createTextNode(t('duo.hitDebug')));
        return label;
    }

    _resolution(current) {
        const row = this._row(t('duo.resolution'));
        const select = document.createElement('select');
        select.id = 'duo-resolution';
        const options = [
            ['auto', t('duo.resolutionAuto')],
            ['device', t('settings.resolutionDevice')],
        ].concat(FIXED_HEIGHTS.map((h) => [String(h), h + 'p']));
        for (const [value, label] of options) {
            const opt = document.createElement('option');
            opt.value = value;
            opt.textContent = label;
            opt.selected = value === current;
            select.appendChild(opt);
        }
        row.appendChild(select);
        return row;
    }

    _bitrate(form) {
        const row = this._row(t('settings.bitrate'));
        const wrap = document.createElement('label');
        wrap.className = 'duo-sheet-inline';
        const auto = document.createElement('input');
        auto.type = 'checkbox';
        auto.id = 'duo-bitrate-auto';
        auto.checked = form.bitrateAuto;
        const autoLabel = document.createElement('span');
        autoLabel.textContent = t('duo.bitrateAuto');
        wrap.append(auto, autoLabel);
        const num = document.createElement('input');
        num.type = 'number';
        num.id = 'duo-bitrate';
        num.min = '1';
        num.max = '150';
        num.step = '1';
        num.value = String(form.bitrateMbps);
        num.disabled = form.bitrateAuto;
        auto.addEventListener('change', () => {
            num.disabled = auto.checked;
        });
        row.append(wrap, num);
        return row;
    }

    _fps(current) {
        const row = this._row(t('duo.fps'));
        const select = document.createElement('select');
        select.id = 'duo-fps';
        for (const fps of FPS_CHOICES) {
            const opt = document.createElement('option');
            opt.value = String(fps);
            opt.textContent = fps === 0 ? t('duo.fpsAuto') : t('settings.fpsSuffix', { fps });
            opt.selected = fps === current;
            select.appendChild(opt);
        }
        row.appendChild(select);
        return row;
    }

    _codec(current) {
        const row = this._row(t('settings.videoCodec'));
        const select = document.createElement('select');
        select.id = 'duo-codec';
        for (const codec of CODECS) {
            const opt = document.createElement('option');
            opt.value = codec;
            opt.textContent = t(CODEC_LABEL[codec]);
            opt.selected = codec === current;
            select.appendChild(opt);
        }
        row.appendChild(select);
        return row;
    }

    _customize() {
        const row = document.createElement('div');
        row.className = 'duo-sheet-actions';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary';
        btn.textContent = t('duo.customize');
        btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.close();
            if (this._opts.onCustomize) this._opts.onCustomize();
        });
        row.appendChild(btn);
        return row;
    }

    _actions() {
        const row = document.createElement('div');
        row.className = 'duo-sheet-actions';
        const apply = document.createElement('button');
        apply.type = 'button';
        apply.className = 'btn btn-primary';
        apply.textContent = t('duo.apply');
        apply.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._apply();
        });
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'btn btn-secondary';
        close.textContent = t('duo.close');
        close.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggle();
        });
        row.append(apply, close);
        return row;
    }

    _apply() {
        const el = this._el;
        if (!el) return;
        const resolution = el.querySelector('#duo-resolution');
        const bitrate = el.querySelector('#duo-bitrate');
        const bitrateAuto = el.querySelector('#duo-bitrate-auto');
        const fps = el.querySelector('#duo-fps');
        const codec = el.querySelector('#duo-codec');
        const form = {
            resolution: resolution ? resolution.value : 'auto',
            bitrateMbps: bitrate ? Number(bitrate.value) : 20,
            bitrateAuto: !!(bitrateAuto && bitrateAuto.checked),
            fps: fps ? Number(fps.value) : 0,
            codec: codec ? codec.value : 'auto',
        };
        const patch = qualityPatchFromForm(form);
        writeStreamSettings(this._opts.storage, patch);
        this._opts.onQuality(patch);
        this.toggle();
    }
}
