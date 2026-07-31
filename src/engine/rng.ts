/**
 * PCG32 (Melissa O'Neill's permuted congruential generator), implemented over
 * a pair of 32-bit words so it runs at full speed in a Worker without BigInt.
 *
 * A simulator you cannot replay is not an instrument, so every source of
 * randomness in the app descends from a single seed string that is displayed
 * in the UI and round-trips through the URL.
 */

const MULT_HI = 0x5851f42d
const MULT_LO = 0x4c957f2d

/** Low 64 bits of a 64x64 multiply, as [hi, lo] uint32 pair. */
function mul64(ahi: number, alo: number, bhi: number, blo: number): [number, number] {
  const a0 = alo & 0xffff
  const a1 = alo >>> 16
  const a2 = ahi & 0xffff
  const a3 = ahi >>> 16
  const b0 = blo & 0xffff
  const b1 = blo >>> 16
  const b2 = bhi & 0xffff
  const b3 = bhi >>> 16

  let c = a0 * b0
  const r0 = c % 65536
  c = Math.floor(c / 65536) + a0 * b1 + a1 * b0
  const r1 = c % 65536
  c = Math.floor(c / 65536) + a0 * b2 + a1 * b1 + a2 * b0
  const r2 = c % 65536
  c = Math.floor(c / 65536) + a0 * b3 + a1 * b2 + a2 * b1 + a3 * b0
  const r3 = c % 65536

  return [((r3 << 16) | r2) >>> 0, ((r1 << 16) | r0) >>> 0]
}

export class PCG32 {
  private hi = 0
  private lo = 0
  private incHi: number
  private incLo: number

  constructor(seed: string | number = 'default', stream = 0xda3e39cb) {
    const [shi, slo] = typeof seed === 'number' ? [0, seed >>> 0] : hash64(seed)
    // Increment must be odd.
    this.incHi = stream >>> 0
    this.incLo = ((stream << 1) | 1) >>> 0
    this.step()
    this.addTo(shi, slo)
    this.step()
  }

  private addTo(hi: number, lo: number) {
    const sum = this.lo + lo
    this.lo = sum >>> 0
    this.hi = (this.hi + hi + (sum > 0xffffffff ? 1 : 0)) >>> 0
  }

  private step() {
    const [mhi, mlo] = mul64(this.hi, this.lo, MULT_HI, MULT_LO)
    this.hi = mhi
    this.lo = mlo
    this.addTo(this.incHi, this.incLo)
  }

  /** Uniform uint32. */
  nextUint32(): number {
    const hi = this.hi
    const lo = this.lo
    this.step()

    // xorshifted = ((state >> 18) ^ state) >> 27
    const sHi = hi >>> 18
    const sLo = ((lo >>> 18) | (hi << 14)) >>> 0
    const xHi = (sHi ^ hi) >>> 0
    const xLo = (sLo ^ lo) >>> 0
    const xorshifted = ((xLo >>> 27) | (xHi << 5)) >>> 0
    const rot = hi >>> 27
    return ((xorshifted >>> rot) | (xorshifted << ((-rot) & 31))) >>> 0
  }

  /** Uniform in [0, 1). */
  next(): number {
    return this.nextUint32() / 4294967296
  }

  /** Uniform integer in [0, n), unbiased by rejection. */
  nextInt(n: number): number {
    if (n <= 0) return 0
    const threshold = (0x100000000 - n) % n
    for (;;) {
      const r = this.nextUint32()
      if (r >= threshold) return r % n
    }
  }
}

/** Deterministic 64-bit hash of a seed string (FNV-1a over two lanes). */
export function hash64(s: string): [number, number] {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0
  }
  return [h1 >>> 0, h2 >>> 0]
}

const SEED_WORDS = [
  'lacquer', 'oxblood', 'jade', 'rice', 'brass', 'ink', 'peony', 'shoe',
  'squeeze', 'pip', 'cut', 'burn', 'natural', 'dragon', 'panda', 'commission',
  'bead', 'road', 'salon', 'tableau',
]

/** A pronounceable seed, because seeds get read aloud and typed back in. */
export function randomSeed(): string {
  const pick = () => SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)]
  return `${pick()}-${pick()}-${Math.floor(Math.random() * 9000 + 1000)}`
}
