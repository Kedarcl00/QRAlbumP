import { AlbumImage, AlbumTheme } from '../../models/album.model';

export type ImageOrientation = 'landscape' | 'portrait' | 'square';

export interface PageColorCombo {
  background: string;
  frameBorder: string;
  frameBg: string;
  badgeBg: string;
}

export interface FlipbookPageGroup {
  key: string;
  type: 'single' | 'landscape-pair';
  items: AlbumImage[];
  startIndex: number;
  colorCombo?: PageColorCombo;
}

const THEME_PALETTES: Record<AlbumTheme, PageColorCombo[]> = {
  'classic-ivory': [
    {
      background: 'linear-gradient(145deg, #f6efe4 0%, #eadbc8 52%, #dfd0bd 100%)',
      frameBorder: 'rgba(139, 94, 60, 0.24)',
      frameBg: '#fffcf7',
      badgeBg: 'rgba(66, 48, 36, 0.68)',
    },
    {
      background: 'linear-gradient(145deg, #efe8df 0%, #e1d5c8 50%, #d3c5b4 100%)',
      frameBorder: 'rgba(109, 82, 60, 0.25)',
      frameBg: '#fdfaf5',
      badgeBg: 'rgba(54, 42, 34, 0.68)',
    },
    {
      background: 'linear-gradient(145deg, #f4ebe1 0%, #e8d5c4 50%, #dec4b0 100%)',
      frameBorder: 'rgba(154, 102, 71, 0.24)',
      frameBg: '#fffaf4',
      badgeBg: 'rgba(72, 48, 36, 0.68)',
    },
  ],
  'midnight-gold': [
    {
      background: 'linear-gradient(145deg, #1b2232 0%, #272235 52%, #191d28 100%)',
      frameBorder: 'rgba(212, 175, 55, 0.42)',
      frameBg: '#12151e',
      badgeBg: 'rgba(16, 18, 26, 0.78)',
    },
    {
      background: 'linear-gradient(145deg, #1f2937 0%, #2c2638 52%, #1a1f2b 100%)',
      frameBorder: 'rgba(229, 193, 88, 0.38)',
      frameBg: '#141822',
      badgeBg: 'rgba(18, 20, 28, 0.78)',
    },
    {
      background: 'linear-gradient(145deg, #241f29 0%, #1d2733 55%, #171a22 100%)',
      frameBorder: 'rgba(205, 168, 72, 0.42)',
      frameBg: '#13161f',
      badgeBg: 'rgba(16, 18, 24, 0.78)',
    },
  ],
  'rose-blush': [
    {
      background: 'linear-gradient(145deg, #fbf0f2 0%, #f3dce1 52%, #e8c7cf 100%)',
      frameBorder: 'rgba(164, 92, 110, 0.26)',
      frameBg: '#fff9fa',
      badgeBg: 'rgba(92, 46, 58, 0.68)',
    },
    {
      background: 'linear-gradient(145deg, #f9edf0 0%, #edd3da 50%, #e4bec9 100%)',
      frameBorder: 'rgba(150, 82, 102, 0.26)',
      frameBg: '#fff8f9',
      badgeBg: 'rgba(84, 42, 54, 0.68)',
    },
    {
      background: 'linear-gradient(145deg, #f7eef2 0%, #ead8e4 52%, #dec7d8 100%)',
      frameBorder: 'rgba(136, 86, 118, 0.26)',
      frameBg: '#fef9fc',
      badgeBg: 'rgba(78, 46, 68, 0.68)',
    },
  ],
  'sage-garden': [
    {
      background: 'linear-gradient(145deg, #eff4ee 0%, #dbe6d8 52%, #c9d8c5 100%)',
      frameBorder: 'rgba(74, 107, 78, 0.26)',
      frameBg: '#f9fcf8',
      badgeBg: 'rgba(42, 66, 46, 0.68)',
    },
    {
      background: 'linear-gradient(145deg, #eef3ef 0%, #d8e4dc 52%, #c5d6cc 100%)',
      frameBorder: 'rgba(68, 102, 86, 0.26)',
      frameBg: '#f8fbf9',
      badgeBg: 'rgba(38, 62, 52, 0.68)',
    },
    {
      background: 'linear-gradient(145deg, #f3f3ea 0%, #e2e5d2 52%, #d1d7be 100%)',
      frameBorder: 'rgba(96, 108, 68, 0.25)',
      frameBg: '#fcfcf7',
      badgeBg: 'rgba(58, 66, 38, 0.68)',
    },
  ],
};

