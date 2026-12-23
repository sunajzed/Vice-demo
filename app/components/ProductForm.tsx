import { useNavigate, useRouteLoaderData } from 'react-router';
import { type MappedProductOptions } from '@shopify/hydrogen';
import type {
  Maybe,
  ProductOptionValueSwatch,
} from '@shopify/hydrogen/storefront-api-types';
import { AddToCartButton } from './AddToCartButton';
import { useAside } from './Aside';
import { ProductPrice } from './ProductPrice';
import { QuantitySelector } from './QuantitySelector';
import { ShippingInfo } from './ShippingInfo';
import { ProductDetailsAccordions } from './ProductDetailsAccordions';
import type { ProductFragment } from 'storefrontapi.generated';
import { useState, useEffect, forwardRef } from 'react';
import type { AccordionItem } from '~/lib/sanity/products';
import type { ClubVariant, UIColorVariant } from '~/lib/shopify/product-queries';
import ColorVariant from './Product/ColorVariant';
import VariantGroup from './Product/VariantGroup';
import { BundleSelector } from './Product/BundleSelector';
import type { BundleConfig } from '~/lib/shopify/bundle';
import type { ShippingDetails } from '~/lib/sanity/home';
import { AedIcon } from './ui/AedIcon';
import ProductCustomization from './basic/ProductCustomization';
import { useMembership } from '~/hooks/useMembership';
import { YotpoRating } from './yopto/YotpoRating';
import { Truck } from 'lucide-react';
import { hasPreOrderTag } from '~/lib/preorder';

export type ProductFormProps = {
  productOptions: MappedProductOptions[];
  selectedVariant: ProductFragment['selectedOrFirstAvailableVariant'];
  title: string;
  description: string;
  productType?: string;
  productAccordions: AccordionItem[];
  colorVariants?: UIColorVariant[];
  shippingDetails?: ShippingDetails | null;
  clubVariants?: ClubVariant[];
  currentProductId: string;
  collectionIds?: string[];
  bundleBtn: {
    text: string;
    handle: string;
  } | null;
  sessionDiscount?: any;
  product: any;
  optionSubtext?: {
    text?: string;
    color?: string;
    size?: string;
  };
  specialVariants?: UIColorVariant[];
  selectedSpecialVariant?: any;
  bundleConfig?: BundleConfig | null;
};

