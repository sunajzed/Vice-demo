export interface BundleOptionChoice {
  label: string;
  variantId?: string;
  productId?: string;
  productTitle?: string;
  variantTitle?: string;
  handle?: string;
  sku?: string;
  quantityInBundle: number;
  availableForSale: boolean;
  inventoryQuantity?: number | null;
  imageUrl?: string | null;
  imageAlt?: string | null;
}

export interface BundleOptionGroup {
  name: string;
  choices: BundleOptionChoice[];
}

export interface BundleConfig {
  variantId: string;
  groups: BundleOptionGroup[];
}

interface RawVariantOptionGroup {
  optionName?: string;
  optionValues?: string;
  optionInventories?: string;
}

interface RawBundledVariant {
  variant_title?: string;
  variant_id?: number | string;
  sku?: string;
  inventory_management?: string | null;
  inventory_policy?: string | null;
  handle?: string;
  product_title?: string;
  product_id?: number | string;
  quantity_in_bundle?: number;
  variant_options?: Array<{
    name?: string;
    value?: string;
  }>;
}

export interface AdminChildVariantNode {
  id: string;
  title?: string;
  availableForSale?: boolean;
  inventoryQuantity?: number | null;
  inventoryPolicy?: string | null;
  image?: {
    url?: string;
    altText?: string | null;
  } | null;
  product?: {
    id?: string;
    title?: string;
    handle?: string;
    featuredImage?: {
      url?: string;
      altText?: string | null;
    } | null;
  } | null;
}

export const ADMIN_BUNDLE_BY_HANDLE_QUERY = `#graphql
  query AdminBundleByHandle($handle: String!) {
    productByHandle(handle: $handle) {
      id
      variants(first: 20) {
        nodes {
          id
          title
          metafields(namespace: "simple_bundles", first: 10) {
            nodes {
              namespace
              key
              type
              value
            }
          }
        }
      }
    }
  }
` as const;

export const ADMIN_BUNDLE_CHILD_VARIANTS_QUERY = `#graphql
  query AdminBundleChildVariants($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        title
        availableForSale
        inventoryQuantity
        inventoryPolicy
        image {
          url
          altText
        }
        product {
          id
          title
          handle
          featuredImage {
            url
            altText
          }
        }
      }
    }
  }
` as const;

