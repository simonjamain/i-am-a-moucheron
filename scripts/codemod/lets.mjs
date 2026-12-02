import { readFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';
const src = readFileSync(process.argv[2], 'utf8');
const { program } = await parse(process.argv[2], src);
const names = [];
for (const s of program.body)
  if (s.type === 'VariableDeclaration' && s.kind === 'let')
    for (const d of s.declarations)
      if (d.id.type === 'Identifier') names.push(d.id.name);
      else console.error('pattern let at', d.start);
console.log(names.join(' '));
