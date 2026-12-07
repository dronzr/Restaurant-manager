import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = { title: 'Restaurant OS', description: 'QR ordering, staff floor, kitchen display and owner dashboard.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#2E1F17' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