export const ProductForm = forwardRef<HTMLDivElement, ProductFormProps>(({
  productOptions,
  selectedVariant,
  title,
  description,
  productType,
  productAccordions,
  colorVariants,
  shippingDetails,
  clubVariants,
  currentProductId,
  bundleBtn,
  collectionIds,
  sessionDiscount,
  product,
  optionSubtext,
  specialVariants,
  selectedSpecialVariant,
  bundleConfig,
}, ref) => {
  const originalUnitPrice = parseFloat(selectedVariant?.price?.amount || '0');

  // Unique Pre-order detection & delivery information per product
  const isPreOrder = Boolean(
    product?.metafields?.some(
      (m: any) => m?.key === 'is_preorder' && (m?.value === 'true' || m?.value === true || m?.value === '1')
    ) ||
    hasPreOrderTag(product?.tags)
  );

  const preorderShippingText =
    product?.metafields?.find((m: any) => m?.key === 'preorder_shipping_text')?.value ||
    'Pre-order. Dispatch date to be confirmed.';

  const { getBestDiscountForProduct } = useMembership();
  const { percentage: productPercentage, amount: productAmount } = getBestDiscountForProduct(currentProductId, collectionIds, originalUnitPrice);

  const navigate = useNavigate();
  const { open } = useAside();

  const rootData = useRouteLoaderData<any>('root');
  const [cartData, setCartData] = useState<any>(null);

  useEffect(() => {
    if (rootData?.cart) {
      Promise.resolve(rootData.cart)
        .then((resolvedCart) => {
          setCartData(resolvedCart);
        })
        .catch((err) => {
          console.error('Error resolving cart in ProductForm:', err);
        });
    }
  }, [rootData?.cart]);

  const cartLine = cartData?.lines?.nodes?.find(
    (node: any) => node.merchandise?.id === selectedVariant?.id
  );
  const quantityInCart = cartLine?.quantity || 0;

  const automaticDiscounts = rootData?.automaticDiscounts || [];

  const applicableDiscounts = automaticDiscounts.filter((d: any) => {
    const isEligibleProduct = d.eligibleProducts?.includes(currentProductId);
    const isEligibleCollection = collectionIds?.some((id: string) => d.eligibleCollections?.includes(id));
    return d.appliesToAll || isEligibleProduct || isEligibleCollection;
  });

  const getInitialTier = () => {
    let tiers = [1];
    const rawAvailableQty = typeof (selectedVariant as any)?.quantityAvailable === 'number' && (selectedVariant as any).quantityAvailable > 0
      ? (selectedVariant as any).quantityAvailable
      : Infinity;
    const availableQty = Math.max(0, rawAvailableQty - quantityInCart);
    applicableDiscounts.forEach((d: any) => {
      if (d.minQuantity && d.minQuantity > 1 && !tiers.includes(d.minQuantity) && d.minQuantity <= availableQty) {
        tiers.push(d.minQuantity);
      }
    });
    return Math.max(...tiers);
  };

  const [quantity, setQuantity] = useState(getInitialTier);
  const [selectedTier, setSelectedTier] = useState(() => getInitialTier().toString());
  const totalQuantityDozens = selectedTier === 'custom' ? quantity : parseInt(selectedTier);
  const [prevProductId, setPrevProductId] = useState(currentProductId);
  const [selectedBundleOptions, setSelectedBundleOptions] = useState<Record<string, string>>({});

  useEffect(() => {
    setSelectedBundleOptions({});
  }, [currentProductId, selectedVariant?.id]);

  const bundleGroups = bundleConfig?.groups || [];
  const isBundle = bundleGroups.length > 0;
  const missingBundleGroups = isBundle
    ? bundleGroups.filter((group) => !selectedBundleOptions[group.name])
    : [];
  const hasUnavailableBundleSelection = isBundle
    ? bundleGroups.some((group) => {
        const selectedLabel = selectedBundleOptions[group.name];
        if (!selectedLabel) return false;
        const choice = group.choices.find((c) => c.label === selectedLabel);
        return !choice || !choice.availableForSale;
      })
    : false;
  const isBundleSelectionComplete =
    !isBundle || (missingBundleGroups.length === 0 && !hasUnavailableBundleSelection);

  const cartAttributes: Array<{ key: string; value: string }> = [
    ...(isPreOrder
      ? [
          { key: '_is_preorder', value: 'true' },
          { key: 'Pre-Order Dispatch', value: preorderShippingText },
        ]
      : []),
    ...(isBundle && isBundleSelectionComplete
      ? [
          {
            key: '_bundle_selection',
            value: bundleGroups
              .map((group) => selectedBundleOptions[group.name])
              .join(' <> '),
          },
          ...bundleGroups.map((group) => ({
            key: group.name,
            value: selectedBundleOptions[group.name],
          })),
        ]
      : []),
  ];

  useEffect(() => {
    if (prevProductId !== currentProductId) {
      const defaultTier = getInitialTier();
      setQuantity(defaultTier);
      setSelectedTier(defaultTier.toString());
      setPrevProductId(currentProductId);
    } else {
      const rawAvailableQty = typeof (selectedVariant as any)?.quantityAvailable === 'number' && (selectedVariant as any).quantityAvailable > 0
        ? (selectedVariant as any).quantityAvailable
        : Infinity;
      const availableQty = Math.max(0, rawAvailableQty - quantityInCart);

      let tiers = [1];
      applicableDiscounts.forEach((d: any) => {
        if (d.minQuantity && d.minQuantity > 1 && !tiers.includes(d.minQuantity) && d.minQuantity <= availableQty) {
          tiers.push(d.minQuantity);
        }
      });

      const currentQty = selectedTier === 'custom' ? quantity : parseInt(selectedTier);

      if (currentQty > availableQty) {
        const cappedQty = availableQty === Infinity ? 1 : Math.max(availableQty > 0 ? 1 : 0, availableQty);
        if (tiers.includes(cappedQty)) {
          setSelectedTier(cappedQty.toString());
          setQuantity(cappedQty);
        } else {
          setSelectedTier('custom');
          setQuantity(cappedQty);
        }
      }
    }
  }, [selectedVariant?.id, currentProductId, quantityInCart]);

  // 1. Calculate price with membership discount
  let membershipPrice = originalUnitPrice;
  if (productAmount > 0) {
    membershipPrice = Math.max(0, originalUnitPrice - productAmount);
  } else if (productPercentage > 0) {
    membershipPrice = originalUnitPrice * (1 - productPercentage);
  }

  // 2. Calculate price with session discount (starting from original price)
  let sessionPrice = originalUnitPrice;
  let isSessionEligible = false;
  if (sessionDiscount) {
    const isEligibleProduct = sessionDiscount.products?.includes(currentProductId);
    const isEligibleCollection = collectionIds?.some((id: string) => sessionDiscount.collections?.includes(id));

    if (sessionDiscount.appliesToAll || isEligibleProduct || isEligibleCollection) {
      isSessionEligible = true;
      if (sessionDiscount.percentage) {
        sessionPrice = originalUnitPrice * (1 - sessionDiscount.percentage);
      } else if (sessionDiscount.amount) {
        sessionPrice = Math.max(0, originalUnitPrice - parseFloat(sessionDiscount.amount.amount));
      }
    }
  }

  // 3. Choose the best price (lowest) for the user
  const unitPriceAmount = Math.min(membershipPrice, sessionPrice);

  // 4. Show strikethrough if any discount is better than original or if Shopify has one
  let unitCompareAmount = parseFloat(selectedVariant?.compareAtPrice?.amount || '0');
  if (unitPriceAmount < originalUnitPrice) {
    unitCompareAmount = originalUnitPrice;
  }

  const getBestPriceForQuantity = (qty: number) => {
    let bestTotal = unitPriceAmount * qty;
    for (const d of applicableDiscounts) {
      if (d.minQuantity && qty >= d.minQuantity) {
        let total = originalUnitPrice * qty;
        if (d.percentage) {
           total = total * (1 - d.percentage);
        } else if (d.amount) {
           let itemDiscount = d.amount;
           const discountCurrency = d.currencyCode;
           const activeCurrency = selectedVariant?.price?.currencyCode;
           const adminBasePrice = d.productPrices?.[product.id];

           if (discountCurrency && activeCurrency && activeCurrency !== discountCurrency && adminBasePrice) {
             itemDiscount = originalUnitPrice * (d.amount / adminBasePrice);
           }
           if (d.appliesOnEachItem) {
               total = Math.max(0, originalUnitPrice - itemDiscount) * qty;
           } else {
               total = Math.max(0, total - itemDiscount);
           }
        }
        if (total < bestTotal) bestTotal = total;
      }
    }
    return bestTotal;
  };

  const totalPriceAmount = getBestPriceForQuantity(totalQuantityDozens);
  const baseUnitCompare = unitCompareAmount > 0 ? unitCompareAmount : originalUnitPrice;
  const totalCompareAmount = baseUnitCompare * totalQuantityDozens;
  const currencyCode = selectedVariant?.price?.currencyCode || rootData?.selectedLocale?.currency || '';

  const displayQuantity = Math.max(1, totalQuantityDozens);
  const displayPriceAmount = getBestPriceForQuantity(displayQuantity);
  const displayCompareAmount = baseUnitCompare * displayQuantity;
  const showCompare = (unitCompareAmount > 0 && unitCompareAmount > unitPriceAmount) || displayPriceAmount < (originalUnitPrice * displayQuantity);

  const formatPrice = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'decimal',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  let hasVolumeDiscount = false;
  applicableDiscounts.forEach((d: any) => {
    if (d.minQuantity && d.minQuantity > 1) {
      hasVolumeDiscount = true;
    }
  });

  const rawAvailableQty = typeof (selectedVariant as any)?.quantityAvailable === 'number' && (selectedVariant as any).quantityAvailable > 0
    ? (selectedVariant as any).quantityAvailable
    : Infinity;
  const isMaxQuantityReached = rawAvailableQty !== Infinity && quantityInCart >= rawAvailableQty;

  let tierQuantities: number[] = [];
  if (hasVolumeDiscount) {
    const availableQty = Math.max(0, rawAvailableQty - quantityInCart);
    if (1 <= availableQty) {
      tierQuantities.push(1);
    }
    applicableDiscounts.forEach((d: any) => {
      if (d.minQuantity && d.minQuantity > 1 && !tierQuantities.includes(d.minQuantity) && d.minQuantity <= availableQty) {
        tierQuantities.push(d.minQuantity);
      }
    });
  }
  tierQuantities.sort((a, b) => a - b);

  const isGolfBall = productType?.toLowerCase().includes('ball') || false;
  const getUnitLabel = (qty: number) => {
    if (isGolfBall) return 'dozen';
    return '';
  };

  const pricingTiers = tierQuantities.map(qty => {
    const price = getBestPriceForQuantity(qty);
    const unitPrice = price / qty;
    
    // Compare against the base 1-dozen price for volume discount visualization
    const baseUnitPrice = getBestPriceForQuantity(1);
    const oldPriceTotal = baseUnitPrice * qty;
    
    const unitLabel = getUnitLabel(qty);
    const labelString = unitLabel ? `${qty} ${unitLabel}` : `${qty}`;
    
    return {
      key: qty.toString(),
      label: labelString,
      price: formatPrice(price),
      oldPrice: oldPriceTotal > price ? formatPrice(oldPriceTotal) : undefined,
      unitPrice: formatPrice(unitPrice),
      oldUnitPrice: baseUnitPrice > unitPrice ? formatPrice(baseUnitPrice) : undefined
    };
  });

  const handleCustomQuantity = (q: number) => {
    const availableQty = Math.max(0, rawAvailableQty - quantityInCart);
    const newQuantity = Math.min(availableQty, Math.max(availableQty > 0 ? 1 : 0, q));
    setQuantity(newQuantity);
    
    // Check if the new quantity matches any available Dozen tier
    const matchingTier = pricingTiers.find(tier => parseInt(tier.key) === newQuantity);
    
    if (matchingTier) {
      setSelectedTier(matchingTier.key);
    } else {
      setSelectedTier('custom');
    }
  };
  const handleAddToCart = () => {
    // window?.dataLayer?.push({
    //   event: "add_to_cart",
    //   ecommerce: {
    //     value: totalPriceAmount,
    //     currency: currencyCode
    //   }
    // });
    // open('cart');

    if (typeof window !== 'undefined' && (window as any).fbq) {
      console.log('FB Pixel fired', {
        currency: currencyCode,
        value: totalPriceAmount,
        content_ids: [currentProductId],   // REQUIRED for proper tracking
        content_name: title,
        content_type: 'product'
      });

      // (window as any).fbq('track', 'AddToCart', {
      //   value: totalPriceAmount,
      //   currency: currencyCode
      // });
      (window as any).fbq('track', 'AddToCart', {
        currency: currencyCode,
        value: totalPriceAmount,
        content_ids: [currentProductId],   // REQUIRED for proper tracking
        content_name: title,
        content_type: 'product'
      });
    }

    if (typeof window !== 'undefined' && (window as any)._learnq) {
      const item = {
        'ProductName': title,
        'ProductID': currentProductId,
        'SKU': selectedVariant?.sku,
        'ImageURL': selectedVariant?.image?.url,
        'URL': window.location.href,
        'Price': unitPriceAmount,
        'Quantity': totalQuantityDozens,
        'Value': totalPriceAmount
      };
      (window as any)._learnq?.push(['track', 'Added to Cart', item]);
    }
    open('cart');
  };
  const getProductCustomizationStyleType = (productType: string | undefined): 'drivers' | 'club' | 'default' => {
    const DRIVER_TYPES = ['drivers', 'hybrids', 'fairway woods', 'mallet putter', 'blade putter', 'center mallet putter'];
    const CLUB_TYPES = ['golf club set', 'golf clubs', 'wedges', 'irons', 'drivers'];
    const type = productType?.toLowerCase() || '';
    if (DRIVER_TYPES.some(t => type.includes(t))) {
      return 'drivers';
    }

    if (CLUB_TYPES.some(t => type.includes(t))) {
      return 'club';
    }

    return 'default';
  };

  // Check if quantity selector should be shown for the product type
  const shouldShowQuantitySelector = (productType: string | undefined): boolean => {
    const typesWithoutQuantity = [
      'irons',
      'wedges',
      'blade putter',
      'mallet putter',
      'center mallet putter',
      'fairway woods',
      'hybrids',
      'drivers'
    ];

    const type = productType?.toLowerCase() || '';
    return !typesWithoutQuantity.some(t => type.includes(t));
  };

  const handleBundleBtnClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    navigate(`/products/${bundleBtn?.handle}`);
  };

  return (
    <div
      ref={ref}
      // REMOVED: max-width constraints, KEEP: width 100%
      // ADDED: Some padding for better spacing on larger screens
      className="product-form py-4 md:py-5 w-full"
    >
      {/* Product Title and Category */}
      <div 
        className="mb-4"
        style={{ padding: 0, minHeight: 0, height: 'max-content', overflow: 'hidden' }}
      >
        <h1 
          className="text-[32px] md:text-[36px] font-bold text-gray-900 m-0 p-0 leading-none tracking-tight block"
          style={{ padding: 0, margin: 0, lineHeight: 1 }}
        >
          {title?.trim()}
        </h1>
        {productType && (
          <span 
            className="text-[15px] text-gray-500 font-medium m-0 p-0 block mt-2"
            style={{ padding: 0, margin: 0, marginTop: '8px', lineHeight: 1.2 }}
          >
            {productType?.trim()}
          </span>
        )}
      </div>

      {/* Product Price */}
      <div className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1">
        {showCompare ? (
          <>
            <span className="text-xl font-bold text-[#e32619] flex items-center">
              <AedIcon className="w-4 h-4 mr-0.5" currency={currencyCode} />
              {new Intl.NumberFormat('en-US', { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(displayPriceAmount)}
            </span>
            <s className="text-[17px] text-gray-500 line-through flex items-center">
              <AedIcon className="w-3.5 h-3.5 mr-0.5" currency={currencyCode} />
              {new Intl.NumberFormat('en-US', { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(displayCompareAmount)}
            </s>
            {displayQuantity > 1 ? (
              <span className="text-[15px] font-medium text-gray-600 flex items-center">
                (<AedIcon className="w-3 h-3 mr-0.5" currency={currencyCode} />
                {new Intl.NumberFormat('en-US', { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(displayPriceAmount / displayQuantity)}
                /{isGolfBall ? 'dozen' : 'unit'})
              </span>
            ) : (
              <span className="text-sm text-emerald-600 font-medium flex items-center">
                (Save <AedIcon className="w-3 h-3 mx-0.5" currency={currencyCode} /> {(displayCompareAmount - displayPriceAmount).toFixed(2)})
              </span>
            )}
          </>
        ) : (
          <span className="text-xl font-bold text-gray-900 flex items-center">
            <AedIcon className="w-4 h-4 mr-0.5" currency={currencyCode} />
            {new Intl.NumberFormat('en-US', { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(displayPriceAmount)}
          </span>
        )}
      </div>

      <YotpoRating
        productId={product.id.split('/')[product.id.split('/').length - 1]}
      />

      {/* Product Description */}
      {description && (
        <div
          className="product-description mb-6 text-gray-600 text-sm"
          dangerouslySetInnerHTML={{ __html: description }}
        />
      )}

      {/* Color Variants Section */}
      {colorVariants && colorVariants.length > 0 && (
        <>
          {(specialVariants?.length || productType?.toLowerCase() === 'golf balls') ? (
            <VariantGroup
              productType={productType?.toLowerCase()}
              colorVariants={colorVariants}
              selectedVariant={selectedVariant}
            />
          ) : (
            <ColorVariant
              productType={productType?.toLowerCase()}
              colorVariants={colorVariants}
              selectedVariant={selectedVariant}
            />
          )}
        </>
      )}

      {specialVariants && specialVariants.length > 0 && (
        <ColorVariant
          productType={productType?.toLowerCase()}
          colorVariants={specialVariants}
          selectedVariant={selectedSpecialVariant}
          label="Special & Limited Editions"
        />
      )}

      {<ProductCustomization
        productOptions={productOptions}
        styling={getProductCustomizationStyleType(productType)}
        clubVariants={clubVariants}
        currentProductId={currentProductId}
        optionSubtext={optionSubtext}
      />
      }

      {isBundle && (
        <BundleSelector
          groups={bundleGroups}
          selectedOptions={selectedBundleOptions}
          onSelectOption={(groupName, choiceLabel) => {
            setSelectedBundleOptions((prev) => ({
              ...prev,
              [groupName]: choiceLabel,
            }));
          }}
        />
      )}

      {/* Fallback Option Subtext for products without a 'size' option */}
      {!productOptions?.some(opt => opt.name?.toLowerCase().includes('size')) && optionSubtext?.text && (
        <div className="product-form-container">
          <p 
            className="text-sm font-medium text-gray-900 mb-3"
            style={{
              color: optionSubtext.color || undefined,
              fontSize: optionSubtext.size || undefined
            }}
          >
            {optionSubtext.text}
          </p>
        </div>
      )}

      {/* Quantity Selector - Only show for products that need quantity selection */}
      {shouldShowQuantitySelector(productType) && (
        <div className="mb-6">
          <QuantitySelector
            selectedTier={selectedTier}
            setSelectedTier={(tier) => {
              setSelectedTier(tier);
              if (tier !== 'custom') {
                setQuantity(parseInt(tier));
              }
            }}
            quantity={quantity}
            setQuantity={handleCustomQuantity}
            pricingTiers={pricingTiers}
            unitPrice={unitPriceAmount}
            currencyCode={currencyCode}
            quantityAvailable={
              rawAvailableQty !== Infinity
                ? Math.max(0, rawAvailableQty - quantityInCart)
                : undefined
            }
          />
        </div>
      )}

      {/* bundleBtn && (
        <div className="mb-6 md:max-w-[399px]">
          <button
            className="w-full cursor-pointer bg-white text-black border border-black py-4 px-6 rounded-full font-medium text-base transition-all duration-300"
            onClick={(e) => handleBundleBtnClick(e)}
          >
            {bundleBtn?.text || 'not text'}
          </button>
        </div>
      ) */}

      {/* Add to Cart Button */}
      <div className="mb-6">
        <AddToCartButton
          disabled={!selectedVariant || !selectedVariant.availableForSale || isMaxQuantityReached || totalQuantityDozens <= 0 || !isBundleSelectionComplete}
          onClick={handleAddToCart}
          lines={
            selectedVariant && selectedVariant.availableForSale && totalQuantityDozens > 0 && isBundleSelectionComplete
              ? [
                {
                  merchandiseId: selectedVariant.id,
                  quantity: totalQuantityDozens,
                  attributes: cartAttributes.length > 0 ? cartAttributes : undefined,
                  selectedVariant: {
                    ...selectedVariant,
                    product: {
                      id: currentProductId || product?.id,
                      handle: product?.handle,
                      title: title || product?.title,
                      collections: product?.collections,
                      featuredImage: product?.featuredImage || selectedVariant?.image,
                    },
                  } as any,
                },
              ]
              : []
          }
        >
          {!selectedVariant || !selectedVariant.availableForSale ? (
            isPreOrder ? 'Pre-Order Sold Out' : 'Out of stock'
          ) : isMaxQuantityReached || totalQuantityDozens <= 0 ? (
            'Max quantity in cart reached'
          ) : missingBundleGroups.length > 0 ? (
            `Select ${missingBundleGroups.map((g) => g.name).join(', ')}`
          ) : hasUnavailableBundleSelection ? (
            'Selected option out of stock'
          ) : (
            <span className="flex items-center justify-center gap-1">
              {isPreOrder ? 'Pre-Order' : 'Add to Cart'} • <AedIcon className="w-3 h-3 text-white" currency={currencyCode} />
              {new Intl.NumberFormat('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              }).format(totalPriceAmount)}
            </span>
          )}
        </AddToCartButton>

        {isPreOrder && (
          <div className="flex items-center gap-2.5 mt-3 p-3 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-800">
            <Truck className="w-4 h-4 text-gray-600 flex-shrink-0" />
            <span className="font-medium">{preorderShippingText}</span>
          </div>
        )}
      </div>

      {/* Shipping Info - Only for in-stock products; pre-orders use the dedicated delivery pill above */}
      {shippingDetails && !isPreOrder && (
        <div className="mb-6">
          <ShippingInfo shippingDetails={shippingDetails} />
        </div>
      )}

      {/* Details Accordions */}
      <ProductDetailsAccordions accordions={productAccordions} />
    </div>
  );
});
function ProductOptionSwatch({
  swatch,
  name,
}: {
  swatch?: Maybe<ProductOptionValueSwatch> | undefined;
  name: string;
}) {
  const image = swatch?.image?.previewImage?.url;
  const color = swatch?.color;
  if (!image && !color) return <span className="text-sm font-medium">{name}</span>;
  return (
    <div
      aria-label={name}
      className="product-option-label-swatch w-full aspect-square flex items-center justify-center"
      style={{
        backgroundColor: color || 'transparent',
      }}
    >
      {!!image && <img src={image} alt={name} className="w-full h-full object-cover" />}
    </div>
  );
}