<p align="center">
  <a href="https://bnsolutions.cl/ada"><img src="docs/media/ada-portada.webp" alt="ADA. All your work, in your hands." width="100%"></a>
</p>

<h3 align="center">All your AI terminals on one screen. And on your phone when you step away.</h3>

<p align="center">
  <a href="https://bnsolutions.cl/ada"><b>Website</b></a> &nbsp;·&nbsp;
  <a href="#install"><b>Install</b></a> &nbsp;·&nbsp;
  <a href="docs/GUIDE.md"><b>Full guide</b></a> &nbsp;·&nbsp;
  <a href="README.es.md"><b>Español</b></a>
</p>

<p align="center">
  <img alt="macOS" src="https://img.shields.io/badge/macOS_26+-Swift-1557FF?style=flat-square&logo=apple&logoColor=white">
  <img alt="Phone" src="https://img.shields.io/badge/phone-PWA-7B4DFF?style=flat-square">
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-14B8FF?style=flat-square"></a>
  <a href="CONTRIBUTING.md"><img alt="PRs" src="https://img.shields.io/badge/PRs-welcome-FF5FA2?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://bnsolutions.cl/ada#video"><img src="docs/media/ada-video.jpg" alt="Watch the ADA video" width="100%"></a><br>
  <sub>Watch the video, in Spanish, 87 seconds</sub>
</p>

## I built it for myself

I work with several AIs at once, all day, and it was a mess: a pile of open terminals, and I never knew which one had finished
and which one was waiting for me.

Now I see them all. I use ADA every day, so we decided to release it as a product. It's free and open source.

**Nicolás Moreno**, cofounder of [B&N Solutions](https://bnsolutions.cl)

## One key and everything falls into place

Each terminal gets a place on screen, a color and a mascot that shows its state: **working**, **your turn** or **asleep**.
When one needs you, ADA lets you know.

<p align="center"><img src="docs/media/mac-ordenar.gif" alt="Columns, grid, focus and by project, one after the other, in the real app" width="100%"></p>

| Key | What it does |
|---|---|
| <kbd>⌘⇧C</kbd> | Columns |
| <kbd>⌘⇧G</kbd> | Grid |
| <kbd>⌘⇧F</kbd> | Focus: one large, the rest beside it |
| <kbd>⌘⇧Y</kbd> | By project |
| <kbd>⌘⇧D</kbd> | Deep focus: one in the center, the rest blurred |
| <kbd>⌘⇧P</kbd> | Hide the panel |
| <kbd>⌘⇧1 – 9</kbd> | Go to that session |
| <kbd>⌘⇧A</kbd> | All the shortcuts |

With <kbd>⌘⌥</kbd> instead of <kbd>⌘⇧</kbd>, the same keys work from any app.

## Make each terminal yours

Projects live in `~/.ada/proyectos.json`. Give each one a name, a color, and a mascot or your own logo:

```json
{
  "id": "web",
  "nombre": "Web",
  "color": "#5AD8F2",
  "carpeta": "~/web",
  "claves": ["web"],
  "emblema": "nova"
}
```

For your logo, put the image in `macos/recursos/emblemas/` before you install and set `"emblema": "logo:your-logo.png"`.

Add `"comando": "codex"`, or any other command, to open a different AI in that project. States and alerts work with Claude Code
for now; other AIs run as regular terminals. [Try it on the website](https://bnsolutions.cl/ada#tuya) and copy the result.

## Step away, the work keeps going

Your terminals stay on your Mac. You see them and control them from your phone.

<table>
<tr>
<td width="33%"><img src="docs/media/phone-mando.gif" alt="Approve with one tap" width="100%"></td>
<td width="33%"><img src="docs/media/phone-terminal.gif" alt="Write to any session" width="100%"></td>
<td width="33%"><img src="docs/media/phone-archivos.gif" alt="Get the files" width="100%"></td>
</tr>
<tr>
<td align="center"><b>Approve with one tap</b></td>
<td align="center"><b>Write to any session</b></td>
<td align="center"><b>Get the files</b></td>
</tr>
</table>

Any session can send you something:

```bash
ada enviar report.pdf "for you to review"
ada avisar "the build finished"
```

## Install

You need **macOS 26 or newer**, the Xcode command line tools (`xcode-select --install`) and
[Claude Code](https://docs.anthropic.com/en/docs/claude-code).

```bash
git clone https://github.com/4mser/ada && cd ada/macos
./construir.sh instalar
```

The Mac and phone apps are in Spanish for now. To use the `ada` command and link your phone, follow the
[guide](docs/GUIDE.md#install-on-macos). There is also an Electron version for Windows, still in testing:
[how to run it](docs/GUIDE.md#ada-for-windows-electron).

## Yours, on your computer

- **No accounts.** ADA uses the AI you already have on your computer, signed in as you.
- **No telemetry, no servers of ours.** Your settings and files stay on your Mac.
- **Only your phones.** You sign in with your fingerprint, and you approve each phone on the Mac.
- **Connect a voice.** ADA has a local bridge to read and move your sessions. We use it with NOVA, our own assistant, which is
  not included.

[How it works inside](docs/GUIDE.md#how-it-connects) · [Privacy and safety](docs/GUIDE.md#privacy-and-safety)

## Use it, change it, make it better

Ideas, bugs and pull requests are welcome, in English or Spanish. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

What's next: English for the Mac app, signed builds, Linux, and seeing your team's sessions in a shared space.

[SwiftTerm](https://github.com/migueldeicaza/SwiftTerm), [SimpleWebAuthn](https://simplewebauthn.dev),
[web-push](https://github.com/web-push-libs/web-push), [ws](https://github.com/websockets/ws), [xterm.js](https://xtermjs.org),
[node-pty](https://github.com/microsoft/node-pty) and [Electron](https://www.electronjs.org) make ADA possible.

<br>

<p align="center">
  <a href="https://bnsolutions.cl"><img src="docs/media/bn-cierre.webp" alt="A product by B&N Solutions" width="100%"></a>
</p>

<p align="center"><sub><a href="LICENSE">MIT license</a> · ADA is not affiliated with Anthropic, OpenAI or Google.</sub></p>
