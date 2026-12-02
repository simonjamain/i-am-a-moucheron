// Codemod: top-level `target.addEventListener('event', (…) => { … })` get a named function
// declaration (`onTargetEvent`) instead of the arrow, so that extract.mjs can move them.
//   node name-listeners.mjs <file> [minLines]
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';

const [file, min = '20'] = process.argv.slice(2);
const src = readFileSync(file, 'utf8');
const { program } = await parse(file, src);
const taken = new Set();
const edits = [];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
for (const st of program.body) {
  const call = st.type === 'ExpressionStatement' ? st.expression : null;
  if (call?.type !== 'CallExpression') continue;
  const callee = call.callee;
  const isAdd =
    (callee.type === 'Identifier' && callee.name === 'addEventListener') ||
    (callee.type === 'MemberExpression' && callee.property.name === 'addEventListener');
  const [event, handler] = call.arguments;
  if (!isAdd || event?.type !== 'Literal' || handler?.type !== 'ArrowFunctionExpression') continue;
  if (handler.body.type !== 'BlockStatement') continue;
  const lines = src.slice(handler.start, handler.end).split('\n').length;
  if (lines < Number(min)) continue;
  const target =
    callee.type === 'Identifier'
      ? 'window'
      : src.slice(callee.object.start, callee.object.end).replace(/\W+/g, '');
  let name =
    'on' +
    cap(target) +
    event.value
      .split(/[^a-z]/i)
      .map(cap)
      .join('');
  for (let i = 2; taken.has(name); i++) name = name.replace(/\d*$/, String(i));
  taken.add(name);
  if (handler.params.length > 1) continue;
  const params = handler.params.map((p) => src.slice(p.start, p.end)).join(', ');
  const body = src.slice(handler.body.start, handler.body.end);
  // A relay: the listener is added at start-up, before an extracted handler exists.
  edits.push([handler.start, handler.end, `(event) => ${name}(event)`]);
  edits.push([
    st.end,
    st.end,
    `\n${handler.async ? 'async ' : ''}function ${name}(${params}) ${body}`,
  ]);
}
let out = src;
for (const [s, e, t] of edits.sort((a, b) => b[0] - a[0] || b[1] - a[1]))
  out = out.slice(0, s) + t + out.slice(e);
writeFileSync(file, out);
console.log(edits.length / 2, 'listeners named');
