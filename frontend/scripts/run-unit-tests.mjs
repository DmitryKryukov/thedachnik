import { readdir, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

// A separate temporary directory allows aliases and the full suite to run
// concurrently. Keeping it under node_modules preserves external imports.
export async function runUnitTests(requestedFiles = []) {
  const files = requestedFiles.length
    ? requestedFiles
    : (await readdir(new URL('../tests/', import.meta.url)))
      .filter((name) => name.endsWith('.test.ts')).sort();
  if (files.length === 0) throw new Error('No unit test files were found');

  const cache = new URL('../node_modules/.cache/', import.meta.url);
  await mkdir(cache, { recursive: true });
  const directory = await mkdtemp(fileURLToPath(new URL('unit-tests-', cache)));
  try {
    await build({
      absWorkingDir: projectRoot,
      entryPoints: files.map((name) => `tests/${name}`),
      outdir: directory,
      outExtension: { '.js': '.mjs' },
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      // Vite подставляет import.meta.env на сборке; Node-бандл для юнит-тестов
      // собирается esbuild без Vite, поэтому задаём пустое окружение явно.
      define: { 'import.meta.env': '{}' },
    });
    const compiled = files.map((name) => resolve(directory, name.replace(/\.ts$/, '.mjs')));
    const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...compiled], {
      cwd: projectRoot,
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await runUnitTests(process.argv.slice(2));
}
