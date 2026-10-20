import * as argon2 from 'argon2';

/**
 * OWASP Password Storage Cheat Sheet recommended parameters for Argon2id:
 * - Algorithm: Argon2id
 * - Memory: 64 MiB (65536 KiB)
 * - Iterations: 3
 * - Parallelism: 1 thread
 */
export const ARGON2_OPTIONS: argon2.HashOptions & { raw?: false } = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  raw: false,
};

export const DUMMY_HASH =
  '$argon2id$v=19$m=65536,p=1,t=3$LyvEcsGcrGgLfnrXY9hdDA$HWXD7mc/04wBdywlkpX+GZ4lvYmWl65GRIi8JzqgR0I';

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(
  hash: string,
  plainText: string,
): Promise<boolean> {
  try {
    return await argon2.verify(hash, plainText);
  } catch {
    return false;
  }
}

export async function performDummyHashComparison(password: string): Promise<void> {
  try {
    await argon2.verify(DUMMY_HASH, password);
  } catch {
    // Ignore error in dummy comparison
  }
}
