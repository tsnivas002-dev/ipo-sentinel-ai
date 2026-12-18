#!/usr/bin/env python3
"""Build source-linked IPO prospectus evidence reports for IPO Sentinel AI.

This first release deliberately does not manufacture a numeric investment-risk
score. It extracts an evidence index from official offer-document PDFs. A numeric
score is emitted only after verifiable structured metrics and scoring coverage
are implemented and validated.
"""
from __future__ import annotations

import io
import json
import math
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from pypdf import PdfReader

API_URL = "https://rahulgokhale.in/api/v1/ipos/latest.json"
SOURCE_HOME = "https://rahulgokhale.in/api/"
OUTPUT = Path("data/reports.json")
MAX_PDF_BYTES = 30 * 1024 * 1024
MAX_PAGES = 400
USER_AGENT = "IPO-Sentinel-AI/1.0 (public research; contact via GitHub repository)"

TOPICS = {
    "business_model": ["business overview", "our business", "business model", "competitive strengths"],
    "financial_performance": ["restated consolidated", "restated standalone", "revenue from operations", "profit for the year", "statement of profit and loss", "financial information"],
    "debt_and_liabilities": ["borrowings", "indebtedness", "contingent liabilities", "default", "secured loans", "unsecured loans"],
    "cash_flow": ["cash flows from operating activities", "net cash generated from operating", "cash and cash equivalents"],
    "customer_and_supplier_concentration": ["customer concentration", "top 10 customers", "major customers", "supplier concentration", "top 10 suppliers"],
    "related_parties_and_governance": ["related party transactions", "promoter group", "corporate governance", "conflict of interest"],
    "litigation_and_regulatory": ["outstanding litigation", "legal proceedings", "regulatory actions", "show cause notice", "tax proceedings"],
    "issue_structure_and_proceeds": ["objects of the offer", "objects of the issue", "offer for sale", "fresh issue", "utilisation of net proceeds"],
    "risk_factors": ["risk factors", "internal and external risks", "risks related to our business"],
    "valuation_and_peers": ["price to earnings", "price/earnings", "peer group", "industry peers", "earnings per share", "weighted average cost of acquisition"],
}


