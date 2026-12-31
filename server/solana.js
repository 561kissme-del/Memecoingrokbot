// The few pieces of Solana needed to read pump.fun prices straight from the chain. Read-only: no keys, no signing.
import { createHash } from 'node:crypto';

export const WSOL = 'So11111111111111111111111111111111111111112';
const PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const AMM = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function decode58(text) {
  let n = 0n;
  for (const c of text) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error('Bad address.');
    n = n * 58n + BigInt(i);
  }
  return Buffer.from(n.toString(16).padStart(64, '0'), 'hex');
}

export function encode58(bytes) {
  let n = BigInt(`0x${Buffer.from(bytes).toString('hex')}`);
  let out = '';
  while (n > 0n) { out = ALPHABET[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b) break; out = `1${out}`; }
  return out;
}

// A program address must not be a real public key, so check whether 32 bytes are a point on ed25519.
const P = 2n ** 255n - 19n;
const mod = (a) => ((a % P) + P) % P;
function pow(base, exp) {
  let r = 1n;
  for (let b = mod(base), e = exp; e > 0n; e >>= 1n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; }
  return r;
}
const D = mod(-121665n * pow(121666n, P - 2n));
function onCurve(bytes) {
  const le = Buffer.from(bytes);
  le[31] &= 0x7f;
  const y = BigInt(`0x${le.reverse().toString('hex')}`);
  if (y >= P) return false;
  const y2 = mod(y * y);
  const x2 = mod((y2 - 1n) * pow(D * y2 + 1n, P - 2n));
  return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n;
}

function programAddress(seeds, program) {
  for (let bump = 255; bump >= 0; bump--) {
    const hash = createHash('sha256').update(Buffer.concat([...seeds, Buffer.from([bump]), decode58(program), Buffer.from('ProgramDerivedAddress')])).digest();
    if (!onCurve(hash)) return hash;
  }
  throw new Error('No address found.');
}

/** Where a coin trades before migration. */
export const curveAddress = (mint) => encode58(programAddress([Buffer.from('bonding-curve'), decode58(mint)], PUMP));
/** Where it trades after migration. */
export function poolAddress(mint) {
  const authority = programAddress([Buffer.from('pool-authority'), decode58(mint)], PUMP);
  return encode58(programAddress([Buffer.from('pool'), Buffer.from([0, 0]), authority, decode58(mint), decode58(WSOL)], AMM));
}

/** Where a wallet keeps a coin. */
export const walletAddress = (owner, mint, program) => encode58(programAddress([decode58(owner), decode58(program), decode58(mint)], ATA_PROGRAM));

/** Price in SOL per whole coin (pump.fun coins have 6 decimals). Null once the curve is finished, or when the coin is not paired with SOL. */
export function readCurve(data) {
  if (data.length < 49 || data[48] === 1) return null;
  if (data.length >= 115 && data.subarray(83, 115).some((b) => b)) return null;
  const tokens = Number(data.readBigUInt64LE(8)) / 1e6;
  const sol = Number(data.readBigUInt64LE(16)) / 1e9;
  return tokens > 0 && sol > 0 ? { price: sol / tokens, sol: Number(data.readBigUInt64LE(32)) / 1e9,
    progress: Math.max(0, Math.min(100, 100 * (1 - Number(data.readBigUInt64LE(24)) / 793.1e12))) } : null;
}

export function readPool(data) {
  if (data.length < 203) return null;
  const key = (at) => encode58(data.subarray(at, at + 32));
  return { base: key(43), quote: key(75), baseVault: key(139), quoteVault: key(171),
    // Newer pools price as if they held this much extra SOL.
    extraSol: data.length >= 253 ? Number(data.readBigInt64LE(245)) / 1e9 : 0 };
}

// Token-2022 add-ons that cannot trap a buyer: close authority, metadata, groups.
const HARMLESS = new Set([3, 18, 19, 20, 21, 22, 23]);
/** Who controls a coin, read from the chain itself. */
export function readMint(data) {
  if (data.length < 82) return null;
  const risky = [];
  if (data.length > 166) for (let p = 166; p + 4 <= data.length;) {
    const type = data.readUInt16LE(p), size = data.readUInt16LE(p + 2);
    if (!type) break;
    const emptyHook = type === 14 && !data.subarray(p + 4, p + 4 + size).some((b) => b);
    if (!HARMLESS.has(type) && !emptyHook) risky.push(type);
    p += 4 + size;
  }
  return { supply: Number(data.readBigUInt64LE(36)), mintOff: data.readUInt32LE(0) === 0, freezeOff: data.readUInt32LE(46) === 0, risky };
}

export const readAmount = (data) => (data.length >= 72 ? data.readBigUInt64LE(64) : null);
