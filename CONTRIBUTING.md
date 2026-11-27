# Contributing to ADA

ADA is made to be improved by the people who use it. The first contributors work on Windows and macOS, so testing and fixing
on Windows is the most valuable thing you can do right now.

> **En español:** este proyecto lo mantiene un equipo que habla español; puedes abrir issues y pull requests en español o en
> inglés. Lo más útil ahora es probar ADA en Windows con la lista de abajo y arreglar lo que falle.

## Your own Claude

Every contributor uses **their own** Claude Code account. ADA never stores or shares credentials: it only runs the `claude`
installed on your computer, signed in with `claude auth login` (the onboarding does this for you). Never commit API keys,
tokens or your `~/.claude` folder.

## Run it from source

You need Node.js 22 or newer, Git, and Claude Code.

```bash
git clone https://github.com/4mser/ada && cd ada
npm install        # rebuilds node-pty for Electron
npm start
```

- **Windows:** `npm install` builds node-pty with the Visual Studio C++ build tools. If it fails, install "Desktop development
  with C++" from the Visual Studio Installer and run it again.
- **A separate profile for testing:** `ADA_DATA=/some/folder npm start` (PowerShell: `$env:ADA_DATA="C:\temp\ada"; npm start`)
  keeps your real settings untouched. Delete the folder to see the onboarding again.

## Windows test checklist

Open an issue with the "Windows test" template and tell us what happened with each step:

1. The installer from Releases (or `npm start`) opens ADA.
2. Onboarding → "Connect your Claude" shows Claude Code installed and you signed in (or lets you sign in).
3. A session opens in a project folder and Claude Code starts by itself (PowerShell, then `claude`).
4. Typing a prompt turns the mascot to **Working**, and to **Done** when Claude finishes (this checks the hooks and `curl.exe`).
5. A permission prompt or a new folder turns it to **Needs you**, with a notification when ADA is in the background.
6. Resizing the window and switching Grid / Columns / Focus keeps the terminals sharp and the right size.
7. Ctrl+1…9, Ctrl+Shift+T and Ctrl+Shift+Enter work, and Ctrl+C still interrupts Claude inside the terminal.
8. Closing a session (✕) stops it; `/exit` leaves you in PowerShell.
9. "Ask Claude" designs a mascot; NOVA, LUKA and the attractors animate smoothly.
10. Paths with spaces or accents in your user name or project folder work.

## How the code is organized

The [README](README.md#project-layout) has the map. A few rules of the house:

- **No build step.** The interface is plain ES modules and CSS, loaded directly by Electron. Keep it that way unless there is
  a strong reason.
- **The page never touches the system directly.** Anything new goes through `src/preload.js` (small, explicit API) and an
  `ipcMain` handler in `src/main/main.js`.
- **States come from hooks, not guesses.** If you need a new state, prefer a Claude Code hook event in `src/main/sessions.js`
  over reading the screen. Screen detection (like the folder-trust prompt) is the last resort.
- **Mascots are cheap to draw.** All of them share one ~30 fps loop (`track`/`untrack` in `src/ui/mascot.js`) that pauses
  when the window is hidden. A new mascot kind implements `{ el, frame(t), setState(s), destroy() }`.
- **Two languages.** Every visible text goes through `t()` in `src/ui/i18n.js`, in English and Spanish.
- **Comments explain why**, not what.

## Ideas that are up for grabs

- **Crew mode:** see your team's sessions as mascots (GitHub sign-in, presence, per-session permissions). See the README
  roadmap.
- **Phone companion** and `ada send` / `ada notify` that work on Windows and macOS.
- **Achievements and quests**, and mascots that grow with their level.
- **More characters and attractors.** Add yours to `src/ui/mascots/`.
- **Linux builds** and signed installers.

## Pull requests

1. Make a branch from `main`.
2. Keep each pull request about one thing.
3. Say what you tested and on which system. A screenshot or a short clip helps a lot for anything visual.

GitHub Actions builds macOS and Windows for every pull request. Make sure it is green.
