const SITE_URL = 'https://kreativtools.com';

const FOOTER_SECTIONS = {
  product: [
    ['Tools', '/tools/'],
    ['Test Lab', '/test-lab/'],
    ['AI Tools', '/ai-tools/'],
    ['Sample Files', '/resources/sample-files/'],
    ['Learn', '/learn/'],
    ['Updates', '/changes/'],
  ],
  popular: [
    ['PDF Fill & Sign', '/pdf/fill-sign/'],
    ['Image Compress', '/image/compress/'],
    ['PDF Merge', '/pdf/merge/'],
    ['Font to Webfont', '/fonts/webfont-convert/'],
  ],
  company: [
    ['About', '/about/'],
    ['Privacy Policy', '/privacy/'],
    ['Terms', '/terms/'],
    ['Contact', '/contact/'],
  ],
};

const JOB_PATHS = [
  { title: 'PDF Merge', description: 'Combine files in the right order.', href: '/pdf/merge/', icon: 'fa-layer-group' },
  { title: 'Image Compress', description: 'Shrink JPG, PNG and WebP files.', href: '/image/compress/', icon: 'fa-file-image' },
  { title: 'PDF Fill & Sign', description: 'Add text, checkboxes and signatures.', href: '/pdf/fill-sign/', icon: 'fa-signature' },
  { title: 'Image Resize & Convert', description: 'Change dimensions or file types.', href: '/image/resize/', icon: 'fa-up-right-and-down-left-from-center' },
  { title: 'Audio to MP3', description: 'Convert audio for sharing.', href: '/audio/to-mp3/', icon: 'fa-music' },
  { title: 'Font to Webfont', description: 'Turn TTF or OTF into WOFF or WOFF2.', href: '/fonts/webfont-convert/', icon: 'fa-font' },
];

module.exports = {
  FOOTER_SECTIONS,
  JOB_PATHS,
  SITE_URL,
};
