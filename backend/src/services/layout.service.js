const sharp = require('sharp');
const { generateVisionJson } = require('./ai-provider.service');

const ALLOWED_LAYOUTS = ['full-page', 'two-photo', 'three-photo', 'collage'];
const ALLOWED_BACKGROUNDS = [
  'light-cream',
  'classic-ivory',
  'midnight-gold',
  'rose-blush',
  'sage-garden',
];
const ALLOWED_CAPTION_POSITIONS = ['bottom', 'top', 'overlay', 'hidden'];

const BACKGROUND_TO_THEME = {
  'light-cream': 'classic-ivory',
  'classic-ivory': 'classic-ivory',
  'midnight-gold': 'midnight-gold',
  'rose-blush': 'rose-blush',
  'sage-garden': 'sage-garden',
};

function defaultLayoutForCount(count) {
  if (count <= 1) return 'full-page';
  if (count === 2) return 'two-photo';
  if (count === 3) return 'three-photo';
  return 'collage';
}

function normalizeLayoutPayload(raw, photoCount) {
  const layoutCandidate = String(raw?.layout || '').trim().toLowerCase();
  const layout = ALLOWED_LAYOUTS.includes(layoutCandidate)
    ? layoutCandidate
    : defaultLayoutForCount(photoCount);

  const bgCandidate = String(raw?.background || '').trim().toLowerCase();
  const background = ALLOWED_BACKGROUNDS.includes(bgCandidate)
    ? bgCandidate
    : 'light-cream';

  const posCandidate = String(raw?.captionPosition || '').trim().toLowerCase();
  const captionPosition = ALLOWED_CAPTION_POSITIONS.includes(posCandidate)
    ? posCandidate
    : 'bottom';

  const reason = String(raw?.reason || '')
    .trim()
    .slice(0, 280);

  return {
    layout,
    background,
    suggestedTheme: BACKGROUND_TO_THEME[background] || 'classic-ivory',
    captionPosition,
    reason:
      reason ||
      `Recommended ${layout} layout for ${photoCount} selected photograph(s).`,
  };
}

async function inspectOrientations(buffers) {
  const stats = [];
  for (let i = 0; i < buffers.length; i += 1) {
    try {
      const meta = await sharp(buffers[i]).metadata();
      const w = meta.width || 1;
      const h = meta.height || 1;
      const orientation =
        Math.abs(w - h) < 40 ? 'square' : w > h ? 'landscape' : 'portrait';
      stats.push(`Photo ${i + 1}: ${orientation} (${w}x${h})`);
    } catch {
      stats.push(`Photo ${i + 1}: unknown`);
    }
  }
  return stats;
}

async function suggestLayoutForPhotos({ buffers, mimeType = 'image/jpeg' }) {
  const orientations = await inspectOrientations(buffers);
  const photoCount = buffers.length;

  const prompt = [
    'You are an album layout designer for a digital StPageFlip photo book.',
    `Number of selected photographs: ${photoCount}.`,
    `Orientations: ${orientations.join(', ')}.`,
    'Recommend ONLY from these predefined identifiers:',
    `- layout: one of [${ALLOWED_LAYOUTS.map((l) => `"${l}"`).join(', ')}]`,
    `- background: one of [${ALLOWED_BACKGROUNDS.map((b) => `"${b}"`).join(', ')}]`,
    `- captionPosition: one of [${ALLOWED_CAPTION_POSITIONS.map((p) => `"${p}"`).join(', ')}]`,
    'Return ONLY valid JSON with these exact keys:',
    '{',
    '  "layout": "two-photo",',
    '  "background": "light-cream",',
    '  "captionPosition": "bottom",',
    '  "reason": "short 1-sentence explanation (max 220 chars)"',
    '}',
    'Do not output HTML, CSS, or JavaScript.',
  ].join('\n');

  const aiResult = await generateVisionJson({
    prompt,
    imageBuffer: buffers[0],
    mimeType,
  });

  const normalized = normalizeLayoutPayload(aiResult.json, photoCount);

  return {
    ...normalized,
    photoCount,
    orientations,
    provider: aiResult.provider,
    model: aiResult.model,
    usage: aiResult.usage,
  };
}

module.exports = {
  ALLOWED_LAYOUTS,
  ALLOWED_BACKGROUNDS,
  ALLOWED_CAPTION_POSITIONS,
  normalizeLayoutPayload,
  suggestLayoutForPhotos,
};
