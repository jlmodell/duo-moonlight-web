/*
 * MoonlightWeb — Duo single-app launcher.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
    armLaunchForApp,
    isDesktopApp,
    peekLaunchMode,
    readSingleAppMode,
    splitLauncherApps,
    writeSingleAppMode,
    SINGLE_APP_MODE_KEY,
    clearLaunchMode,
} from '../js/ui/duo/singleApp.js';

describe('single-app launcher helpers', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        clearLaunchMode();
    });

    it('recognizes the host desktop entry by the names hosts actually use', () => {
        expect(isDesktopApp({ name: 'Desktop' })).toBe(true);
        expect(isDesktopApp({ name: 'Full Desktop' })).toBe(true);
        expect(isDesktopApp({ name: 'desktop mode' })).toBe(true);
        expect(isDesktopApp({ name: "This PC's screen" })).toBe(true);
        expect(isDesktopApp({ name: 'Steam' })).toBe(false);
        expect(isDesktopApp({ name: 'Desktop Widgets' })).toBe(false);
    });

    it('pulls the desktop card out and leaves the other apps in order', () => {
        const apps = [{ name: 'Cyberpunk 2077' }, { name: 'Desktop' }, { name: 'Steam' }];
        const split = splitLauncherApps(apps);
        expect(split.desktop.name).toBe('Desktop');
        expect(split.singles.map((a) => a.name)).toEqual(['Cyberpunk 2077', 'Steam']);
    });

    it('falls back to the grid when the host has no desktop entry', () => {
        const split = splitLauncherApps([{ name: 'Steam' }, { name: 'Chrome' }]);
        expect(split.desktop).toBeNull();
        expect(split.singles).toHaveLength(2);
    });

    it('defaults the single-app mode to Keys and remembers a later choice', () => {
        expect(readSingleAppMode(localStorage)).toBe('keys');
        writeSingleAppMode(localStorage, 'pad');
        expect(localStorage.getItem(SINGLE_APP_MODE_KEY)).toBe('pad');
        expect(readSingleAppMode(localStorage)).toBe('pad');
        writeSingleAppMode(localStorage, 'nope');
        expect(readSingleAppMode(localStorage)).toBe('pad');
    });

    it('arms Keys for a single app and leaves Full Desktop on the last panel mode', () => {
        expect(armLaunchForApp({ name: 'VS Code' }, localStorage)).toBe('keys');
        expect(peekLaunchMode()).toBe('keys');
        writeSingleAppMode(localStorage, 'touch');
        expect(armLaunchForApp({ name: 'Chrome' }, localStorage)).toBe('touch');
        expect(peekLaunchMode()).toBe('touch');
        expect(armLaunchForApp({ name: 'Desktop' }, localStorage)).toBeNull();
        expect(peekLaunchMode()).toBeNull();
    });
});
