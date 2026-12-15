/** Минимальный линтер без внешних зависимостей: проверяет синтаксис всех JS-файлов. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function collect(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return collect(full);
    return name.endsWith('.js') ? [full] : [];
  });
}

const serverFiles = ['src', 'test', 'test-utils', 'scripts'].flatMap((dir) =>
  collect(path.join(root, dir)),
);

// Клиентские модули — ESM без package.json, поэтому проверяем их через stdin.
const clientDir = path.resolve(root, '..', 'client', 'public', 'js');
const clientFiles = existsSync(clientDir) ? collect(clientDir) : [];

let failed = 0;
for (const file of serverFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (error) {
    process.stderr.write(
      `${path.relative(root, file)}: ${error.stderr?.toString() || error.message}\n`,
    );
    failed += 1;
  }
}

for (const file of clientFiles) {
  try {
    execFileSync(process.execPath, ['--input-type=module', '--check'], {
      input: readFileSync(file),
      stdio: 'pipe',
    });
  } catch (error) {
    process.stderr.write(
      `${path.relative(root, file)}: ${error.stderr?.toString() || error.message}\n`,
    );
    failed += 1;
  }
}

if (failed) {
  process.stderr.write(`Синтаксическая проверка не пройдена: ${failed} файл(ов)\n`);
  process.exit(1);
}
process.stdout.write(
  `Синтаксис OK: ${serverFiles.length + clientFiles.length} JS-файлов\n`,
);