function isLandscapeImage(
  item: AlbumImage | undefined,
  orientationMap: Record<string, ImageOrientation>
): boolean {
  if (!item) return false;
  if (item.mediaType && item.mediaType !== 'image') return false;
  return orientationMap[item._id] === 'landscape';
}

/**
 * Builds a harmonious two-stop pastel/deep gradient from sampled RGB colors.
 */
export function buildAdaptiveColorCombo(
  rgbA: [number, number, number],
  rgbB: [number, number, number],
  theme: AlbumTheme = 'classic-ivory'
): PageColorCombo {
  const isDarkTheme = theme === 'midnight-gold';
  const mix = (c: [number, number, number], target: number, weight: number): string => {
    const r = Math.round(c[0] * (1 - weight) + target * weight);
    const g = Math.round(c[1] * (1 - weight) + target * weight);
    const b = Math.round(c[2] * (1 - weight) + target * weight);
    return `rgb(${r}, ${g}, ${b})`;
  };

  if (isDarkTheme) {
    const c1 = mix(rgbA, 22, 0.72);
    const c2 = mix(rgbB, 18, 0.76);
    return {
      background: `linear-gradient(145deg, ${c1} 0%, ${c2} 100%)`,
      frameBorder: 'rgba(212, 175, 55, 0.42)',
      frameBg: '#12151e',
      badgeBg: 'rgba(14, 16, 24, 0.78)',
    };
  }

  // Soften sampled colors into a refined light matte background
  const c1 = mix(rgbA, 246, 0.74);
  const c2 = mix(rgbB, 236, 0.72);
  const borderR = Math.max(40, Math.round((rgbA[0] + rgbB[0]) / 4));
  const borderG = Math.max(40, Math.round((rgbA[1] + rgbB[1]) / 4));
  const borderB = Math.max(40, Math.round((rgbA[2] + rgbB[2]) / 4));

  return {
    background: `linear-gradient(145deg, ${c1} 0%, ${c2} 100%)`,
    frameBorder: `rgba(${borderR}, ${borderG}, ${borderB}, 0.28)`,
    frameBg: '#fffdf9',
    badgeBg: 'rgba(32, 26, 22, 0.68)',
  };
}

export function getThemeColorCombo(theme: AlbumTheme = 'classic-ivory', pairIndex: number): PageColorCombo {
  const list = THEME_PALETTES[theme] || THEME_PALETTES['classic-ivory'];
  return list[pairIndex % list.length];
}

/**
 * Produces a clean, safe local filename for downloading an album image.
 */
export function buildDownloadFilename(img: AlbumImage, index: number, mimeTypeOverride?: string): string {
  const rawName = (img.originalName || img.caption || `photo-${index + 1}`).trim();
  const safeBase = rawName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || `photo-${index + 1}`;

  const mime = (mimeTypeOverride || img.mimeType || '').toLowerCase();
  let ext = 'jpg';
  if (mime.includes('png')) ext = 'png';
  else if (mime.includes('webp')) ext = 'webp';
  else if (mime.includes('gif')) ext = 'gif';
  else {
    const match = (img.originalName || img.url || '').match(/\.(jpe?g|png|webp|gif)(?:[?#].*)?$/i);
    if (match) ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  }

  return `${safeBase}.${ext}`;
}

/**
 * Groups consecutive landscape images in pairs so two consecutive landscape
 * images share one flipbook page with padded background framing.
 */
export function buildFlipbookPages(
  images: AlbumImage[],
  orientationMap: Record<string, ImageOrientation>,
  theme: AlbumTheme = 'classic-ivory',
  sampledColorsMap: Record<string, [number, number, number]> = {}
): FlipbookPageGroup[] {
  const pages: FlipbookPageGroup[] = [];
  let pairCount = 0;

  for (let i = 0; i < images.length; ) {
    const current = images[i];
    const next = images[i + 1];

    if (isLandscapeImage(current, orientationMap) && isLandscapeImage(next, orientationMap)) {
      const rgbA = sampledColorsMap[current._id];
      const rgbB = sampledColorsMap[next._id];
      const colorCombo =
        rgbA && rgbB
          ? buildAdaptiveColorCombo(rgbA, rgbB, theme)
          : getThemeColorCombo(theme, pairCount);

      pages.push({
        key: `${current._id}-${next._id}`,
        type: 'landscape-pair',
        items: [current, next],
        startIndex: i,
        colorCombo,
      });
      pairCount += 1;
      i += 2;
    } else {
      pages.push({
        key: current._id,
        type: 'single',
        items: [current],
        startIndex: i,
      });
      i += 1;
    }
  }

  return pages;
}
