// Builds the Chrome Web Store package from an explicit list of files, so that
// tests, fixtures, tools and node_modules can never end up in it.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const INCLUDE = [
  'manifest.json',
  'background.js',
  'content.js',
  'detect.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'icons',
  '_locales',
];

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

// Every file the manifest points at must be inside the package.
const referenced = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...Object.values(manifest.action.default_icon),
  ...Object.values(manifest.icons),
  ...manifest.content_scripts.flatMap((c) => c.js),
];
for (const file of referenced) {
  const covered = INCLUDE.some((entry) => file === entry || file.startsWith(entry + '/'));
  if (!covered) throw new Error(`manifest.json references ${file}, which is not in the package list`);
  if (!fs.existsSync(path.join(ROOT, file))) throw new Error(`manifest.json references missing file ${file}`);
}
for (const entry of INCLUDE) {
  if (!fs.existsSync(path.join(ROOT, entry))) throw new Error(`missing ${entry}`);
}

const outDir = path.join(ROOT, 'dist');
const out = path.join(outDir, `snu-etl-video-downloader-${manifest.version}.zip`);
fs.mkdirSync(outDir, { recursive: true });
fs.rmSync(out, { force: true });
execFileSync('zip', ['-r', '-X', '-q', out, ...INCLUDE, '-x', '*.DS_Store'], { cwd: ROOT, stdio: 'inherit' });
console.log(path.relative(ROOT, out));
