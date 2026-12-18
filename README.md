# IPO Sentinel AI – Phase 1 live IPO feed

This is a static GitHub Pages dashboard. It retrieves the latest available IPO calendar JSON directly from Rahul Gokhale’s public API (`https://rahulgokhale.in/api/v1/ipos/latest.json`). The API documentation says it is free, requires no key, allows browser CORS access, and is refreshed once daily. Please credit the source and verify material details against the original NSE, BSE and SEBI documents.

## Update your existing GitHub Pages site
1. Extract this ZIP.
2. Open your `ipo-sentinel-ai` repository in GitHub.
3. Choose **Add file → Upload files**.
4. Upload and replace `index.html`, `app.js`, `styles.css`, and `README.md` from this folder.
5. Commit the changes to `main`. GitHub Pages will redeploy automatically.

## Important limitations
- This phase connects only the IPO calendar feed. Stock prices, financial statements, subscription data and AI prospectus analysis are not yet connected.
- The feed is third-party curated data, not a direct official exchange API. Its own documentation says original SEBI/exchange documents prevail.
- If the source is unavailable or its schema changes, the dashboard shows a feed error and does not fall back to fictional IPO records.
- No broker login or API key is required for this phase.
- This is research software, not investment advice.
