import {HttpStatusCode} from 'axios';
import {createAxiosSanity} from '~/utils/axiosInsatances';

// ─── GROQ Queries ───────────────────────────────────────────────

export const allBlogPostsQuery = `*[_type == "blogPost" && !(_id in path('drafts.**'))] | order(publishedAt desc) {
  _id,
  title,
  "slug": slug.current,
  excerpt,
  author,
  publishedAt,
  heroImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  mobileHeroImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  cardImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  mobileCardImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  categories[]-> {
    _id,
    title,
    "slug": slug.current
  },
  seoTitle,
  seoDescription
}`;

export const blogPostBySlugQuery = `*[_type == "blogPost" && !(_id in path('drafts.**')) && slug.current == $slug][0] {
  _id,
  _updatedAt,
  title,
  "slug": slug.current,
  excerpt,
  author,
  publishedAt,
  heroImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  mobileHeroImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  cardImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  mobileCardImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  categories[]-> {
    _id,
    title,
    "slug": slug.current
  },
  body[] {
    ...,
    _type == "image" => {
      ...,
      asset-> {
        _id,
        url
      },
      mobileImage {
        asset-> {
          _id,
          url
        }
      }
    }
  },
  seoTitle,
  seoDescription,
  showDiscoverMore
}`;

export const relatedPostsQuery = `*[_type == "blogPost" && !(_id in path('drafts.**')) && slug.current != $slug && count(categories[@._ref in $categoryIds]) > 0] | order(publishedAt desc) [0...4] {
  _id,
  title,
  "slug": slug.current,
  excerpt,
  publishedAt,
  heroImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  mobileHeroImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  cardImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  mobileCardImage {
    asset-> {
      _id,
      url
    },
    alt
  },
  categories[]-> {
    _id,
    title,
    "slug": slug.current
  }
}`;

export const allCategoriesQuery = `*[_type == "blogCategory" && !(_id in path('drafts.**'))] | order(title asc) {
  _id,
  title,
  "slug": slug.current
}`;

export const blogIndexSeoQuery = `*[_type == "blogIndex" && !(_id in path('drafts.**'))][0] {
  seo {
    title,
    description,
    image {
      asset-> {
        _id,
        url
      }
    }
  }
}`;

// ─── Types ──────────────────────────────────────────────────────

export interface SanityBlogImage {
  asset: {
    _id: string;
    url: string;
  };
  alt?: string;
  url?: string;
}

export interface SanityBlogCategory {
  _id: string;
  title: string;
  slug: string;
}

export interface SanityBlogPost {
  _id: string;
  _updatedAt?: string;
  title: string;
  slug: string;
  excerpt?: string;
  author?: string;
  publishedAt: string;
  heroImage?: SanityBlogImage;
  mobileHeroImage?: SanityBlogImage;
  cardImage?: SanityBlogImage;
  mobileCardImage?: SanityBlogImage;
  categories?: SanityBlogCategory[];
  body?: any[];
  seoTitle?: string;
  seoDescription?: string;
  showDiscoverMore?: boolean;
}

export interface SanityBlogIndexSeo {
  seo?: {
    title?: string;
    description?: string;
    image?: {
      asset?: {
        _id?: string;
        url?: string;
      };
    };
  };
}

// ─── Fetch Functions ────────────────────────────────────────────

export async function getAllBlogPosts(
  env?: any,
): Promise<SanityBlogPost[]> {
  try {
    const axiosSanityInstance = createAxiosSanity(env);
    const query = encodeURIComponent(allBlogPostsQuery);
    const response = await axiosSanityInstance.get('/?query=' + query);

    if (response.status !== HttpStatusCode.Ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return response.data.result || [];
  } catch (error) {
    console.error('Error fetching blog posts:', error);
    return [];
  }
}

export async function getBlogPostBySlug(
  slug: string,
  env?: any,
): Promise<SanityBlogPost | null> {
  try {
    const axiosSanityInstance = createAxiosSanity(env);
    const query = encodeURIComponent(blogPostBySlugQuery);
    const params = encodeURIComponent(JSON.stringify({slug}));
    const response = await axiosSanityInstance.get(
      `/?query=${query}&$slug="${slug}"`,
    );

    if (response.status !== HttpStatusCode.Ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return response.data.result || null;
  } catch (error) {
    console.error('Error fetching blog post by slug:', error);
    return null;
  }
}

export async function getRelatedPosts(
  currentSlug: string,
  categoryIds: string[],
  env?: any,
): Promise<SanityBlogPost[]> {
  try {
    if (!categoryIds.length) return [];

    const axiosSanityInstance = createAxiosSanity(env);
    const query = encodeURIComponent(relatedPostsQuery);
    const response = await axiosSanityInstance.get(
      `/?query=${query}&$slug="${currentSlug}"&$categoryIds=${encodeURIComponent(JSON.stringify(categoryIds))}`,
    );

    if (response.status !== HttpStatusCode.Ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return response.data.result || [];
  } catch (error) {
    console.error('Error fetching related posts:', error);
    return [];
  }
}

export async function getAllCategories(
  env?: any,
): Promise<SanityBlogCategory[]> {
  try {
    const axiosSanityInstance = createAxiosSanity(env);
    const query = encodeURIComponent(allCategoriesQuery);
    const response = await axiosSanityInstance.get('/?query=' + query);

    if (response.status !== HttpStatusCode.Ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return response.data.result || [];
  } catch (error) {
    console.error('Error fetching blog categories:', error);
    return [];
  }
}

export async function getBlogIndexSeo(
  env?: any,
): Promise<SanityBlogIndexSeo | null> {
  try {
    const axiosSanityInstance = createAxiosSanity(env);
    const query = encodeURIComponent(blogIndexSeoQuery);
    const response = await axiosSanityInstance.get('/?query=' + query);

    if (response.status !== HttpStatusCode.Ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return response.data.result || null;
  } catch (error) {
    console.error('Error fetching blog index SEO:', error);
    return null;
  }
}
