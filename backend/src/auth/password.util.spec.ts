import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword,
} from './password.util';

describe('password.util', () => {
  it('hashes a password in the contract scrypt format with 16-byte salt and 64-byte key', async () => {
    const hash = await hashPassword('CorrectHorseBatteryStaple!');
    const parts = hash.split('$');

    expect(parts).toHaveLength(6);
    expect(parts[0]).toBe('scrypt');
    expect(parts[1]).toBe('16384');
    expect(parts[2]).toBe('8');
    expect(parts[3]).toBe('1');
    expect(Buffer.from(parts[4], 'base64')).toHaveLength(16);
    expect(Buffer.from(parts[5], 'base64')).toHaveLength(64);
  });

  it('produces distinct hashes for the same password due to random salt', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same-password-123'),
      hashPassword('same-password-123'),
    ]);
    expect(a).not.toBe(b);
  });

  it('verifies a matching password and rejects a wrong password', async () => {
    const hash = await hashPassword('my-secret-password');

    await expect(verifyPassword('my-secret-password', hash)).resolves.toBe(
      true,
    );
    await expect(verifyPassword('wrong-password', hash)).resolves.toBe(false);
  });

  it('evaluates DUMMY_PASSWORD_HASH cleanly and returns false', async () => {
    await expect(
      verifyPassword('any-password', DUMMY_PASSWORD_HASH),
    ).resolves.toBe(false);
  });

  it('returns false for malformed stored hashes', async () => {
    await expect(verifyPassword('pw', '')).resolves.toBe(false);
    await expect(verifyPassword('pw', 'bcrypt$10$abc')).resolves.toBe(false);
    await expect(verifyPassword('pw', 'scrypt$0$8$1$AAAA$BBBB')).resolves.toBe(
      false,
    );
    await expect(verifyPassword('pw', 'scrypt$16384$8$1$$BBBB')).resolves.toBe(
      false,
    );
  });
});
