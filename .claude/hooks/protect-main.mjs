#!/usr/bin/env node
// PreToolUse hook (Bash|PowerShell): never commit to main and never push to main.
// Pushing main deploys to production; changes reach main only by merging a reviewed PR.
// Exit 2 blocks the tool call and shows stderr to Claude.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const MAIN_REFS = new Set(['main', 'refs/heads/main']);
// Subcommands that create commits on (or rewrite) the checked-out branch.
const COMMITTING = new Set(['commit', 'merge', 'cherry-pick', 'revert', 'am', 'rebase']);

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => (data += chunk));
    process.stdin.on('end', () => resolve(data));
  });
}

// Git Bash paths (/e/foo) → Windows paths (E:/foo) so Node can resolve them.
function toNativePath(p) {
  const m = /^\/([a-zA-Z])(\/.*)?$/.exec(p);
  return m ? `${m[1].toUpperCase()}:${m[2] || '/'}` : p;
}

function branchAt(cwd) {
  try {
    return execFileSync('git', ['branch', '--show-current'], { cwd, encoding: 'utf8', timeout: 5000 }).trim();
  } catch {
    return '';
  }
}

function check(command, startCwd) {
  let cwd = startCwd;
  let branchOverride = null; // set when the same command switches/creates a branch first

  for (const segment of command.split(/&&|\|\||;|\||\n/)) {
    const tokens = segment
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => t.replace(/^['"]|['"]$/g, ''));
    if (tokens[0] === 'cd' && tokens[1]) {
      cwd = path.resolve(cwd, toNativePath(tokens[1]));
      branchOverride = null;
      continue;
    }
    const gitAt = tokens.indexOf('git');
    if (gitAt === -1) continue;

    // Skip git's global options, honouring -C <dir>.
    let i = gitAt + 1;
    let gitCwd = cwd;
    while (i < tokens.length && tokens[i].startsWith('-')) {
      if (tokens[i] === '-C' && tokens[i + 1]) gitCwd = path.resolve(cwd, toNativePath(tokens[++i]));
      else if (tokens[i] === '-c') i++;
      i++;
    }
    const sub = tokens[i];
    const args = tokens.slice(i + 1);
    const branch = () => branchOverride ?? branchAt(gitCwd);

    if ((sub === 'switch' || sub === 'checkout') && args.length) {
      const create = args.findIndex((a) => ['-c', '-C', '-b', '-B', '--create'].includes(a));
      const target = create !== -1 ? args[create + 1] : args.filter((a) => !a.startsWith('-')).pop();
      if (target) branchOverride = target.replace(/^refs\/heads\//, '');
      continue;
    }

    if (COMMITTING.has(sub)) {
      if (args.some((a) => a === '--abort' || a === '--quit')) continue;
      if (branch() === 'main') return `"git ${sub}" would create commits on main`;
      continue;
    }

    if (sub === 'push') {
      if (args.some((a) => a === '--all' || a === '--mirror')) return 'push of every branch includes main';
      const refspecs = args.filter((a) => !a.startsWith('-')).slice(1); // first positional is the remote
      if (refspecs.length === 0 && branch() === 'main') return 'push from the main branch';
      for (const spec of refspecs) {
        const dest = spec.replace(/^\+/, '').split(':').pop();
        if (MAIN_REFS.has(dest)) return `push refspec "${spec}" targets main`;
        if ((dest === 'HEAD' || dest === '@') && branch() === 'main') return 'push of HEAD while on main';
      }
    }
  }
  return null;
}

try {
  const payload = JSON.parse((await readStdin()) || '{}');
  const command = String(payload?.tool_input?.command || '');
  if (/\bgit\b/.test(command)) {
    const reason = check(command, payload.cwd || process.cwd());
    if (reason) {
      process.stderr.write(
        `Blocked: never commit or push to main (${reason}). Create a feature branch (git switch -c feat/<name>), commit and push there, then open a pull request.\n`
      );
      process.exit(2);
    }
  }
} catch {
  // Unparseable payload: allow; the settings deny rules still apply.
}
process.exit(0);
