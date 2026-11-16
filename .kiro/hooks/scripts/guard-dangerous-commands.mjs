#!/usr/bin/env node
// PreToolUse guard for shell tools. Reads the hook event JSON on stdin and blocks
// destructive git and file-deletion commands, so the agent must stop and ask the
// owner, who runs approved commands manually.
//
// Exit 0: allowed (silent). Exit 2: blocked, reason on stderr.
// `node guard-dangerous-commands.mjs --self-test` runs the embedded cases. The cases
// live in this file so that the command line used to verify the guard never contains
// a blocked command itself.

const DELETE_COMMANDS = new Set(['rm', 'rmdir', 'rd', 'del', 'erase', 'ri', 'remove-item']);

/** Short flag cluster such as `-rf` or `-fd` (not `--long`, not PowerShell `-Force`). */
const isCluster = (token) => /^-[a-zA-Z]{1,4}$/.test(token);

function gitRule(args) {
  // Skip git's global options (`-C <dir>`, `-c <key=value>`, `--no-pager`, ...).
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) i += args[i] === '-C' || args[i] === '-c' ? 2 : 1;
  const sub = args[i];
  const rest = args.slice(i + 1);
  const has = (...names) => rest.some((a) => names.includes(a));

  switch (sub) {
    case 'push':
      if (rest.some((a) => /^--force(-with-lease)?(=.*)?$/.test(a))) return 'git push --force';
      if (rest.some((a) => isCluster(a) && a.includes('f'))) return 'git push -f';
      if (rest.some((a) => a.startsWith('+'))) return 'git push +refspec (force)';
      return null;
    case 'reset':
      return has('--hard') ? 'git reset --hard' : null;
    case 'clean':
      return has('--force') || rest.some((a) => isCluster(a) && a.includes('f')) ? 'git clean -f' : null;
    case 'branch':
      if (rest.some((a) => isCluster(a) && a.includes('D'))) return 'git branch -D';
      if (has('--delete', '-d') && has('--force', '-f')) return 'git branch --delete --force';
      return null;
    case 'checkout':
      return has('.') ? 'git checkout -- .' : null;
    case 'restore': {
      if (!has('.')) return null;
      const stagedOnly = has('--staged', '-S') && !has('--worktree', '-W');
      return stagedOnly ? null : 'git restore .';
    }
    default:
      return null;
  }
}

const CMD_DELETE_COMMANDS = new Set(['rd', 'rmdir', 'del', 'erase']);

/** cmd-style `/s` switch, alone or combined (`/s`, `/S`, `/q/s`). */
const hasCmdRecurse = (args) =>
  args.some((a) => a.startsWith('/') && a.split('/').slice(1).some((p) => p.toLowerCase() === 's'));

function deleteRule(name, args) {
  // cmd's `/s` deletes a whole tree. Without `/q` it prompts, but a piped "y" answers
  // the prompt, so `/s` alone is enough to block.
  if (CMD_DELETE_COMMANDS.has(name) && hasCmdRecurse(args)) return 'recursive delete (cmd rd/del /s)';
  // PowerShell switches may be written as `-Force:$true`; strip that suffix first.
  const flags = args.map((a) => a.replace(/:\$?true$/i, ''));
  const recursive = flags.some(
    (a) => /^--recursive$/i.test(a) || /^-r(e(c(u(r(se?)?)?)?)?)?$/i.test(a) || (isCluster(a) && /r/i.test(a)),
  );
  const force = flags.some(
    (a) => /^--force$/i.test(a) || /^-f(o(r(ce?)?)?)?$/i.test(a) || (isCluster(a) && /f/i.test(a)),
  );
  return recursive && force ? 'recursive forced delete (rm -rf / Remove-Item -Recurse -Force)' : null;
}

