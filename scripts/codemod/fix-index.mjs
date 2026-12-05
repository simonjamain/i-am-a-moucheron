// Codemod fed by tsc: each TS7053 (a typed table indexed by an `any` or a string) becomes
// `table[key as keyof typeof table]`, which keeps the type of the entries.
//   npx tsc -p tsconfig.json --noEmit | node fix-index.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

const input = readFileSync(0, 'utf8');
const byFile = new Map();
for (const match of input.matchAll(/^(.+?)\((\d+),(\d+)\): error TS7053/gm)) {
  const list = byFile.get(match[1]) ?? [];
  list.push([Number(match[2]), Number(match[3])]);
  byFile.set(match[1], list);
}
for (const [file, spots] of byFile) {
  const src = readFileSync(file, 'utf8');
  const lineStart = [0];
  for (let offset = 0; offset < src.length; offset++)
    if (src[offset] === '\n') lineStart.push(offset + 1);
  const offsets = new Set(spots.map(([line, column]) => lineStart[line - 1] + column - 1));
  const { program } = await parse(file, src);
  const edits = [];
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'MemberExpression' && node.computed && offsets.has(node.start)) {
      const table = src.slice(node.object.start, node.object.end);
      if (/^[\w.$]+$/.test(table) && node.property.type !== 'TSAsExpression')
        edits.push([node.property.end, ` as keyof typeof ${table}`]);
    }
    for (const [key, value] of Object.entries(node))
      if (key !== 'start' && key !== 'end')
        (Array.isArray(value) ? value : [value]).forEach(
          (child) => child && typeof child === 'object' && visit(child),
        );
  };
  visit(program);
  let out = src;
  for (const [at, text] of edits.sort((first, second) => second[0] - first[0]))
    out = out.slice(0, at) + text + out.slice(at);
  writeFileSync(file, out);
  console.log(`${file}: ${edits.length}/${spots.length}`);
}
