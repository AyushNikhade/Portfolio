# Portfolio

## Visitor Index and Vibe Check

Run `npm ci` and `npm run dev` to try both footer cards locally. Vite runs the
same API handlers against an embedded Postgres database in your home directory
under `.portfolio-dev`, isolated by checkout. Counts survive a dev-server restart.
Use a private browser window to try a second visitor. `npm run preview` serves
the static build only.

To use the Neon branch configured in `.env.local`, run `npm run dev:neon`.
Visits and approvals in that mode write to the configured branch. The server
reads the pooled `DATABASE_URL` and `VISITOR_SECRET`. Use
`DATABASE_URL_UNPOOLED` for schema migrations. Keep these variables server-side.

### Vercel and Neon setup

1. Create a Neon Postgres project. Run [the migration](db/migrations/001_portfolio_activity.sql)
   once in its SQL editor. Create a separate preview branch with the same schema.
2. In Vercel project settings, set `DATABASE_URL` to the pooled connection string
   for each environment. Use the preview branch for Preview and the production
   branch for Production. Keep the TLS options supplied by Neon.
3. Generate a random `VISITOR_SECRET` with
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
   Store it as a server-side environment variable for that environment. Keep it
   stable across deployments so returning browsers retain their visitor numbers.
   Both settings are listed in [.env.example](.env.example).
4. Deploy the preview. Visit a project directly, return to the homepage, and
   approve once. Refresh and check the same visitor number and filled heart.
   Confirm a second browser sees the shared total. Redeploy the preview and
   verify both records persist before deploying production. The existing DNS
   setup supports both endpoints on the portfolio domain.

The HTTP-only visitor cookie lasts one year. The database stores its token hash,
first and latest visit times, the first referring hostname when available, the
projects viewed, and the approval time. Inspect `visitors` and `visitor_projects`
in the private Neon table editor. A browser must return its cookie to be counted.
Known crawler and preview requests are filtered. Cookie issuance is limited to
60 per source address per hour using short-lived keyed hashes. Expired limit
buckets are cleaned up during new registrations. Clearing a cookie or using
another browser creates another visitor. Production totals start fresh.

Run `npm test` for the database and UI checks and `npm run build` for the
TypeScript and production build checks.

## React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
