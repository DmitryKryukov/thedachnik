import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';

const directory = new URL('../node_modules/.cache/tag-tests/', import.meta.url);
await mkdir(directory, { recursive: true });
const output = new URL('tags.test.mjs', directory);
try {
  await build({
    entryPoints: ['tests/tags.test.ts'],
    outfile: fileURLToPath(output),
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
  });
  const result = spawnSync(process.execPath, ['--test', fileURLToPath(output)], { stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
} finally {
  await rm(directory, { recursive: true, force: true });
}
