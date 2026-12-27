/*
 * MoonlightWeb — Duo single-app launcher (fork).
 * The in-stream Apps sheet: Full Desktop and the host's other apps, plus Quit.
 */

import { t } from '../../i18n/i18n.js';
import { isDesktopApp, splitLauncherApps } from './singleApp.js';

export class DuoAppsSheet {
    /**
     * @param {HTMLElement} parent the stream overlay
     * @param {{
     *   list: () => {apps: Array<object>, currentId: number, runningId: number}|null,
     *   onSwitch: (appId: number) => void,
     *   onQuit: () => void,
     *   onShow?: (open: boolean) => void,
     * }} sink
     */
    constructor(parent, sink) {
        this._parent = parent;
        this._sink = sink;
        this._el = null;
        this._open = false;
    }

    mount() {
        const el = document.createElement('div');
        el.className = 'duo-apps-sheet';
        el.hidden = true;
        el.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            if (e.target === el) this.close();
        });
        this._parent.appendChild(el);
        this._el = el;
    }

    destroy() {
        if (this._el) this._el.remove();
        this._el = null;
        this._open = false;
    }

    get open() {
        return this._open;
    }

    toggle() {
        if (this._open) this.close();
        else this.show();
    }

    show() {
        if (!this._el) return;
        this._paint();
        this._el.hidden = false;
        this._open = true;
        if (this._sink.onShow) this._sink.onShow(true);
    }

    close() {
        if (!this._el || !this._open) return;
        this._el.hidden = true;
        this._open = false;
        if (this._sink.onShow) this._sink.onShow(false);
    }

    _paint() {
        const info = (this._sink.list && this._sink.list()) || {
            apps: [],
            currentId: 0,
            runningId: 0,
        };
        const apps = Array.isArray(info.apps) ? info.apps : [];
        const { desktop, singles } = splitLauncherApps(apps);
        const rows = [];
        if (desktop) rows.push(desktop);
        for (const app of singles) rows.push(app);
        if (!rows.length && apps.length) rows.push(...apps);

        const card = document.createElement('div');
        card.className = 'duo-apps-card';
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-label', t('duo.appsTitle'));

        const head = document.createElement('div');
        head.className = 'duo-apps-head';
        const title = document.createElement('strong');
        title.textContent = t('duo.appsTitle');
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'duo-apps-close';
        close.textContent = t('duo.close');
        close.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.close();
        });
        head.append(title, close);

        const list = document.createElement('div');
        list.className = 'duo-apps-list';
        for (const app of rows) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'duo-apps-row';
            btn.dataset.appId = String(app.id);
            const current = app.id === info.currentId;
            const running = info.runningId > 0 && app.id === info.runningId;
            if (current) btn.classList.add('is-current');
            if (running) btn.classList.add('is-running');
            const name = document.createElement('span');
            name.className = 'duo-apps-name';
            name.textContent = isDesktopApp(app)
                ? t('apps.fullDesktop')
                : app.displayName || app.name;
            const meta = document.createElement('span');
            meta.className = 'duo-apps-meta';
            if (current) meta.textContent = t('duo.appsCurrent');
            else if (running) meta.textContent = t('apps.runningResume');
            else if (isDesktopApp(app)) meta.textContent = t('apps.fullDesktopHint');
            else meta.textContent = t('apps.appWindow');
            btn.append(name, meta);
            btn.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.close();
                if (!current && this._sink.onSwitch) this._sink.onSwitch(app.id);
            });
            list.appendChild(btn);
        }

        const quit = document.createElement('button');
        quit.type = 'button';
        quit.className = 'duo-apps-quit';
        quit.textContent = t('duo.appsQuit');
        quit.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.close();
            if (this._sink.onQuit) this._sink.onQuit();
        });

        card.append(head, list, quit);
        this._el.replaceChildren(card);
    }
}
