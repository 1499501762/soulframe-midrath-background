// Derive the AVIF and half-resolution preview variants from the committed WebP
// master plates. The WebPs remain the fallback and the single source of truth.
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '..');
const files = [
  ['assets/midrath', 'Rest', 'Grove', 'Thistles', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Moon', 'Suns'],
  [
    'assets/midrath/winter',
    'Rest',
    'Grove',
    'Thistles',
    'Clouds',
    'Clouds2',
    'Clouds3',
    'Clouds4',
    'Reeds',
    'Motion',
  ],
];
const wholeOnly = new Set(['Moon', 'Suns', 'Motion']);

for (const [directory, ...parts] of files) {
  for (const part of parts) {
    const prefix = directory.includes('winter') ? 'Midrath-Winter-' : 'Midrath-';
    const name = prefix + part;
    const source = resolve(root, directory, name + '.webp');
    const avif = resolve(root, directory, name + '.avif');
    await sharp(source).avif({ quality: 55, effort: 4 }).toFile(avif);
    const outputs = [name + '.avif ' + (await stat(avif)).size];
    if (!wholeOnly.has(part)) {
      const meta = await sharp(source).metadata();
      const width = Math.max(1, Math.round(meta.width * 0.5));
      const smallWebp = resolve(root, directory, name + '.small.webp');
      const smallAvif = resolve(root, directory, name + '.small.avif');
      await sharp(source).resize({ width }).webp({ quality: 75, effort: 4 }).toFile(smallWebp);
      await sharp(source).resize({ width }).avif({ quality: 55, effort: 4 }).toFile(smallAvif);
      outputs.push(
        name + '.small.webp ' + (await stat(smallWebp)).size,
        name + '.small.avif ' + (await stat(smallAvif)).size
      );
    }
    console.log(outputs.join(' | '));
  }
}
