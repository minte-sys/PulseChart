import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
for (const name of ['pulsechart.js', 'pulsechart.global.js']) {
  const bytes = readFileSync('dist/lib/' + name);
  console.log(
    name,
    bytes.length,
    'bytes,',
    gzipSync(bytes).length,
    'bytes gzip',
  );
}
