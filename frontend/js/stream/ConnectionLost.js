/*
 * MoonlightWeb — browser-based Sunshine/GameStream client.
 * Copyright (C) 2026 Bruno Martin <brunoocto@gmail.com>
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * A dropped stream must not be reported as "PIN is not entered". That string
 * is Sunshine's 401 status_message, and a dead session returns it while the
 * stored pairing is still good.
 */

/**
 * @param {{message?: string, responseBody?: {code?: string}}|null} err
 * @param {{paired?: boolean}|null} [host]
 */
export function isStreamDropError(err, host) {
    if (!err) return false;
    if (err.responseBody && err.responseBody.code === 'connection_lost') return true;
    const msg = String(err.message || '');
    if (!/PIN is not entered/i.test(msg)) return false;
    if (!host) return true;
    if (host.paired === false || host.isPaired === false) return false;
    return true;
}
