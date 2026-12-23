import { useOptimisticCart } from '@shopify/hydrogen';
import { Link, useNavigation } from 'react-router';
import type { CartApiQueryFragment } from 'storefrontapi.generated';
import { useAside } from '~/components/Aside';
import { CartLineItem } from '~/components/CartLineItem';
import { CartSummary } from './CartSummary';
import { Truck } from 'lucide-react';
import { hasPreOrderTag } from '~/lib/preorder';

type CartMainProps = {
  cart: CartApiQueryFragment | null;
};

/**
 * Skeleton loader shown while the cart is re-fetching after a country switch.
 */
function CartSkeleton() {
  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-pulse px-4 pt-2">
      {[1, 2].map((i) => (
        <div key={i} className="flex gap-4 py-4 border-b border-gray-100">
          <div className="w-20 h-20 bg-gray-200 rounded-md flex-shrink-0" />
          <div className="flex-1 space-y-2 pt-1">
            <div className="h-3 bg-gray-200 rounded w-3/4" />
            <div className="h-3 bg-gray-200 rounded w-1/2" />
            <div className="h-3 bg-gray-200 rounded w-1/4 mt-2" />
          </div>
        </div>
      ))}
      <div className="mt-auto border-t border-gray-200 pt-4 space-y-2">
        <div className="h-3 bg-gray-200 rounded w-1/2" />
        <div className="h-10 bg-gray-200 rounded w-full mt-2" />
      </div>
    </div>
  );
}

/**
 * The cart component used specifically for the aside/mini-cart view
 */
export function CartMain({ cart: originalCart }: CartMainProps) {
  const cart = useOptimisticCart(originalCart);
  const { close } = useAside();
  const navigation = useNavigation();

  // While navigating between locales (country switch), show a skeleton
  // instead of the "empty cart" flash. The cart is not actually empty —
  // it's just waiting for the new locale's server data to arrive.
  const isNavigating = navigation.state !== 'idle';
  const cartHasItems = cart?.totalQuantity ? cart.totalQuantity > 0 : false;

  const validLines = cart?.lines?.nodes?.filter((line) => line.quantity > 0) || [];
  const hasPreOrder = validLines.some((line) => {
    const isPre = line.attributes?.some(
      (attr) => attr.key === '_is_preorder' && (attr.value === 'true' || attr.value === '1')
    );
    const hasTag = hasPreOrderTag((line.merchandise as any)?.product?.tags);
    return isPre || hasTag;
  });
  const hasInStock = validLines.some((line) => {
    const isPre = line.attributes?.some(
      (attr) => attr.key === '_is_preorder' && (attr.value === 'true' || attr.value === '1')
    );
    const hasTag = hasPreOrderTag((line.merchandise as any)?.product?.tags);
    return !isPre && !hasTag;
  });
  const isMixedCart = hasPreOrder && hasInStock;

  return (
    <div className="cart-aside h-full flex flex-col min-h-0">
      {isNavigating && !cartHasItems ? (
        <CartSkeleton />
      ) : !cartHasItems ? (
        <div className="flex-1 flex flex-col items-center justify-center p-4">
          <p className="text-gray-500 mb-4">Your cart is empty</p>
          <Link
            to="/"
            onClick={close}
            className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-black cursor-pointer"
            style={{ color: 'white', textDecoration: 'none' }}
          >
            Continue Shopping
          </Link>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto scrollbar-hide px-3 sm:px-4 py-2 min-h-[140px]">
            {/* Split Shipping Notice for Mixed Carts */}
            {isMixedCart && (
              <div className="mb-3 p-2.5 bg-blue-50/90 border border-blue-200 rounded-lg text-[11px] sm:text-xs text-blue-900 flex items-start gap-2">
                <Truck className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Split Delivery Available:</span> In-stock items can dispatch immediately with regular delivery. Pre-order products will dispatch on each item&apos;s scheduled date (or once confirmed).
                </div>
              </div>
            )}

            {/* Notice for Pure Pre-Order Carts */}
            {hasPreOrder && !hasInStock && (
              <div className="mb-3 p-2.5 bg-amber-50/90 border border-amber-200 rounded-lg text-[11px] sm:text-xs text-amber-900 flex items-start gap-2">
                <Truck className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Pre-Order:</span> Pre-order items will dispatch on each product&apos;s scheduled date (or once confirmed). Fast same-day/next-day options will not apply.
                </div>
              </div>
            )}

            <ul className="space-y-3 sm:space-y-4">
              {validLines.map((line) => (
                <li key={line.id}>
                  <CartLineItem line={line} layout="aside" />
                </li>
              ))}
            </ul>
          </div>

          <div className="flex-shrink-0 border-t border-gray-200 px-3 py-2.5 sm:px-4 sm:py-3 bg-white max-h-[48dvh] overflow-y-auto scrollbar-hide">
            <CartSummary cart={cart} layout="aside" />
          </div>
        </div>
      )}
    </div>
  );
}