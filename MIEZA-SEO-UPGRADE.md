# Mieza SEO and AI search visibility upgrade

## What changed
- Home page, About Mieza page, partner registration pages and customer terms have intentional metadata, canonical URLs and social previews. Organization/website metadata identifies the five official accounts. Product/vendor/service/category/location pages have relevant titles, descriptions and machine-readable structured data.
- The catalogue generator uses the **existing public** `GET /api/shops` and `GET /api/services` endpoints on the Render backend. The shops endpoint already filters approved, active vendors. The generator selects only public listing fields; it never connects to MongoDB or needs merchant/payment/customer secrets.
- The generator creates same-domain static HTML under `/catalog/`, including per-shop and per-product URLs tied to stable IDs; categories, towns and local-category pages are based on real listings. The Obuasi page explains checking delivery to the KNUST campus, not a blanket delivery guarantee. It does not publish ride-hailing promotions because this ZIP disables ride booking.
- Generated product and vendor pages contain readable snapshots and then reuse the original live storefront scripts. Users can only add from live data, not snapshot pricing. Legacy links keep working. Public catalogue links switch to generated URLs only after their existence is confirmed by the published status manifest. Legacy social previews may remain generic if shared before or without navigation to the generated page.
- Custom-price products are not given a misleading fixed-price Offer; actual product prices and availability are checked live, and the generated snapshot refreshes on scheduled builds. Missing descriptions, reviews and business ratings are not invented.
- `robots.txt` permits public search discovery (including AI search crawlers) while disallowing GPTBot model-training crawling. Account, tracking, payment, admin and disabled ride pages carry `noindex`. Authentication remains necessary; robots rules are not a security boundary.
- Founder-only admin dashboard link **Search visibility** shows counts and last published refresh. These are publication metrics, not Google or Bing indexing/ranking data.
- The Pages workflow publishes only allowlisted public web files and generated pages, not the backend, Git history, Android releases/signing keys or .env files. The SEO builder itself needs no new backend configuration. The combined featured-products update adds a separate carousel collection and route without changing checkout or existing order data.

## Apply the update
1. Back up your local project or commit existing unrelated edits separately.
2. Extract Mieza-SEO-and-Featured-Products-Upgrade.zip into your existing Mieza repository root (the directory containing index.html and backend). Allow replacement of same-named files. Ensure the hidden .github folder was extracted.
3. In PowerShell at repository root:
   ```powershell
   node --test seo/seo.test.mjs
   git status --short
   ```
   Stage only the supplied files using the included MIEZA-SEO-PATCH-FILES.txt manifest (do not stage local backup, IDE, generated build or credential files). Commit, then push main. Wait for the latest Render backend deployment to succeed for the featured-products API.
4. GitHub repository **Settings → Pages → Build and deployment → Source → GitHub Actions**. This is REQUIRED: the previous branch-based Pages deployment cannot generate the dynamic catalogue. Do not remove miezadelivery.com, edit Cloudflare DNS records, delete the CNAME, or change the Render service. The GitHub Pages deployment still uses the same domain.
5. In the repository **Actions** tab, open **Mieza storefront and SEO**, choose **Run workflow**, select main. Wait for both build and deploy jobs to succeed. If the first push triggered a failed Actions deployment while the repository still used branch publishing, run the workflow again after switching Source.
6. Check:
   - https://miezadelivery.com/
   - https://miezadelivery.com/catalog/
   - https://miezadelivery.com/sitemap.xml
   - https://miezadelivery.com/robots.txt
   - https://miezadelivery.com/about-mieza.html
   - Admin dashboard → Search visibility.
7. Visit a real product from the catalogue. Verify images, title, current price, quantity and add-to-cart. Verify a legacy product URL and vendor dashboard, rider dashboard, checkout and notifications still work. Test mobile. No real order or live broadcast was sent during development.
8. Submit the sitemap in [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters/). Verify ownership through each service if requested. A GitHub Pages verified domain is not the same as a Search Console verified property. Use URL inspection / request indexing for the home and a representative generated product. Check real impressions, clicks, indexed URLs and queries there.
9. Optional IndexNow: under repository Settings → Secrets and variables → Actions → Variables add repository variable `INDEXNOW_ENABLED` = `true` (preferably before first generated deployment). The public key is published automatically and verified before submission. The workflow sends changed and removed public URLs **after** a successful deployment. Google does not use IndexNow for its sitemap submissions. If the previous live status could not be read, this run skips the notification; sitemap stays available. No paid SEO service or backend environment variable is required.

## Ongoing operation
- The workflow automatically refreshes every six hours (UTC) and after main pushes. A manual workflow run can refresh immediately. GitHub scheduled runs can be delayed; setup and workflow permissions must be enabled.
- If Render is asleep or temporarily unavailable, the builder retries its read-only API requests. A failed fetch/build does not replace the last working deployment. Check Actions and rerun. The existing site remains available even if the catalogue build fails.
- New/updated products, active vendors and services appear after the next successful build; removed/deactivated items are omitted. Search engines can take additional time to crawl, update previews and remove stale results. While a build is pending snapshots can be outdated; cart/checkout use live validation.
- The home page, catalogue and vendor pages link to every generated listing. The generator refuses malformed data rather than silently publishing a broken catalogue. For future huge catalogues (over 50,000 sitemap URLs), implement sitemap splitting before increasing scale.
- For AI discovery, focus on real, public content, truthful descriptions, locations, independent mentions and genuine reviews. No search engine or AI recommendation is guaranteed. AI search access is distinct from AI training permissions.
- If GitHub Actions deployment must be rolled back, switch Settings → Pages → Source back to the original branch/main and root, then restore the prior commit or revert this SEO patch. The basic homepage and catalogue placeholder can work with branch publishing but automatic snapshots require Actions.

## Test results
`node --test seo/seo.test.mjs`: six passing tests using fixtures. Checks output pages, canonical tags, correct escaped JSON-LD, stock/custom pricing, active records, links, sitemap, IndexNow diff, public-only artifact and browser metadata/link behavior via mocked DOM. JavaScript syntax checks passed. The local Chromium executable is unavailable, so full end-to-end browser testing and actual GitHub deployment/API-based catalogue validation must be completed after applying the patch.

## Official references
- https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
- https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics
- https://developers.google.com/search/docs/appearance/structured-data/product
- https://developers.openai.com/api/docs/bots
- https://www.indexnow.org/en_gb/documentation
