// Codemod fed by tsc: each TS7053 (a typed table indexed by an `any` or a string) becomes
// `table[key as keyof typeof table]`, which keeps the type of the entries.
//   npx tsc -p tsconfig.json --noEmit | node fix-index.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

const input = readFileSync(0, 'utf8');
const byFile = new Map();
for (const m of input.matchAll(/^(.+?)\((\d+),(\d+)\): error TS7053/gm)) {
  const list = byFile.get(m[1]) ?? [];
  list.push([Number(m[2]), Number(m[3])]);
  byFile.set(m[1], list);
}
for (const [file, spots] of byFile) {
  const src = readFileSync(file, 'utf8');
  const lineStart = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') lineStart.push(i + 1);
  const offsets = new Set(spots.map(([l, c]) => lineStart[l - 1] + c - 1));
  const { program } = await parse(file, src);
  const edits = [];
  const visit = (n) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'MemberExpression' && n.computed && offsets.has(n.start)) {
      const table = src.slice(n.object.start, n.object.end);
      if (/^[\w.$]+$/.test(table) && n.property.type !== 'TSAsExpression')
        edits.push([n.property.end, ` as keyof typeof ${table}`]);
    }
    for (const [k, v] of Object.entries(n))
      if (k !== 'start' && k !== 'end')
        (Array.isArray(v) ? v : [v]).forEach((c) => c && typeof c === 'object' && visit(c));
  };
  visit(program);
  let out = src;
  for (const [at, t] of edits.sort((a, b) => b[0] - a[0]))
    out = out.slice(0, at) + t + out.slice(at);
  writeFileSync(file, out);
  console.log(`${file}: ${edits.length}/${spots.length}`);
}
