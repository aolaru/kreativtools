const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Base64 codec round-trips UTF-8 and rejects invalid input', async () => {
  const { encodeText, decodeText } = await import('../../base64-codec.mjs');
  for (const text of ['hello', 'Salut, lume!', '你好 🌍', '\0']) assert.equal(decodeText(encodeText(text)), text);
  for (const input of ['', 'a', 'Zg=', 'Zg-_', '====', 'Zh==', '/w==']) assert.throws(() => decodeText(input));
  assert.equal(decodeText(' SGVs\nbG8= '), 'Hello');
  assert.throws(() => encodeText('x'.repeat(1024 * 1024 + 1)), /1 MB/);
  assert.throws(() => encodeText('\ud800'), /Unicode/);
});
