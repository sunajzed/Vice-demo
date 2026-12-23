import { redirect, useLoaderData, Link, useNavigate, useFetcher, Await, useLocation, useRouteLoaderData } from 'react-router';
import { useCallback, useEffect, useState, Suspense } from 'react';
import type { Route } from './+types/products.$handle';
import {
  getSelectedProductOptions,
  Analytics,
  useOptimisticVariant,
  getProductOptions,
  getAdjacentAndFirstAvailableVariants,
  useSelectedOptionInUrlParam,
  useNonce,
} from '@shopify/hydrogen';
import { ProductGallery } from '~/components/ProductGallery';
import { ProductForm } from '~/components/ProductForm';
import { redirectIfHandleIsLocalized } from '~/lib/redirect';
import { GolfBallProduct } from '~/components/GolfBallProduct';
import { GolfClubSetProduct } from '~/components/GolfClubSetProduct';
import { ShoesProduct } from '~/components/ShoesProduct';
import { JuniorCapProduct } from '~/components/JuniorCapProduct';
import { PoloProduct } from '~/components/PoloProduct';
import { GolfBagProduct } from '~/components/GolfBagProduct';
import { RangefinderProduct } from '~/components/RangefinderProduct';
import { DivotToolProduct } from '~/components/DivotToolProduct';
import { TracerProduct } from '~/components/TracerProduct';
import { BagProProduct } from '~/components/BagProProduct';
import { CustomerReviews } from '~/components/CustomerReviews';
import { BeaniesProduct } from '~/components/BeaniesProduct';
import { PuttersProduct } from '~/components/PuttersProduct';
import { CapProduct } from '~/components/CapProduct';
import { getProductDetails, getBestSellersMapping, type ProductDetails } from '~/lib/sanity/products';
import { TeeProduct } from '~/components/TeesProduct';
import { TowelProduct } from '~/components/TowelProduct';
import { TowelJuniorProduct } from '~/components/TowelJuniorProduct';
import { ADMIN_PRODUCTS_BY_CLUB_FAMILY, ADMIN_PRODUCTS_BY_FAMILY, PRODUCT_QUERY, PRODUCTS_BY_FAMILY_QUERY, type ClubVariant, type UIColorVariant, COLLECTION_PRODUCTS_PAGINATED_QUERY } from '~/lib/shopify/product-queries';
import {
  ADMIN_BUNDLE_BY_HANDLE_QUERY,
  ADMIN_BUNDLE_CHILD_VARIANTS_QUERY,
  extractBundledVariantGids,
  parseSimpleBundleData,
  type AdminChildVariantNode,
  type BundleConfig,
} from '~/lib/shopify/bundle';
import { DivotJuniorProduct } from '~/components/DivotJuniorProduct';
import { JuniorGolfBallProduct } from '~/components/JuniorGolfBallProduct';
import { axiosShopifyAdmin } from '~/utils/axiosInsatances';
import { RECOMMENDED_PRODUCTS_QUERY } from '~/lib/shopify/product-queries';
import { getShippingDetails } from '~/lib/sanity/home';
import { ChevronRight } from 'lucide-react';
import { DriversProduct } from '~/components/Product/DriversProduct';
import { YotpoReviewWidget } from '~/components/yopto/YotpoReviewWidget';
import { useMembership } from '~/hooks/useMembership';
import { buildCanonicalUrl } from '~/lib/i18n';
import { buildSeoMeta, cleanText, withBrandPrefix } from '~/lib/seo/meta';
import { buildProductBreadcrumbSchema, buildProductSchema, serializeJsonLd } from '~/lib/seo/schema';
import { fetchYotpoProductReviews } from '~/lib/seo/yotpo.server';
import type { RootLoader } from '~/root';
type ProductImageType = {
  id: string;
  url: string;
  altText?: string | null;
  width?: number | null;
  height?: number | null;
};
export const meta: Route.MetaFunction = ({ data }: { data: any }) => {
  if (!data?.product) {
    return [{ title: 'Vice Golf' }];
  }

  const { product, url } = data;
  const customSeoTitle = cleanText(product.seo?.title);
  const title = customSeoTitle || withBrandPrefix(cleanText(product.title) || 'Product');
  const description =
    cleanText(product.seo?.description) || cleanText(product.description) || '';

  const ogTagImage =
    product.og_tag_image?.reference?.image ||
    (product.og_tag_image?.reference?.url
      ? {
          id: product.og_tag_image.reference.url,
          url: product.og_tag_image.reference.url,
          altText: product.og_tag_image.reference.altText,
        }
      : null);
  const imageObj =
    ogTagImage ||
    product.featuredImage ||
    product.images?.nodes?.[0] ||
    product.selectedOrFirstAvailableVariant?.image;

  return buildSeoMeta({
    title,
    description,
    url,
    ogType: 'product',
    image: imageObj,
  });
};


