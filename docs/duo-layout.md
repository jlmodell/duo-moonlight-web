# Duo layout

A portrait split for the iPhone Duo (Apple's 2026 foldable), held with the fold horizontal so the screen is a tiny laptop: picture on the top half, keyboard or Xbox pad on the bottom half. Folded, or turned sideways, the stream goes back to the ordinary full-screen overlay.

This page is how to run **this fork** as the page an iPhone opens, with the games coming from a Windows PC on **Vibepollo** (an Apollo fork). The Ubuntu machine only serves MoonlightWeb. It does not host a desktop of its own.

## What the phone does

Unfolded portrait is about 1.4:1 (the Duo's 164.6 × 117.8 mm). At that shape the stream fills the top half, letterboxed, and the bottom half is a panel that never covers the video. One tap on the panel swaps:

- **Keys** — a laptop keyboard (number row, Esc, Tab, sticky Ctrl / Win / Alt / Shift, arrows, Enter, Backspace, F-keys on Fn) and a trackpad under it. One finger moves the mouse, a tap is left click, two fingers tap for right click or drag to scroll, and a hold then a drag holds the left button. Nothing asks iOS for the system keyboard or pointer lock.
- **Pad** — the same virtual Xbox pad MoonlightWeb already sends, fitted to the bottom half, including analog LT / RT. Several fingers work at once.
- **Touch** — the keyboard stays, and a finger on the picture is the mouse.

The choice is kept in `localStorage` (`mw_duo_panel`). A **Duo** button in the stream header cycles automatic / forced on / off (`mw_duo_force`). Automatic is on only for that unfolded portrait; forced on also splits an ordinary tall phone, which is useful in a desktop emulator. Landscape always stays full screen.

With **Settings → resolution → Auto**, the request is the top pane in device pixels (CSS size × `devicePixelRatio`, nearest even width and height) rather than 1080p, so Vibepollo's virtual display matches the picture.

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
sudo docker exec moonlightweb moonlightweb --new-pin
sudo docker exec moonlightweb moonlightweb --status
```

`--status` prints the URL and the access PIN. Open `https://<tailscale-ip-or-magicdns>` (or the name `--status` prints) in Safari on the iPhone. Accept the self-signed certificate, then type the access PIN from `--new-pin`. That PIN is for the page. It is not the pairing PIN.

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

Then the `native_host_enabled` edit, `--new-pin`, and the Vibepollo pairing above. An existing `mw-data` volume keeps the paired hosts and the PIN; a new volume starts from scratch.

`--network host` is required for discovery and for the stream's UDP. Do not publish individual ports instead unless you have already read why the image refuses to work that way in [docker/README.md](../docker/README.md).
