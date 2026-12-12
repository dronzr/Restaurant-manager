// Server-side QR codes as SVG data URLs (no canvas in the Edge runtime).
// @ts-ignore bundled plain JS
import QRLib from './qrlib.js';
export default {
  async toDataURL(text: string): Promise<string> {
    const q = QRLib.make(text, 'M'); const n = q.getModuleCount(), b = 4, W = n + b * 2;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + b} ${r + b}h1v1h-1z`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" shape-rendering="crispEdges"><rect width="${W}" height="${W}" fill="#fff"/><path d="${d}" fill="#2E1F17"/></svg>`;
    return 'data:image/svg+xml;base64,' + btoa(svg);
  },
};
