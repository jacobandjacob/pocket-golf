import { ColorKey, PALETTE_RGB } from './palette';

// Portrait-native 1:2 pixel grid:
// - 390x844 phone (2x DPR): 384x768 CSS px = exact 4x physical pixels!
// - 360x640 phone (2x DPR): 288x576 CSS px = exact 3x physical pixels!
export const NES_WIDTH = 192;
export const NES_HEIGHT = 384;

export class PixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
  private imageData: ImageData | null = null;

  constructor(width = NES_WIDTH, height = NES_HEIGHT) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
    this.clear('VOID');
  }

  clear(color: ColorKey = 'VOID'): void {
    const { r, g, b } = PALETTE_RGB[color];
    const d = this.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  }

  setPixel(x: number, y: number, color: ColorKey): void {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return;
    const { r, g, b } = PALETTE_RGB[color];
    const idx = (iy * this.width + ix) * 4;
    this.data[idx] = r;
    this.data[idx + 1] = g;
    this.data[idx + 2] = b;
    this.data[idx + 3] = 255;
  }

  fillRect(x: number, y: number, w: number, h: number, color: ColorKey): void {
    const x0 = Math.max(0, x | 0);
    const y0 = Math.max(0, y | 0);
    const x1 = Math.min(this.width, (x + w) | 0);
    const y1 = Math.min(this.height, (y + h) | 0);
    if (x1 <= x0 || y1 <= y0) return;
    const { r, g, b } = PALETTE_RGB[color];
    const d = this.data;
    for (let py = y0; py < y1; py++) {
      let idx = (py * this.width + x0) * 4;
      for (let px = x0; px < x1; px++) {
        d[idx] = r;
        d[idx + 1] = g;
        d[idx + 2] = b;
        d[idx + 3] = 255;
        idx += 4;
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, color: ColorKey): void {
    this.fillRect(x, y, w, 1, color);
    this.fillRect(x, y + h - 1, w, 1, color);
    this.fillRect(x, y, 1, h, color);
    this.fillRect(x + w - 1, y, 1, h, color);
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, color: ColorKey, dashed = false): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;
    let step = 0;

    while (true) {
      if (!dashed || step % 4 < 2) {
        this.setPixel(ix0, iy0, color);
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
      step++;
    }
  }

  fillCircle(cx: number, cy: number, r: number, color: ColorKey): void {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const r2 = r * r;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r2) {
          this.setPixel(icx + dx, icy + dy, color);
        }
      }
    }
  }

  drawSprite(
    x: number,
    y: number,
    rows: readonly string[],
    legend: Record<string, ColorKey | undefined>,
    scale = 1,
  ): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === '.' || ch === ' ') continue;
        const col = legend[ch];
        if (!col) continue;
        if (scale === 1) {
          this.setPixel(ix + c, iy + r, col);
        } else {
          this.fillRect(ix + c * scale, iy + r * scale, scale, scale, col);
        }
      }
    }
  }

  blitTo(ctx: CanvasRenderingContext2D): void {
    if (!this.imageData) {
      this.imageData = ctx.createImageData(this.width, this.height);
    }
    this.imageData.data.set(this.data);
    ctx.imageSmoothingEnabled = false;
    ctx.putImageData(this.imageData, 0, 0);
  }
}
