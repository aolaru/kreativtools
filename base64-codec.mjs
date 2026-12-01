export const MAX_BASE64_TEXT_BYTES = 1024 * 1024;

export function encodeText(text) {
  if (!text) throw new Error('Enter text to encode.');
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text)) throw new Error('Text contains an invalid Unicode character.');
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > MAX_BASE64_TEXT_BYTES) throw new Error('Text exceeds the 1 MB input limit.');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function decodeText(value) {
  if (!value) throw new Error('Enter Base64 to decode.');
  if (value.length > 2 * MAX_BASE64_TEXT_BYTES) throw new Error('Base64 input is too large.');
  const input = value.replace(/[\t\n\r ]/g, '');
  if (!input || input.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input)) throw new Error('Enter valid standard Base64 with padding.');
  const binary = atob(input);
  if (btoa(binary) !== input) throw new Error('Base64 contains invalid padding bits.');
  if (binary.length > MAX_BASE64_TEXT_BYTES) throw new Error('Decoded text exceeds the 1 MB limit.');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))); }
  catch { throw new Error('Decoded bytes are not valid UTF-8 text.'); }
}
