export async function solveProof(challenge: string, bits: number): Promise<number> {
  const encoder = new TextEncoder();
  for (let nonce = 0; nonce < 2 ** 31; nonce++) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(`${challenge}:${nonce}`)));
    const wholeBytes = Math.floor(bits / 8);
    const remainingBits = bits % 8;
    let valid = digest.slice(0, wholeBytes).every((byte) => byte === 0);
    if (valid && remainingBits) valid = (digest[wholeBytes] >> (8 - remainingBits)) === 0;
    if (valid) return nonce;
    if ((nonce & 255) === 255) await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
  throw new Error('Could not complete the security check. Try again.');
}
