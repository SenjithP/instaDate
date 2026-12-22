function isNonPublicIpv4Octets(octets: number[]): boolean {
  if (octets.length !== 4 || octets.some((n) => n < 0 || n > 255)) return true;
  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b! >= 64 && b! <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b! >= 16 && b! <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a! >= 224) return true;
  return false;
}

function isNonPublicIpv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  return isNonPublicIpv4Octets(m.slice(1).map((n) => Number(n)));
}

function expandIpv6ToWords(host: string): number[] | null {
  const dblIdx = host.indexOf('::');
  if (dblIdx !== -1 && host.indexOf('::', dblIdx + 2) !== -1) {
    return null;
  }
  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(':');
    const words: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i]!;
      if (tok.includes('.')) {
        if (i !== tokens.length - 1) return null;
        const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(tok);
        if (!m) return null;
        const octets = m.slice(1).map((n) => Number(n));
        if (octets.some((n) => n < 0 || n > 255)) return null;
        words.push((octets[0]! << 8) | octets[1]!, (octets[2]! << 8) | octets[3]!);
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(tok)) return null;
        words.push(Number.parseInt(tok, 16));
      }
    }
    return words;
  };

  if (dblIdx === -1) {
    const words = parsePart(host);
    return words && words.length === 8 ? words : null;
  }
  const left = parsePart(host.slice(0, dblIdx));
  const right = parsePart(host.slice(dblIdx + 2));
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isNonPublicIpv6(host: string): boolean {
  if (!host.includes(':')) return false;
  const words = expandIpv6ToWords(host);
  if (!words) return true;
  const [w0, w1, w2, w3, w4, w5, w6, w7] = words;
  if (words.slice(0, 7).every((w) => w === 0) && (w7 === 0 || w7 === 1)) {
    return true;
  }
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && (w5 === 0xffff || w5 === 0)) {
    return isNonPublicIpv4Octets([(w6! >> 8) & 0xff, w6! & 0xff, (w7! >> 8) & 0xff, w7! & 0xff]);
  }
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0xffff && w5 === 0) {
    return isNonPublicIpv4Octets([(w6! >> 8) & 0xff, w6! & 0xff, (w7! >> 8) & 0xff, w7! & 0xff]);
  }
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) return true;
  if (w0 === 0x0064 && w1 === 0xff9b) return true;
  if (w0 === 0x2001 && w1 === 0x0db8) return true;
  if (w0 === 0x2001 && w1 === 0x0002 && w2 === 0) return true;
  if (w0 === 0x2001 && ((w1! & 0xfff0) === 0x0010 || (w1! & 0xfff0) === 0x0020)) return true;
  if ((w0! & 0xfe00) === 0xfc00) return true;
  if ((w0! & 0xffc0) === 0xfe80) return true;
  if ((w0! & 0xffc0) === 0xfec0) return true;
  if ((w0! & 0xff00) === 0xff00) return true;
  return false;
}

export function isDisallowedPublicHost(hostname: string): boolean {
  const normalized = hostname
    .replace(/^\[|\]$/g, '')
    .trim()
    .replace(/\.+$/, '')
    .toLowerCase();
  if (!normalized) return true;
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.lan') ||
    normalized.endsWith('.home')
  ) {
    return true;
  }
  if (isNonPublicIpv4(normalized) || isNonPublicIpv6(normalized)) {
    return true;
  }
  if (!normalized.includes('.') && !normalized.includes(':')) {
    return true;
  }
  return false;
}

export function isPublicHttpsUrl(
  raw: string | undefined,
  options: { requireOriginOnly?: boolean } = {}
): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return false;
  }
  if (isDisallowedPublicHost(parsed.hostname)) {
    return false;
  }
  if (options.requireOriginOnly) {
    if (
      /[?#]/.test(trimmed) ||
      (parsed.pathname && parsed.pathname !== '/') ||
      parsed.search ||
      parsed.hash ||
      parsed.origin !== trimmed.replace(/\/+$/, '')
    ) {
      return false;
    }
  }
  return true;
}
