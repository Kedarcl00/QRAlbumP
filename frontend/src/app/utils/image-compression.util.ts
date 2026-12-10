export interface CompressionResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  wasCompressed: boolean;
}

/**
 * Compress image files (JPEG/PNG/WebP) client-side using Canvas before uploading.
 * Leaves GIFs, videos, and audio untouched.
 */
export async function compressImageFile(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<CompressionResult> {
  const maxDimension = options.maxDimension ?? 1800;
  const quality = options.quality ?? 0.82;

  if (!file.type.startsWith('image/') || file.type === 'image/gif') {
    return {
      file,
      originalBytes: file.size,
      compressedBytes: file.size,
      wasCompressed: false,
    };
  }

  try {
    const img = await loadImageFromFile(file);
    let { width, height } = img;

    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, originalBytes: file.size, compressedBytes: file.size, wasCompressed: false };
    }

    ctx.drawImage(img, 0, 0, width, height);

    const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, quality)
    );

    if (!blob || blob.size >= file.size) {
      return { file, originalBytes: file.size, compressedBytes: file.size, wasCompressed: false };
    }

    const ext = targetMime === 'image/webp' ? '.webp' : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const compressedFile = new File([blob], `${baseName}${ext}`, {
      type: targetMime,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes: file.size,
      compressedBytes: compressedFile.size,
      wasCompressed: true,
    };
  } catch {
    return { file, originalBytes: file.size, compressedBytes: file.size, wasCompressed: false };
  }
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
