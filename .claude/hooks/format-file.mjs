#!/usr/bin/env node
// PostToolUse hook (Edit|Write): format the edited file with the repo's Prettier config.
// Reads the hook payload from stdin. Never blocks: always exits 0.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FORMATTABLE = new Set(['.js', '.mjs', '.cjs', '.ts', '.html', '.scss', '.css', '.json', '.md']);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => (data += chunk));
    process.stdin.on('end', () => resolve(data));
  });
}

function findPrettierBin() {
  for (const pkg of ['frontend', 'backend']) {
    const bin = path.join(repoRoot, pkg, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
    if (existsSync(bin)) return bin;
  }
  return null;
}

try {
  const payload = JSON.parse((await readStdin()) || '{}');
  const filePath = payload?.tool_response?.filePath || payload?.tool_input?.file_path;
  if (!filePath) process.exit(0);

  const abs = path.resolve(filePath);
  const rel = path.relative(repoRoot, abs);
  const insideRepo = rel && !rel.startsWith('..') && !path.isAbsolute(rel);
  const ext = path.extname(abs).toLowerCase();
  const isEnvFile = path.basename(abs).startsWith('.env');
  if (!insideRepo || isEnvFile || !FORMATTABLE.has(ext) || !existsSync(abs)) process.exit(0);

  const prettier = findPrettierBin();
  if (!prettier) process.exit(0);

  // cwd = repo root so the root .prettierrc.json and .prettierignore apply.
  spawnSync(process.execPath, [prettier, '--write', '--log-level', 'warn', rel], {
    cwd: repoRoot,
    stdio: 'ignore',
    timeout: 20000,
  });
} catch {
  // Formatting is best-effort; never fail the tool call.
}
process.exit(0);
