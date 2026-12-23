import { useEffect } from 'react';
import { Analytics, getShopAnalytics, useNonce } from '@shopify/hydrogen';
import { Outlet, useRouteError, isRouteErrorResponse, type ShouldRevalidateFunction, Links, Meta, Scripts, ScrollRestoration, useRouteLoaderData, useNavigate, useLocation } from 'react-router';
import type { Route } from './+types/root';
import favicon from '~/assets/vicefav.svg';
import { FOOTER_QUERY, HEADER_QUERY } from '~/lib/fragments';
import { createCategoryQuery, MULTIPLE_COLLECTIONS_QUERY_FOR_NAV, type MenuData } from '~/lib/shopify/product-queries';
import { getHomePageHeroData } from '~/lib/sanity/home';
import resetStyles from '~/styles/reset.css?url';
import appStyles from '~/styles/app.css?url';
import tailwindCss from './styles/tailwind.css?url';
import { PageLayout } from './components/PageLayout';
import { CustomToastContainer } from './components/basic/CustomToast';
import toastStyles from 'react-toastify/dist/ReactToastify.css?url';
import blogStyles from '~/components/Blog/blog.css?url';

import { CookieConsentWrapper } from './components/cookie/CookieConsentWrapper';
import { axiosShopifyAdmin } from '~/utils/axiosInsatances';
import { GET_AUTOMATIC_DISCOUNT_QUERY } from '~/graphql/admin/DiscountQuery';
import { LOCALIZATION_CURRENCIES_QUERY } from '~/graphql/CountriesQuery';
import { getDiscount } from '~/utils/discounts.server';
import { buildCanonicalUrl, getHreflangLinks, type I18nLocale } from '~/lib/i18n';
import { buildOrganizationSchema, buildWebSiteSchema, serializeJsonLd } from '~/lib/seo/schema';
import { createNewsletterTimingToken } from '~/lib/security/newsletterBotProtection.server';

export type RootLoader = typeof loader;

/**
 * This is important to avoid re-fetching root queries on sub-navigations
 */
export const shouldRevalidate: ShouldRevalidateFunction = ({
  formMethod,
  currentUrl,
  nextUrl,
}) => {
  // revalidate when a mutation is performed e.g add to cart, login...
  if (formMethod && formMethod !== 'GET') return true;

  // revalidate when manually revalidating via useRevalidator
  if (currentUrl.toString() === nextUrl.toString()) return true;

  // Revalidate whenever the market region prefix changes (e.g. /en-om to /en-sa or /en-qa)
  const currentLocale = currentUrl.pathname.split('/')[1]?.toLowerCase();
  const nextLocale = nextUrl.pathname.split('/')[1]?.toLowerCase();
  if (currentLocale !== nextLocale) return true;

  // Defaulting to no revalidation for root loader data to improve performance.
  // When using this feature, you risk your UI getting out of sync with your server.
  // Use with caution. If you are uncomfortable with this optimization, update the
  // line below to return defaultShouldRevalidate instead.
  // For more details see: https://remix.run/docs/en/main/route/should-revalidate
  return false;
};

/**
 * The main and reset stylesheets are added in the Layout component
 * to prevent a bug in development HMR updates.
 *
 * This avoids the "failed to execute 'insertBefore' on 'Node'" error
 * that occurs after editing and navigating to another page.
 *
 * It's a temporary fix until the issue is resolved.
 * https://github.com/remix-run/remix/issues/9242
 */
