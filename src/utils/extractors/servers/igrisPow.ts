const POW_BE = 512;
const POW_LT = POW_BE - 1;
const POW_DR = 2;
const POW_LR = 2654435761;
const POW_HR = 2246822519;

const powRe = (t: number, e: number) => (t << e | t >>> 32 - e) >>> 0;
const powHt = (t: number, e: number) => Math.imul(t, e) >>> 0;

function powYe(t: Uint32Array) {
  t[0] = (t[0] + t[1]) >>> 0;
  t[3] = powRe(t[3] ^ t[0], 16);
  t[2] = (t[2] + t[3]) >>> 0;
  t[1] = powRe(t[1] ^ t[2], 12);
  t[0] = (t[0] + t[1]) >>> 0;
  t[3] = powRe(t[3] ^ t[0], 8);
  t[2] = (t[2] + t[3]) >>> 0;
  t[1] = powRe(t[1] ^ t[2], 7);
}

function powGr(t: Uint8Array, eScratch: Uint32Array, rScratch: Uint32Array, nScratch: Uint32Array): Uint32Array {
  eScratch[0] = 1779033703;
  eScratch[1] = 3144134277;
  eScratch[2] = 1013904242;
  eScratch[3] = 2773480762;

  for (let i = 0; i < t.length; i++) {
    eScratch[0] = (eScratch[0] + t[i]) >>> 0;
    eScratch[0] = powRe(eScratch[0], 7);
    powYe(eScratch);
  }
  for (let i = 0; i < 8; i++) {
    powYe(eScratch);
  }
  for (let i = 0; i < POW_BE; i++) {
    powYe(eScratch);
    rScratch[i] = (eScratch[0] ^ eScratch[2]) >>> 0;
  }
  for (let i = 0; i < POW_DR; i++) {
    for (let s = 0; s < POW_BE; s++) {
      const a = rScratch[s] & POW_LT;
      let c = (rScratch[s] + rScratch[a]) >>> 0;
      c = powRe(c, 13);
      c = (c ^ powHt(rScratch[(s + 1) & POW_LT], POW_LR)) >>> 0;
      rScratch[s] = c;
      eScratch[0] = (eScratch[0] ^ c) >>> 0;
      powYe(eScratch);
    }
  }
  const o = POW_BE / 8;
  for (let i = 0; i < 8; i++) {
    powYe(eScratch);
    let s = eScratch[0];
    const a = i * o;
    for (let c = 0; c < o; c++) {
      const d = rScratch[a + c];
      s = (s + d) >>> 0;
      s = powRe(s, 5);
      s = (s ^ powHt(d, POW_HR)) >>> 0;
    }
    nScratch[i] = (s ^ eScratch[2]) >>> 0;
  }
  return nScratch;
}

function powWr(t: Uint32Array): number {
  let e = 0;
  for (let r = 0; r < t.length; r++) {
    const n = t[r];
    if (n === 0) {
      e += 32;
      continue;
    }
    return e + Math.clz32(n);
  }
  return e;
}

function powYr(t: string, outBuf: Uint8Array): Uint8Array {
  for (let r = 0; r < t.length; r++) {
    outBuf[r] = t.charCodeAt(r) & 255;
  }
  return outBuf.subarray(0, t.length);
}

export async function solveIgrisPow(nonce: string, difficulty: number, timeout = 20000): Promise<string | null> {
  if (difficulty <= 0) return "0";
  const o = nonce + ":";
  const i = Date.now();
  let s = 0;
  const a = 1024;

  const eScratch = new Uint32Array(4);
  const rScratch = new Uint32Array(POW_BE);
  const nScratch = new Uint32Array(8);
  const maxStrLen = o.length + 15;
  const outBuf = new Uint8Array(maxStrLen);

  for (;;) {
    for (let c = 0; c < a; c++) {
      const strVal = o + s;
      const tBuf = powYr(strVal, outBuf);
      const d = powGr(tBuf, eScratch, rScratch, nScratch);
      if (powWr(d) >= difficulty) {
        return String(s);
      }
      s++;
    }
    if (Date.now() - i > timeout) return null;
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}
