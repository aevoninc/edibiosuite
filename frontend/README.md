# Edibio ERP

Edibio is a Next.js ERP application with MongoDB-backed cloud synchronization and IndexedDB offline persistence.

## Local development

Copy `.env.example` to `.env.local` and set the database, Firebase, Razorpay, and authentication values. Configure `AUTH_SESSION_SECRET` with a cryptographically random value of at least 32 characters and `ADMIN_EMAILS` with the comma-separated, verified Firebase email addresses allowed to administer the app. Do not commit environment files or deployment tokens. Payments fail closed when Razorpay is not configured.

Run the app locally:

```bash
npm run dev
```

## Deploy on Hostinger

Deploy the `frontend` Next.js app using a Hostinger plan that supports Node.js applications. Set the environment variables from `.env.example` in Hostinger's application settings, then build and start the app with `npm run build` and `npm run start`. Keep MongoDB, Firebase, and Razorpay credentials in the hosting environment; do not commit them.

For container deployments, inject secrets through the runtime environment rather than copying `.env` files into the image.

If the separate EdiStore storefront is still used, set `NEXT_PUBLIC_EDISTORE_URL` to its deployed origin. Leave it unset to disable storefront API actions in this app; the ERP itself does not require the separate storefront.

For framework and server deployment requirements, see the [Next.js documentation](https://nextjs.org/docs).
