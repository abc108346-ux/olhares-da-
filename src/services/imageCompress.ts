/**
 * Client-side image compression before storing data URLs.
 * Firestore Enterprise bills reads in 4 KiB units, so reducing a 1MB photo
 * to ~45KB cuts document read cost by more than 20x.
 */

export interface CompressOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  mimeType?: 'image/webp' | 'image/jpeg';
}

export function compressImageToDataUrl(
  file: File,
  options: CompressOptions = {}
): Promise<string> {
  const {
    maxWidth = 1000,
    maxHeight = 1000,
    quality = 0.72,
    mimeType = 'image/webp',
  } = options;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo de imagem.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          let { width, height } = img;
          const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);

          let compressed = canvas.toDataURL(mimeType, quality);
          // Fallback to jpeg if browser doesn't support webp encoding
          if (!compressed.startsWith(`data:${mimeType}`)) {
            compressed = canvas.toDataURL('image/jpeg', quality);
          }

          // If still large (>120KB base64), compress one step more aggressively
          if (compressed.length > 160_000) {
            const smallerScale = 0.75;
            const c2 = document.createElement('canvas');
            c2.width = Math.max(1, Math.round(width * smallerScale));
            c2.height = Math.max(1, Math.round(height * smallerScale));
            const ctx2 = c2.getContext('2d');
            if (ctx2) {
              ctx2.drawImage(canvas, 0, 0, c2.width, c2.height);
              compressed = c2.toDataURL('image/jpeg', 0.62);
            }
          }

          resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
