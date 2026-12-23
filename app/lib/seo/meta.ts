import { buildCanonicalUrl } from '~/lib/i18n';

export const DEFAULT_OG_IMAGE =
  'https://cdn.shopify.com/s/files/1/0732/0505/5640/files/vice_logo_extra_padding.png?v=1776675749&width=1200&height=630';

/** Returns a trimmed non-empty string, or undefined if blank/whitespace. */
export function cleanText(value?: string | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Normalizes a protocol-relative image URL (e.g. `//cdn...`) to HTTPS.
 */
export function normalizeImageUrl(url?: string | null): string | undefined {
  const cleaned = cleanText(url);
  if (!cleaned) return undefined;
  return cleaned.startsWith('//') ? `https:${cleaned}` : cleaned;
}

/**
 * Formats a fallback title with the `Vice Golf | ` prefix without duplicating it.
 */
export function withBrandPrefix(title: string): string {
  const trimmed = title.trim();
  if (/^vice\s*golf\b/i.test(trimmed)) {
    return trimmed;
  }
  return `Vice Golf | ${trimmed}`;
}

export interface SeoImageInput {
  url?: string | null;
  altText?: string | null;
  width?: number | string | null;
  height?: number | string | null;
}

export interface BuildSeoMetaOptions {
  title: string;
  description?: string;
  url?: string;
  ogType?: 'website' | 'product' | 'article';
  image?: SeoImageInput | null;
  includeSiteName?: boolean;
  includeLocale?: boolean;
}

/**
 * Builds a consistent array of `<title>`, `<meta name="description">`,
 * Open Graph (`og:*`), and Twitter meta tags for Hydrogen routes.
 */
export function buildSeoMeta({
  title,
  description = '',
  url,
  ogType = 'website',
  image,
  includeSiteName = false,
  includeLocale = false,
}: BuildSeoMetaOptions) {
  const cleanUrl = url ? buildCanonicalUrl(url) : undefined;
  const imageUrl = normalizeImageUrl(image?.url);

  const metaTags: Array<Record<string, string>> = [
    { title },
    { name: 'description', content: description },
  ];

  if (includeSiteName) {
    metaTags.push({ property: 'og:site_name', content: 'Vice Golf' });
  }

  metaTags.push(
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:type', content: ogType },
  );

  if (cleanUrl) {
    metaTags.push({ property: 'og:url', content: cleanUrl });
  }

  if (includeLocale) {
    metaTags.push({ property: 'og:locale', content: 'en_US' });
  }

  if (imageUrl) {
    metaTags.push(
      { property: 'og:image', content: imageUrl },
      { property: 'og:image:secure_url', content: imageUrl },
    );

    if (image?.width) {
      metaTags.push({ property: 'og:image:width', content: String(image.width) });
    }
    if (image?.height) {
      metaTags.push({ property: 'og:image:height', content: String(image.height) });
    }
    if (image?.altText) {
      metaTags.push({ property: 'og:image:alt', content: image.altText });
    }
  }

  metaTags.push(
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
  );

  if (imageUrl) {
    metaTags.push({ name: 'twitter:image', content: imageUrl });
    if (image?.altText) {
      metaTags.push({ name: 'twitter:image:alt', content: image.altText });
    }
  }

  return metaTags;
}
