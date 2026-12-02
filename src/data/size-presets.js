// "Compress PDF to 200 KB" pages: the most searched way people ask for PDF compression. Each is the
// Compress PDF tool with the target size filled in (and still editable). Added to TOOLS in tools.js.
// Titles stay within 60 characters including " | Private PDF", descriptions within 70-160.

const target = (kb) => ({ id: 'targetKb', label: 'Target size (KB)', type: 'number', value: kb, min: 10, step: 'any', primary: true, help: 'The PDF is made to fit under this size. Change it if your form asks for a different limit.' });

const PRIVATE = { q: 'Is my PDF uploaded?', a: 'No. It is compressed inside this browser tab and saved straight back to your device. The site has no upload server, so it is safe for ID documents, certificates and bank statements.' };
const HOW = (label) => ({ q: `How does it get the PDF under ${label}?`, a: `It shrinks the photos and scans inside the PDF, starting gently and going stronger only as far as needed to fit under ${label}, then repacks the file. Text, fonts and drawings are never turned into pictures, so they stay sharp and selectable.` });
const CANT = (label) => ({ q: `What if it cannot reach ${label}?`, a: 'A PDF that is mostly text and fonts is often already close to its smallest size, and shrinking it further would mean turning the text into a blurry picture. In that case the result shows the smallest size it reached. Removing pages you do not need, or splitting the PDF, usually gets it under.' });

const SIZES = [
  { kb: 100, slug: '100kb', label: '100 KB', why: 'Exam, admission and government application forms often limit document uploads to 100 KB.', short: 'For exam and government forms.' },
  { kb: 200, slug: '200kb', label: '200 KB', why: 'Job portals and online forms commonly accept certificates and ID documents up to 200 KB.', short: 'For job portals and certificates.' },
  { kb: 500, slug: '500kb', label: '500 KB', why: 'A 500 KB limit is common for scanned documents on application and visa forms.', short: 'For scanned documents.' },
  { kb: 1024, slug: '1mb', label: '1 MB', why: 'Many upload forms and email services cap attachments at 1 MB.', short: 'For uploads and email.' },
];

export const SIZE_PRESETS = SIZES.map(({ kb, slug, label, why, short }) => ({
  slug: `compress-pdf-to-${slug}`, op: 'compress', group: 'optimize', icon: 'compress', preset: true,
  name: `Compress PDF to ${label}`, short, cta: `Compress to ${label}`,
  title: `Compress PDF to ${label.replace(' ', '')} Online, Free`,
  description: `Compress a PDF to under ${label} in your browser. Photos and scans are shrunk just enough to fit; text stays sharp. Free, and nothing is uploaded.`,
  h1: `Compress a PDF to ${label}`,
  lede: `${why} Choose your PDF and it is made to fit under ${label} with as little quality loss as possible.`,
  accept: 'pdf', multiple: true,
  options: [target(kb)],
  steps: ['Choose one or more PDFs, or drop them on the box.', `Check the target (${label}) and change it if your form needs another limit.`, `Select Compress to ${label} and download.`],
  faq: [PRIVATE, HOW(label), CANT(label), { q: 'Will the PDF still look the same?', a: 'Text, fonts and drawings look exactly the same. Photos and scans may look slightly softer if the target is small, because they are what gets compressed.' }],
  related: SIZES.filter((s) => s.kb !== kb).map((s) => `compress-pdf-to-${s.slug}`).concat('compress-pdf'),
}));