export async function loader(args: Route.LoaderArgs) {
  const criticalData = await loadCriticalData(args);
  const { product } = criticalData;
  const productDetails = getProductDetails(product.id);

  const [deferredData, yotpoData] = await Promise.all([
    loadDeferredData({ ...args, product: criticalData.product }),
    fetchYotpoProductReviews(args.context.env.PUBLIC_YOTPO_APP_KEY, product.id),
  ]);

  return {
    ...deferredData,
    ...criticalData,
    productDetails,
    yotpoData,
    url: args.request.url,
    publicStoreDomain: args.context.env.PUBLIC_STORE_DOMAIN,
  };
}
async function loadCriticalData({ context, params, request }: Route.LoaderArgs) {
  const { handle } = params;
  const { storefront } = context;
  if (!handle) {
    throw new Error('Expected product handle to be defined');
  }
  const [{ product }] = await Promise.all([
    storefront.query(PRODUCT_QUERY, {
      variables: { handle, selectedOptions: getSelectedProductOptions(request) },
      cache: storefront.CacheNone(),
    }),
  ]);
  if (!product?.id) {
    throw new Response(null, { status: 404 });
  }
  redirectIfHandleIsLocalized(request, { handle, data: product });
  // Fetch color variants if product has family metafield
  const bundleBtnHandle = product?.metafields?.find((item: any) => item?.key === "bundle_btn_handle")
  const bundleBtnText = product?.metafields?.find((item: any) => item?.key === "bundle_btn_text")
  const bundleBtn = bundleBtnHandle && bundleBtnText ? { handle: bundleBtnHandle?.value, text: bundleBtnText?.value } : null

  const clubFamily = product?.metafields?.find((item: any) => item?.key === "club_family")
  const family = product?.metafields?.find((item: any) => item?.key === "family")
  let colorVariants: UIColorVariant[] = [];
  let specialVariants: UIColorVariant[] = [];
  if (product.metafield?.value) {
    try {
      const FAMILY = product.metafield.value.trim();
      // const FAMILY = 'vice_pro'
      const response = await axiosShopifyAdmin.post("", {
        query: ADMIN_PRODUCTS_BY_FAMILY,
        variables: {
          searchQuery: `metafields.custom.family:"${FAMILY}"`,
        },
      });
      // colorVariants = response.data?.data.products?.nodes || [];
      // const colorVariantsRes = response.data.data.products.edges || []
      if (response.data.errors) {
        throw new Error(JSON.stringify(response?.data?.errors))
      }
      const colorVariantsRes = response.data.data.products.edges
      function mapColorVariants(edges: any[]): UIColorVariant[] {
        return edges.map((edge) => {
          const node = edge.node;
          // Extract variant_image metafield reference (MediaImage)
          const variantMetaImage = node.variantImage?.reference?.image || null;
          // Determine best image
          const finalImage = variantMetaImage
            ? {
              url: variantMetaImage.url,
              altText: variantMetaImage.altText,
            }
            : node.featuredImage
              ? {
                url: node.featuredImage.url,
                altText: node.featuredImage.altText,
              }
              : null;
          return {
            id: node.id,
            title: node.title,
            handle: node.handle,
            featuredImage: finalImage,
            categoryVariant: node.category_variant?.value || null,
          };
        });
      }
      colorVariants = mapColorVariants(colorVariantsRes.filter((edge: any) => edge.node.variant_type?.value !== 'special'))
      specialVariants = mapColorVariants(colorVariantsRes.filter((edge: any) => edge.node.variant_type?.value === 'special'))
      // Include all variants, we'll handle the current product styling in the UI
      // The current product will be identified by matching the handle
    } catch (error) {
      console.error('Error fetching color variants:', error);
      // console.log("clubFamily", clubFamily)
    }
  }
  let clubVariants = [] as ClubVariant[]
  if (clubFamily?.value) {
    try {
      const CLUB_FAMILY = clubFamily.value.trim()
      const response = await axiosShopifyAdmin.post("", {
        query: ADMIN_PRODUCTS_BY_CLUB_FAMILY,
        variables: {
          searchQuery: `metafields.custom.club_family:"${CLUB_FAMILY}"`,
        },
      });
      clubVariants = response?.data?.data?.products?.edges || []
      if (response.data.errors) {
        throw new Error(JSON.stringify(response?.data?.errors))
      }
    } catch (error) {
      console.error('Error fetching club variants:', error);
    }
  }

  // Fetch Simple Bundles configuration (Storefront metafields first, Admin API fallback)
  let bundleConfig: BundleConfig | null = null;
  try {
    const selectedVariantId = product.selectedOrFirstAvailableVariant?.id || '';
    const storefrontBundleMetafields = (product.selectedOrFirstAvailableVariant as any)?.bundleMetafields || [];
    const hasStorefrontBundleData = storefrontBundleMetafields.some((m: any) => Boolean(m?.value));

    let rawBundleMetafields: Array<{ namespace?: string; key?: string; value?: string | null }> =
      hasStorefrontBundleData ? storefrontBundleMetafields : [];
    let resolvedBundleVariantId = selectedVariantId;

    if (!hasStorefrontBundleData) {
      const adminBundleRes = await axiosShopifyAdmin.post('', {
        query: ADMIN_BUNDLE_BY_HANDLE_QUERY,
        variables: { handle },
      });
      const adminVariants = adminBundleRes?.data?.data?.productByHandle?.variants?.nodes || [];
      const matchedVariant =
        adminVariants.find((v: any) => v.id === selectedVariantId && v.metafields?.nodes?.some((m: any) => Boolean(m?.value))) ||
        adminVariants.find((v: any) => v.metafields?.nodes?.some((m: any) => Boolean(m?.value)));

      if (matchedVariant) {
        resolvedBundleVariantId = matchedVariant.id;
        rawBundleMetafields = matchedVariant.metafields?.nodes || [];
      }
    }

    if (rawBundleMetafields.some((m) => Boolean(m?.value))) {
      const childGids = extractBundledVariantGids(rawBundleMetafields);
      const childVariantMap = new Map<string, AdminChildVariantNode>();

      if (childGids.length > 0) {
        // Fetch child variant images & live inventory in chunks of 50
        for (let i = 0; i < childGids.length; i += 50) {
          const chunk = childGids.slice(i, i + 50);
          const childRes = await axiosShopifyAdmin.post('', {
            query: ADMIN_BUNDLE_CHILD_VARIANTS_QUERY,
            variables: { ids: chunk },
          });
          const nodes: AdminChildVariantNode[] = childRes?.data?.data?.nodes || [];
          for (const node of nodes) {
            if (node?.id) {
              childVariantMap.set(node.id, node);
            }
          }
        }
      }

      bundleConfig = parseSimpleBundleData(resolvedBundleVariantId, rawBundleMetafields, childVariantMap);
    }
  } catch (error) {
    console.error('Error fetching bundle configuration:', error);
  }

  return { product, colorVariants, clubVariants, bundleBtn, specialVariants, bundleConfig };
}

