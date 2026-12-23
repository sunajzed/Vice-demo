/**
 * Returns true if any product tag represents a pre-order marker,
 * normalizing whitespace and case across `preorder`, `pre-order`, and `badge:preorder`.
 */
export function hasPreOrderTag(tags?: unknown): boolean {
  if (!Array.isArray(tags)) return false;
  return tags.some((tag) => {
    if (typeof tag !== 'string') return false;
    const normalized = tag.trim().toLowerCase();
    return (
      normalized === 'preorder' ||
      normalized === 'pre-order' ||
      normalized === 'badge:preorder'
    );
  });
}
