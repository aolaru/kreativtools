import { encodeText, decodeText } from './base64-codec.mjs';

const input = document.getElementById('base64Input');
const output = document.getElementById('base64Output');
const status = document.getElementById('base64Status');
let mode = '';
function message(text, error = false) { status.textContent = text; status.classList.toggle('json-result-error', error); }
function convert(kind) {
  try {
    output.value = kind === 'encode' ? encodeText(input.value) : decodeText(input.value);
    mode = kind; message(kind === 'encode' ? 'Text encoded as Base64.' : 'Base64 decoded as UTF-8 text.');
  } catch (error) { output.value = ''; mode = ''; message(error.message, true); }
}
input.addEventListener('input', () => { output.value = ''; mode = ''; message('Input changed. Encode or decode again.'); });
document.getElementById('encodeBase64').addEventListener('click', () => convert('encode'));
document.getElementById('decodeBase64').addEventListener('click', () => convert('decode'));
document.getElementById('copyBase64').addEventListener('click', async () => {
  if (!mode) { message('Create a result before copying.', true); return; }
  try { await navigator.clipboard.writeText(output.value); message('Result copied.'); }
  catch { message('Clipboard unavailable. Select and copy the result manually.', true); }
});
document.getElementById('downloadBase64').addEventListener('click', () => {
  if (!mode) { message('Create a result before downloading.', true); return; }
  const url = URL.createObjectURL(new Blob([output.value], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = mode === 'encode' ? 'encoded-base64.txt' : 'decoded-text.txt'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); message('Result downloaded.');
});
document.getElementById('clearBase64').addEventListener('click', () => { input.value = ''; output.value = ''; mode = ''; message('Enter text or Base64 to get started.'); input.focus(); });
