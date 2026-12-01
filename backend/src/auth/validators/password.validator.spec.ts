import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from '../dto/register.dto';
import { isValidPassword } from './password.validator';

describe('password.validator', () => {
  it('accepts valid passwords between 8 and 128 characters', () => {
    expect(isValidPassword('StrongPass123!')).toBe(true);
    expect(isValidPassword('a'.repeat(8))).toBe(true);
    expect(isValidPassword('a'.repeat(128))).toBe(true);
  });

  it('rejects short, overly long, or blank/whitespace-only passwords', () => {
    expect(isValidPassword('short7')).toBe(false);
    expect(isValidPassword('a'.repeat(129))).toBe(false);
    expect(isValidPassword('        ')).toBe(false);
    expect(isValidPassword('\t\n  \t\n  ')).toBe(false);
    expect(isValidPassword(12345678)).toBe(false);
  });

  it.each([
    '12345678',
    'password',
    'PASSWORD',
    ' password ',
    'qwerty123',
    '11111111',
    'parola123',
  ])('rejects common password: %s', (pwd) => {
    expect(isValidPassword(pwd)).toBe(false);
  });

  it('validates RegisterDto with class-validator', async () => {
    const invalid = plainToInstance(RegisterDto, {
      email: 'ada@example.com',
      password: 'password',
      name: 'Ada',
    });
    const invalidErrors = await validate(invalid);
    expect(invalidErrors.some((e) => e.property === 'password')).toBe(true);

    const valid = plainToInstance(RegisterDto, {
      email: 'ada@example.com',
      password: 'UniqueStrongPassword99!',
      name: 'Ada',
    });
    const validErrors = await validate(valid);
    expect(validErrors).toHaveLength(0);
  });
});
