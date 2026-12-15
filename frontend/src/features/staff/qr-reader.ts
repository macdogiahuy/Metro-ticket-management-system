type PixelDecoder = (pixels: ImageData) => string | null;
let decoder: Promise<PixelDecoder> | undefined;

export function loadQrDecoder(): Promise<PixelDecoder> {
  if (!decoder) {
    decoder = import('jsqr').then(({ default: jsQR }) => (pixels: ImageData) => {
      const value = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' })?.data.trim();
      return value && value.length <= 512 ? value : null;
    }).catch((error: unknown) => { decoder = undefined; throw error; });
  }
  return decoder;
}

export async function readQrImage(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Chọn ảnh PNG, JPG hoặc WebP.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Ảnh vượt quá 10 MB. Hãy chọn ảnh nhỏ hơn.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { throw new Error('Không mở được ảnh. Tệp có thể bị hỏng.'); }
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 20_000_000)
      throw new Error('Ảnh quá lớn hoặc không hợp lệ. Hãy chọn ảnh QR rõ nét, kích thước nhỏ hơn.');
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Trình duyệt không hỗ trợ đọc ảnh.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const decode = await loadQrDecoder();
    const result = decode(context.getImageData(0, 0, canvas.width, canvas.height));
    if (!result) throw new Error('Không tìm thấy mã QR đọc được. Chọn ảnh rõ nét, có toàn bộ mã QR và viền trắng.');
    return result;
  } finally { URL.revokeObjectURL(url); }
}
