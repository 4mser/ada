<p align="center">
  <img src="build/icon.png" width="112" alt="ADA">
</p>

<h1 align="center">ADA</h1>

<p align="center">
  <b>A cockpit for your Claude Code sessions.</b><br>
  Every session alive on one screen, each with a mascot that shows what Claude is doing:<br>
  working, waiting, done, or needing you.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-supported-111?style=flat-square&logo=apple">
  <img src="https://img.shields.io/badge/Windows-supported-111?style=flat-square&logo=windows">
  <img src="https://img.shields.io/badge/Claude%20Code-hooks-d97757?style=flat-square">
  <img src="https://img.shields.io/badge/license-MIT-5AD8F2?style=flat-square">
</p>

<p align="center">
  <img src="docs/media/hero.gif" alt="NOVA working, the Chen-Lee attractor waiting, LUKA needing you, Lorenz working, Aizawa asleep, Halvorsen waiting" width="100%">
</p>

<p align="center">
  <img src="docs/media/cockpit.png" alt="ADA with three Claude Code sessions: NOVA working, ADA done, Personal needing you" width="100%">
</p>

---

## Why

Running several Claude Code sessions at once is the normal way to work now: one fixing a bug, one writing docs, one
waiting for your answer to a permission prompt. In a pile of terminal tabs you only find out which one is stuck when you
look. ADA puts them side by side and gives each one a face. You see at a glance who is working, who finished, and who is
waiting for you, and you get a notification when one needs you.

## What it does

- **All your sessions on one screen.** Each one is a real terminal (xterm.js + a pseudo-terminal) running Claude Code in its
  project folder. Lay them out as a grid or as columns, or focus on one with the rest docked below.
