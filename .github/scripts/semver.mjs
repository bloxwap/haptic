/** The subset of npm ranges these checks compare. Unknown syntax fails closed. */

function parseVersion(text) {
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/.exec(text);
  if (!match) throw new Error(`Unsupported version: ${text}`);
  const major = Number(match[1]);
  const minor = Number(match[2] ?? 0);
  const patch = Number(match[3] ?? 0);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    throw new Error(`Unsupported version: ${text}`);
  }
  const prerelease = match[4] ? match[4].split('.') : null;
  if (prerelease && prerelease.some(part => part.length === 0)) {
    throw new Error(`Unsupported version: ${text}`);
  }
  return { major, minor, patch, prerelease };
}

function comparePrerelease(left, right) {
  const length = Math.min(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const a = left[i];
    const b = right[i];
    if (a === b) continue;
    const aNum = /^\d+$/.test(a);
    const bNum = /^\d+$/.test(b);
    if (aNum && bNum) {
      const diff = BigInt(a) - BigInt(b);
      if (diff !== 0n) return diff < 0n ? -1 : 1;
      continue;
    }
    if (aNum !== bNum) return aNum ? -1 : 1;
    return a < b ? -1 : 1;
  }
  return left.length - right.length;
}

function compare(left, right) {
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  if (left.patch !== right.patch) return left.patch - right.patch;
  if (left.prerelease === right.prerelease) return 0;
  if (left.prerelease && !right.prerelease) return -1;
  if (!left.prerelease && right.prerelease) return 1;
  return comparePrerelease(left.prerelease, right.prerelease);
}

function caret(version, base) {
  if (version.prerelease && !base.prerelease) return false;
  if (compare(version, base) < 0) return false;
  if (base.major > 0) return version.major === base.major;
  if (base.minor > 0) return version.major === 0 && version.minor === base.minor;
  return version.major === 0 && version.minor === 0 && version.patch === base.patch;
}

function tilde(version, base) {
  if (version.prerelease && !base.prerelease) return false;
  return compare(version, base) >= 0 && version.major === base.major && version.minor === base.minor;
}

function parseToken(token) {
  const match = /^(>=|<=|>|<|\^|~|=)?(\d+(?:\.\d+){0,2}(?:-[0-9A-Za-z.-]+)?)$/.exec(token);
  if (!match) throw new Error(`Unsupported version range token: ${token}`);
  const operator = match[1] ?? '=';
  if ((operator === '^' || operator === '~') && !/^\d+\.\d+\.\d+(?:-|$)/.test(match[2])) {
    throw new Error(`Unsupported version range token: ${token}`);
  }
  return { operator, base: parseVersion(match[2]) };
}

function satisfiesToken(version, { operator, base }) {
  if (version.prerelease && !base.prerelease && operator !== '^' && operator !== '~') return false;
  const order = compare(version, base);
  if (operator === '^') return caret(version, base);
  if (operator === '~') return tilde(version, base);
  if (operator === '>=') return order >= 0;
  if (operator === '<=') return order <= 0;
  if (operator === '>') return order > 0;
  if (operator === '<') return order < 0;
  return order === 0;
}

export function satisfies(versionText, range) {
  if (typeof versionText !== 'string') throw new Error(`Unsupported version: ${versionText}`);
  if (typeof range !== 'string') throw new Error(`Empty version range: ${range}`);
  const version = parseVersion(versionText);
  const parts = range.split('||').map(part => part.trim());
  if (parts.some(part => part.length === 0)) throw new Error(`Empty version range: ${range}`);
  const alternatives = parts.map(part => part.split(/\s+/).map(parseToken));
  return alternatives.some(tokens => tokens.every(token => satisfiesToken(version, token)));
}
