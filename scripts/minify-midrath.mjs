// Generate the small bundles used by the preview and the static Pages build.
// The Gadget-*.js files stay readable and are still what MediaWiki deploys.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import { minify } from 'terser';

const root = resolve(process.argv[2] || resolve(import.meta.dirname, '..'));
const files = ['Gadget-MidrathSky.js', 'Gadget-MidrathScene.js'];

for (const name of files) {
  const input = resolve(root, 'wiki/mediawiki', name);
  const output = resolve(root, 'wiki/mediawiki', name.replace(/\.js$/, '.min.js'));
  const source = await readFile(input, 'utf8');
  const result = await minify(source, {
    compress: { passes: 2 },
    mangle: true,
    format: { comments: false },
  });
  if (!result.code) throw new Error('Minification produced no output for ' + name);
  const banner =
    '/*! ' +
    name.replace(/\.js$/, '') +
    ' minified for preview; generated from ' +
    name +
    ' by scripts/minify-midrath.mjs. */\n';
  const code = banner + result.code + '\n';
  new Script(code, { filename: output });
  await writeFile(output, code);
  console.log(name + ': ' + Buffer.byteLength(source) + ' -> ' + Buffer.byteLength(code) + ' bytes');
}
