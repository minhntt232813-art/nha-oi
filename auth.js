import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';

export function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(pw, salt, 64).toString('hex')}`;
}

export function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  const got = scryptSync(pw, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (t) => createHash('sha256').update(t).digest('hex');

// Che số điện thoại, email, link Zalo/Facebook ở nơi công khai để hai bên không đi vòng qua sàn.
const PHONE = /(?<![\d.,])(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LINK = /(?:https?:\/\/)?(?:www\.)?(?:zalo\.me|facebook\.com|fb\.com|m\.me|t\.me)\/\S+/gi;

export function maskContacts(text) {
  return text
    .replace(LINK, '[đã ẩn liên hệ]')
    .replace(EMAIL, '[đã ẩn liên hệ]')
    .replace(PHONE, '[đã ẩn liên hệ]');
}
