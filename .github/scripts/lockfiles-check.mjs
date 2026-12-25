import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export function parseJsonc(text) {
  let out = '';
  let quoted = false;
  let escape = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      out += character;
      if (escape) escape = false;
      else if (character === '\\') escape = true;
      else if (character === '"') quoted = false;
      continue;
    }
    if (character === '"') {
      quoted = true;
      out += character;
      continue;
    }
    if (character === '/' && text[index + 1] === '/') {
      index += 2;
      while (
        index < text.length
        && text[index] !== '\n'
        && text[index] !== '\r'
        && text[index] !== '\u2028'
        && text[index] !== '\u2029'
      ) {
        index += 1;
      }
      if (index < text.length) {
        const terminator = text[index];
        // Preserve U+2028/U+2029 outside strings so JSON.parse rejects non-JSONC JS line terminators.
        out += terminator === '\u2028' || terminator === '\u2029' ? terminator : '\n';
        if (terminator === '\r' && text[index + 1] === '\n') index += 1;
      }
      continue;
    }
    if (character === '/' && text[index + 1] === '*') {
      const end = text.indexOf('*/', index + 2);
      if (end === -1) throw new SyntaxError('Unterminated block comment in JSONC.');
      out += ' ';
      index = end + 1;
      continue;
    }
    out += character;
  }
  let cleaned = '';
  quoted = false;
  escape = false;
  for (let index = 0; index < out.length; index += 1) {
    const character = out[index];
    if (quoted) {
      cleaned += character;
      if (escape) escape = false;
      else if (character === '\\') escape = true;
      else if (character === '"') quoted = false;
      continue;
    }
    if (character === '"') {
      quoted = true;
      cleaned += character;
      continue;
    }
    if (character === ',') {
      let look = index + 1;
      while (look < out.length) {
        const ch = out.charCodeAt(look);
        if (ch === 32 || ch === 9 || ch === 10 || ch === 13) look += 1;
        else break;
      }
      if (out[look] === '}' || out[look] === ']') continue;
    }
    cleaned += character;
  }
  return JSON.parse(cleaned);
}

function add(versions, name, version) {
  if (!versions.has(name)) versions.set(name, new Set());
  versions.get(name).add(version);
}

export function versionsFromBunLock(lock) {
  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) {
    throw new Error('Invalid bun.lock payload.');
  }
  const packages = lock.packages ?? {};
  if (!packages || typeof packages !== 'object' || Array.isArray(packages)) {
    throw new Error('Invalid bun.lock packages map.');
  }
  const versions = new Map();
  for (const value of Object.values(packages)) {
    const spec = value?.[0];
    if (typeof spec !== 'string' || spec.includes('@workspace:')) continue;
    const at = spec.lastIndexOf('@');
    if (at <= 0 || at === spec.length - 1) throw new Error(`Unreadable bun.lock package spec: ${spec}`);
    add(versions, spec.slice(0, at), spec.slice(at + 1));
  }
  return versions;
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const bunLock = parseJsonc(readFileSync(resolve(repoRoot, 'bun.lock'), 'utf8'));
  const versions = versionsFromBunLock(bunLock);
  if (versions.size === 0) throw new Error('bun.lock does not resolve any packages.');
  const pairs = [...versions.values()].reduce((n, set) => n + set.size, 0);
  console.log(`bun.lock resolves ${versions.size} packages (${pairs} name/version pairs).`);
}
