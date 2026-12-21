// Builds dist/liquid.js and dist/liquid.css, the two files nginx injects.
//   node build.mjs            minified
//   node build.mjs --dev      readable, for debugging
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { transform } from 'lightningcss'

const here = path.dirname(fileURLToPath(import.meta.url))
const dev = process.argv.includes('--dev')
const out = path.join(here, 'dist')
fs.mkdirSync(out, { recursive: true })

// ---- JS: the adapter, the kit and React in one IIFE.
await build({
  entryPoints: [path.join(here, 'src/main.tsx')],
  outfile: path.join(out, 'liquid.js'),
  bundle: true,
  format: 'iife',
  target: ['chrome111', 'safari16.4', 'firefox128'],
  jsx: 'automatic',
  minify: !dev,
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
  banner: { js: '/* one-theme liquid. Glass: liquid-glass by Bilal Abdullah Gürşen, MIT, github.com/bilalgursen/liquid-glass. React: MIT. */' },
  logLevel: 'warning',
})

// ---- CSS: Tailwind v4 for the kit's class names, scoped to the kit's islands.
const cli = path.join(here, 'node_modules/@tailwindcss/cli/dist/index.mjs')
const raw = path.join(out, '.tw-raw.css')
execFileSync(process.execPath, [cli, '-i', path.join(here, 'src/tw.css'), '-o', raw], { stdio: 'pipe' })
let tw = fs.readFileSync(raw, 'utf8')
fs.rmSync(raw)

// 1. No @property: Tailwind 4 registers --tw-gradient-from and friends as <color>, which would
//    break sub2api's Tailwind 3 gradients (their value carries a position too).
tw = tw.replace(/@property\s+--[\w-]+\s*\{[^}]*\}\s*/g, '')
// 2. The initial values @property gave, set on the islands instead (always, not only on old browsers).
tw = tw.replace(/@layer properties \{\s*@supports[^{]*\{\s*\*, ::before, ::after, ::backdrop \{/, '@layer properties {\n  @supports (display: block) {\n    :where([data-lg-island], [data-lg-island] *, [data-lg-island] ::before, [data-lg-island] ::after) {')
// 3. Utilities only inside the islands: sub2api's own Tailwind 3 classes keep their meaning.
const start = tw.indexOf('@layer utilities {')
if (start < 0) throw new Error('no utilities layer')
const body = start + '@layer utilities {'.length
const end = tw.indexOf('\n}\n', body)
tw = tw.slice(0, body) + '\n:where([data-lg-island]) {' + tw.slice(body, end) + '\n}' + tw.slice(end)
// 4. Unlayered: sub2api's Tailwind 3 preflight (`button { background-color: transparent }`) is
//    unlayered, and an unlayered rule beats every layered one whatever its specificity.
tw = tw.replace(/^@layer [\w-]+;\s*$/gm, '').replace(/@layer (theme|utilities|properties) \{/g, '@media all {')

const css = [
  '/* one-theme liquid. Flat panels from variant A, glass rules, and the kit\'s Tailwind 4 classes scoped to its islands. */',
  fs.readFileSync(path.join(here, 'src/base.css'), 'utf8'),
  fs.readFileSync(path.join(here, 'src/liquid.css'), 'utf8'),
  tw,
].join('\n')
const { code } = transform({ filename: 'liquid.css', code: Buffer.from(css), minify: !dev })
fs.writeFileSync(path.join(out, 'liquid.css'), code)

for (const f of ['liquid.js', 'liquid.css']) {
  const size = fs.statSync(path.join(out, f)).size
  const gz = (await import('node:zlib')).gzipSync(fs.readFileSync(path.join(out, f)), { level: 9 }).length
  console.log(`${f}  ${(size / 1024).toFixed(1)} KB  (gzip ${(gz / 1024).toFixed(1)} KB)`)
}
