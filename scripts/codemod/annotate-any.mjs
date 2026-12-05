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
  const annotate = (parameter) => {
    if (parameter.typeAnnotation) return;
    if (
      parameter.type === 'Identifier' ||
      parameter.type === 'ObjectPattern' ||
      parameter.type === 'ArrayPattern'
    )
      inserts.push([parameter.end, ': any']);
    else if (parameter.type === 'AssignmentPattern') {
      if (!parameter.left.typeAnnotation) inserts.push([parameter.left.end, ': any']);
    } else if (parameter.type === 'RestElement') inserts.push([parameter.argument.end, ': any[]']);
    else if (parameter.type === 'TSParameterProperty') return;
  };
  const visit = (node, parent) => {
    if (!node || typeof node.type !== 'string') return;
    if (/Function|ArrowFunctionExpression/.test(node.type) && Array.isArray(node.params)) {
      // A single unparenthesised arrow parameter needs parentheses to take a type.
      if (
        node.type === 'ArrowFunctionExpression' &&
        node.params.length === 1 &&
        src[node.params[0].start - 1] !== '(' &&
        node.params[0].type === 'Identifier' &&
        !node.params[0].typeAnnotation
      ) {
        inserts.push([node.params[0].start, '(']);
        inserts.push([node.params[0].end, ': any)']);
      } else node.params.forEach(annotate);
    }
    // Catch clause parameters are already unknown/any.
    for (const [key, value] of Object.entries(node))
      if (key !== 'start' && key !== 'end')
        (Array.isArray(value) ? value : [value]).forEach(
          (child) => child && typeof child === 'object' && visit(child, node),
        );
  };
  visit(program, null);
  let out = src;
  for (const [at, text] of inserts.sort((first, second) => second[0] - first[0]))
    out = out.slice(0, at) + text + out.slice(at);
  out = out.replace(/^\/\/ @ts-nocheck[^\n]*\n/, '');
  writeFileSync(file, out);
  console.log(`${file}: ${inserts.length} annotations`);
}
