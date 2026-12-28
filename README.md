# RAMEX Online Shop

A Kenya-focused online marketplace storefront built with React, TypeScript, Vite and Supabase. The visual identity uses a light-blue and white palette.

## Included in this first build

- Responsive storefront for desktop and mobile
- Product search, category browsing and sorting
- Product cards with KSh pricing
- Interactive shopping cart and quantity controls
- Marketplace seller promotion area
- Newsletter signup interface
- Supabase client wiring through environment variables
- Initial Supabase SQL schema for profiles, categories, sellers, products, addresses, orders, order items and reviews
- Row-level security policies for the initial customer-facing data model

## Run locally

1. Install Node.js (LTS).
2. Clone this repository.
3. Run `npm install`.
4. Run `npm run dev`.

## Connect Supabase

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` using your project's public URL and publishable/anon key.
4. Run the SQL in `supabase/migrations/001_initial_schema.sql` in the Supabase SQL Editor.

Do not place a Supabase service-role key in frontend code or commit secrets. The current storefront uses sample product data until a real catalogue and backend connection are configured.

## Build

Run `npm run build` to create the production bundle in `dist/`.

## Important launch checklist

- Connect the actual Supabase project and run the migration.
- Replace sample product images and demo product data with approved catalogue items.
- Implement and test authentication, seller onboarding, product management, order creation and admin controls.
- Integrate a secure server-side payment workflow (for example, M-Pesa Daraja) before accepting real payments.
- Configure delivery pricing, county coverage, returns, privacy and terms.
- Configure the custom domain and hosting only after the launch build has been tested.

RAMEX is not yet accepting real orders or payments from this demo storefront.