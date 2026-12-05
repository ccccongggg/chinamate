import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ChinaMate 华伴',
    short_name: 'ChinaMate',
    description:
      'An AI companion for international students arriving in China — explainable plans with official sources.',
    start_url: '/en/home',
    display: 'standalone',
    background_color: '#FAF8F3',
    theme_color: '#0F5B4E',
    orientation: 'portrait',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
