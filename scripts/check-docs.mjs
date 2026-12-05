import { readdir, readFile, access } from 'node:fs/promises';
import path from 'node:path';
const skipped = new Set(['.git', '.local', '.site', 'node_modules', 'vendor', 'dist', 'outputs']);
async function walk(dir = '.') {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (skipped.has(entry.name)) continue;
    const name = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(name)));
    else found.push(name);
  }
  return found;
}
const everything = await walk(),
  fileNames = new Set(everything.map((name) => path.basename(name))),
  files = everything.filter((name) => name.endsWith('.md')).sort(),
  errors = [],
  missingPaths = [];
for (const file of files) {
  const text = (await readFile(file, 'utf8')).replace(/```[\s\S]*?```/g, '');
  for (const match of text.matchAll(/!?\[[^\]]*\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)) {
    const link = match[1].replace(/^<|>$/g, '').split('#')[0];
    if (!link || /^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith('//')) continue;
    try {
      await access(path.resolve(path.dirname(file), decodeURIComponent(link)));
    } catch {
      errors.push(`${file}: ${link}`);
    }
  }
  // A source path quoted as code (`src/…`, `scripts/…`) names a file or folder of the repository.
  for (const match of text.matchAll(/`((?:src|scripts)\/[^`\s]+)`/g)) {
    const quoted = match[1].replace(/[:#].*$/, '');
    if (/[*…<>{}]/.test(quoted)) continue;
    try {
      await access(quoted);
    } catch {
      missingPaths.push(`${file}: ${quoted}`);
    }
  }
  // A code file quoted by its bare name (`ram-game.test.mjs`) is a file of the repository; a
  // quoted suffix (`.system.ts`) is not a name.
  for (const match of text.matchAll(/`([A-Za-z0-9_][A-Za-z0-9_.-]*\.(?:mjs|cjs|js|ts|py|sh))`/g))
    if (!fileNames.has(match[1])) missingPaths.push(`${file}: ${match[1]}`);
}
console.log(`Markdown inventory: ${files.length} files\n` + files.join('\n'));
if (missingPaths.length) {
  console.error('Quoted source paths that do not exist:\n' + missingPaths.join('\n'));
  process.exitCode = 1;
}
if (errors.length) {
  console.error('Broken local links:\n' + errors.join('\n'));
  process.exitCode = 1;
} else if (!missingPaths.length)
  console.log(
    'All local Markdown links and quoted source paths resolve. Semantic review remains required by AGENTS.md.',
  );