def fetch_bytes(url: str, limit: int = MAX_PDF_BYTES) -> bytes:
    req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/pdf,application/json,*/*"})
    with urlopen(req, timeout=35) as response:
        length = response.headers.get("Content-Length")
        if length and int(length) > limit:
            raise ValueError(f"Download exceeds {limit // (1024 * 1024)} MB limit")
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError(f"Download exceeds {limit // (1024 * 1024)} MB limit")
    return data


def clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def official_document_candidates(issue: dict) -> list[dict]:
    """Prefer RHP over DRHP, while retaining provenance and document type."""
    candidates: list[dict] = []
    prospectus = issue.get("prospectus") or {}
    if prospectus.get("rhp"):
        candidates.append({"kind": "RHP", "url": prospectus["rhp"], "filed_on": None})
    if prospectus.get("drhp"):
        candidates.append({"kind": "DRHP", "url": prospectus["drhp"], "filed_on": None})
    for doc in issue.get("documents") or []:
        if not isinstance(doc, dict) or not doc.get("url"):
            continue
        kind = str(doc.get("kind") or doc.get("title") or "DOCUMENT").upper()
        if any(term in kind for term in ("RHP", "DRHP", "PROSPECTUS", "ADDENDUM", "ADDENDA")):
            candidates.append({"kind": kind[:40], "url": doc["url"], "filed_on": doc.get("filed_on")})
    # Unique URLs while preserving order.
    seen, unique = set(), []
    for item in candidates:
        if item["url"] not in seen:
            seen.add(item["url"])
            unique.append(item)
    unique.sort(key=lambda x: (0 if "RHP" in x["kind"] and "DRHP" not in x["kind"] else 1, x["filed_on"] or ""), reverse=False)
    return unique


def extract_pdf_evidence(pdf_bytes: bytes) -> dict:
    if not pdf_bytes.startswith(b"%PDF"):
        raise ValueError("The linked document is not a directly downloadable PDF")
    reader = PdfReader(io.BytesIO(pdf_bytes), strict=False)
    if reader.is_encrypted:
        try:
            reader.decrypt("")
        except Exception as exc:
            raise ValueError("PDF is encrypted and could not be opened") from exc
    pages = []
    text_pages = 0
    for page_no, page in enumerate(reader.pages[:MAX_PAGES], start=1):
        try:
            text = clean_text(page.extract_text() or "")
        except Exception:
            text = ""
        if text:
            text_pages += 1
            pages.append((page_no, text))

    findings = []
    coverage = {}
    for category, terms in TOPICS.items():
        hits = []
        for page_no, page_text in pages:
            lower = page_text.lower()
            for term in terms:
                pos = lower.find(term.lower())
                if pos >= 0:
                    start, end = max(0, pos - 100), min(len(page_text), pos + len(term) + 170)
                    excerpt = page_text[start:end].strip()
                    hits.append({"page": page_no, "term": term, "excerpt": excerpt})
                    break
            if len(hits) >= 4:
                break
        coverage[category] = bool(hits)
        findings.extend({"category": category, **hit} for hit in hits)

    found_sections = sum(1 for key in ("business_model", "financial_performance", "debt_and_liabilities", "cash_flow", "risk_factors", "issue_structure_and_proceeds") if coverage.get(key))
    if text_pages == 0:
        confidence = "Low"
        extraction_note = "No machine-readable text was extracted. The document may be scanned or image-only."
    elif text_pages < 5 or found_sections < 2:
        confidence = "Limited"
        extraction_note = "Some text was extracted, but section coverage is incomplete. Manual verification is required."
    elif found_sections >= 5:
        confidence = "Moderate"
        extraction_note = "Several relevant sections were located. Extracted snippets are evidence pointers, not verified financial metrics."
    else:
        confidence = "Limited"
        extraction_note = "Partial section coverage only. Manual verification is required."

    return {
        "pages_total": len(reader.pages),
        "pages_with_text": text_pages,
        "coverage": coverage,
        "findings": findings,
        "confidence": confidence,
        "extraction_note": extraction_note,
    }


def is_open_today(issue: dict, today) -> bool:
    dates = issue.get("dates") or {}
    try:
        opening = datetime.strptime(str(dates.get("open")), "%Y-%m-%d").date()
        closing = datetime.strptime(str(dates.get("close")), "%Y-%m-%d").date()
        return opening <= today <= closing
    except (TypeError, ValueError):
        # Do not trust stale status when dates are missing/invalid.
        return False



def _has_provenance(metric: dict) -> bool:
    if not isinstance(metric, dict):
        return False
    value = metric.get("value")
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return False
    return (
        math.isfinite(numeric)
        and bool(metric.get("unit"))
        and bool(metric.get("period"))
        and str(metric.get("source_url", "")).startswith("https://")
        and isinstance(metric.get("page"), int)
        and metric["page"] > 0
    )


def calculate_risk_score(metrics: dict) -> dict:
    """Return a transparent 0-100 screening score only with complete evidence.

    This scoring contract is intentionally strict. Every input must include a
    value, unit, period, source URL and page number. The current PDF indexer does
    not populate these normalized metrics yet, so live reports remain Not rated.
    """
    required = (
        "debt_to_equity", "average_pat_margin_pct", "negative_pat_years",
        "positive_cfo_years", "peer_pe_premium_pct", "top10_customer_share_pct",
        "top10_supplier_share_pct", "material_governance_findings",
        "litigation_exposure_networth_pct", "ofs_share_pct",
    )
    missing = [key for key in required if not _has_provenance(metrics.get(key, {}))]
    if missing:
        return {"risk_score": None, "risk_band": "Not rated", "missing_metrics": missing,
                "status": "INSUFFICIENT_VERIFIED_METRICS"}

    def number(key: str) -> float:
        return float(metrics[key]["value"])

    debt = number("debt_to_equity")
    debt_points = 0 if debt <= 0.3 else 4 if debt <= 0.7 else 8 if debt <= 1.2 else 12 if debt <= 2 else 15

    pat_margin = number("average_pat_margin_pct")
    loss_years = number("negative_pat_years")
    profitability_points = 15 if loss_years >= 2 or pat_margin < 0 else 10 if loss_years == 1 or pat_margin < 5 else 5 if pat_margin < 10 else 2 if pat_margin < 15 else 0

    cfo_years = number("positive_cfo_years")
    cash_points = 0 if cfo_years >= 3 else 5 if cfo_years == 2 else 10 if cfo_years == 1 else 15

    peer_premium = number("peer_pe_premium_pct")
    valuation_points = 0 if peer_premium <= 0 else 4 if peer_premium <= 10 else 9 if peer_premium <= 25 else 15 if peer_premium <= 50 else 20

    customer_share = number("top10_customer_share_pct")
    concentration_points = 0 if customer_share <= 20 else 3 if customer_share <= 35 else 7 if customer_share <= 50 else 10

    supplier_share = number("top10_supplier_share_pct")
    supplier_points = 0 if supplier_share <= 20 else 2 if supplier_share <= 35 else 4 if supplier_share <= 50 else 5

    governance_findings = number("material_governance_findings")
    governance_points = 0 if governance_findings == 0 else 5 if governance_findings == 1 else 10

    litigation_pct = number("litigation_exposure_networth_pct")
    litigation_points = 0 if litigation_pct <= 5 else 2 if litigation_pct <= 15 else 4 if litigation_pct <= 30 else 5

    ofs_pct = number("ofs_share_pct")
    structure_points = 1 if ofs_pct <= 25 else 3 if ofs_pct <= 60 else 5

    components = {
        "leverage": {"points": debt_points, "max": 15},
        "profitability": {"points": profitability_points, "max": 15},
        "cash_flow": {"points": cash_points, "max": 15},
        "valuation": {"points": valuation_points, "max": 20},
        "customer_concentration": {"points": concentration_points, "max": 10},
        "supplier_concentration": {"points": supplier_points, "max": 5},
        "governance": {"points": governance_points, "max": 10},
        "litigation": {"points": litigation_points, "max": 5},
        "offer_structure": {"points": structure_points, "max": 5},
    }
    score = sum(item["points"] for item in components.values())
    band = "Low" if score <= 20 else "Moderate-low" if score <= 40 else "Moderate" if score <= 60 else "High" if score <= 80 else "Very high"
    return {"risk_score": score, "risk_band": band, "components": components,
            "status": "PROVISIONAL_RULE_BASED_SCORE",
            "note": "Screening heuristic only. Review source evidence and prospectus disclosures."}

def make_report(issue: dict, today) -> dict:
    docs = official_document_candidates(issue)
    base = {
        "id": issue.get("id") or re.sub(r"[^a-z0-9]+", "-", str(issue.get("name", "ipo")).lower()).strip("-"),
        "name": issue.get("name") or "Unnamed issue",
        "board": issue.get("board"),
        "industry": issue.get("industry"),
        "about": issue.get("about"),
        "status": "Open",
        "price_band": issue.get("price_band"),
        "issue_price": issue.get("issue_price"),
        "issue_size": issue.get("issue_size"),
        "shares_offered": issue.get("shares_offered"),
        "lot_size": issue.get("lot_size"),
        "min_investment": issue.get("min_investment"),
        "dates": issue.get("dates") or {},
        "isin": issue.get("isin"),
        "exchanges": issue.get("exchanges"),
        "symbol": issue.get("symbol"),
        "source": SOURCE_HOME,
        "documents": docs,
        "generated_at": datetime.now(ZoneInfo("Asia/Kolkata")).isoformat(timespec="seconds"),
        "risk_score": None,
        "risk_band": "Not rated",
        "score_status": "INSUFFICIENT_VERIFIED_METRICS",
        "score_note": "No numeric risk score is issued until financial metrics and material risk disclosures can be extracted with reliable units, periods and page-level provenance. Missing data is not treated as zero or low risk.",
        "confidence": "Low",
        "coverage": {},
        "findings": [],
        "document_status": "NOT_FOUND",
        "extraction_note": "No official RHP/DRHP link was supplied by the source for this issue.",
    }
    if not docs:
        return base

    # Try each candidate in priority order until one is a readable PDF.
    errors = []
    for doc in docs:
        try:
            pdf = fetch_bytes(doc["url"])
            evidence = extract_pdf_evidence(pdf)
            base.update(evidence)
            base["document_status"] = "TEXT_EXTRACTED" if evidence["pages_with_text"] else "NO_TEXT_EXTRACTED"
            base["primary_document"] = doc
            base["extraction_note"] = evidence["extraction_note"]
            return base
        except Exception as exc:
            errors.append(f"{doc['kind']}: {str(exc)[:180]}")
    base["document_status"] = "DOWNLOAD_OR_EXTRACTION_FAILED"
    base["extraction_note"] = " | ".join(errors) if errors else "Document could not be processed."
    return base


def main() -> int:
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    try:
        raw = fetch_bytes(API_URL, limit=8 * 1024 * 1024)
        payload = json.loads(raw.decode("utf-8"))
    except Exception as exc:
        print(f"ERROR: Could not retrieve IPO feed: {exc}", file=sys.stderr)
        return 1

    issues = payload.get("issues")
    if not isinstance(issues, list):
        print("ERROR: IPO feed has no 'issues' array", file=sys.stderr)
        return 1

    open_issues = [issue for issue in issues if isinstance(issue, dict) and is_open_today(issue, today)]
    reports = []
    for index, issue in enumerate(open_issues, start=1):
        name = issue.get("name") or "Unnamed issue"
        print(f"[{index}/{len(open_issues)}] Processing {name}")
        reports.append(make_report(issue, today))
        time.sleep(0.5)  # Be polite to the document hosts.

    result = {
        "schema_version": 1,
        "generated_at": datetime.now(ZoneInfo("Asia/Kolkata")).isoformat(timespec="seconds"),
        "as_of_date": today.isoformat(),
        "source": API_URL,
        "source_home": SOURCE_HOME,
        "source_updated_at": (payload.get("meta") or {}).get("updated_at"),
        "issue_count_in_feed": len(issues),
        "open_issue_count": len(open_issues),
        "report_count": len(reports),
        "risk_methodology": "Risk score withheld until a minimum set of verified quantitative metrics and disclosures is available. Evidence completeness is shown separately.",
        "reports": reports,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {OUTPUT}: {len(reports)} open IPO reports")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