export function links() {
  return [
    { rel: 'preconnect', href: 'https://cdn.shopify.com' },
    { rel: 'preconnect', href: 'https://shop.app' },
    { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' },
    { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,400;0,600;0,700;0,800;0,900;1,400;1,600;1,700&family=Inter:wght@400;500;600;700&display=swap' },
    { rel: 'icon', type: 'image/svg+xml', href: favicon },
    { rel: "stylesheet", href: toastStyles }
  ];
}

export async function loader(args: Route.LoaderArgs) {
  // Start fetching non-critical data
  const deferredData = loadDeferredData(args);

  // Await the critical data required to render initial state of the page
  const criticalData = await loadCriticalData(args);

  const { storefront, env } = args.context;

  // Resolve critical deferred data
  const [customer, automaticDiscounts, newsletterFormToken] = await Promise.all([
    deferredData.customer,
    deferredData.automaticDiscounts,
    createNewsletterTimingToken(env.SESSION_SECRET),
  ]);

  // console.log('DEBUG: Customer data resolved:', !!customer);
  // console.log('DEBUG: Automatic discounts resolved:', automaticDiscounts?.length);

  // Dynamically calculate the best membership discount based on customer segments
  const customerTags = (customer?.tags || []).map((t: string) => t.toLowerCase().replace(/\s+/g, '_'));
  // Find any tag starting with 'vice_' which represents the user's tier
  const userSegment = customerTags.find((s: string) => s.startsWith('vice_'));

  // Normalize names to match tags and titles reliably (e.g. 'Vice Staff' -> 'vice_staff')
  const normalizeTierName = (name: string) => {
    let normalized = name.toLowerCase().replace(/\s+/g, '_');
    // Maintain backwards compatibility for legend vs legends mismatch
    if (normalized === 'vice_legends') return 'vice_legend';
    return normalized;
  };

  const normalizedUserSegment = userSegment ? normalizeTierName(userSegment) : null;

  // Filter automatic discounts to strictly follow tier rules based on naming convention
  // 1. If a discount starts with 'Vice ', assume it is a tier discount.
  // 2. All other automatic discounts (global ones) are shown to everyone.
  const eligibleDiscounts = (automaticDiscounts || []).filter((d: any) => {
    // Treat volume bundle discounts as global
    if (d.minQuantity && d.minQuantity > 1) return true;

    const lowerTitle = d.title ? d.title.toLowerCase() : '';
    let isTierDiscount = lowerTitle.startsWith('vice');

    // Verify it is ACTUALLY a tier discount by checking if Shopify restricted it to a segment
    if (isTierDiscount) {
        const summary = d.summary ? d.summary.toLowerCase() : '';
        const isRestrictedToSegment = summary.includes(' • for ') && summary.includes(' customers');
        if (!isRestrictedToSegment) isTierDiscount = false;
    }

    if (!isTierDiscount) return true; // Global discount

    // It's a tier discount, check if it matches the current user's normalized tier
    if (!normalizedUserSegment) return false;
    return normalizeTierName(d.title) === normalizedUserSegment;
  });

  let membershipDiscount = { percentage: 0, amount: null, currencyCode: null, title: '', appliesToAll: false, eligibleProducts: [], eligibleCollections: [] };

  if (normalizedUserSegment && eligibleDiscounts.length) {
    // Find the best discount among the ones specifically for this tier
    const bestTierDiscount = [...eligibleDiscounts]
      .filter(d => {
        const lowerTitle = d.title ? d.title.toLowerCase() : '';
        let isTierDiscount = lowerTitle.startsWith('vice');
        if (isTierDiscount) {
            const summary = d.summary ? d.summary.toLowerCase() : '';
            const isRestrictedToSegment = summary.includes(' • for ') && summary.includes(' customers');
            if (!isRestrictedToSegment) isTierDiscount = false;
        }
        return isTierDiscount;
      })
      .sort((a: any, b: any) => {
        // Prioritize amount if percentage is 0, else prioritize percentage
        const aVal = a.percentage || 0;
        const bVal = b.percentage || 0;
        return bVal - aVal;
      })[0];

    if (bestTierDiscount) {
      membershipDiscount = bestTierDiscount;
    }
  }

  let cartDiscount = null;
  const activeCartDiscountCode =
    criticalData?.cart?.discountCodes?.find((d: any) => d.applicable)?.code ||
    criticalData?.cart?.discountCodes?.[0]?.code;

  if (activeCartDiscountCode) {
    try {
      cartDiscount = await getDiscount(activeCartDiscountCode, env);
    } catch (err) {
      console.error('Error fetching cart discount in root loader:', err);
    }
  }

  return {
    ...deferredData,
    customer,
    automaticDiscounts: eligibleDiscounts,
    membershipDiscount,
    cartDiscount,
    ...criticalData,
    publicStoreDomain: env.PUBLIC_STORE_DOMAIN,
    shop: getShopAnalytics({
      storefront,
      publicStorefrontId: env.PUBLIC_STOREFRONT_ID,
    }),
    isTargetDomain:
      new URL(args.request.url).hostname === env.STORE_DOMAIN
      || new URL(args.request.url).hostname === 'vicegolf.ae',
    consent: {
      checkoutDomain: env.PUBLIC_CHECKOUT_DOMAIN,
      storefrontAccessToken: env.PUBLIC_STOREFRONT_API_TOKEN,
      withPrivacyBanner: false, // localize the privacy banner
      country: args.context.storefront.i18n.country,
      language: args.context.storefront.i18n.language,
    },
    selectedLocale: {
      ...(args.context.storefront.i18n as I18nLocale),
      currency: criticalData?.marketCurrencies?.[args.context.storefront.i18n.country] || (args.context.storefront.i18n as any)?.currency || '',
    },
    marketCurrencies: criticalData?.marketCurrencies,
    publicKlaviyoCompanyId: env.PUBLIC_KLAVIYO_COMPANY_ID,
    publicYotpoAppKey: env.PUBLIC_YOTPO_APP_KEY,
    publicYotpoInstanceId: env.PUBLIC_YOTPO_INSTANCE_ID,
    publicTurnstileSiteKey: env.PUBLIC_TURNSTILE_SITE_KEY,
    newsletterFormToken,
  };
}

/**
 * Load data necessary for rendering content above the fold. This is the critical data
 * needed to render the page. If it's unavailable, the whole page should 400 or 500 error.
 */
async function loadCriticalData({ context }: Route.LoaderArgs) {
  const { storefront, cart } = context;

  const golfBallsHandle = createCategoryQuery('Golf Balls');
  const golfClubsHandle = createCategoryQuery('Golf Club Set');
  const apparelHandle = createCategoryQuery('Gloves Men');
  const gearHandle = createCategoryQuery('Polo');
  const limitedEditionsHandle = createCategoryQuery('Towels');
  const fittingCustomisationHandle = createCategoryQuery('Longsleeve');
  const juniorsHandle = createCategoryQuery('Divot Tool');

  const [header, productsForNav, homePageData, localizationData, cartData] = await Promise.all([
    storefront.query(HEADER_QUERY, {
      cache: storefront.CacheLong(),
      variables: { headerMenuHandle: 'main-menu' }, // Adjust to your header menu handle
    }),
    storefront.query<MenuData>(MULTIPLE_COLLECTIONS_QUERY_FOR_NAV, {
      cache: storefront.CacheLong(),
      variables: {
        handle: "customer-account-main-menu",
        country: storefront.i18n.country,
        language: storefront.i18n.language,
      }
    }),
    // Fetch home page data including banner
    getHomePageHeroData(context.env).then(data => {
      return data;
    }).catch(error => {
      console.error('Error fetching home page data:', error);
      return null;
    }),
    storefront.query<any>(LOCALIZATION_CURRENCIES_QUERY, {
      cache: storefront.CacheLong(),
    }).catch(() => null),
    (async () => {
      try {
        let currentCart = await cart.get();
        if (
          currentCart &&
          storefront.i18n?.country &&
          currentCart.buyerIdentity?.countryCode !== storefront.i18n.country
        ) {
          try {
            await cart.updateBuyerIdentity({
              countryCode: storefront.i18n.country,
              deliveryAddressPreferences: [
                {
                  deliveryAddress: {
                    country: storefront.i18n.country,
                  },
                },
              ],
            } as any);
            currentCart = await cart.get();
          } catch (err) {
            console.error('Error updating cart buyer identity in root loader:', err);
          }
        }
        return currentCart;
      } catch (err) {
        console.error('Error loading cart in root loader:', err);
        return null;
      }
    })(),
  ]);

  const bannerData = homePageData?.banner;

  const marketCurrencies: Record<string, string> = {};
  localizationData?.localization?.availableCountries?.forEach((c: any) => {
    if (c?.isoCode && c?.currency?.isoCode) {
      marketCurrencies[c.isoCode] = c.currency.isoCode;
    }
  });

  return { header, productsForNav, banner: bannerData, marketCurrencies, cart: cartData };
}

import { CUSTOMER_DETAILS_QUERY } from '~/graphql/customer-account/CustomerDetailsQuery';

/**
 * Load data for rendering content below the fold. This data is deferred and will be
 * fetched after the initial page load. If it's unavailable, the page should still 200.
 * Make sure to not throw any errors here, as it will cause the page to 500.
 */
function loadDeferredData({ context }: Route.LoaderArgs) {
  const { storefront, customerAccount, cart } = context;

  // defer the footer query (below the fold)
  const footer = storefront
    .query(FOOTER_QUERY, {
      cache: storefront.CacheLong(),
      variables: { footerMenuHandle: 'footer' }, // Adjust to your footer menu handle
    })
    .catch((error: Error) => {
      // Log query errors, but don't throw them so the page can still render
      console.error(error);
      return null;
    });

  const customer = customerAccount.isLoggedIn().then(async (isLoggedIn) => {
    if (isLoggedIn) {
      try {
        const { data } = await customerAccount.query(CUSTOMER_DETAILS_QUERY);
        return data?.customer;
      } catch (error) {
        console.error('Error fetching customer details in root:', error);
        return null;
      }
    }
    return null;
  });

  const automaticDiscounts = (async () => {
    try {
      // console.log('Fetching automatic discounts via Admin API...');
      const response = await axiosShopifyAdmin.post("", {
        query: GET_AUTOMATIC_DISCOUNT_QUERY,
        variables: {
          first: 50,
          query: `status:active`
        }
      });

      const json = response.data;
      if (json.errors) {
        console.error('Admin API GraphQL Errors:', JSON.stringify(json.errors, null, 2));
        return [];
      }

      const nodes = json.data?.automaticDiscountNodes?.nodes || [];
      console.log('DEBUG: RAW DISCOUNT NODES:', JSON.stringify(nodes, null, 2));

      const mappedDiscounts = nodes.map((node: any) => {
        const ad = node.automaticDiscount;
        if (!ad) return null;

        // console.log(`DEBUG: Mapping discount: ${ad.title}`, ad.customerGets?.value);

        // Basic discounts have customerGets
        if (ad.customerGets) {
          const value = ad.customerGets.value;
          const items = ad.customerGets.items;

          let pct = value?.percentage ?? 0;
          if (typeof pct === 'number' && pct > 1) pct = pct / 100;

          const amount = value?.amount ? parseFloat(value.amount.amount.replace(/,/g, '')) : null;
          const currencyCode = value?.amount?.currencyCode || null;

          const productPrices: Record<string, number> = {};
          if (items?.products?.nodes) {
            items.products.nodes.forEach((p: any) => {
              const pPrice = parseFloat(p.variants?.nodes?.[0]?.price || '0');
              if (p.id && pPrice > 0) {
                productPrices[p.id] = pPrice;
              }
            });
          }

          return {
            title: ad.title,
            summary: ad.summary,
            percentage: pct,
            amount: amount,
            currencyCode: currencyCode,
            productPrices,
            eligibleProducts: items?.products?.nodes?.map((p: any) => p.id) || [],
            eligibleCollections: items?.collections?.nodes?.map((c: any) => c.id) || [],
            appliesToAll: items?.__typename === 'AllDiscountItems' || !items,
            appliesOnEachItem: value?.percentage ? true : (value?.appliesOnEachItem ?? false),
            minQuantity: ad.minimumRequirement?.greaterThanOrEqualToQuantity ? parseInt(ad.minimumRequirement.greaterThanOrEqualToQuantity) : 1
          };
        }

        // BXGY or other types
        return {
          title: ad.title,
          summary: ad.summary,
          percentage: 0,
          amount: null,
        };
      }).filter(Boolean);

      return mappedDiscounts;
    } catch (e) {
      console.error('Error fetching automatic discounts:', e);
      return [];
    }
  })();

  return {
    isLoggedIn: customerAccount.isLoggedIn(),
    customer,
    automaticDiscounts,
    footer,
  };
}

export function Layout({ children }: { children?: React.ReactNode }) {
  const nonce = useNonce();
  const location = useLocation();
  const data = useRouteLoaderData<typeof loader>('root');
  const isTargetDomain = data?.isTargetDomain;
  const { header, footer, publicStoreDomain, publicYotpoAppKey } = data || {};
  const yotpoAppKey = publicYotpoAppKey || '';
  const canonicalUrl = buildCanonicalUrl(location.pathname);
  const hreflangLinks = getHreflangLinks(location.pathname);

  // useEffect(() => {
  //   if (isTargetDomain !== undefined) {
  //     console.log('isTargetDomain:', isTargetDomain);
  //   }
  // }, [isTargetDomain]);


  return (
    <html lang="en">
      <head>
        {/* Google Tag Manager & DataLayer Initialization */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `window.dataLayer = window.dataLayer || [];`,
          }}
        />
        {isTargetDomain && (
          <script
            nonce={nonce}
            dangerouslySetInnerHTML={{
              __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
                new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
                j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
                'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
                })(window,document,'script','dataLayer','GTM-W6J2ZCKK');`,
            }}
          />
        )}
        {/* End Google Tag Manager */}
        {/* Meta Pixel Base Code */}
        {isTargetDomain && (
          <script
            nonce={nonce}
            dangerouslySetInnerHTML={{
              __html: `console.log('Meta Pixel Base Loaded');
              !function(f,b,e,v,n,t,s)
              {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
              n.callMethod.apply(n,arguments):n.queue.push(arguments)};
              if(!f._fbq)f._fbq=n;
              n.push=n;n.loaded=!0;n.version='2.0';
              n.queue=[];t=b.createElement(e);t.async=!0;
              t.src=v;s=b.getElementsByTagName(e)[0];
              s.parentNode.insertBefore(t,s)}
              (window, document,'script','https://connect.facebook.net/en_US/fbevents.js');

              fbq('init', '912923441144845', {
                em: 'email@email.com', //Values will be hashed automatically by the pixel using SHA-256
                ph: '1234567890',
                fn: 'first_name',    
                ln: 'last_name'  
              }); 
              fbq('track', 'PageView');`,
            }}
          />
        )}
        {/* End Meta Pixel Base Code */}
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <link rel="stylesheet" href={tailwindCss}></link>
        <link rel="stylesheet" href={resetStyles}></link>
        <link rel="stylesheet" href={appStyles}></link>
        <link rel="stylesheet" href={blogStyles}></link>
        <Meta />
        <link rel="canonical" href={canonicalUrl} />
        {hreflangLinks.map((link) => (
          <link
            key={link.hrefLang}
            rel="alternate"
            hrefLang={link.hrefLang}
            href={link.href}
          />
        ))}
        <Links />
        {/* Global Organization & WebSite Schema (JSON-LD) */}
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(buildOrganizationSchema()),
          }}
        />
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(buildWebSiteSchema()),
          }}
        />
        {/* Klaviyo Onsite Tracking */}
        {isTargetDomain && (
          <>
            <script
              nonce={nonce}
              async
              type="text/javascript"
              src={`https://static.klaviyo.com/onsite/js/klaviyo.js?company_id=${data?.publicKlaviyoCompanyId}`}
            />
            <script
              nonce={nonce}
              dangerouslySetInnerHTML={{
                __html: `window._learnq = window._learnq || [];`,
              }}
            />
          </>
        )}
        {/* End Klaviyo Onsite Tracking */}
        {/* Yotpo CDN Widget Loader */}
        <script
          nonce={nonce}
          src={`https://cdn-widgetsrepository.yotpo.com/v1/loader/${yotpoAppKey}`}
          async
        />
        {/* End Yotpo CDN Widget Loader */}
      </head>
      <body className='font-sans'>
        {/* Google Tag Manager (noscript) */}
        {isTargetDomain && (
          <noscript>
            <iframe
              src="https://www.googletagmanager.com/ns.html?id=GTM-W6J2ZCKK"
              height="0"
              width="0"
              style={{ display: 'none', visibility: 'hidden' }}
            ></iframe>
          </noscript>
        )}
        {/* End Google Tag Manager (noscript) */}
        {/* Meta Pixel Base Code (noscript) */}
        {isTargetDomain && (
          <noscript>
            <img
              height="1"
              width="1"
              style={{ display: 'none' }}
              src="https://www.facebook.com/tr?id=912923441144845&ev=PageView&noscript=1"
              alt=""
            />
          </noscript>
        )}
        {/* End Meta Pixel Base Code (noscript) */}
        <CookieConsentWrapper>
          {children}
        </CookieConsentWrapper>
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

export default function App() {
  const data = useRouteLoaderData<RootLoader>('root');
  const navigate = useNavigate();

  // Universal regional link localization: automatically preserves active market prefix for all links across the site
  useEffect(() => {
    const pathPrefix = data?.selectedLocale?.pathPrefix;
    if (!pathPrefix) return;

    const handleGlobalLinkClick = (event: MouseEvent) => {
      // Ignore clicks with modifier keys or secondary buttons
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      const anchor = (event.target as HTMLElement).closest('a');
      if (!anchor) return;

      // Ignore target="_blank", downloads, or external relations
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const href = anchor.getAttribute('href');
      // Only process internal relative paths (exclude external, hash, api, and already-prefixed paths)
      if (
        !href ||
        !href.startsWith('/') ||
        href.startsWith('//') ||
        href.startsWith('/api') ||
        href.startsWith('#')
      ) {
        return;
      }

      // If the link is not already prefixed with a regional market prefix
      if (!href.startsWith(pathPrefix) && !href.match(/^\/en-[a-z]{2}(\/|$)/i)) {
        event.preventDefault();
        const localizedHref = `${pathPrefix}${href === '/' ? '' : href}`;
        navigate(localizedHref);
      }
    };

    document.addEventListener('click', handleGlobalLinkClick, { capture: true });
    return () => document.removeEventListener('click', handleGlobalLinkClick, { capture: true });
  }, [data?.selectedLocale?.pathPrefix, navigate]);

  useEffect(() => {
    if (data?.customer) {
      const { emailAddress, firstName, lastName, phoneNumber } = data.customer;
      const _learnq = (window as any)._learnq || [];
      _learnq?.push(['identify', {
        '$email': emailAddress?.emailAddress,
        '$first_name': firstName,
        '$last_name': lastName,
        '$phone_number': phoneNumber?.phoneNumber,
      }]);
    }
  }, [data?.customer]);

  if (!data) {
    return <Outlet />;
  }

  return (
    <Analytics.Provider cart={data.cart} shop={data.shop} consent={data.consent}>
      <PageLayout {...data} banner={data.banner}>
        <Outlet />
        <CustomToastContainer />
      </PageLayout>
    </Analytics.Provider>
  );
}

export { ErrorBoundary } from './components/ErrorBoundary';