# Duo layout

A portrait split for the iPhone Duo (Apple's 2026 foldable), held with the fold horizontal so the screen is a tiny laptop: picture on the top half, and a keyboard or Joy-Con pad on the bottom half. Touch mode uses the whole screen. Folded, or turned sideways, the stream goes back to the ordinary full-screen overlay.

This page is how to run **this fork** as the page an iPhone opens, with the games coming from a Windows PC on **Vibepollo** (an Apollo fork). The Ubuntu machine only serves MoonlightWeb. It does not host a desktop of its own.

## What the phone does

Unfolded portrait is about 1.4:1 (the Duo's 164.6 × 117.8 mm). At that shape the stream fills the top pane, letterboxed, and a panel below it never covers the video. The stream buttons (Duo, Share, Stop) sit in the bottom panel’s mode row, next to Keys / Pad / Touch, a Stream touch chip, Apps, and the gear. Apps opens the host's desktop and single apps so you can switch without leaving the stream. Single-app launches are described in [single-app-mode.md](single-app-mode.md). The old keyboard button is not in that row: Keys is the keyboard. iOS does not deliver taps in the status-bar band, which is where those buttons used to be, so a tap there did nothing on a real Duo. The picture still starts under the safe-area inset. A gear setting, “Show what a tap hits”, names the element under the finger (`mw_duo_hit_debug`). The Keys / Pad / Touch switch sits inside the bottom panel, a little below the fold, and the picture keeps that extra height. One tap on the panel swaps:

- **Keys** — a centered 75% keyboard and nothing else (no typing preview, no trackpad strip, no click row). Six rows: a slim Esc F1–F12 Del row, the number row, staggered QWERTY, the home row, Shift with ↑, and Ctrl/Win/Alt/Nav/Space/Alt/Fn with ← ↓ →. Letters start lowercase. Shift flips letters and symbols; Caps Lock flips letters only. A tap on Shift, Ctrl, Alt or Win latches it for the next key and shows a combo pill on the picture; a second tap locks it. Nav replaces the keys with a WASD arrow pad and Left/Right, and ABC returns to the keyboard. Keyboard Settings, from the gear, can swap Esc with Caps Lock, turn next-letter touch bias off, and turn the key click on. The click stays off until that toggle is on. Holding Space and sliding sideways scrubs the cursor with Left and Right. A short Tab tap sends Tab; holding Tab sends Shift+Tab. Backspace, Del, and the arrows repeat, and the repeat speeds up while the key stays down. Fn, held or tapped on, turns the arrows into Home, End, PgUp and PgDn. Swipe typing on letters still works.
- **Pad** — two glossy bright-orange Joy-Con shells (about 55% opacity) with the picture showing through, and dark domed buttons. LT and LB are pills on the left, RB and RT on the right. The left stick is upper-left, VIEW is inner-upper, the d-pad is four round buttons in a ring, and L3 sits lower-outer of the left stick. MENU is inner-upper on the right, ABXY is a diamond (Y gold, X blue, B coral, A green letters), the right stick sits lower and inward of A, and R3 is lower-outer of that stick. SHARE sits above a vector Guide orb in the center gap; both send the guide bit. There is no pad trackpad. Customize pad still moves and resizes the buttons, and Reset restores this layout. A saved layout is kept; the first time one is opened a hint says Reset gives the Joy-Con pad (`mw_duo_joy_hint`).
- **Touch** — the default when a stream starts. The picture fills the screen and the mode row stays along the bottom. A floating Controller pill opens the pad. In Pad, Keys, and Touch, the picture is a touchscreen: a tap is left click, a long press (about half a second) or a two-finger tap is right click, one finger drags at that point, and two fingers drag to scroll. A pinch still zooms the picture locally, from 1× to 4×. A small Touch enabled hint fades after a few seconds. A finger on the pad never becomes a click on the stream.

The choice is kept in `localStorage` (`mw_duo_panel`). A **Duo** button in the stream header cycles automatic / forced on / off (`mw_duo_force`). Automatic is on only for that unfolded portrait; forced on also splits an ordinary tall phone, which is useful in a desktop emulator. Landscape always stays full screen.

A gear on the mode switch opens resolution, bitrate, frame rate, codec, trackpad sensitivity, key haptic, key click, and Keyboard Settings, as a sheet over the panel. The dimmed area, Close, or the gear again dismisses it, and the pad and the keyboard send nothing to the host while it is open. Those stream fields are the same ones the settings page stores (`mw-streaming-settings`). On a phone, Auto resolution, Auto frame rate and Auto bitrate mean 1280×720, 60 fps and 7 Mbps until the user saves something else. They are not measured from the pane, the orientation or the screen refresh, and a resize does not relaunch the stream, so the keyboard stays put. On a desktop window that is tall enough for the split, Auto resolution is still the top pane in device pixels (CSS size × `devicePixelRatio`, nearest even width and height). Sensitivity (`mw_duo_track_sens`, 0.5× to 6×, default 3.3×) and acceleration (`mw_duo_track_accel`, on unless it was turned off) apply to two-finger scrolling on the picture, immediately, without a relaunch. One swipe across the picture is about two-thirds of a 1080p screen before acceleration. Fractional pixels add up, so a slow finger still moves. Applying resolution, bitrate, frame rate or codec relaunches a stream that is already up.

While Auto bitrate is on, crayon mode watches the WebRTC stats (packet loss, jitter buffer, frames dropped, round-trip time, freezes). If the trouble holds for about 2.5 seconds it asks for 3 Mbps, then 1.5, then 0.75, and steps back up after about 12 quiet seconds. That request is `clientbitrate`, which the native host applies between frames. A header badge says Low quality while the picture is stepped down. Sunshine, Apollo and Vibepollo take the bitrate at launch and ignore `clientbitrate` (and `clientfpscap`), so on those hosts the encoder stays at 7 Mbps and the badge stays off. The old congestion ladder, which relaunched the stream and rebuilt the page, does not run on a phone. The video element already fills the top pane and letterboxes, so a smaller frame would scale inside that box instead of resizing the keyboard.

A stream that drops on a network cut, or because the app was backgrounded, says Connection lost and offers Reconnect. It tries once by itself. The pairing message appears only when the host's own reply says the client is unpaired.

Add the page to the Home Screen. The manifest asks for fullscreen and does not lock landscape, so iOS Safari opens it as a full-screen portrait app.

## Run the official image on Ubuntu, over Tailscale

The phone and the Windows PC should both be on the tailnet. Install Tailscale on the Ubuntu server and on the PC, and confirm each can reach the other by its Tailscale IP (or MagicDNS name) before you care about the stream.

MoonlightWeb's own discovery and the stream's UDP want the container on the host's network stack. Bridge networking will not see the LAN, and it will not see the tailnet the way the host does.

```sh
sudo docker run -d --name moonlightweb \
  --network host \
  --cap-drop ALL --cap-add NET_BIND_SERVICE \
  -v mw-data:/data \
  --restart unless-stopped \
  ghcr.io/linckosz/moonlight-web:latest
```

Open the web ports on the host if a firewall is up (`443/tcp` for the page, `80/tcp` for the redirect, and the stream ranges in [docker/README.md](../docker/README.md)). Tailscale does not punch those for you.

This machine should not appear as a host. `native_host_enabled` is file-only (there is no switch in the UI, and no environment variable). After the first start, edit the settings file inside the volume and restart:

```sh
sudo docker exec moonlightweb \
  sed -i 's/"native_host_enabled": true/"native_host_enabled": false/' \
  /data/.local/share/MoonlightWeb/MoonlightWeb/settings.json
sudo docker restart moonlightweb
```

If the key is not in the file yet, add `"native_host_enabled": false` to the JSON object and restart. The native engine stays installed; the card for this server disappears, and no probe is spawned.

Set the credentials the container requires (a headless server does not trust the first browser):

```sh
sudo docker exec -it moonlightweb moonlightweb --set-admin-password
sudo docker exec -it moonlightweb moonlightweb --set-access-password
sudo docker exec moonlightweb moonlightweb --status
```

`--set-admin-password` is only for the admin page. `--set-access-password` is the page itself: type it once, and the Home Screen app stays signed in (Remember me is on by default, and the session cookie lasts 90 days, refreshed while you use it). The password is stored as a PBKDF2-SHA256 digest in `settings.json` (`access_password`). It is never written in plaintext, and failed attempts share the access PIN's lockout (3 failures, then 30 seconds, then longer).

The login field is a normal password field (`autocomplete="current-password"`) inside a form, with the session name as the username, so iOS Keychain can fill it. A one-time PIN from `--new-pin` still works in that same field if you need to sign in a second browser; using the PIN spends it, using the password does not.

`--status` prints the URL and whether the access password is set. Open `https://<tailscale-ip-or-magicdns>` (or the name `--status` prints) in Safari on the iPhone. Accept the self-signed certificate, then type the access password. That password is for the page. It is not the pairing PIN, and it is not the admin password.

`--new-pin` is still there when you want a one-time code instead. You do not need it once the access password is set.

## Pair with Vibepollo

1. On the Windows PC, Vibepollo is running and its web UI is reachable on the tailnet (Apollo's UI is `https://<pc>:47990`).
2. In MoonlightWeb, **Add computer** and enter the PC's Tailscale IP if the host does not show up on its own. mDNS does not cross Tailscale.
3. Open that computer. MoonlightWeb shows a **4-digit pairing PIN**.
4. Type that PIN into Vibepollo's own PIN field. MoonlightWeb issues it; Vibepollo consumes it. This is the reverse of the access PIN from `--new-pin`.
5. Pick a game. Leave resolution on **Auto**. Unfold the Duo (or tap **Duo** until the split is on) before launching if you want the virtual display to match the top pane. Folding or unfolding mid-stream relaunches Auto at the new pane size.

On the iPhone: Safari → Share → **Add to Home Screen**, then open MoonlightWeb from the icon so it starts fullscreen.

## Build an image from this fork

The official image does not contain the Duo layout. Build from this repository (the `Dockerfile` at the root is the same one upstream publishes):

```sh
docker build -t duo-moonlight-web .
```

Run it with the same flags as the official image, swapping only the image name:

```sh
sudo docker run -d --name moonlightweb \
  --network host \
  --cap-drop ALL --cap-add NET_BIND_SERVICE \
  -v mw-data:/data \
  --restart unless-stopped \
  duo-moonlight-web
```

Then the `native_host_enabled` edit, `--set-access-password`, and the Vibepollo pairing above. An existing `mw-data` volume keeps the paired hosts; a new volume starts from scratch.

`--network host` is required for discovery and for the stream's UDP. Do not publish individual ports instead unless you have already read why the image refuses to work that way in [docker/README.md](../docker/README.md).
