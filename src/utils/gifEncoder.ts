/**
 * Pure-TypeScript binary GIF89a LZW encoder for Paint canvas export.
 * Ported from WazzimaGiygg/Gerenciador-do-Ecossistema-WazzimaGiygg.
 * Uses a fixed 256-entry Global Color Table (216-color 6x6x6 RGB cube + 40 grayscale shades).
 */

interface PaletteColor {
  r: number;
  g: number;
  b: number;
}

const GLOBAL_PALETTE: PaletteColor[] = (() => {
  const colors: PaletteColor[] = [];
  for (let ri = 0; ri < 6; ri += 1) {
    for (let gi = 0; gi < 6; gi += 1) {
      for (let bi = 0; bi < 6; bi += 1) {
        colors.push({
          r: Math.round((ri * 255) / 5),
          g: Math.round((gi * 255) / 5),
          b: Math.round((bi * 255) / 5),
        });
      }
    }
  }
  for (let i = 0; i < 40; i += 1) {
    const v = Math.round(((i + 1) * 254) / 41);
    colors.push({ r: v, g: v, b: v });
  }
  return colors;
})();

function mapRgbaToPaletteIndex(r: number, g: number, b: number, a: number): number {
  let cr = r;
  let cg = g;
  let cb = b;
  if (a < 255) {
    const alpha = a / 255;
    cr = Math.round(r * alpha + 255 * (1 - alpha));
    cg = Math.round(g * alpha + 255 * (1 - alpha));
    cb = Math.round(b * alpha + 255 * (1 - alpha));
  }
  const ri = Math.min(5, Math.max(0, Math.round((cr * 5) / 255)));
  const gi = Math.min(5, Math.max(0, Math.round((cg * 5) / 255)));
  const bi = Math.min(5, Math.max(0, Math.round((cb * 5) / 255)));
  const cubeIndex = ri * 36 + gi * 6 + bi;
  const cubeCol = GLOBAL_PALETTE[cubeIndex];
  const cubeDist =
    (cr - cubeCol.r) * (cr - cubeCol.r) +
    (cg - cubeCol.g) * (cg - cubeCol.g) +
    (cb - cubeCol.b) * (cb - cubeCol.b);
  const lum = Math.round(0.299 * cr + 0.587 * cg + 0.114 * cb);
  const grayStep = Math.min(39, Math.max(0, Math.round((lum * 41) / 254) - 1));
  const grayIndex = 216 + grayStep;
  const grayCol = GLOBAL_PALETTE[grayIndex];
  const grayDist =
    (cr - grayCol.r) * (cr - grayCol.r) +
    (cg - grayCol.g) * (cg - grayCol.g) +
    (cb - grayCol.b) * (cb - grayCol.b);
  return grayDist < cubeDist ? grayIndex : cubeIndex;
}

class GifBitWriter {
  private readonly subBlocks: number[] = [];
  private currentBlock: number[] = [];
  private bitBuffer = 0;
  private bitCount = 0;

  writeBits(code: number, bitWidth: number): void {
    this.bitBuffer |= code << this.bitCount;
    this.bitCount += bitWidth;
    while (this.bitCount >= 8) {
      this.pushByte(this.bitBuffer & 0xff);
      this.bitBuffer >>= 8;
      this.bitCount -= 8;
    }
  }

  finish(): number[] {
    if (this.bitCount > 0) {
      this.pushByte(this.bitBuffer & 0xff);
      this.bitBuffer = 0;
      this.bitCount = 0;
    }
    if (this.currentBlock.length > 0) {
      this.subBlocks.push(this.currentBlock.length, ...this.currentBlock);
      this.currentBlock = [];
    }
    this.subBlocks.push(0);
    return this.subBlocks;
  }

  private pushByte(b: number): void {
    this.currentBlock.push(b);
    if (this.currentBlock.length === 255) {
      this.subBlocks.push(255, ...this.currentBlock);
      this.currentBlock = [];
    }
  }
}

function lzwEncodeIndices(indices: Uint8Array): number[] {
  const writer = new GifBitWriter();
  const clearCode = 256;
  const eoiCode = 257;
  let codeSize = 9;
  let nextCode = 258;
  const dict = new Map<number, number>();
  writer.writeBits(clearCode, codeSize);
  if (indices.length === 0) {
    writer.writeBits(eoiCode, codeSize);
    return writer.finish();
  }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i += 1) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
    } else {
      writer.writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode);
        nextCode += 1;
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize += 1;
        }
      } else {
        writer.writeBits(clearCode, codeSize);
        dict.clear();
        codeSize = 9;
        nextCode = 258;
      }
      prefix = k;
    }
  }
  writer.writeBits(prefix, codeSize);
  writer.writeBits(eoiCode, codeSize);
  return writer.finish();
}

export function encodeImageDataToGifBlob(imageData: ImageData): Blob {
  const { width, height, data } = imageData;
  const pixelCount = width * height;
  const indices = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const offset = i * 4;
    indices[i] = mapRgbaToPaletteIndex(
      data[offset],
      data[offset + 1],
      data[offset + 2],
      data[offset + 3]
    );
  }
  const bytes: number[] = [];
  bytes.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // GIF89a
  bytes.push(width & 0xff, (width >> 8) & 0xff);
  bytes.push(height & 0xff, (height >> 8) & 0xff);
  bytes.push(0xf7, 0x00, 0x00);
  for (let i = 0; i < 256; i += 1) {
    const c = GLOBAL_PALETTE[i];
    bytes.push(c.r, c.g, c.b);
  }
  bytes.push(0x2c, 0x00, 0x00, 0x00, 0x00);
  bytes.push(width & 0xff, (width >> 8) & 0xff);
  bytes.push(height & 0xff, (height >> 8) & 0xff);
  bytes.push(0x00, 0x08);
  const lzwSubBlocks = lzwEncodeIndices(indices);
  for (let i = 0; i < lzwSubBlocks.length; i += 1) {
    bytes.push(lzwSubBlocks[i]);
  }
  bytes.push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}
