// Search the repo and the built site for anything that looks like a secret.
//   node scripts/check-secrets.mjs      (exit code 1 if anything is found)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PATTERNS = [
  ['Paystack secret key', /sk_(live|test)_[A-Za-z0-9]{20,}/],
  ['AWS access key ID', /\b(AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['AWS secret key', /aws_secret_access_key|(?<![A-Za-z0-9/+])[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+=])(?=.*secret)/i],
  ['Private key', /-----BEGIN (RSA |EC )?PRIVATE KEY-----\s*\n?[A-Za-z0-9+/]{40}/],
  ['Service account', /"type":\s*"service_account"/],
  ['Django secret', /SECRET_KEY\s*=\s*['"][^'"]{20,}/],
];
// Documented placeholders and test fixtures that are not real secrets.
const ALLOW = [/sk_test_x+/, /AKIAIOSFODNN7EXAMPLE/, /AKIAX+/, /sk_test_abcdefghijklmnopqrstuvwxyz123456/, /EXAMPLEKEY/];
const SKIP = /check-secrets.mjs|node_modules|\.git$|\.git[\\/]|\.wrangler|scripts[\\/]\.work|screenshots|lighthouse|\.(woff2|png|webp|jpg|ico)$/;
let found = 0;
function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (SKIP.test(p)) continue;
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const text = readFileSync(p, 'utf8');
    text.split('\n').forEach((line, i) => {
      for (const [name, re] of PATTERNS) {
        const m = line.match(re);
        if (m && !ALLOW.some((a) => a.test(m[0]))) { found++; console.log(`${p}:${i + 1}  ${name}`); }
      }
    });
  }
}
walk('.');
console.log(found ? `\n${found} possible secret(s) found.` : 'No secrets found in the repo or built files.');
process.exit(found ? 1 : 0);
