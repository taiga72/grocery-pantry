/** Image prep for receipt and price-tag reading. */

export interface PreparedImage {
  media_type: 'image/jpeg';
  /** Base64 without the data: prefix. */
  data: string;
  /** data: URL for showing a thumbnail. */
  url: string;
  width: number;
  height: number;
}

// Claude's high-resolution vision tier: 2576 px on the long edge and 4784 visual tokens,
// where a token is a 28×28 px tile. Anything bigger is downscaled by the API anyway.
const MAX_EDGE = 2576;
const MAX_TOKENS = 4784;

export function fitForVision(width: number, height: number): { width: number; height: number } {
  let s = Math.min(1, MAX_EDGE / Math.max(width, height));
  const tokens = (k: number) => Math.ceil((width * k) / 28) * Math.ceil((height * k) / 28);
  while (tokens(s) > MAX_TOKENS) s *= 0.98;
  return { width: Math.max(1, Math.floor(width * s)), height: Math.max(1, Math.floor(height * s)) };
}

function encode(source: CanvasImageSource, sw: number, sh: number): PreparedImage {
  const { width, height } = fitForVision(sw, sh);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0, width, height);
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return { media_type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1), url, width, height };
}

/** Grabs the current camera frame at full resolution. */
export function captureVideoFrame(video: HTMLVideoElement): PreparedImage {
  return encode(video, video.videoWidth, video.videoHeight);
}

/** Reads a photo the person picked (gallery or camera app), honouring its EXIF rotation. */
export async function prepareFile(file: File): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    return encode(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}
