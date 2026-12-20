const MAX_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 256;
const editor = document.getElementById('xmlEditor');
const fileInput = document.getElementById('xmlFile');
const status = document.getElementById('xmlResult');
let filename = 'formatted.xml';
let revision = 0;

function message(text, error = false) {
  status.textContent = text;
  status.classList.toggle('json-result-error', error);
}
function parse(text) {
  if (!text.trim()) throw new Error('Enter XML first.');
  if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('XML exceeds the 2 MB input limit.');
  if (/<!DOCTYPE\b/i.test(text)) throw new Error('DOCTYPE declarations are not supported.');
  const encoding = text.match(/^\uFEFF?\s*<\?xml\s+[^?]*encoding\s*=\s*["']([^"']+)["']/i)?.[1];
  if (encoding && !/^utf-8$/i.test(encoding)) throw new Error('Only UTF-8 XML files are supported.');
  const document = new DOMParser().parseFromString(text, 'application/xml');
  const error = document.getElementsByTagNameNS('http://www.mozilla.org/newlayout/xml/parsererror.xml', 'parsererror')[0]
    || document.getElementsByTagNameNS('http://www.w3.org/1999/xhtml', 'parsererror')[0];
  if (error) {
    const detail = error.textContent.trim().slice(0, 400);
    throw new Error(detail || 'XML is not well-formed.');
  }
  return document;
}
function indent(element, depth = 0, inheritedPreserve = false) {
  if (depth > MAX_DEPTH) throw new Error('XML is too deeply nested to format.');
  const space = element.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'space');
  const preserve = space === 'preserve' || (space !== 'default' && inheritedPreserve);
  const children = [...element.childNodes];
  for (const child of children) if (child.nodeType === 1) indent(child, depth + 1, preserve);
  if (preserve || !children.some((child) => child.nodeType === 1) || children.some((child) => child.nodeType === 4 || (child.nodeType === 3 && child.nodeValue.trim()))) return;
  for (const child of children) if (child.nodeType === 3) child.remove();
  for (const child of [...element.childNodes]) element.insertBefore(element.ownerDocument.createTextNode(`\n${'  '.repeat(depth + 1)}`), child);
  element.appendChild(element.ownerDocument.createTextNode(`\n${'  '.repeat(depth)}`));
}
function offerCsv() {
  window.kreativSession?.offer(status, () => new File([editor.value], filename, { type: 'application/xml' }), ['/file/xml-to-csv/']);
}
function changed() {
  window.kreativSession?.clear();
  return ++revision;
}
function validate() {
  parse(editor.value);
  message('XML is well-formed. No schema validation was performed.');
  offerCsv();
}
function attempt(action, operation) { try { operation(); } catch (error) { message(`Could not ${action}: ${error.message}`, true); } }
editor.addEventListener('input', () => { changed(); message('Text changed. Validate to check its syntax.'); });
document.getElementById('validateXml').addEventListener('click', () => attempt('validate', validate));
document.getElementById('formatXml').addEventListener('click', () => attempt('format', () => {
  const doc = parse(editor.value);
  indent(doc.documentElement);
  const declaration = editor.value.match(/^\uFEFF?\s*(<\?xml\s+[^?]*\?>)/i)?.[1] || '';
  const serialized = new XMLSerializer().serializeToString(doc);
  const output = declaration && !/^\s*<\?xml\s/i.test(serialized) ? `${declaration}\n${serialized}` : serialized;
  if (new TextEncoder().encode(output).length > MAX_BYTES) throw new Error('Formatted output exceeds the 2 MB limit.');
  editor.value = output;
  revision += 1;
  message('XML formatted. Check whitespace-sensitive content before use.');
  offerCsv();
}));
document.getElementById('openXml').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0]; fileInput.value = '';
  if (!file) return;
  const current = changed();
  if (file.size > MAX_BYTES) { message('File exceeds the 2 MB input limit.', true); return; }
  try {
    const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    if (current !== revision) return;
    window.kreativSession?.clear();
    editor.value = content; filename = file.name.replace(/\.xml$/i, '') + '.xml';
    message(`Opened ${file.name}. Validate to check its syntax.`);
  } catch { if (current === revision) message('Could not read this UTF-8 file.', true); }
});
document.getElementById('exampleXml').addEventListener('click', () => {
  if (editor.value && !window.confirm('Replace the current XML with an example?')) return;
  changed(); editor.value = '<catalog><item id="1">Example</item><item id="2">Another</item></catalog>'; filename = 'example.xml';
  message('Example loaded. Select Validate or Format.');
});
document.getElementById('clearXml').addEventListener('click', () => { changed(); editor.value = ''; filename = 'formatted.xml'; message('Enter XML to get started.'); editor.focus(); });
document.getElementById('copyXml').addEventListener('click', async () => {
  if (!editor.value) { message('Nothing to copy.', true); return; }
  try { await navigator.clipboard.writeText(editor.value); message('XML copied to clipboard.'); }
  catch { message('Clipboard unavailable. Select the text and copy it manually.', true); }
});
document.getElementById('downloadXml').addEventListener('click', () => attempt('download', () => {
  parse(editor.value);
  const url = URL.createObjectURL(new Blob([editor.value], { type: 'application/xml;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); message(`Downloaded ${filename}.`);
}));
