import { useState, useEffect, useRef } from 'react';
import type { CartLineUpdateInput } from '@shopify/hydrogen/storefront-api-types';
import type { CartLayout } from '~/types/cart';
import { CartForm, Image, type OptimisticCartLine } from '@shopify/hydrogen';
import { useVariantUrl } from '~/lib/variants';
import { Link, useFetcher, useRouteLoaderData } from 'react-router';
import { ProductPrice } from './ProductPrice';
import { useAside } from './Aside';
import type { CartApiQueryFragment } from 'storefrontapi.generated';
import { useMembership } from '~/hooks/useMembership';
import { hasPreOrderTag } from '~/lib/preorder';

type CartLine = OptimisticCartLine<CartApiQueryFragment>;

export function CartLineItem({
  layout,
  line,
}: {
  layout: CartLayout;
  line: CartLine;
}) {
  const { id, merchandise } = line;
  const product = (merchandise as any)?.product;
  const title = merchandise?.title || product?.title || 'Product';
  const image = merchandise?.image || product?.featuredImage;
  const selectedOptions = merchandise?.selectedOptions || [];
  const lineItemUrl = useVariantUrl(product?.handle || '', selectedOptions);
  const { close } = useAside();
  const { getBestDiscountForProduct } = useMembership();

  return (
    <li key={id} className="cart-line group flex gap-4 py-6 transition-colors duration-200 px-4 rounded-lg">
      {image && (
        <Link
          to={lineItemUrl}
          onClick={() => layout === 'aside' && close()}
          className="shrink-0 w-20 h-20  overflow-hidden rounded-sm border border-[#f0f0f0] transition-transform duration-200"
          style={{ textDecoration: 'none' }}
        >
          <Image
            alt={title}
            aspectRatio="1/1"
            data={image}
            className="h-full w-full object-cover object-center"
            loading="lazy"
          />
        </Link>
      )}

      <div className="flex-1 min-w-0">
        <div className="flex flex-col h-full">
          <div className="flex justify-between items-start gap-4">
            <div className="flex-1 min-w-0">
              <Link
                prefetch="intent"
                to={lineItemUrl}
                className="text-lg font-semibold text-gray-900 hover:text-indigo-600 transition-colors duration-200 line-clamp-2"
                onClick={() => layout === 'aside' && close()}
                style={{ textDecoration: 'none' }}
              >
                {product?.title || title}
              </Link>

              {(() => {
                const displayAttributes = (line.attributes || []).filter(
                  (attr) =>
                    attr?.key &&
                    attr?.value &&
                    !attr.key.startsWith('_') &&
                    attr.key !== 'Pre-Order Dispatch'
                );
                const visibleOptions = selectedOptions.filter(
                  (option) =>
                    !(
                      displayAttributes.length > 0 &&
                      option.name === 'Title' &&
                      option.value === 'Default Title'
                    )
                );

                return (
                  <>
                    {visibleOptions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {visibleOptions.map((option) => (
                          <span
                            key={option.name}
                            className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-800"
                          >
                            {option.name}: {option.value}
                          </span>
                        ))}
                      </div>
                    )}

                    {displayAttributes.length > 0 && (
                      <div className="mt-2 flex flex-col gap-1">
                        {displayAttributes.map((attr) => (
                          <span
                            key={attr.key}
                            className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-gray-100 text-gray-800 w-fit"
                          >
                            <span className="font-semibold mr-1">{attr.key}:</span> {attr.value}
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}

              {/* Unique Pre-Order Indicator per Product */}
              {(() => {
                const isPreOrder = Boolean(
                  line.attributes?.some(
                    (attr) => attr.key === '_is_preorder' && (attr.value === 'true' || attr.value === '1')
                  ) ||
                  hasPreOrderTag((product as any)?.tags)
                );
                const preOrderDispatch = line.attributes?.find(
                  (attr) => attr.key === 'Pre-Order Dispatch'
                )?.value || 'Pre-order. Dispatch date to be confirmed.';

                if (!isPreOrder) return null;

                return (
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap flex-shrink-0">
                      Pre-Order
                    </span>
                    <span className="text-[11px] text-gray-500 font-medium leading-snug">
                      {preOrderDispatch}
                    </span>
                  </div>
                );
              })()}
            </div>

            <div className="text-right">
              <div className="text-lg font-bold text-gray-900">
                <ProductPrice
                  price={(() => {
                    const cost = line?.cost;
                    if (!cost) return undefined;

                    const basePrice = parseFloat(cost.amountPerQuantity?.amount || merchandise?.price?.amount || '0');
                    const productCollections = product?.collections?.nodes?.map((c: any) => c.id) || [];
                    const { percentage, amount } = product?.id
                      ? getBestDiscountForProduct(product.id, productCollections, basePrice)
                      : { percentage: 0, amount: 0 };

                    // If Shopify Backend already applied a discount, use it natively
                    if (parseFloat(cost.totalAmount?.amount || '0') < basePrice * line.quantity) {
                      return cost.totalAmount;
                    }

                    // Otherwise, manually apply our frontend member discount to the price
                    if (amount > 0) {
                      const newTotal = Math.max(0, (basePrice - amount) * line.quantity);
                      return { amount: String(newTotal), currencyCode: cost.totalAmount.currencyCode };
                    } else if (percentage > 0) {
                      const newTotal = basePrice * (1 - percentage) * line.quantity;
                      return { amount: String(newTotal), currencyCode: cost.totalAmount.currencyCode };
                    }

                    return cost.totalAmount;
                  })()}
                  compareAtPrice={(() => {
                    const cost = line?.cost;
                    if (!cost) return null;

                    const discountAllocations = (line as any).discountAllocations;
                    const discountSum = discountAllocations?.reduce((acc: number, discount: any) =>
                      acc + parseFloat(discount.discountedAmount.amount), 0) || 0;

                    const basePrice = parseFloat(cost.amountPerQuantity?.amount || merchandise?.price?.amount || '0');
                    const productCollections = product?.collections?.nodes?.map((c: any) => c.id) || [];
                    const { percentage, amount } = product?.id
                      ? getBestDiscountForProduct(product.id, productCollections, basePrice)
                      : { percentage: 0, amount: 0 };

                    if (cost.compareAtAmountPerQuantity?.amount &&
                      cost.totalAmount?.amount !== cost.compareAtAmountPerQuantity.amount) {
                      return {
                        amount: String(Number(cost.compareAtAmountPerQuantity.amount) * line.quantity),
                        currencyCode: cost.compareAtAmountPerQuantity.currencyCode,
                      };
                    }

                    if (discountSum > 0 && cost.totalAmount) {
                      return {
                        amount: String(parseFloat(cost.totalAmount.amount) + discountSum),
                        currencyCode: cost.totalAmount.currencyCode,
                      };
                    }

                    // If frontend member discount is active, use amountPerQuantity as compareAt
                    if ((amount > 0 || percentage > 0) && parseFloat(cost.totalAmount?.amount || '0') >= basePrice * line.quantity) {
                      return {
                        amount: String(basePrice * line.quantity),
                        currencyCode: cost.amountPerQuantity?.currencyCode || cost.totalAmount?.currencyCode
                      };
                    }

                    if (merchandise?.compareAtPrice) {
                      return {
                        amount: String(Number(merchandise.compareAtPrice.amount) * line.quantity),
                        currencyCode: merchandise.compareAtPrice.currencyCode,
                      };
                    }

                    if (merchandise.price && cost.amountPerQuantity &&
                      parseFloat(merchandise.price.amount) > parseFloat(cost.amountPerQuantity.amount)) {
                      return {
                        amount: String(Number(merchandise.price.amount) * line.quantity),
                        currencyCode: merchandise.price.currencyCode,
                      };
                    }

                    return null;
                  })()}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-4">
            <CartLineQuantity line={line} />
            <CartLineRemoveButton lineIds={[id]} disabled={!!line.isOptimistic} />
          </div>
        </div>
      </div>
    </li>
  );
}

function CartLineQuantity({ line }: { line: CartLine }) {
  if (!line || typeof line?.quantity === 'undefined') return null;
  const { id: lineId, quantity } = line;

  const rootData = useRouteLoaderData<any>('root');
  const pathPrefix = rootData?.selectedLocale?.pathPrefix || '';
  const fetcherKey = getUpdateKey([lineId]);
  const fetcher = useFetcher({ key: fetcherKey });

  const quantityAvailable = (line.merchandise as any)?.quantityAvailable;
  const maxQty = typeof quantityAvailable === 'number' && quantityAvailable > 0 ? quantityAvailable : Infinity;

  const [displayQuantity, setDisplayQuantity] = useState(quantity);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const targetQuantityRef = useRef(quantity);

  // Synchronize targetQuantityRef with displayQuantity
  targetQuantityRef.current = displayQuantity;

  // Whenever the server/cart updates quantity and we are not debouncing, sync displayQuantity
  useEffect(() => {
    if (!debounceTimerRef.current && fetcher.state === 'idle') {
      setDisplayQuantity(quantity);
    }
  }, [quantity, fetcher.state]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleQuantityChange = (nextQty: number) => {
    const clampedQty = Math.max(1, Math.min(maxQty, nextQty));
    if (clampedQty === displayQuantity) return;

    setDisplayQuantity(clampedQty);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const targetQty = targetQuantityRef.current;

      if (targetQty !== quantity) {
        const formData = new FormData();
        formData.set(
          CartForm.INPUT_NAME,
          JSON.stringify({
            action: CartForm.ACTIONS.LinesUpdate,
            inputs: {
              lines: [{ id: lineId, quantity: targetQty }],
            },
          }),
        );
        fetcher.submit(formData, {
          method: 'POST',
          action: `${pathPrefix}/cart`,
        });
      }
    }, 300);
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="w-6 h-6 rounded-full flex items-center justify-center bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
        aria-label="Decrease quantity"
        disabled={displayQuantity <= 1}
        onClick={() => handleQuantityChange(displayQuantity - 1)}
      >
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
        </svg>
      </button>

      <span className="w-6 text-center text-sm font-medium text-gray-900">
        {displayQuantity}
      </span>

      <button
        type="button"
        className="w-6 h-6 rounded-full flex items-center justify-center bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
        aria-label="Increase quantity"
        disabled={displayQuantity >= maxQty}
        onClick={() => handleQuantityChange(displayQuantity + 1)}
      >
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
      </button>
    </div>
  );
}

function CartLineRemoveButton({
  lineIds,
  disabled,
}: {
  lineIds: string[];
  disabled: boolean;
}) {
  const rootData = useRouteLoaderData<any>('root');
  const pathPrefix = rootData?.selectedLocale?.pathPrefix || '';
  return (
    <CartForm
      fetcherKey={getUpdateKey(lineIds)}
      route={`${pathPrefix}/cart`}
      action={CartForm.ACTIONS.LinesRemove}
      inputs={{ lineIds }}
    >
      <button
        className="p-1 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-full disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-200 cursor-pointer"
        disabled={disabled}
        type="submit"
        aria-label="Remove item"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>
    </CartForm>
  );
}

function CartLineUpdateButton({
  children,
  lines,
}: {
  children: React.ReactNode;
  lines: CartLineUpdateInput[];
}) {
  const rootData = useRouteLoaderData<any>('root');
  const pathPrefix = rootData?.selectedLocale?.pathPrefix || '';
  const lineIds = lines.map((line) => line.id);

  return (
    <CartForm
      fetcherKey={getUpdateKey(lineIds)}
      route={`${pathPrefix}/cart`}
      action={CartForm.ACTIONS.LinesUpdate}
      inputs={{ lines }}
    >
      {children}
    </CartForm>
  );
}

function getUpdateKey(lineIds: string[]) {
  return [CartForm.ACTIONS.LinesUpdate, ...lineIds].join('-');
}