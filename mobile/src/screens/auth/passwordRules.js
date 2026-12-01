import { z } from 'zod';

export const COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '11111111',
  '00000000',
  '12312312',
  '123123123',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyui',
  'qwertyuiop',
  'abc12345',
  'abcdefgh',
  'parola123',
  'sifre123',
  'şifre123',
  'iloveyou',
  'admin123',
  'welcome1',
  'letmein1',
  'habitpaw',
  'habitpaw123',
]);

export const passwordSchema = z
  .string()
  .min(8, 'Şifre en az 8 karakter olmalıdır.')
  .max(128, 'Şifre en fazla 128 karakter olabilir.')
  .refine((value) => value.trim().length > 0, {
    message: 'Şifre yalnızca boşluklardan oluşamaz.',
  })
  .refine((value) => !COMMON_PASSWORDS.has(value.trim().toLowerCase()), {
    message: 'Bu şifre çok yaygın kullanılıyor. Daha güçlü bir şifre seçin.',
  });
