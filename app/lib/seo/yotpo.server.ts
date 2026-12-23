export interface YotpoBottomline {
  average_score: number;
  total_review: number;
}

export interface YotpoReviewItem {
  id?: number;
  score: number;
  title?: string;
  content?: string;
  created_at?: string;
  user?: {
    display_name?: string;
  };
}

export interface YotpoProductReviewData {
  bottomline: YotpoBottomline | null;
  reviews: YotpoReviewItem[];
}

/**
 * Fetches Yotpo product rating bottomline and recent reviews server-side
 * for SSR Product/Review JSON-LD structured data.
 */
export async function fetchYotpoProductReviews(
  appKey: string | undefined,
  shopifyProductId: string | undefined,
  timeoutMs: number = 2000,
): Promise<YotpoProductReviewData | null> {
  if (!appKey || !shopifyProductId) return null;

  const numericId = shopifyProductId.split('/').pop() || shopifyProductId;
  if (!numericId) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(
      `https://api-cdn.yotpo.com/v1/widget/${encodeURIComponent(appKey)}/products/${encodeURIComponent(numericId)}/reviews.json?page=1&per_page=5`,
      { signal: controller.signal },
    );
    if (!response.ok) return null;

    const json = (await response.json()) as any;
    const bottomline = json?.response?.bottomline
      ? {
          average_score: Number(json.response.bottomline.average_score) || 0,
          total_review: Number(json.response.bottomline.total_review) || 0,
        }
      : null;

    const reviews: YotpoReviewItem[] = Array.isArray(json?.response?.reviews)
      ? json.response.reviews.slice(0, 5)
      : [];

    return { bottomline, reviews };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
