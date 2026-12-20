const groups = [
  ['PDF', [
    ['/pdf/merge/', 'pdf-merge.html', 'PDF Merge'],
    ['/pdf/compress/', 'pdf-compress.html', 'PDF Compress'],
    ['/pdf/split/', 'pdf-split.html', 'PDF Split'],
    ['/pdf/organize/', 'pdf-organize.html', 'PDF Page Organizer'],
    ['/pdf/to-images/', 'pdf-images.html', 'PDF to Images'],
  ]],
  ['Images', [
    ['/image/crop/', 'image-crop.html', 'Image Crop'], ['/image/compress/', 'image-compress.html', 'Image Compress'],
    ['/image/resize/', 'image-resize.html', 'Image Resize and Convert'], ['/image/to-webp/', 'image-webp.html', 'Image to WebP'],
    ['/pdf/image-to-pdf/', 'image-pdf.html', 'Image to PDF'],
  ]],
  ['Audio', [
    ['/audio/to-wav/', 'audio-wav.html', 'Audio to WAV'], ['/audio/to-mp3/', 'audio-mp3.html', 'Audio to MP3'],
    ['/audio/trim/', 'audio-trim.html', 'Audio Trim'], ['/audio/volume/', 'audio-volume.html', 'Audio Volume'],
  ]],
  ['Video', [
    ['/video/convert-webm/', 'video-webm.html', 'Video to WEBM'], ['/video/thumbnail/', 'video-thumbnail.html', 'Video Thumbnail'],
    ['/video/trim/', 'video-trim.html', 'Video Trim'],
  ]],
  ['Fonts', [
    ['/fonts/webfont-convert/', 'font-convert.html', 'Font to Webfont'], ['/fonts/preview/', 'font-preview.html', 'Font Preview'],
    ['/fonts/css-generator/', 'font-css.html', 'Font CSS Generator'],
  ]],
  ['Data', [
    ['/file/json-validator/', 'json-validator.html', 'JSON Validator and Formatter'], ['/file/xml-to-csv/', 'xml-csv.html', 'XML to CSV'],
    ['/file/json-to-csv/', 'json-csv.html', 'JSON to CSV'], ['/file/csv-to-json/', 'csv-json.html', 'CSV to JSON'],
  ]],
];

const entries = groups.flatMap(([, tools]) => tools);
const free = entries.filter(([route]) => [
  '/pdf/merge/', '/pdf/compress/', '/pdf/split/', '/pdf/organize/',
  '/pdf/to-images/', '/image/compress/', '/image/resize/',
].includes(route));

module.exports = { groups, entries, free, version: '1.0.0' };
