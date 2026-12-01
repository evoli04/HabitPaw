import { registerDecorator, type ValidationOptions } from 'class-validator';

export const COMMON_PASSWORDS = new Set<string>([
  '12345678',
  '123456789',
  '1234567890',
  '11111111',
  '00000000',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyuiop',
  'abc12345',
  'parola123',
  'sifre123',
  'admin123',
  'letmein1',
  'letmein123',
  'welcome1',
  'iloveyou',
  '1234qwer',
  'qwer1234',
  'passw0rd',
]);

export function isValidPassword(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (value.length < 8 || value.length > 128) return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (COMMON_PASSWORDS.has(trimmed.toLowerCase())) return false;
  return true;
}

/**
 * Validates that a password is 8-128 chars, not whitespace-only, and not in the
 * common/weak passwords list.
 */
export function IsValidPassword(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isValidPassword',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown): boolean {
          return isValidPassword(value);
        },
        defaultMessage(): string {
          return 'password must be 8-128 characters, not blank, and not a common password';
        },
      },
    });
  };
}
