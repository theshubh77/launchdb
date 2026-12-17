import type { MetadataRoute } from 'next'

export const dynamic = 'force-static';

const OG_IMAGE_URL = 'https://launchdb.vercel.app/api/og';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: 'https://launchdb.vercel.app/',
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1.0,
      images: [OG_IMAGE_URL],
    },
    {
      url: 'https://launchdb.vercel.app/changelog',
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.7,
      images: [OG_IMAGE_URL],
    },
    {
      url: 'https://launchdb.vercel.app/privacy',
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.5,
      images: [OG_IMAGE_URL],
    },
  ]
}
