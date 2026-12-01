# Duo layout

A portrait split for the iPhone Duo (Apple's 2026 foldable), held with the fold horizontal so the screen is a tiny laptop: picture on the top half, keyboard or Xbox pad on the bottom half. Folded, or turned sideways, the stream goes back to the ordinary full-screen overlay.

This page is how to run **this fork** as the page an iPhone opens, with the games coming from a Windows PC on **Vibepollo** (an Apollo fork). The Ubuntu machine only serves MoonlightWeb. It does not host a desktop of its own.

## What the phone does

Unfolded portrait is about 1.4:1 (the Duo's 164.6 × 117.8 mm). At that shape the stream fills the top pane, letterboxed, and a panel below it never covers the video. The stream buttons (keyboard, Duo, Share, Stop) sit in the bottom panel’s mode row, next to Keys / Pad / Touch and the gear. iOS does not deliver taps in the status-bar band, which is where those buttons used to be, so a tap there did nothing on a real Duo. The picture still starts under the safe-area inset. A gear setting, “Show what a tap hits”, names the element under the finger (`mw_duo_hit_debug`). The Keys / Pad / Touch switch sits inside the bottom panel, a little below the fold, and the picture keeps that extra height. One tap on the panel swaps:

- **Keys** — the laptop keyboard stays on screen. Keys have a little more room, and the arrows are an inverted T at the bottom right. A quick tap types the key under the finger and shows a small popup; Shift, Ctrl, Alt and Win light up when they are held, latched or locked, and a CAPS lamp tracks latched or locked Shift. The last characters sit in a strip above the keys. One finger on a letter, while Swipe is on (the default, remembered in `mw_duo_swipe`), draws a word: the trail is shown, and lifting sends the best English match plus a space, with two or three other candidates. Tapping a candidate backspaces that word and sends the other one. The Swipe key, or a long press on Space, switches that one-finger slide to the trackpad (Track). Two fingers anywhere on the keyboard are always the trackpad: a tap is right click, a drag scrolls. Sliding on Space moves the text cursor. A Left / Middle / Right row along the bottom edge does the clicks, and holding Left drags. Nothing asks iOS for the system keyboard or pointer lock. Key haptic is on unless it was turned off (`mw_duo_key_haptic`); a key click is off unless it was turned on (`mw_duo_key_click`).
- **Pad** — an Xbox pad on black, mirrored across the middle, in the style of a thin touch overlay. LB and LT sit on the left, RB and RT on the right, and SHARE, VIEW and START across the top. SHARE sends the guide/capture button (the bit the virtual Xbox pad can deliver). VIEW is Back/Select and START is Menu. The left stick is middle-left and ABXY is middle-right: Y gold, X blue, B coral, A green, each a thin colored ring. The d-pad is four separate rounded squares with about 1.2% of the width between their corners, and the right stick sits beside it. LS and RS are the stick clicks. A trackpad in the centre moves the host mouse with the same sensitivity as the Keys trackpad: one finger drags, a tap is left click, two fingers tap for right click or drag to scroll. Touches on it do not press pad buttons, and a stick can be held at the same time. Sticks are a thin ring, a gray knob half as wide, and four chevrons. Customize pad, in the gear menu or a long press on an empty part of the pad, drags and resizes every control, including the trackpad. While that is open nothing is sent to the host. Snapping is on: a 10px grid, and a guide when a control lines up with another, with the panel centre, or with its mirror across the middle. Done keeps the layout for that screen size (`mw_duo_pad_layout`); Reset puts this default back. A saved layout is left as it is, and the pad mentions Reset once.
- **Touch** — the keyboard stays as a keyboard (a tap types immediately, and swipe works the same way), and a finger on the picture is the mouse. Two fingers on the picture pinch from 1× to 4× and drag to pan. A two-finger double tap, or Reset zoom, returns to 1×. That pinch never reaches the host. While zoomed, the Keys trackpad keeps the cursor inside the view.

The choice is kept in `localStorage` (`mw_duo_panel`). A **Duo** button in the stream header cycles automatic / forced on / off (`mw_duo_force`). Automatic is on only for that unfolded portrait; forced on also splits an ordinary tall phone, which is useful in a desktop emulator. Landscape always stays full screen.

A gear on the mode switch opens resolution, bitrate, frame rate, codec, trackpad sensitivity, key haptic and key click, as a sheet over the panel. The dimmed area, Close, or the gear again dismisses it, and the pad and the keyboard send nothing to the host while it is open. Those stream fields are the same ones the settings page stores (`mw-streaming-settings`). On a phone, Auto resolution, Auto frame rate and Auto bitrate mean 1280×720, 60 fps and 7 Mbps until the user saves something else. They are not measured from the pane, the orientation or the screen refresh, and a resize does not relaunch the stream, so the keyboard stays put. On a desktop window that is tall enough for the split, Auto resolution is still the top pane in device pixels (CSS size × `devicePixelRatio`, nearest even width and height). Sensitivity (`mw_duo_track_sens`, 0.5× to 6×, default 3.3×) and acceleration (`mw_duo_track_accel`, on unless it was turned off) apply to the Keys trackpad and to scrolling, immediately, without a relaunch. One swipe across the pad is about two-thirds of a 1080p screen before acceleration. Fractional pixels add up, so a slow finger still moves. Applying resolution, bitrate, frame rate or codec relaunches a stream that is already up.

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
