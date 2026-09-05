# Route loading

Point 5 replaces eager imports in `App.tsx` with module-level `React.lazy`
imports for Jobs, JobDetail, NewJob, Builds, NewBuild, BuildDetail, Nodes,
NodeDetail, Secrets, Tokens, Users and Audit. Dashboard, Login and Setup remain
eager. Named exports and existing route props/permissions are preserved.

The shared Suspense boundary wraps AppShell's Outlet, leaving navigation and
account controls mounted while a route loads. It is keyed by pathname so a
new route displays its own loading state. The fallback uses themed skeletons,
an accessible loading status and no animation with reduced motion.

Local production build compared with point 4:

| Entry JavaScript | Before | After |
| --- | ---: | ---: |
| Minified | 868.78 kB | 503.30 kB |
| Gzip | 261.51 kB | 160.43 kB |

These are entry-file sizes, not total Overview traffic. Shared runtime code
remains eager and Overview still loads its existing topology chunk. Vite still
warns about the entry exceeding 500 kB. At point 5, JobDetail's 222.76 kB route
chunk included its heavy components; [point 6](job-detail-loading.md) now
separates them further.

Run from `web/`:

```sh
npm run build
npm run test:e2e:routes
npm run test:e2e:ui
npx vitest run src/App.test.ts
```

The production route suite requires separate chunks for all 12 views. In both
themes it verifies that Overview requests none of those chunks, deliberately
holds the Jobs chunk to inspect the fallback and persistent navigation, checks
reduced motion, then releases it and exercises browser back/forward. It also
checks a direct JobDetail URL and refresh. API traffic uses deterministic
fixtures. CI runs this suite after the production build and retains failures.