function safeJsonParse<T>(value: string | null | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

function toVariantGid(variantId: number | string | undefined): string | undefined {
  if (variantId == null) return undefined;
  const str = String(variantId).trim();
  if (!str) return undefined;
  if (str.startsWith('gid://')) return str;
  return `gid://shopify/ProductVariant/${str}`;
}

export function extractBundledVariantGids(
  metafields: Array<{ namespace?: string; key?: string; value?: string | null } | null | undefined>,
): string[] {
  const bundledMeta = metafields.find((m) => m?.key === 'bundled_variants' && m?.value);
  const bundled = safeJsonParse<RawBundledVariant[]>(bundledMeta?.value);
  if (!Array.isArray(bundled)) return [];

  const ids = new Set<string>();
  for (const item of bundled) {
    const gid = toVariantGid(item?.variant_id);
    if (gid) ids.add(gid);
  }
  return Array.from(ids);
}

export function parseSimpleBundleData(
  variantId: string,
  metafields: Array<{ namespace?: string; key?: string; value?: string | null } | null | undefined>,
  childVariantMap?: Map<string, AdminChildVariantNode>,
): BundleConfig | null {
  if (!metafields || metafields.length === 0) return null;

  const variantOptionsMeta = metafields.find((m) => m?.key === 'variant_options' && m?.value);
  const variantOptionsV2Meta = metafields.find((m) => m?.key === 'variant_options_v2' && m?.value);
  const bundledVariantsMeta = metafields.find((m) => m?.key === 'bundled_variants' && m?.value);

  const rawOptions = safeJsonParse<RawVariantOptionGroup[]>(variantOptionsMeta?.value);
  const rawOptionsV2 = safeJsonParse<RawVariantOptionGroup[][]>(variantOptionsV2Meta?.value);
  const rawBundled = safeJsonParse<RawBundledVariant[]>(bundledVariantsMeta?.value) || [];

  // Index bundled_variants by `${optionName}:::${optionValue}` for fast lookup
  const bundledLookup = new Map<string, RawBundledVariant>();
  for (const bv of rawBundled) {
    for (const vo of bv.variant_options || []) {
      if (vo?.name && vo?.value) {
        bundledLookup.set(`${vo.name}:::${vo.value}`, bv);
      }
    }
  }

  const normalizedGroups: RawVariantOptionGroup[] = [];

  if (Array.isArray(rawOptions) && rawOptions.length > 0) {
    normalizedGroups.push(...rawOptions);
  } else if (Array.isArray(rawOptionsV2) && rawOptionsV2.length > 0) {
    for (const groupArr of rawOptionsV2) {
      if (Array.isArray(groupArr)) {
        for (const item of groupArr) {
          if (item?.optionName) normalizedGroups.push(item);
        }
      }
    }
  } else if (rawBundled.length > 0) {
    // Fallback: derive option groups directly from bundled_variants
    const groupMap = new Map<string, string[]>();
    for (const bv of rawBundled) {
      for (const vo of bv.variant_options || []) {
        if (!vo?.name || !vo?.value) continue;
        const list = groupMap.get(vo.name) || [];
        if (!list.includes(vo.value)) list.push(vo.value);
        groupMap.set(vo.name, list);
      }
    }
    for (const [optionName, values] of groupMap.entries()) {
      normalizedGroups.push({
        optionName,
        optionValues: values.join(','),
      });
    }
  }

  if (normalizedGroups.length === 0) return null;

  const groups: BundleOptionGroup[] = [];

  for (const group of normalizedGroups) {
    const groupName = group.optionName?.trim();
    if (!groupName || !group.optionValues) continue;

    const values = group.optionValues
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    const inventories = group.optionInventories
      ? group.optionInventories.split(',').map((n) => {
          const parsed = Number(n.trim());
          return Number.isFinite(parsed) ? parsed : null;
        })
      : [];

    const seenLabels = new Set<string>();
    const choices: BundleOptionChoice[] = [];

    values.forEach((label, idx) => {
      // Enforce unique choices per group
      if (seenLabels.has(label)) return;
      seenLabels.add(label);

      const bv = bundledLookup.get(`${groupName}:::${label}`);
      const gid = toVariantGid(bv?.variant_id);
      const childNode = gid ? childVariantMap?.get(gid) : undefined;
      const qtyInBundle = bv?.quantity_in_bundle && bv.quantity_in_bundle > 0 ? bv.quantity_in_bundle : 1;

      const metaInventory = idx < inventories.length ? inventories[idx] : null;
      const liveInventory =
        typeof childNode?.inventoryQuantity === 'number' ? childNode.inventoryQuantity : metaInventory;

      let availableForSale = true;
      if (childNode && typeof childNode.availableForSale === 'boolean') {
        availableForSale =
          childNode.availableForSale &&
          (typeof childNode.inventoryQuantity !== 'number' ||
            childNode.inventoryPolicy === 'CONTINUE' ||
            childNode.inventoryQuantity >= qtyInBundle);
      } else if (typeof liveInventory === 'number') {
        const allowsBackorder = bv?.inventory_policy === 'continue' || bv?.inventory_management == null;
        availableForSale = allowsBackorder || liveInventory >= qtyInBundle;
      }

      const image = childNode?.image || childNode?.product?.featuredImage || null;

      choices.push({
        label,
        variantId: gid,
        productId: bv?.product_id != null ? String(bv.product_id) : undefined,
        productTitle: childNode?.product?.title || bv?.product_title,
        variantTitle: childNode?.title || bv?.variant_title,
        handle: childNode?.product?.handle || bv?.handle,
        sku: bv?.sku,
        quantityInBundle: qtyInBundle,
        availableForSale,
        inventoryQuantity: liveInventory,
        imageUrl: image?.url || null,
        imageAlt: image?.altText || bv?.product_title || label,
      });
    });

    if (choices.length > 0) {
      groups.push({
        name: groupName,
        choices,
      });
    }
  }

  if (groups.length === 0) return null;

  return {
    variantId,
    groups,
  };
}
