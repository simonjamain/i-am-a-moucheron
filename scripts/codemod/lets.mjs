import { readFileSync } from 'node:fs';
import { parse } from 'rolldown/experimental';
const src = readFileSync(process.argv[2], 'utf8');
const { program } = await parse(process.argv[2], src);
const names = [];
for (const statement of program.body)
  if (statement.type === 'VariableDeclaration' && statement.kind === 'let')
    for (const declaration of statement.declarations)
      if (declaration.id.type === 'Identifier') names.push(declaration.id.name);
      else console.error('pattern let at', declaration.start);
console.log(names.join(' '));
