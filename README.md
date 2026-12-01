<p align="center">
  <img src="build/icon.png" width="112" alt="ADA">
</p>

<h1 align="center">ADA</h1>

<p align="center">
  <b>A cockpit for your Claude Code sessions, on your Mac and in your pocket.</b><br>
  Every session alive on one screen, each with a mascot that shows what Claude is doing.<br>
  When one needs you, your phone tells you, and you answer from there.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-native-111?style=flat-square&logo=apple">
  <img src="https://img.shields.io/badge/phone-PWA-111?style=flat-square&logo=android">
  <img src="https://img.shields.io/badge/Windows-Electron-111?style=flat-square&logo=windows">
  <img src="https://img.shields.io/badge/Claude%20Code-sessions-d97757?style=flat-square">
  <img src="https://img.shields.io/badge/license-MIT-5AD8F2?style=flat-square">
</p>

<p align="center">
  <img src="docs/media/mac-cabina.gif" alt="ADA on macOS: the side panel with every session and its mascot, and the terminals arranged on screen" width="100%">
</p>

---

## Why

Running several Claude Code sessions at once is the normal way to work now: one fixing a bug, one writing docs, one
waiting for you to approve a command. In a pile of terminal tabs you only find out which one is stuck when you look, and
when you walk away from the desk, everything stops until you come back.

ADA gives each session a place on screen and a face, so you see at a glance who is working, who finished and who is waiting
for you. And because the work doesn't stop when you stand up, ADA lives on your phone too: you get "your turn" alerts,
you see the live terminal, you approve a step or send the next prompt, and files your sessions make land in your pocket.

## Three pieces

