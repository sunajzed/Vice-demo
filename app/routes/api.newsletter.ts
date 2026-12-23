import type { ActionFunctionArgs } from 'react-router';
import { processNewsletterSignup } from '~/lib/shopify/newsletter.server';
import { validateNewsletterSubmission } from '~/lib/security/newsletterBotProtection.server';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return Response.json(
      { success: false, error: 'Method not allowed' },
      { status: 405 }
    );
  }

  try {
    const formData = await request.formData();
    const name = (formData.get('name') as string)?.trim() || '';
    const email = (formData.get('email') as string)?.trim().toLowerCase() || '';

    // Bot protection, Turnstile verification, and spam/dot-trick sanitization
    const validation = await validateNewsletterSubmission({
      request,
      formData,
      env: context.env,
      name,
      email,
    });
    if (!validation.ok) {
      return Response.json(
        { success: false, error: validation.error },
        { status: validation.status || 400 }
      );
    }

    // Call Shopify Admin API:
    // If user exists: updates marketingState to SUBSCRIBED, attaches name if missing, adds tag
    // If user does not exist: auto-creates account with firstName/lastName, sets SUBSCRIBED, adds tag
    const result = await processNewsletterSignup(
      email,
      'global_footer',
      'newsletter_global',
      context.env,
      name
    );

    if (result.success) {
      return Response.json({
        success: true,
        action: result.action,
        message: 'Thank you for subscribing to our newsletter!',
      });
    }

    return Response.json(
      {
        success: false,
        error: result.error || 'Failed to process newsletter signup. Please try again.',
      },
      { status: 500 }
    );
  } catch (err: any) {
    console.error('API Newsletter error:', err);
    return Response.json(
      {
        success: false,
        error: err.message || 'An unexpected error occurred. Please try again.',
      },
      { status: 500 }
    );
  }
}
