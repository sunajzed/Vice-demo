import { useOptimisticCart } from '@shopify/hydrogen';
import type { CartApiQueryFragment } from 'storefrontapi.generated';
import { CartLineItem } from '~/components/CartLineItem';
import { CartSummary } from './CartSummary';
import { Truck } from 'lucide-react';
import { hasPreOrderTag } from '~/lib/preorder';

type CartPageProps = {
  cart: CartApiQueryFragment | null;
};

/**
 * Full-page cart view with two-column layout
 * Items on the left, checkout summary on the right
 */
export function CartPage({ cart: originalCart }: CartPageProps) {
  const cart = useOptimisticCart(originalCart);
  const linesCount = Boolean(cart?.lines?.nodes?.length || 0);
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
    <div className="cart-page mx-4 md:mx-10 min-h-[calc(66vh-200px)]">
      {!cartHasItems ? (
        <div className="text-center py-12">
          <p className="text-gray-500 mb-4">Your cart is empty</p>
         <a href="/" className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-black hover:bg-gray-800 transition-colors"
         style={{color: 'white' , textDecoration: 'none' }}>
          Continue Shopping
          </a>
        </div>
      ) : (
        <div className="cart-container grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Left Column - Cart Items */}
          <div className="cart-items px-8">
            {isMixedCart && (
              <div className="mb-4 p-3.5 bg-blue-50/90 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Split Delivery Available:</span> In-stock items can dispatch immediately with regular delivery. Pre-order products will dispatch on each item&apos;s scheduled date (or once confirmed).
                </div>
              </div>
            )}

            {hasPreOrder && !hasInStock && (
              <div className="mb-4 p-3.5 bg-amber-50/90 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Pre-Order:</span> Pre-order items will dispatch on each product&apos;s scheduled date (or once confirmed). Fast same-day/next-day options will not apply.
                </div>
              </div>
            )}

            <ul className="space-y-6">
              {validLines.map((line) => (
                <li key={line.id}>
                  <CartLineItem
                    line={line}
                    layout="page"
                  />
                </li>
              ))}
            </ul>
          </div>

          {/* Right Column - Order Summary */}
          <div className="cart-summary-container h-full">
              <div className="sticky top-24 bg-[#f0f0f0] p-6 rounded-lg">
              <CartSummary cart={cart} layout="page" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
