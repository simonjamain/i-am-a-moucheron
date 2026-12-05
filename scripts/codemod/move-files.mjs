// Codemod: moves files with `git mv` and keeps everything pointing at them.
//   node scripts/codemod/move-files.mjs moves.json
// moves.json maps old repository paths to new ones ({"src/a/old.ts": "src/b/new.ts"}). Then:
// - the relative imports of the code (src/, scripts/) are recomputed, in moved files and in the
//   files that import them;
// - a repository path written out in any tracked text file (docs, comments, Python scripts) is
//   replaced by the new one.
// - a moved file's bare name (`old.ts`), when no other tracked file has it, is replaced by its
//   new one in docs and comments.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const moves = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
const textFile = /\.(ts|mjs|cjs|js|md|py|json|html|yml|yaml|sh|toml|txt)$/;
const codeFile = /^(src|scripts)\/.*\.(ts|mjs|cjs|js)$/;
const specifier = /((?:from|import)\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+)\2/g;
const posix = (file) => file.split(path.sep).join('/');
const destination = (file) => moves[file] ?? file;
const longestFirst = Object.keys(moves).sort((first, second) => second.length - first.length);
const nameCount = new Map();
for (const file of tracked)
  nameCount.set(path.basename(file), (nameCount.get(path.basename(file)) ?? 0) + 1);
// Bare names that point to one moved file only, and not as part of a path or a longer name.
const renamedNames = Object.entries(moves)
  .filter(
    ([old, moved]) =>
      nameCount.get(path.basename(old)) === 1 && path.basename(old) !== path.basename(moved),
  )
  .map(([old, moved]) => [
    new RegExp('(?<![\\w./-])' + path.basename(old).replace(/[.]/g, '\\.') + '(?![\\w-])', 'g'),
    path.basename(moved),
  ]);

for (const file of tracked.filter((name) => textFile.test(name))) {
  const before = readFileSync(file, 'utf8');
  let text = before;
  if (codeFile.test(file))
    text = text.replace(specifier, (whole, keyword, quote, relative) => {
      const target = posix(path.normalize(path.join(path.dirname(file), relative)));
      if (!(file in moves) && !(target in moves)) return whole;
      let rewritten = posix(path.relative(path.dirname(destination(file)), destination(target)));
      if (!rewritten.startsWith('.')) rewritten = './' + rewritten;
      return keyword + quote + rewritten + quote;
    });
  for (const old of longestFirst) text = text.split(old).join(moves[old]);
  for (const [name, renamed] of renamedNames) text = text.replace(name, renamed);
  if (text !== before) writeFileSync(file, text);
}
for (const [old, moved] of Object.entries(moves)) {
  mkdirSync(path.dirname(moved), { recursive: true });
  execFileSync('git', ['mv', old, moved]);
}
console.log(`Moved ${Object.keys(moves).length} files.`);