async function loadDeferredData({ context, request, product }: Route.LoaderArgs & { product?: any }) {
  const url = new URL(request.url);
  const recommendedCursor = url.searchParams.get('recommendedCursor');

  const productType = product?.productType?.toLowerCase();
  const categoryVariant = product?.metafields?.find(
    (field: any) => field?.key === 'category_variant'
  )?.value;

  const identifiers = [categoryVariant, productType, product?.productType].filter(Boolean) as string[];
  const sanityCollection = await getBestSellersMapping(identifiers, product?.id);

  const collectionHandle = sanityCollection?.collectionHandle || null;

  let recommendedProducts;
  if (collectionHandle) {
    const response = await context.storefront.query(COLLECTION_PRODUCTS_PAGINATED_QUERY, {
      variables: {
        handle: collectionHandle,
        first: 15,
        after: recommendedCursor || undefined,
      },
    }).catch((err: Error) => {
      console.error('Error fetching collection products:', err);
      return null;
    });
    recommendedProducts = {
      products: response?.collection?.products || { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }
    };
  } else {
    recommendedProducts = await context.storefront.query(RECOMMENDED_PRODUCTS_QUERY, {
      variables: {
        first: 15,
        after: recommendedCursor || undefined,
      },
    }).catch(() => null);
  }

  const shippingDetails = await getShippingDetails();
  const showBestSellers = !!collectionHandle;
  return { recommendedProducts, shippingDetails, showBestSellers };
}
export default function Product() {
  const { product, colorVariants, clubVariants, recommendedProducts, shippingDetails, showBestSellers, bundleBtn, productDetails, yotpoData, url, publicStoreDomain, specialVariants, bundleConfig } = useLoaderData<typeof loader>();
  const nonce = useNonce();
  const location = useLocation();
  const rootData = useRouteLoaderData<RootLoader>('root');
  const pathPrefix = rootData?.selectedLocale?.pathPrefix || '';
  const navigate = useNavigate()
  const fetcher = useFetcher()
  // useEffect(() => {
  // if (!data) return
  // console.log("data.homePageData ", data.homePageData)
  // },[data])
  useEffect(() => {

    // console.log('color variants from shopify', colorVariants)
    // Debug metafields for Tracer product
    const isTracer = product.metafields?.some(
      (field: { key?: string; value?: string }) =>
        field?.key === 'category_variant' && field?.value === 'tracer'
    );
  }, [colorVariants, product])
  // const { product, recommendedProducts } = useLoaderData<typeof loader>();
  const selectedVariant = useOptimisticVariant(
    product.selectedOrFirstAvailableVariant,
    getAdjacentAndFirstAvailableVariants(product),
  );
  useSelectedOptionInUrlParam(selectedVariant.selectedOptions);
  const productOptions = getProductOptions({
    ...product,
    selectedOrFirstAvailableVariant: selectedVariant,
  });
  const { title, descriptionHtml, images } = product;
  // Memoize the image selection to prevent unnecessary re-renders
  const [selectedImage, setSelectedImage] = useState<ProductImageType | null>(null);
  // Handle image selection with proper object reference
  const handleImageSelect = useCallback((image: ProductImageType) => {
    setSelectedImage(prev => {
      // Only update if the image ID is different to prevent unnecessary re-renders
      if (!prev || prev.id !== image.id) {
        return { ...image }; // Return a new object to ensure state update
      }
      return prev;
    });
  }, []);
  // Initialize selected image when component mounts or variant changes
  useEffect(() => {
    const ogTagImage = product.og_tag_image?.reference?.image || (product.og_tag_image?.reference?.url ? { id: product.og_tag_image.reference.url, url: product.og_tag_image.reference.url, altText: product.og_tag_image.reference.altText } : null);
    const newSelectedImage = ogTagImage || selectedVariant?.image || (images?.nodes?.[0] as ProductImageType) || null;

    console.log('DEBUG: Image selection in component:', {
      ogTagImageExists: !!ogTagImage,
      selectedVariantImageExists: !!selectedVariant?.image,
      firstImageNodeExists: !!images?.nodes?.[0],
      finalNewSelectedImage: newSelectedImage
    });

    setSelectedImage(prev => {
      // Only update if the image ID is different to prevent unnecessary re-renders
      if (!prev || !newSelectedImage || (prev.id !== newSelectedImage.id && prev.url !== newSelectedImage.url)) {
        return newSelectedImage;
      }
      return prev;
    });
  }, [selectedVariant, images]);

  const price = parseFloat(selectedVariant?.price?.amount || '0');
  const { getBestDiscountForProduct } = useMembership();
  const productCollections = product.collections?.nodes?.map((c: any) => c.id) || [];
  const { percentage: productPercentage, amount: productAmount } = getBestDiscountForProduct(product.id, productCollections, price);

  let finalPrice = price;
  if (productAmount > 0) {
    finalPrice = Math.max(0, price - productAmount);
  } else if (productPercentage > 0) {
    finalPrice = price * (1 - productPercentage);
  }

  // Track page view event
  useEffect(() => {
    // Reset selected image when product changes
    if (product.images?.nodes?.[0]) {
      setSelectedImage(product.images.nodes[0] as ProductImageType);
    }

    //   window?.dataLayer?.push({
    //     event: "view_content",
    //     ecommerce: {
    //       value: product?.selectedOrFirstAvailableVariant?.price?.amount, //replace with product price
    //       currency: product?.selectedOrFirstAvailableVariant?.price?.currencyCode,
    //       items: [{
    //         item_name: product?.title,
    //         item_id: product?.id
    //       }]
    //     }
    //   });
    // }, [product.id]);
    if (typeof window !== 'undefined' && (window as any).fbq) {
      (window as any).fbq('track', 'ViewContent', {
        value: finalPrice.toFixed(2),
        currency: selectedVariant?.price?.currencyCode
      });
    }

    if (typeof window !== 'undefined' && (window as any)._learnq) {
      const item = {
        'ProductName': product.title,
        'ProductID': product.id,
        'SKU': selectedVariant?.sku,
        'Categories': product.collections?.nodes?.map((c: any) => c.title),
        'ImageURL': selectedVariant?.image?.url || product.featuredImage?.url,
        'URL': window.location.href,
        'Brand': product.vendor,
        'Price': selectedVariant?.price?.amount,
        'CompareAtPrice': selectedVariant?.compareAtPrice?.amount
      };
      (window as any)._learnq?.push(['track', 'Viewed Product', item]);
    }
  }, [product.id, finalPrice, selectedVariant?.id, selectedVariant?.price?.currencyCode]);
  // Format product type for display and URL
  const formatProductType = (type: string) => {
    if (!type) return { display: '', url: '' };
    // Handle special cases and formatting
    const formatted = type
      .split(/[\s_]+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
    // Create URL-friendly version
    const urlFriendly = type.toLowerCase().replace(/\s+/g, '-');
    return {
      display: formatted,
      url: urlFriendly
    };
  };
  const productType = formatProductType(product.productType || '');
  const handleBreadCrumbClick = () => {
    const handle = product?.metafields?.find((item: any) => item?.key === 'primary_collection_handle')
    if (!handle?.value) navigate(-1)
    try {
      fetcher.submit(
        { handle: handle.value },
        { method: "post", action: "/api/collection" }
      );
    } catch (error) {
      navigate(-1)
    }
  }
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.collection?.handle) {
      navigate(`/collections/${fetcher.data.collection.handle}`);
    }
  }, [fetcher.state, fetcher.data, navigate]);




  const canonicalUrl = buildCanonicalUrl(location.pathname);
  const productSchema = buildProductSchema({
    product,
    selectedVariant,
    canonicalUrl,
    yotpoData,
  });
  const breadcrumbSchema = buildProductBreadcrumbSchema({
    product,
    canonicalUrl,
    pathPrefix,
  });

  return (
    <div className="home w-full max-w-[2560px] mx-auto sm:px-4 lg:px-8 xl:px-12 2xl:px-16 3xl:px-24 4xl:px-32 pt-6">  {/* Breadcrumbs - Moved outside the main container */}
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(productSchema),
        }}
      />
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(breadcrumbSchema),
        }}
      />
      <div className="w-full max-w-[1600px] 2xl:max-w-[1800px] 3xl:max-w-[2000px] 4xl:max-w-[2200px] mx-auto mb-4 px-0 md:px-10">
        <div className="flex items-center text-gray-600">
          {productType.display && (
            <>
              <button
                onClick={handleBreadCrumbClick}
                className="cursor-pointer transition-colors text-gray-600"
              >
                {productType.display}
              </button>
              <ChevronRight className="text-gray-600" size={20} />
            </>
          )}
          <span className="text-gray-900 font-semibold line-clamp-1" title={title}>
            {title}
          </span>
        </div>
      </div>




      <div className="flex flex-col md:flex-row gap-8 2xl:gap-16 w-full max-w-[1440px] mx-auto pb-10 px-0 md:px-10 pt-2 justify-center items-center md:items-start">
        {/* Gallery - Let it take natural width */}
        <div className="md:sticky md:top-20 h-fit self-start w-full md:w-[55%]">
          {(() => {
            const existingImages = (images?.nodes || []) as ProductImageType[];
            const bundleFallbackImages: ProductImageType[] =
              existingImages.length === 0 && bundleConfig?.groups?.length
                ? Array.from(
                    new Map(
                      bundleConfig.groups
                        .flatMap((g) => g.choices)
                        .filter((c) => Boolean(c.imageUrl))
                        .map((c) => [
                          c.imageUrl as string,
                          {
                            id: c.variantId || (c.imageUrl as string),
                            url: c.imageUrl as string,
                            altText: c.imageAlt || c.productTitle || c.label,
                          },
                        ]),
                    ).values(),
                  )
                : [];
            const galleryImages =
              existingImages.length > 0 ? existingImages : bundleFallbackImages;

            return galleryImages.length > 0 ? (
              <ProductGallery
                images={galleryImages}
                selectedImage={selectedImage}
                onImageSelect={handleImageSelect}
                isAvailable={selectedVariant?.availableForSale}
                tags={product.tags}
                badge_colors={product?.metafields?.find((m: any) => m?.key === 'badge_colors')?.value}
              />
            ) : (
              <div className="bg-gray-100 aspect-square flex items-center justify-center rounded-lg">
                <span className="text-gray-400">No image available</span>
              </div>
            );
          })()}
        </div>

        {/* Form - Take remaining space */}
        <div className="flex flex-col items-start w-full md:w-[45%]">
          <Suspense fallback={
            <div className="w-full flex flex-col gap-4 animate-pulse">
              <div className="h-10 bg-gray-100 rounded"></div>
              <div className="h-20 bg-gray-100 rounded"></div>
              <div className="h-64 bg-gray-100 rounded"></div>
            </div>
          }>
            <Await resolve={productDetails}>
              {(resolvedProductDetails) => (
                <ProductForm
                  productOptions={productOptions}
                  selectedVariant={selectedVariant}
                  title={title}
                  description={descriptionHtml}
                  productType={product.productType}
                  productAccordions={resolvedProductDetails?.accordionItems || []}
                  colorVariants={colorVariants}
                  shippingDetails={shippingDetails}
                  currentProductId={product.id}
                  optionSubtext={resolvedProductDetails?.optionSubtext}
                  collectionIds={product.collections?.nodes?.map((c: any) => c.id) || []}
                  clubVariants={clubVariants}
                  bundleBtn={bundleBtn}
                  bundleConfig={bundleConfig}
                  product={product}
                  specialVariants={specialVariants}
                  selectedSpecialVariant={
                    specialVariants?.some((v: any) => v.handle === product?.handle) 
                      ? selectedVariant 
                      : null
                  }
                />
              )}
            </Await>
          </Suspense>
        </div>
      </div>



      {/* Spacer */}
      <div className="h-8"></div>
      {/* Product-specific sections */}
      <Suspense fallback={<div className="h-96 w-full animate-pulse bg-gray-50 flex items-center justify-center text-gray-400">Loading details...</div>}>
        <Await resolve={productDetails}>
          {(resolvedProductDetails) => {
            const productType = product.productType?.toLowerCase();
            // Check for Tracer product using metafield
            const isTracerProduct = product.metafields?.some(
              (field: { key?: string; value?: string }) =>
                field?.key === 'category_variant' && field?.value === 'tracer'
            );
            // Check for Towel Junior product using metafield
            const isTowelJuniorProduct = product.metafields?.some(
              (field: { key?: string; value?: string }) =>
                field?.key === 'category_variant' && field?.value === 'Towel Junior'
            );
            // Check for Divot Junior product using metafield
            const isDivotJuniorProduct = product.metafields?.some(
              (field: { key?: string; value?: string }) =>
                field?.key === 'category_variant' && field?.value === 'Divot Junior'
            );
            // Check for Junior Golf Ball product using metafield
            const isJuniorGolfBallProduct = product.metafields?.some(
              (field: { key?: string; value?: string }) =>
                field?.key === 'category_variant' && field?.value === 'Junior Ball'
            );
            const isJuniorCapProduct = product.metafields?.some(
              (field: { key?: string; value?: string }) =>
                field?.key === 'category_variant' && field?.value === 'Junior Cap'
            );
            const isBagProProduct = product.metafields?.some(
              (field: { key?: string; value?: string }) =>
                field?.key === 'category_variant' && field?.value === 'Bag Pro'
            );
            if (isTracerProduct) {
              return (
                <TracerProduct
                  product={product}
                  productDetails={resolvedProductDetails}
                  initialRecommended={recommendedProducts}
                  showBestSellers={showBestSellers}
                />
              );
            }
            if (isTowelJuniorProduct) {
              return (
                <TowelJuniorProduct
                  product={product}
                  productDetails={resolvedProductDetails}
                  initialRecommended={recommendedProducts}
                  showBestSellers={showBestSellers}
                />
              );
            }
            if (isDivotJuniorProduct) {
              return (
                <DivotJuniorProduct
                  product={product}
                  productDetails={resolvedProductDetails}
                  initialRecommended={recommendedProducts}
                  showBestSellers={showBestSellers}
                />
              );
            }
            if (isJuniorGolfBallProduct) {
              return (
                <JuniorGolfBallProduct
                  product={product}
                  productDetails={resolvedProductDetails}
                  initialRecommended={recommendedProducts}
                  showBestSellers={showBestSellers}
                />
              );
            }
            if (isJuniorCapProduct) {
              return (
                <JuniorCapProduct
                  product={product}
                  productDetails={resolvedProductDetails}
                  initialRecommended={recommendedProducts}
                  showBestSellers={showBestSellers}
                />
              );
            }
            if (isBagProProduct) {
              return (
                <BagProProduct
                  product={product}
                  productDetails={resolvedProductDetails}
                  initialRecommended={recommendedProducts}
                  showBestSellers={showBestSellers}
                />
              );
            }
            switch (productType) {
              /** 👇 Clothing category */
              case "polo":
              case "polos":
                return (
                  <PoloProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              case "shoes":
              case "headwear":
              case "glove":
              case "gloves":
              case "gloves men":
              case "gloves women":
              case "longsleeve":
                return (
                  <PoloProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              /** 👇 Golf club sets */
              case "golf club set":
              case "golf clubs":
              case "wedge":
              case "wedges":
              case "iron":
              case "irons":
                return (
                  <GolfClubSetProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              /** 👇 Golf bags */
              case "golf bag":
              case "golf bags":
                return (
                  <GolfBagProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              /** 👇 Caps */
              case "cap":
              case "caps":
                return (
                  <CapProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              /** 👇 Tees */
              case "tees":
                return (
                  <TeeProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              /** 👇 Rangefinder */
              case "rangefinder":
                return (
                  <RangefinderProduct
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              /** 👇 Divot Tool */
              case "divot tool":
              case "divot tools":
                return (
                  <DivotToolProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              /** 👇 Towels */
              case "towel":
              case "towels":
                return (
                  <TowelProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              /** 👇 Golf balls (main category) */
              case "golf balls":
                return (
                  <GolfBallProduct
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                    isGolfBallProduct={true}
                  />
                );
              case "beanie":
              case "beanies":
                return (
                  <BeaniesProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );

              case "blade putter":
              case "mallet putter":
              case "center mallet putter":
                return (
                  <PuttersProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                );
              case "drivers":
              case "hybrids":
              case "fairway woods":
                return (
                  <DriversProduct
                    product={product}
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={showBestSellers}
                  />
                )
              /** 👇 Default — fallback to golf balls layout */
              default:
                return (
                  <GolfBallProduct
                    productDetails={resolvedProductDetails}
                    initialRecommended={recommendedProducts}
                    showBestSellers={false}
                    isGolfBallProduct={false}
                  />
                );
            }
          }}
        </Await>
      </Suspense>
      {/* Customer Reviews Section (common for all products) */}
      {/* <CustomerReviews /> */}
      <Analytics.ProductView
        data={{
          products: [
            {
              id: product.id,
              title: product.title,
              price: finalPrice.toFixed(2),
              vendor: product.vendor,
              variantId: selectedVariant?.id || '',
              variantTitle: selectedVariant?.title || '',
              quantity: 1,
            },
          ],
        }}
      />
      {/* Yotpo Reviews Widget */}
      {/* <div className="w-full max-w-[1440px] mx-auto px-4 md:px-10 mt-12 mb-12"> */}
      <div className="yotpo-wrapper">
        <YotpoReviewWidget
          product={product}
          url={`https://${publicStoreDomain}/products/${product.handle}`}
          price={selectedVariant?.price?.amount || finalPrice.toFixed(2)}
          currency={selectedVariant?.price?.currencyCode || ''}
        />

      </div>
    </div>
  );
}