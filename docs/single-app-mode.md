# Single-app mode

The host list can open one Rubylight (or Sunshine) app at a time, the way a Guacamole session opens one remote app. The picture stays in the top half of an unfolded Duo, and the keyboard, pad, or touch panel stays below it.

This runs in the normal Windows session. It is not Rubylight's isolated Workstation Mode: the app window is moved onto the display being streamed and maximized there.

## On the phone

1. Open the host. **Full Desktop** streams the whole desktop. The cards under **Single apps** launch one app.
2. **Auto-open in** chooses Keys, Touch, or Pad for the next single-app launch. The choice is kept in the browser (`mw_duo_single_app_mode`) and starts on Keys. Full Desktop still opens in the panel mode you last used.
3. During a single-app stream, **Apps** in the bottom bar lists Full Desktop and the other apps. Pick one to switch, or **Quit current app** to close it and return to the host.

A green mark on a card means that app is already running. Tap it to resume.

## On the Windows PC

Rubylight still streams a display. Each single-app entry starts a helper that launches the program (or brings it forward) and maximizes it on that display.

1. Copy `scripts/windows/launch-single-app.ps1` to the PC, for example `C:\moonlight\launch-single-app.ps1`.
2. In Rubylight, keep the usual **Desktop** entry.
3. Add one application per program. Set the command to the helper, and pass the real executable:

```text
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\moonlight\launch-single-app.ps1" -Exe "C:\Users\you\AppData\Local\Programs\Microsoft VS Code\Code.exe"
```

Optional arguments:

| Flag | Meaning |
| --- | --- |
| `-Arguments "..."` | Command line passed to the executable on a fresh start |
| `-DisplayIndex 0` | Screen index. Leave it off to use the primary display |
| `-WaitSeconds 20` | How long to wait for the main window |

Make the display Rubylight streams the primary display, or pass the matching `-DisplayIndex`. The helper then moves the window onto that screen and maximizes it so it fills the Duo's top pane.

4. Name the desktop entry `Desktop` (or `Full Desktop`). Other entries show up as single apps, in the order the host returns them after the desktop card.

If the executable is already open, the helper focuses that window and does not start a second copy.
