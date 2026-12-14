import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const directory = dirname(fileURLToPath(import.meta.url));
const stylesheet = resolve(directory, '../src/styles/figma-make.css');
const current = readFileSync(stylesheet, 'utf8');
if (current.startsWith('/* Figma palette aliases:')) {
  console.log('Figma palette is already tokenized.');
  process.exit(0);
}
const source = current;
const colorPattern = /#[\da-f]{3,8}\b|rgba?\([^)]*\)|(?<![\w-])(?:white|black)(?![\w-])/gi;
const colors = new Map();

function tokenFor(literal) {
  const normalized = literal.toLowerCase().replace(/\s+/g, '');
  if (normalized === 'white' || normalized === 'black') return `--figma-palette-${normalized}`;
  if (normalized.startsWith('#')) return `--figma-palette-${normalized.slice(1)}`;

  const parts = normalized.match(/rgba?\(([^)]*)\)/)?.[1].split(/[\s,/%]+/).filter(Boolean) ?? [];
  const [red, green, blue] = parts.slice(0, 3).map(Number);
  const alpha = parts.length > 3 ? Number(parts[3]) : 1;
  const alphaToken = String(Math.round(alpha * 1000)).padStart(4, '0');
  return `--figma-palette-rgba-${red}-${green}-${blue}-${alphaToken}`;
}

const rewritten = source.replace(colorPattern, (literal) => {
  const token = tokenFor(literal);
  const key = token.toLowerCase();
  if (!colors.has(key)) colors.set(key, { token, value: literal });
  return `var(${token})`;
});

const palette = [
  '/* Figma palette aliases: keep extracted source colors centralized as design tokens. */',
  ':root {',
  ...[...colors.values()].map(({ token, value }) => `  ${token}: ${value};`),
  '}',
  '',
].join('\n');

writeFileSync(stylesheet, `${palette}${rewritten}`);
console.log(`Centralized ${colors.size} Figma palette colors.`);
