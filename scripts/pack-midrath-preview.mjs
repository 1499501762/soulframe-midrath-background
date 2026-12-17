// Bundle only the preview, without the recording or any repository metadata.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const base = resolve(import.meta.dirname, '../assets/midrath');
const read = (path) => readFileSync(resolve(base, path), 'utf8');
const assets = Object.fromEntries(
  [
    ...['Rest', 'Grove', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Thistles', 'Moon', 'Suns'],
    ...['Rest', 'Grove', 'Thistles', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Reeds', 'Motion'].map((n) => 'Winter-' + n),
  ].map((part) => {
    const name = 'Midrath-' + part + '.webp';
    return [
      name,
      'data:image/webp;base64,' +
        readFileSync(resolve(base, part.startsWith('Winter-') ? 'winter' : '', name)).toString('base64'),
    ];
  })
);
const html = read('index.html')
  .replace(/<link rel="preload"[^>]*>\s*/g, '')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, path) => '<style>' + read(path) + '</style>')
  .replace(/<script src="([^"]+)"><\/script>/g, (_, path) => {
    let code = read(path);
    if (path === 'preview.js') {
      code = 'window.MidrathPreview.textures=' + JSON.stringify(assets) + ';\n' + code;
    }
    return '<script>' + code.replaceAll('</script>', '<\\/script>') + '</script>';
  });
if (!process.argv[2] || !/\.html$/i.test(process.argv[2])) throw new Error('Pass an output .html file');
if (resolve(process.argv[2]) === resolve(base, 'index.html'))
  throw new Error('Choose a different output path');
writeFileSync(process.argv[2], html);
console.log(Buffer.byteLength(html), 'bytes');
