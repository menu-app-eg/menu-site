'use strict';
const crypto = require('node:crypto');

module.exports = function createAuth(secret, password, hours = 12) {
  const sign = (exp) => crypto.createHmac('sha256', secret).update(String(exp)).digest('base64url');

  return {
    make() {
      const exp = Date.now() + hours * 3600 * 1000;
      return `${exp}.${sign(exp)}`;
    },
    valid(token) {
      if (!token || typeof token !== 'string') return false;
      const [exp, sig] = token.split('.');
      if (!exp || !sig || Number(exp) < Date.now()) return false;
      const good = sign(exp);
      return good.length === sig.length && crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig));
    },
    checkPassword(input) {
      const a = Buffer.from(String(input || ''));
      const b = Buffer.from(password);
      if (a.length !== b.length) { crypto.timingSafeEqual(b, b); return false; }
      return crypto.timingSafeEqual(a, b);
    }
  };
};