| | What it is | Where |
|---|---|---|
| **ADA for Mac** (the main one) | A native macOS app (Swift, SwiftUI, AppKit, [SwiftTerm](https://github.com/migueldeicaza/SwiftTerm)). A side panel with your sessions, real terminal windows, layouts, deep focus and global shortcuts. | [`macos/`](macos) |
| **ADA on your phone** | A web app you install on your phone's home screen. It's served by a small bridge on your Mac and reached through Tailscale Funnel, with passkey sign-in and push notifications. | [`macos/puente/`](macos/puente) |
| **ADA for Windows** | The cross-platform Electron version, with an onboarding flow, characters and the 23 strange attractors. It also runs on macOS. | [`src/`](src) |

> The Mac app and the phone app are in Spanish for now; menu names below are given in Spanish with a translation. The
> Electron version speaks English and Spanish.

---

## ADA for Mac

### The panel

A glass panel on the left (or along the bottom) lists every Claude Code session on your Mac, grouped by project. Each card
shows the project's color and mascot, the session's title, its state, how long it has been in that state, and its number
(⌘⇧1 … ⌘⇧9). Below the list there's a button for each project that opens a new session there.

<p align="center">
  <img src="docs/media/mac-panel.gif" alt="The panel hides in the screen edge and slides out when the cursor gets close" width="100%">
</p>

- **Hide it in the edge** (⌘⇧P): only a 6 px strip of glass is left. It peeks out as the cursor gets close and slides fully
  out when you touch the edge. Press ⌘⇧P again to pin it.
- **Move it to the other screen** (⌘⇧M): the panel and all of ADA's terminals move together and keep the same layout. You
  can also drag the panel to another screen; it snaps to the edge where you drop it.
- **Left or bottom:** Ver → Panel a la izquierda / Panel abajo (View → Panel on the left / at the bottom).

| State | When | What you see |
|---|---|---|
| **Working** (Trabajando) | Claude is thinking or running a tool | the mascot looks thoughtful |
| **Your turn** (Tu turno) | Claude finished, or is asking you something | the mascot is surprised, then happy; a macOS notification with a sound |
| **Asleep** | your turn has been waiting more than 15 minutes | the mascot falls asleep |
| **Terminal** | a shell with no Claude in it | just the project color |

ADA tells a session's state from the process running in the terminal and from the title Claude Code gives the window. It
doesn't read the conversation or send it anywhere.

### Sessions

- **ADA's own windows:** every session opens in a translucent dark glass window tinted with the project color, with the
  mascot in the header. Its eyes follow your cursor.
- **Terminal.app too:** sessions that already live in Terminal.app show up in the panel and take part in the layouts as well.
  ADA can install a Terminal profile per project, with the same tinted glass. It can also reopen a Terminal session inside
  ADA with `claude --resume`.
- **Projects:** `~/.ada/proyectos.json` maps folders to projects (name, color, mascot, keywords). A session belongs to the
  project whose folder contains it.
- **Permission mode:** sessions start with `claude --permission-mode auto` by default, so Claude only stops for risky steps.
  You can change this in settings, or from your phone.
- **Drop files anywhere:** drag a file from any app onto a terminal (ADA's or Terminal.app's) and its path is typed in,
  without holding Shift.
- **Mascots that cost nothing:** each mascot (NOVA, ÁMBAR, a Lorenz attractor or your logo) is recorded once per color as
  short loops: waiting, working, asleep, and a surprise for when Claude finishes. After that, Core Animation just plays the
  loops, and they freeze when the window is covered.

### Layouts

One key arranges every visible session on the screen, leaving room for the panel. ADA can also re-arrange the screen by
itself whenever a window opens or closes.

<p align="center">
  <img src="docs/media/mac-ordenar.gif" alt="Columns, grid, focus and by project, one after the other" width="100%">
</p>

| Key | Layout |
|---|---|
| ⌘⇧C | **Columns:** side by side |
| ⌘⇧G | **Grid:** rows and columns, as square as possible |
| ⌘⇧F | **Focus:** the front session takes 62 % on the left, the rest are stacked on the right |
| ⌘⇧Y | **By project:** one column per project, with its sessions stacked |
| ⌘⇧O | Repeat the last layout |

### Deep focus

<p align="center">
  <img src="docs/media/mac-foco-profundo.gif" alt="Deep focus: one session in the center, everything else blurred behind dark glass" width="100%">
</p>

**⌘⇧D** brings one session to the center of the screen. Everything else is blurred behind a curtain of dark glass, lit with
the project's color. Along the bottom, a strip shows your other sessions and their states: click one to swap it in. Press
⌘⇧D again, or click the background, and every window goes back to where it was.

### Jump around

<p align="center">
  <img src="docs/media/mac-saltar.gif" alt="⌘⇧1, ⌘⇧2, ⌘⇧3 bring each session to the front" width="100%">
</p>

**⌘⇧1 … ⌘⇧9** brings that session to the front. **⌘⇧N** opens a new session in the same project as the window you're in.

### Every shortcut

<p align="center">
  <img src="docs/media/mac-atajos.png" alt="The shortcuts sheet (⌘⇧A)" width="70%">
</p>

**⌘⇧A** shows them all. The ⌘⇧ shortcuts work while ADA is in front. **The same keys with ⌘⌥ work from any app**, even
when ADA is behind.

| Panel and sessions | |
|---|---|
| ⌘⇧P | Hide the panel in the edge, or pin it |
| ⌘⇧M | Move the panel (and ADA's terminals) to the other screen |
| ⌘⇧N | New session in the same project |
| ⌘⇧1 – 9 | Go to session 1 to 9 |
| ⌘⇧A | Show the shortcuts sheet |

| Arrange windows | |
|---|---|
| ⌘⇧C | Columns |
| ⌘⇧G | Grid |
| ⌘⇧F | Focus: one large, the rest beside it |
| ⌘⇧Y | By project |
| ⌘⇧O | Repeat the last layout |
| ⌘⇧D | Deep focus: one session in the center, the rest blurred |

| Inside an ADA window | |
|---|---|
| ⌘T | New session in the same project |
| ⌘W | Close the session |
| ⌘+ · ⌘− · ⌘0 | Larger text, smaller text, normal size |
| ⌃⌘F | Full screen |
| Drag a file | Types its path, without holding Shift |

### The `ada` command

From any terminal, including from inside a Claude session:

```bash
ada                       # show the panel
ada nova                  # new Claude session in a project (its id or name)
ada ordenar foco          # arrange: columnas | cuadricula | foco | proyectos
ada enviar informe.pdf "for you to review"   # send a file to your phone
ada avisar "the build finished"              # just a notification on your phone
ada remoto                # put the phone bridge online with Tailscale Funnel (ada remoto apagar turns it off)
```

`ada enviar` and `ada avisar` are what make "send it to my phone" work. Add a line like this to your `~/.claude/CLAUDE.md`
so every session knows about them:

```markdown
When I ask you to send me something on my phone, use `ada enviar <file> ["short message"]`, or `ada avisar "text"` to just notify me.
```

---

## ADA on your phone

This is the part that makes ADA more than a window manager. Your sessions keep working when you leave the desk, and now so
can you.

<table>
<tr>
<td width="33%" align="center"><img src="docs/media/phone-entrada.gif" alt="Sign in with your fingerprint" width="100%"></td>
<td width="33%" align="center"><img src="docs/media/phone-mando.gif" alt="Session cards, approving a step from the phone" width="100%"></td>
<td width="33%" align="center"><img src="docs/media/phone-terminal.gif" alt="Live terminal: write a prompt and watch Claude work" width="100%"></td>
</tr>
<tr>
<td align="center"><b>Your fingerprint</b><br><sub>A passkey linked to your Mac. No passwords, no accounts.</sub></td>
<td align="center"><b>Sessions</b><br><sub>What's waiting for you comes first. Approve a step with one tap.</sub></td>
<td align="center"><b>Live terminal</b><br><sub>Reflowed to fit the phone. Write, send keys, run commands.</sub></td>
</tr>
<tr>
<td width="33%" align="center"><img src="docs/media/phone-nueva.gif" alt="Open a new session from the phone" width="100%"></td>
<td width="33%" align="center"><img src="docs/media/phone-archivos.gif" alt="Files your sessions sent, activity and settings" width="100%"></td>
<td width="33%"></td>
</tr>
<tr>
<td align="center"><b>New session</b><br><sub>In a project, a recent folder or any folder on your Mac.</sub></td>
<td align="center"><b>Files and activity</b><br><sub>Everything <code>ada enviar</code> sent, and what happened while you were away.</sub></td>
<td></td>
</tr>
</table>

<sub>Recorded from the real phone app, connected to a demo bridge with example sessions.</sub>

### What you can do from the phone

- **See every session** as a card with its project color, live mascot, state, and a one-line summary of what's happening,
  taken from the last lines of its screen. What's waiting for you comes first, then what's working, then the rest. There
  are three views: cards, a compact list, or grouped by project.
- **Get a push notification when it's your turn.** When a session goes from working to waiting, your phone buzzes with the
  project and the session's title. Tap the notification to open that session.
- **Approve from the card.** When Claude asks "Do you want to proceed?", the card shows the options as buttons (Yes · Yes,
  and don't ask again · No, tell Claude something else). One tap answers on your Mac.
- **Open the live terminal.** It's the real screen of the session on your Mac, updated about 6 times a second:
  - **Reading view** (the default): the text reflows to the phone's width, without Claude Code's box borders and padding.
  - **Exact view:** the screen exactly as the Mac shows it, scaled down to fit. Double-tap to switch between the two.
  - Neither view changes the size of the terminal on your Mac.
  - Swipe sideways to go to the next session, or scroll up through the history.
- **Write to Claude** in a real text box: your phone's keyboard, dictation and autocorrect all work. Above it there's a row
  of the keys Claude Code needs (Esc, 1 2 3, ⏎, ⇧Tab to cycle modes, ↑ ↓, Tab, ⌃C, ⌃O, ⌃R, ← →, ⌫), and a palette of slash
  commands (`/compact`, `/clear`, `/model`, `/context`, `/resume`, `/review`…).
- **Start a session** in one of your projects, in a folder where you used Claude recently, or in any folder on your Mac,
  optionally with its first prompt.
- **Manage sessions:** bring one to the front on your Mac, move it to another project, or close it.
- **Receive files.** Whatever a session sends with `ada enviar` (a PDF, an image, a video, a report) shows up in Files with
  its message. You can preview, download or share it from there.
- **Activity:** a timeline of finished sessions, files that arrived and notifications, grouped by day.
- **Change Mac settings** from the phone: the permission mode for new sessions and the window layout.

The phone can only control ADA's own windows. It shows sessions in Terminal.app, but it can't control them.

### How it connects

```
  phone (installed web app)
        │  https + WebSocket, passkey session cookie
        ▼
  Tailscale Funnel  ──  https://<your-mac>.<tailnet>.ts.net
        │
        ▼
  bridge on your Mac (Node, listens only on 127.0.0.1:8770)
        │  serves the web app · checks passkeys · relays screens · Web Push · stores sent files
        │
        ├── ws /ada  (local key) ──  ADA.app: session list, screens of the sessions being watched, keys and text
        └── http /local/*  (local key) ──  the `ada enviar` / `ada avisar` commands
```

- **Only your phones get in.** To link a phone you need a one-time QR code from the Mac (valid for 2 minutes), a passkey
  created with your fingerprint, and a confirmation on the Mac. After that, you sign in with your fingerprint. A sign-in
  lasts up to 30 days, and expires after 12 hours without use. Ver → Desvincular todos los celulares (Unlink all phones)
  removes every phone.
- **The bridge never listens on your network.** It listens only on `127.0.0.1`, and Tailscale Funnel publishes that one
  port. The internal port, used by ADA and the `ada` command, is never published. It needs a random key that only your user
  can read (`~/.ada/llave-local`).
- **ADA only streams what you're looking at.** It sends a session's full screen only while a phone has that session open.
  The cards get just the last lines of each session.
- **Your Mac stays awake for your phone:** always while it's plugged in, and on battery only while a session is working.
  This works like `caffeinate -i`, so the screen still locks and turns off.
- **Push notifications** use your own VAPID keys, generated on your Mac. No third-party notification service is involved.

---

## Install on macOS

You need **macOS 26 or newer**, the Xcode command line tools (`xcode-select --install`), **Node.js 24**, and
[Claude Code](https://docs.anthropic.com/en/docs/claude-code) signed in. If `claude` works in your terminal, it works in ADA.

```bash
git clone https://github.com/4mser/ada && cd ada/macos
./construir.sh instalar                    # builds ADA.app, copies it to ~/Applications and opens it
ln -s "$PWD/bin/ada" /usr/local/bin/ada    # the ada command (or anywhere on your PATH)
```

The first time, macOS asks for these permissions:
- **Accessibility:** to move and resize windows.
- **Automation → Terminal:** to see and arrange Terminal.app sessions.
- **Notifications:** for "your turn".

The first run creates an example `~/.ada/proyectos.json`. Edit it from the panel's settings (Editar proyectos…).

### Set up the phone

1. **Start the bridge:**

   ```bash
   cd macos/puente && npm install
   ```

   To keep it running, copy `cl.ada.puente.plist.example` to `~/Library/LaunchAgents/cl.ada.puente.plist`, fill in the
   paths, and load it with `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/cl.ada.puente.plist`.
2. **Put it online:** install [Tailscale](https://tailscale.com) (`brew install --cask tailscale`), sign in, and run
   `ada remoto`. This turns on Funnel and gives your Mac a fixed `https://` address. ADA checks it every 5 minutes and turns
   it back on if needed.
3. **Link your phone:** in ADA, choose Ver → Vincular celular… (View → Link phone), scan the QR code and confirm with your
   fingerprint. Then accept on the Mac.
4. **Install it:** in Chrome, open the menu and choose Add to home screen. Then turn on notifications in the app's settings.

---

## ADA for Windows (Electron)

The cross-platform version runs on Windows and macOS. Each session is a real terminal inside one window (xterm.js and a
pseudo-terminal), and states come from Claude Code's own **hooks**.

<p align="center">
  <img src="docs/media/hero.gif" alt="NOVA working, the Chen-Lee attractor waiting, LUKA needing you, Lorenz working, Aizawa asleep, Halvorsen waiting" width="100%">
</p>
<p align="center">
  <img src="docs/media/cockpit.png" alt="ADA with three Claude Code sessions: NOVA working, ADA done, Personal needing you" width="100%">
</p>

- **All your sessions in one window:** a grid, columns, or focus on one with the rest docked below.
- **States from hooks:**

  | State | When | The mascot |
  |---|---|---|
  | Working | you sent a prompt, or Claude is using a tool | bounces, sparks orbit, eyes on the work |
  | Needs you | a permission prompt, a question, a new folder to trust | jumps with a `!`; the card pulses gold; system notification |
  | Done | Claude finished its turn | happy eyes and sparkles |
  | Waiting | idle at the prompt | breathes, blinks, glances around |
  | Sleeping | idle for a while (10 min by default) | eyes closed, floating z's |

- **Onboarding:** on first launch you pick a language, connect your own Claude, tell your crew what to call you, choose your
  mascot and the attractor for your personal console, and add your project folders.
- **Mascots:**
  - **Characters:** NOVA and LUKA.
  - **Strange attractors:** 23 chaotic systems (Lorenz, Rössler, Thomas, Halvorsen, Aizawa, Chen-Lee, Sprott-Linz F…),
    integrated live with RK4.
  - **Ask Claude:** Claude designs a mascot for you as an SVG.
  - **Your logo.**
  - **Build your own:** a gel creature.
- **XP and levels:** 10 XP for every finished turn.

<p align="center">
  <img src="docs/media/wall.gif" alt="All 23 strange attractors animated, with their names" width="100%">
</p>
<p align="center">
  <img src="docs/media/attractors.png" alt="Choosing an attractor in the mascot editor" width="49%">
  <img src="docs/media/characters.png" alt="Characters: NOVA and LUKA" width="49%">
</p>

### Install

**Download** the installer from [Releases](../../releases): `.exe` for Windows, `.dmg` for macOS. The builds aren't signed
yet:
- **Windows:** SmartScreen warns you; choose More info → Run anyway.
- **macOS:** right-click ADA and choose Open.

You also need Claude Code. On Windows, hooks use `curl.exe` (included in Windows 10 and later), and Claude Code needs Git
for Windows.

```bash
npm install && npm start             # run from source
npm run dist:win                     # build an installer (or dist:mac)
```

| Shortcut | macOS | Windows |
|---|---|---|
| Focus session 1–9 | ⌘1 … ⌘9 | Ctrl+1 … Ctrl+9 |
| New session in the same project | ⌘⇧T | Ctrl+Shift+T |
| Toggle focus layout | ⌘⇧↵ | Ctrl+Shift+Enter |

#### How the Electron version knows

Each session starts with its own hooks, passed through `--settings`. Every hook is a `curl` call to a small server inside
ADA. The server listens only on `127.0.0.1`, uses a random port and needs a per-session token:

```
claude --settings <session hooks> ─▶ SessionStart · UserPromptSubmit · PreToolUse · Notification · Stop
   ─▶ curl http://127.0.0.1:<port>/hook/<session>/<event> ─▶ ADA: mascot state, card, notification, XP
```

---

## Privacy and safety

- **Your own Claude.** ADA has no account of its own and never sees your credentials. It runs the `claude` installed on your
  computer, signed in as you.
- **No telemetry, no servers of ours.** Settings live in `~/.ada` (Mac) or in the app's data folder (Electron). The phone
  connects to *your* Mac through *your* Tailscale address.
- **Files sent to the phone** stay on your Mac, in `~/.ada/remoto/bandeja`, readable only by your user.
- **Electron:** the window is sandboxed (context isolation, a strict Content-Security-Policy, a [small explicit
  API](src/preload.js)). SVG mascots designed by Claude are sanitized twice and shown only through `<img>`.

## Project layout

```
macos/Fuentes/        the native Mac app (Swift)
  App.swift             menus, global shortcuts, the panel window
  Estado.swift          sessions, projects, layouts, notifications
  Foco.swift            deep focus and the shortcuts sheet
  Borde.swift           the panel hidden in the screen edge
  Ventana.swift         ADA's terminal windows and the mascot in the header
  Terminal.swift        Terminal.app through AppleScript and Accessibility
  Remoto.swift          the link to the phone bridge
  Grabados.swift        records each mascot once and plays it with Core Animation
macos/bin/ada         the ada command
macos/puente/         the phone bridge (Node) and the phone app (publico/)
macos/recursos/       the icon and the mascot engines
src/                  the Electron version (Windows and macOS)
```

## Contributing

Issues and pull requests are welcome, in English or Spanish. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Roadmap

- **Crew mode:** see your team's sessions as their mascots, in a shared space. Deeper sharing (watching a screen, approving a
  step) is a permission the owner gives, per session, and can take back.
- **One app:** bring the phone companion and deep focus to the Electron version, and English to the Mac app.
- **Signed builds** and Linux.

## Credits

- **NOVA, LUKA and ÁMBAR mascots:** by Nicolás Moreno.
- **The attractor catalog:** from B&N Lab's research on strange attractors (see `src/ui/mascots/attractors-catalog.mjs`).
- **Libraries:** [SwiftTerm](https://github.com/migueldeicaza/SwiftTerm), [SimpleWebAuthn](https://simplewebauthn.dev),
  [web-push](https://github.com/web-push-libs/web-push), [ws](https://github.com/websockets/ws),
  [xterm.js](https://xtermjs.org), [node-pty](https://github.com/microsoft/node-pty) and [Electron](https://www.electronjs.org).
- **ADA** is not affiliated with Anthropic. Claude and Claude Code are Anthropic's products.

## License

[MIT](LICENSE)