- **Mascots that tell you what Claude is doing.** States come from Claude Code's own hooks, not from guessing at the screen
  (more under [How it knows](#how-it-knows)):

  | State | When | The mascot |
  |---|---|---|
  | Working | you sent a prompt, or Claude is using a tool | bounces, sparks orbit, eyes on the work |
  | Needs you | a permission prompt, a question, a new folder to trust | jumps with a `!`; the card pulses gold; system notification |
  | Done | Claude finished its turn | happy eyes and sparkles |
  | Waiting | idle at the prompt | breathes, blinks, glances around |
  | Sleeping | idle for a while (10 min by default) | eyes closed, floating z's |

- **Onboarding that makes it yours.** On first launch you:
  1. pick a language;
  2. connect your own Claude (more under [Your own Claude](#your-own-claude));
  3. tell your crew what to call you;
  4. choose your mascot;
  5. choose the attractor for your personal console;
  6. add your project folders.

  Each project gets a color and a mascot, and every session opened there wears them.
- **Mascots with a life of their own:**
  - **Characters:** NOVA and LUKA, each with its own hand-made animation engine: orbs that melt into the body, a
    hamster that puffs its cheeks, expressions that blend into each other.
  - **Strange attractors:** 23 chaotic systems (Lorenz, Rössler, Thomas, Halvorsen, Aizawa, Chen-Lee, Sprott-Linz F…),
    integrated live with RK4 and drawn as a glowing trail. It speeds up while Claude works, turns gold when it needs you,
    and slows down when it sleeps. Pick one for your personal console.
  - **Ask Claude:** describe a mascot ("a tiny astronaut cat with a glowing visor") and Claude Code designs it as an SVG,
    with your own sign-in.
  - **Your logo:** any PNG, JPG, SVG or WebP.
  - **Build your own:** a gel creature with your shape, color, eyes and accessory.
- **Experience and levels.** Every turn Claude finishes is worth 10 XP for you and for the project.
- **English and Spanish.**

<p align="center">
  <img src="docs/media/wall.gif" alt="All 23 strange attractors animated, with their names" width="100%">
</p>
<p align="center">
  <img src="docs/media/attractors.png" alt="Choosing an attractor in the mascot editor" width="49%">
  <img src="docs/media/characters.png" alt="Characters: NOVA and LUKA" width="49%">
</p>
<p align="center">
  <img src="docs/media/focus.png" alt="Focus layout: one session large, the others docked below" width="98%">
</p>

## Install

**Download** the installer for your system from [Releases](../../releases): `.dmg` for macOS, `.exe` for Windows.

The builds are not signed yet:
- **macOS:** right-click ADA → Open the first time.
- **Windows:** SmartScreen will warn; choose More info → Run anyway.

**You also need [Claude Code](https://docs.anthropic.com/en/docs/claude-code)** installed and signed in. If `claude` works
in your terminal, it works in ADA.
- **Windows:** hooks need `curl.exe`, which ships with Windows 10 and later. Claude Code needs Git for Windows.

### From source

```bash
git clone https://github.com/4mser/ada && cd ada
npm install        # also rebuilds node-pty for Electron
npm start
```

To build installers: `npm run dist:mac` or `npm run dist:win`. GitHub Actions builds both on every push, and attaches them
to a release when you push a `v*` tag.

## Your own Claude

Everyone uses their own Claude Code account; ADA has no account of its own and never sees credentials. The onboarding:
- checks that Claude Code is installed on the computer;
- if it is not installed, shows the official command for macOS or Windows;
- if you are not signed in, runs `claude auth login` right there and waits until it succeeds;
- shows which account is connected, so you know the sessions run with yours.

To switch accounts later: `claude auth logout`, then sign in again.

## How it knows

ADA does not scrape the terminal to guess what Claude is doing. Each session is started with its own Claude Code
**hooks**, passed through `--settings`. Every hook is a `curl` that forwards the event to a tiny HTTP server inside ADA:

```
your keys ─▶ xterm.js ─▶ pseudo-terminal: shell ─▶ claude --settings <session hooks>
                                                        │
               SessionStart · UserPromptSubmit · PreToolUse · Notification · Stop
                                                        │
                                  curl ─▶ http://127.0.0.1:<port>/hook/<session>/<event>
                                                        │
                                       ADA ─▶ mascot state, card, notification, XP
```

- The server only listens on `127.0.0.1`. It uses a random port and needs a random token that only the session hook files
  know. The hook files are deleted when the session closes.
- One prompt no hook reports: trusting a new folder. ADA recognizes it on screen, so the mascot asks for you there too.
- Closing Claude Code (`/exit`) leaves you in the project's shell, like a normal terminal.

## Privacy and safety

- **Everything stays on your computer.** No accounts, no telemetry, no servers. Your settings are one JSON file in the
  app's data folder.
- **ADA never talks to Claude by itself**, except when you press "Design it" in Ask Claude. That runs `claude -p` once,
  with your sign-in.
- **SVG mascots that Claude designs are sanitized twice:**
  - in the main process, by an allowlist of drawing elements with no scripts or external links;
  - again in the interface, with a DOM parser.

  They are always shown through `<img>`, where scripts cannot run.
- **The window is sandboxed** (context isolation, no Node in the page, a strict Content-Security-Policy, links open in your
  browser). The interface can only reach the system through a [small explicit API](src/preload.js).

## Contributing

ADA is collaborative: issues and pull requests are welcome, in English or Spanish. Start with
[CONTRIBUTING.md](CONTRIBUTING.md). Its Windows test checklist is the most useful thing to run right now.

## Shortcuts

| | macOS | Windows |
|---|---|---|
| Focus session 1–9 | ⌘1 … ⌘9 | Ctrl+1 … Ctrl+9 |
| New session in the same project | ⌘⇧T | Ctrl+Shift+T |
| Toggle focus layout | ⌘⇧↵ | Ctrl+Shift+Enter |
| Toggle focus on a card | double-click its header | |

## Settings

Under ⚙ in the sidebar:
- the command each session runs (default `claude`), plus extra arguments for every session, for example
  `--permission-mode auto`;
- the shell;
- when mascots fall asleep;
- notifications, the language and your mascot.

## Project layout

```
src/main/main.js        window, IPC, notifications, PATH from the login shell
src/main/sessions.js    pseudo-terminals, per-session hooks, the hook server
src/main/designer.js    "Ask Claude": runs claude -p and sanitizes the SVG
src/main/store.js       settings and progress (one JSON file, atomic writes)
src/preload.js          the only bridge between the page and the system
src/ui/app.js           the cockpit: sidebar, cards, layouts, states, XP, dialogs
src/ui/onboarding.js    first launch and the mascot editor
src/ui/mascot.js        gel mascots (SVG) and the mascot dispatcher
src/ui/mascots/         characters (NOVA, LUKA), attractors and their catalog
src/ui/i18n.js          English and Spanish
```

## Roadmap

- **Crew mode:** sign in with GitHub and see your team's sessions as their mascots, in a shared space (who is working,
  who is stuck, who just finished). Any deeper sharing is a permission the owner gives, per session, and can take back:
  - read only, by default;
  - watch the screen;
  - approve a step;
  - send a file.
- **Phone companion:** follow your sessions and get "needs you" alerts on your phone. Also `ada send <file>` and
  `ada notify` from any session.
- **Achievements and quests** on top of XP, and mascots that grow with their level.
- **Linux builds**, and signed installers.

## Credits

- **NOVA and LUKA mascots:** by Nicolás Moreno.
- **The attractor catalog:** from B&N Lab's research on strange attractors. Every system there comes with its equations,
  parameters and primary reference (see `src/ui/mascots/attractors-catalog.mjs`).
- **Libraries:** [xterm.js](https://xtermjs.org), [node-pty](https://github.com/microsoft/node-pty) and
  [Electron](https://www.electronjs.org).
- **ADA** is not affiliated with Anthropic. Claude and Claude Code are Anthropic's products.

## License

[MIT](LICENSE)
