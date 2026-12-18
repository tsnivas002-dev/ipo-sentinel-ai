# IPO Sentinel AI: free-first research engine (Phase 1)

This bundle adds a GitHub Actions job that runs daily, reads the public IPO calendar, recalculates currently open issues using the opening and closing dates, attempts to retrieve the supplied RHP/DRHP PDFs, extracts machine-readable text, and writes a source-linked evidence index to `data/reports.json`.

## Important limitation

This is **Phase 1 of the financial-analysis and investment-risk engine**. The current phase generates a prospectus evidence index: document status, extraction coverage, page references, and short contextual excerpts for relevant sections. The code includes a strict 100-point scoring contract, but the current PDF extractor does not yet populate its required normalized metrics. A numeric score is therefore deliberately withheld until reliable financial figures (with units, periods, and page-level provenance) and risk disclosures can be extracted and validated. Missing information is not treated as zero or as low risk. This avoids presenting a made-up score as research.

SME documents may be absent because many SME offer documents are filed with exchanges rather than SEBI. The engine records that limitation rather than inventing a document link.

## Files

- `research_engine.py`: feed retrieval, date-based open-IPO filtering, PDF text extraction, evidence report generation, and a strict risk-score function that refuses incomplete metrics.
- `app.js`: dashboard integration that loads generated reports and shows extracted evidence.
- `requirements.txt`: open-source PDF extraction dependency.
- `.github/workflows/build-ipo-reports.yml`: manual and daily scheduled workflow.
- `data/reports.json`: placeholder replaced by the workflow output.

## Install in the existing repository

Upload the bundle's files and preserve these exact paths:

1. `research_engine.py` at repository root.
2. Replace the existing `app.js` at repository root with the bundled version.
3. Update the Overview table heading in `index.html` from `SCORE` to `ISSUE SIZE` (the existing row renderer displays issue size).
4. `requirements.txt` at repository root.
5. `.github/workflows/build-ipo-reports.yml` under `.github/workflows/`.
6. `data/reports.json` under `data/`.

Commit the changes to `main`. In GitHub, open **Actions**, select **Build IPO prospectus reports**, and choose **Run workflow**. The workflow also runs daily at 21:05 India time.

The repository must remain public for standard GitHub-hosted Actions runner use to be free. Check GitHub Actions billing before changing repository visibility or using larger runners.

## Data source and attribution

IPO calendar: https://rahulgokhale.in/api/v1/ipos/latest.json
API documentation and attribution: https://rahulgokhale.in/api/

The provider says the feed is refreshed daily and asks users to credit rahulgokhale.in. Its documentation states that SME offer documents are often not on SEBI and that source documents prevail.

## Security and reliability

No API keys or secrets are required in this phase. The script limits PDF downloads to 30 MB and extraction to 400 pages per document. PDFs may be scanned/image-only, encrypted, or unavailable; these are reported as extraction limitations. The workflow writes only the generated JSON report file.