/** Returns the name of the matched rule, or null when the command is allowed. */
export function findDangerous(command) {
  // Quotes, braces, and parentheses only group words; treat them as spaces so that
  // `pwsh -c "git push --force"` and `% { Remove-Item $_ -Recurse -Force }` are seen.
  const segments = command.replace(/["'`{}()]/g, ' ').split(/&&|\|\||[;|\r\n]/);
  for (const segment of segments) {
    const tokens = segment.trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const name = tokens[i].toLowerCase().replace(/\.exe$/, '');
      const rule = name === 'git' ? gitRule(tokens.slice(i + 1)) : DELETE_COMMANDS.has(name) ? deleteRule(name, tokens.slice(i + 1)) : null;
      if (rule) return rule;
    }
  }
  return null;
}

/** Collects the command text to inspect from a hook event. */
export function commandsFromEvent(raw) {
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return [raw]; // Unparseable input: inspect the raw text (fail closed).
  }
  const input = event && typeof event === 'object' ? (event.tool_input ?? event.toolInput ?? event) : {};
  if (input && typeof input.command === 'string') return [input.command];
  const strings = [];
  const walk = (value) => {
    if (typeof value === 'string') strings.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(input);
  return strings;
}

function selfTest() {
  const blocked = [
    'git push --force',
    'git push -f origin main',
    'git push --force-with-lease origin feat/x',
    'git push origin +main',
    'git -C repo push -uf origin x',
    'git reset --hard',
    'git reset --hard HEAD~1',
    'git clean -fd',
    'git clean -xdf',
    'git branch -D old',
    'git branch --delete --force old',
    'git checkout -- .',
    'git restore .',
    'rm -rf dist',
    'rm -fr dist',
    'rm -r -f dist',
    'Remove-Item -Recurse -Force node_modules',
    'Remove-Item node_modules -Force -Recurse',
    'Get-ChildItem x | Remove-Item -Recurse -Force',
    'pnpm build; git reset --hard',
    'pwsh -c "git push --force"',
    'cmd /c rd /s /q node_modules',
    'rmdir /s /q dist',
    'rd /S dist',
    'del /s /q *.js',
    'erase /q/s *.tmp',
    'Remove-Item x -Recurse -Force:$true',
    'Remove-Item x -Recurse:$true -Force',
    // Accepted false positive: the guard does not parse quoting, so a destructive
    // command quoted inside a commit message is blocked too. Use `git commit -F <file>`.
    'git commit -m "docs: never run rm -rf here"',
  ];
  const allowed = [
    'git push',
    'git push -u origin feat/core-sdk-spec',
    'git push --follow-tags',
    'git reset --soft HEAD~1',
    'git reset HEAD file.ts',
    'git branch -d merged',
    'git clean -n',
    'git checkout main',
    'git restore --staged .',
    'git restore src/a.ts',
    'git commit -m "docs: explain why the guard exists"',
    'rm file.txt',
    'Remove-Item file.txt -Force',
    'Remove-Item -Recurse build',
    'Remove-Item x -Recurse -Force:$false',
    'rd emptydir',
    'del /q file.txt',
    'pnpm test',
  ];
  let failures = 0;
  for (const c of blocked) if (!findDangerous(c)) (failures++, console.error(`expected BLOCK: ${c}`));
  for (const c of allowed) if (findDangerous(c)) (failures++, console.error(`expected ALLOW: ${c}`));
  const evt = JSON.stringify({ tool_name: 'execute_pwsh', tool_input: { command: 'git reset --hard', cwd: '.' } });
  if (!commandsFromEvent(evt).some(findDangerous)) (failures++, console.error('expected BLOCK for event JSON'));
  if (!commandsFromEvent('not json: git clean -fd').some(findDangerous)) (failures++, console.error('expected BLOCK for raw text'));
  const total = blocked.length + allowed.length + 2;
  console.log(`${total - failures}/${total} guard cases passed`);
  return failures === 0 ? 0 : 1;
}

async function main() {
  if (process.argv.includes('--self-test')) return selfTest();
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  if (!raw.trim()) return 0;
  for (const command of commandsFromEvent(raw)) {
    const rule = findDangerous(command);
    if (rule) {
      process.stderr.write(
        `Blocked by guard-dangerous-commands: "${command.trim()}" matches "${rule}". ` +
          'This command is destructive. Stop and ask the owner; the owner runs it manually.\n',
      );
      return 2;
    }
  }
  return 0;
}

process.exitCode = await main();
