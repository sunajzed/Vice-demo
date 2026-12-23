import { CANONICAL_ORIGIN } from '~/lib/i18n';
import type { SanityBlogPost } from '~/lib/sanity/blog';
import type { YotpoProductReviewData } from '~/lib/seo/yotpo.server';

export const VICE_ORGANIZATION_ID = `${CANONICAL_ORIGIN}/#organization`;
export const VICE_WEBSITE_ID = `${CANONICAL_ORIGIN}/#website`;
export const VICE_LOGO_URL =
  'https://cdn.shopify.com/s/files/1/0732/0505/5640/files/vice_logo_extra_padding.png?v=1776675749&width=1200&height=630';

/**
 * Safely serializes JSON-LD for inline <script type="application/ld+json"> tags,
 * escaping '<' to prevent premature script tag termination.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/**
 * Global Organization schema for Vice Golf Middle East (vicegolf.ae).
 */
export function buildOrganizationSchema(logoUrl?: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': VICE_ORGANIZATION_ID,
    name: 'Vice Golf',
    alternateName: 'Vice Golf Middle East',
    url: `${CANONICAL_ORIGIN}/`,
    logo: {
      '@type': 'ImageObject',
      url: logoUrl || VICE_LOGO_URL,
    },
    sameAs: [
      'https://www.instagram.com/vicegolfme/',
      'https://www.facebook.com/profile.php?id=61581584603862',
      'https://www.tiktok.com/@vicegolfofficial',
      'https://www.youtube.com/user/vicegolf',
      'https://www.linkedin.com/company/vicegolfme/',
      'https://www.pinterest.de/vicegolf',
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: 'info@vgmesportstrading.com',
      areaServed: ['AE', 'SA', 'OM', 'QA'],
      availableLanguage: ['English'],
    },
  };
}

/**
 * Global WebSite schema with Sitelinks SearchAction pointing to the root search endpoint.
 */
export function buildWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': VICE_WEBSITE_ID,
    name: 'Vice Golf',
    url: `${CANONICAL_ORIGIN}/`,
    publisher: {
      '@id': VICE_ORGANIZATION_ID,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${CANONICAL_ORIGIN}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

/**
 * Article schema for Sanity CMS blog posts.
 */
export function buildArticleSchema(post: SanityBlogPost, canonicalUrl: string) {
  const imageUrl =
    post.heroImage?.asset?.url ||
    post.heroImage?.url ||
    post.cardImage?.asset?.url ||
    post.cardImage?.url ||
    VICE_LOGO_URL;

  const description = post.seoDescription || post.excerpt || undefined;
  const section = post.categories?.[0]?.title;

  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
    headline: post.title,
    ...(description ? { description } : {}),
    image: [imageUrl],
    datePublished: post.publishedAt,
    dateModified: post._updatedAt || post.publishedAt,
    author: post.author
      ? {
          '@type': 'Person',
          name: post.author,
        }
      : {
          '@type': 'Organization',
          '@id': VICE_ORGANIZATION_ID,
          name: 'Vice Golf',
        },
    publisher: {
      '@type': 'Organization',
      '@id': VICE_ORGANIZATION_ID,
      name: 'Vice Golf',
      logo: {
        '@type': 'ImageObject',
        url: VICE_LOGO_URL,
      },
    },
    ...(section ? { articleSection: section } : {}),
  };
}

function normalizeHttpsUrl(url?: string | null): string | null {
  if (!url) return null;
  return url.startsWith('//') ? `https:${url}` : url;
}

/**
 * Product + Offer + Yotpo AggregateRating/Review schema for PDP.
 */
export function buildProductSchema({
  product,
  selectedVariant,
  canonicalUrl,
  yotpoData,
}: {
  product: any;
  selectedVariant: any;
  canonicalUrl: string;
  yotpoData?: YotpoProductReviewData | null;
}) {
  const rawImages: Array<string | null> = [
    normalizeHttpsUrl(selectedVariant?.image?.url),
    normalizeHttpsUrl(product.featuredImage?.url),
    ...(product.images?.nodes?.map((img: any) => normalizeHttpsUrl(img?.url)) || []),
  ];
  const images = Array.from(new Set(rawImages.filter((u): u is string => Boolean(u))));

  const isPreOrder = Boolean(
    product.tags?.some((t: string) => {
      const lower = t.toLowerCase();
      return lower.includes('pre-order') || lower.includes('preorder');
    }),
  );

  let availability = 'https://schema.org/OutOfStock';
  if (selectedVariant?.availableForSale) {
    availability = isPreOrder
      ? 'https://schema.org/PreOrder'
      : 'https://schema.org/InStock';
  }

  const description = (product.seo?.description || product.description || '').trim();
  const sku = selectedVariant?.sku || undefined;
  const priceAmount = selectedVariant?.price?.amount || '0';
  const priceCurrency = selectedVariant?.price?.currencyCode || 'AED';

  const rawVendor = (product.vendor || '').trim();
  const brandName =
    rawVendor && rawVendor.toLowerCase() !== 'store' && rawVendor.toLowerCase() !== 'my store'
      ? rawVendor
      : 'Vice Golf';

  const schema: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    ...(description ? { description } : {}),
    ...(images.length > 0 ? { image: images } : {}),
    ...(sku ? { sku } : {}),
    url: canonicalUrl,
    brand: {
      '@type': 'Brand',
      name: brandName,
    },
    offers: {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency,
      price: priceAmount,
      availability,
      itemCondition: 'https://schema.org/NewCondition',
      ...(sku ? { sku } : {}),
    },
  };

  if (
    yotpoData?.bottomline &&
    yotpoData.bottomline.total_review > 0 &&
    yotpoData.bottomline.average_score > 0
  ) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(yotpoData.bottomline.average_score.toFixed(1)),
      reviewCount: yotpoData.bottomline.total_review,
      bestRating: 5,
      worstRating: 1,
    };
  }

  if (yotpoData?.reviews && yotpoData.reviews.length > 0) {
    schema.review = yotpoData.reviews
      .filter((r) => typeof r.score === 'number' && r.score > 0)
      .map((r) => ({
        '@type': 'Review',
        reviewRating: {
          '@type': 'Rating',
          ratingValue: r.score,
          bestRating: 5,
          worstRating: 1,
        },
        author: {
          '@type': 'Person',
          name: r.user?.display_name || 'Verified Buyer',
        },
        ...(r.created_at ? { datePublished: r.created_at.split('T')[0] } : {}),
        ...(r.title ? { name: r.title } : {}),
        ...(r.content ? { reviewBody: r.content } : {}),
      }));
  }

  return schema;
}

/**
 * BreadcrumbList schema for product detail pages.
 */
export function buildProductBreadcrumbSchema({
  product,
  canonicalUrl,
  pathPrefix = '',
}: {
  product: any;
  canonicalUrl: string;
  pathPrefix?: string;
}) {
  const homeUrl = `${CANONICAL_ORIGIN}${pathPrefix || '/'}`;
  const items: Array<Record<string, any>> = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Home',
      item: homeUrl,
    },
  ];

  const primaryCollection = product.collections?.nodes?.[0];
  if (primaryCollection?.handle && primaryCollection?.title) {
    items.push({
      '@type': 'ListItem',
      position: 2,
      name: primaryCollection.title,
      item: `${CANONICAL_ORIGIN}${pathPrefix}/collections/${primaryCollection.handle}`,
    });
  }

  items.push({
    '@type': 'ListItem',
    position: items.length + 1,
    name: product.title,
    item: canonicalUrl,
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items,
  };
}
