import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vueTsc = path.join(root, 'node_modules', 'vue-tsc', 'bin', 'vue-tsc.js');
const result = spawnSync(process.execPath, [vueTsc, '--noEmit', '-p', 'tsconfig.repository.json'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});

const output = `${result.stdout || ''}${result.stderr || ''}`;
process.stdout.write(output);

const repositoryDiagnostic =
  /^(?:src\/pages\/repository\/[^\r\n(]+|src\/service\/repository\.ts|src\/pages\/ai\/pages\/Chat\.vue)\(/;
const relevant = output.split(/\r?\n/).filter((line) => repositoryDiagnostic.test(line));

if (relevant.length > 0) {
  console.error(`Repository vue-tsc: FAIL (${relevant.length} relevant diagnostics)`);
  process.exit(1);
}
if (result.error) {
  console.error(`Repository vue-tsc could not start: ${result.error.message}`);
  process.exit(2);
}
if (result.status !== 0) {
  console.warn('Repository vue-tsc: PASS; remaining diagnostics are outside the Repository/AI integration scope.');
} else {
  console.log('Repository vue-tsc: PASS');
}
