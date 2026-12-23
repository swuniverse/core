import { readFileSync } from 'node:fs';
import { listener } from './http.mjs';
function secret(name) {
  const value = readFileSync('/run/secrets/' + name, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(value)) throw Error('Ungültiges Secret: ' + name);
  return value;
}
listener(secret('token'), {
  host: 'db',
  port: 5432,
  database: 'swuniverse',
  user: 'swu_mcp_reader',
  password: secret('password'),
}).listen(8080, '0.0.0.0');
