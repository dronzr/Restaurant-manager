// QR codes drawn in the browser (PNG data URL), cached per text.
// @ts-ignore plain JS encoder
import QRLib from './qrlib.js';
const cache: Record<string, string> = {};
export function qrDataUrl(text: string, scale = 6): string {
  const key = text + '|' + scale;
  if (cache[key]) return cache[key];
  const q = QRLib.make(text, 'M'); const n: number = q.getModuleCount(), b = 4, W = (n + b * 2) * scale;
  const c = document.createElement('canvas'); c.width = W; c.height = W; const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, W); x.fillStyle = '#2E1F17';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + b) * scale, (r + b) * scale, scale, scale);
  return (cache[key] = c.toDataURL('image/png'));
}
