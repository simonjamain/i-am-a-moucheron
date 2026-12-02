// Codemod: `: any` on every untyped parameter of a TypeScript module, so that it can drop
// `// @ts-nocheck` and let tsc check the rest (imports, names, calls to typed functions).
//   node annotate-any.mjs <file.ts> [...]
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

for (const file of process.argv.slice(2)) {
  const src = readFileSync(file, 'utf8');
  const { program, errors } = await parse(file, src);
  if (errors.length) throw Error(file + ': ' + errors[0].message);
  const inserts = []; // [offset, text]
  const annotate = (p) => {
    if (p.typeAnnotation) return;
    if (p.type === 'Identifier' || p.type === 'ObjectPattern' || p.type === 'ArrayPattern')
      inserts.push([p.end, ': any']);
    else if (p.type === 'AssignmentPattern') {
      if (!p.left.typeAnnotation) inserts.push([p.left.end, ': any']);
    } else if (p.type === 'RestElement') inserts.push([p.argument.end, ': any[]']);
    else if (p.type === 'TSParameterProperty') return;
  };
  const visit = (n, parent) => {
    if (!n || typeof n.type !== 'string') return;
    if (/Function|ArrowFunctionExpression/.test(n.type) && Array.isArray(n.params)) {
      // A single unparenthesised arrow parameter needs parentheses to take a type.
      if (
        n.type === 'ArrowFunctionExpression' &&
        n.params.length === 1 &&
        src[n.params[0].start - 1] !== '(' &&
        n.params[0].type === 'Identifier' &&
        !n.params[0].typeAnnotation
      ) {
        inserts.push([n.params[0].start, '(']);
        inserts.push([n.params[0].end, ': any)']);
      } else n.params.forEach(annotate);
    }
    // Catch clause parameters are already unknown/any.
    for (const [k, v] of Object.entries(n))
      if (k !== 'start' && k !== 'end')
        (Array.isArray(v) ? v : [v]).forEach((c) => c && typeof c === 'object' && visit(c, n));
  };
  visit(program, null);
  let out = src;
  for (const [at, text] of inserts.sort((a, b) => b[0] - a[0]))
    out = out.slice(0, at) + text + out.slice(at);
  out = out.replace(/^\/\/ @ts-nocheck[^\n]*\n/, '');
  writeFileSync(file, out);
  console.log(`${file}: ${inserts.length} annotations`);
}
