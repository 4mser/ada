// "Ask Claude": Claude Code designs a mascot from a description, using your own Claude Code login.
// It answers with one SVG; we keep only safe drawing elements (no scripts, links, external images or
// event handlers) and the renderer shows it as an image, so nothing in it can run.
const { spawn } = require('node:child_process');
const os = require('node:os');

const PROMPT = (description, color) => `You are the character designer of ADA, a desktop cockpit for Claude Code sessions.
Design ONE cute, simple mascot as a standalone SVG for this description: "${description}".
${color ? `Main color: ${color}.` : 'Pick a vivid main color.'}

Rules:
- viewBox="0 0 128 128", no width/height attributes, transparent background.
- A soft glossy "gel" look: radial gradients, a highlight, a gentle glow. Friendly face with clear eyes.
- The character must fill about 70% of the box and be centered, readable at 32 px.
- Only these elements: svg, g, defs, path, circle, ellipse, rect, line, polyline, polygon, linearGradient, radialGradient, stop, filter, feGaussianBlur, feOffset, feMerge, feMergeNode, feBlend, feColorMatrix, title.
- No text, no <script>, no <image>, no <foreignObject>, no external references, no CSS animation.
- Give the group with the eyes id="eyes".

Answer with the SVG only, starting with <svg and ending with </svg>. No explanation, no code fences.`;

const ALLOWED = new Set(['svg', 'g', 'defs', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'lineargradient', 'radialgradient', 'stop', 'filter', 'fegaussianblur', 'feoffset', 'femerge', 'femergenode', 'feblend', 'fecolormatrix', 'title']);

// Conservative sanitizer: drops any element or attribute that is not plain drawing.
function sanitize(svg) {
  const m = String(svg).match(/<svg[\s\S]*<\/svg>/i);
  if (!m) throw new Error('Claude did not return an SVG');
  let s = m[0];
  s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  // remove disallowed elements together with their content
  s = s.replace(/<([a-zA-Z][\w:-]*)\b[^>]*>[\s\S]*?<\/\1\s*>/g, (all, tag) => (ALLOWED.has(tag.toLowerCase()) ? all : ''));
  s = s.replace(/<([a-zA-Z][\w:-]*)\b[^>]*\/?>/g, (all, tag) => (ALLOWED.has(tag.toLowerCase()) ? all : ''));
  s = s.replace(/<\/([a-zA-Z][\w:-]*)\s*>/g, (all, tag) => (ALLOWED.has(tag.toLowerCase()) ? all : ''));
  // attributes: no event handlers, no links, no style with url() to the outside
  s = s.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/\s(xlink:)?href\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (all, _x, v) => (/^["']?#/.test(v) ? all : ''));
  s = s.replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, 'none');
  s = s.replace(/javascript:/gi, '');
  if (!/viewBox=/i.test(s)) s = s.replace(/<svg/i, '<svg viewBox="0 0 128 128"');
  if (!/xmlns=/i.test(s)) s = s.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  if (s.length > 60000) throw new Error('The SVG is too large');
  return s;
}

function design({ description, color, command = 'claude' }) {
  return new Promise((resolve, reject) => {
    const args = ['-p', PROMPT(description, color), '--output-format', 'json', '--max-turns', '1'];
    // run from the home folder with a login shell environment so `claude` is found like in a terminal
    const child = spawn(command, args, { cwd: os.homedir(), shell: process.platform === 'win32', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|CHILD_SESSION|SSE_PORT|SESSION.*))$/.test(k))) });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Claude took too long (2 min)')); }, 120000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(new Error(`Could not start Claude Code (${e.code || e.message}). Is it installed and signed in?`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(err.trim().split('\n').pop() || `Claude Code exited with ${code}`));
      try {
        const j = JSON.parse(out);
        resolve(sanitize(j.result || ''));
      } catch (e) { reject(e); }
    });
  });
}

module.exports = { design, sanitize };
