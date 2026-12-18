const IPO_API = "https://rahulgokhale.in/api/v1/ipos/latest.json";
const SOURCE_HOME = "https://rahulgokhale.in/api/";
let ipoData = [];
let researchReports = [];
let researchFeedStatus = "NOT_LOADED";
const $ = (selector) => document.querySelector(selector);

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

function dateLabel(value) {
  if (!value) return "Not published";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric"
  });
}

function priceBand(value) {
  if (!value) return "Not announced";
  if (typeof value === "string") return value;
  if (value.text) return value.text;
  if (value.min != null && value.max != null) return `₹${value.min}–₹${value.max}`;
  return "Not announced";
}

function displaySize(value, sharesOffered) {
  if (value && typeof value === "object") return value.text || "Not published";
  return value ?? sharesOffered ?? "Not published";
}

function statusLabel(issue) {
  const status = String(issue.status || "").toLowerCase();
  return ({ upcoming: "Upcoming", open: "Open", awaiting: "Awaiting", closed: "Closed", listed: "Listed" })[status] || "Unconfirmed";
}

function safeIssue(issue) {
  return {
    id: issue.id || "",
    name: issue.name || "Unnamed issue",
    sector: issue.industry || issue.board || "Not classified",
    status: statusLabel(issue),
    band: priceBand(issue.price_band),
    size: displaySize(issue.issue_size, issue.shares_offered),
    open: issue.dates?.open,
    close: issue.dates?.close,
    board: issue.board || "",
    rhp: issue.prospectus?.rhp || issue.prospectus?.drhp || "",
    isin: issue.isin || "",
    url: issue.prospectus?.rhp || issue.prospectus?.drhp || ""
  };
}

function row(issue) {
  const company = issue.url
    ? `<a href="${esc(issue.url)}" target="_blank" rel="noopener">${esc(issue.name)}</a>`
    : esc(issue.name);
  return `<tr>
    <td><b>${company}</b><small>${esc(issue.board)}${issue.isin ? ` · ${esc(issue.isin)}` : ""}</small></td>
    <td>${esc(issue.sector)}</td>
    <td><span class="status ${esc(issue.status)}">${esc(issue.status)}</span></td>
    <td>${esc(issue.band)}</td>
    <td>${esc(issue.size)}</td>
  </tr>`;
}

function normalizeName(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function findReport(issue) {
  const key = normalizeName(issue.id || issue.name);
  return researchReports.find((report) =>
    normalizeName(report.id) === key || normalizeName(report.name) === normalizeName(issue.name)
  );
}

function riskLabel(report) {
  if (typeof report?.risk_score !== "number") return "Not rated";
  if (report.risk_score <= 20) return "Low";
  if (report.risk_score <= 40) return "Moderate-low";
  if (report.risk_score <= 60) return "Moderate";
  if (report.risk_score <= 80) return "High";
  return "Very high";
}

function renderFindings(report) {
  const findings = Array.isArray(report?.findings) ? report.findings : [];
  if (!findings.length) return '<p class="muted">No searchable text evidence was extracted. The PDF may be scanned, unavailable or image-only.</p>';
  return `<ul>${findings.slice(0, 16).map((item) => `
    <li><b>${esc(String(item.category || "Disclosure").replaceAll("_", " "))}</b> · Page ${esc(item.page ?? "?")}
      <p class="muted">${esc(item.excerpt || "")}</p>
    </li>`).join("")}</ul>`;
}

function renderAnalyzer() {
  const openIPOs = ipoData.filter((issue) => issue.status === "Open");
  const countNode = $("#analyzerCount");
  const statusNode = $("#analyzerStatus");
  const listNode = $("#analyzerList");
  if (!countNode || !statusNode || !listNode) return;

  countNode.textContent = openIPOs.length;
  statusNode.textContent = researchFeedStatus === "LOADED" ? "REPORTS LOADED" : "EVIDENCE PENDING";

  if (!openIPOs.length) {
    listNode.innerHTML = '<div class="panel">No currently open IPOs were returned by the source. Check the IPO tracker for other statuses.</div>';
    return;
  }

  listNode.innerHTML = openIPOs.map((issue) => {
    const report = findReport(issue);
    const score = typeof report?.risk_score === "number"
      ? `${report.risk_score}/100 · ${riskLabel(report)}`
      : "Not rated · verified metrics pending";
    const documentUrl = report?.primary_document?.url || report?.documents?.[0]?.url || issue.url;
    const documentStatus = report?.document_status || "REPORT_NOT_GENERATED";
    const confidence = report?.confidence || "Not available";
    const coverage = report?.coverage || {};
    const coverageItems = Object.entries(coverage).filter(([, present]) => present).map(([key]) =>
      `<span class="status">${esc(key.replaceAll("_", " "))}</span>`
    ).join(" ");

    return `<div class="panel">
      <h2>${esc(issue.name)}</h2>
      <p class="muted">${esc(issue.sector)} · ${esc(issue.board)}</p>
      <div class="line"><span>Status</span><b>OPEN</b></div>
      <div class="line"><span>Price band</span><b>${esc(issue.band)}</b></div>
      <div class="line"><span>Issue size</span><b>${esc(issue.size)}</b></div>
      <div class="line"><span>Opens</span><b>${esc(dateLabel(issue.open))}</b></div>
      <div class="line"><span>Closes</span><b>${esc(dateLabel(issue.close))}</b></div>
      <div class="line"><span>Investment risk</span><b>${esc(score)}</b></div>
      <div class="line"><span>Evidence confidence</span><b>${esc(confidence)}</b></div>
      <div class="line"><span>Document status</span><b>${esc(documentStatus.replaceAll("_", " "))}</b></div>
      ${documentUrl ? `<p><a href="${esc(documentUrl)}" target="_blank" rel="noopener">Open offer document</a></p>` : '<p class="muted">No offer-document link supplied by the feed.</p>'}
      ${coverageItems ? `<p>${coverageItems}</p>` : ""}
      <div class="warning">
        <b>${report ? "PROSPECTUS EVIDENCE REPORT" : "RESEARCH PENDING"}</b>
        ${esc(report?.score_note || "The automated evidence report has not been generated yet. Financial statements and valuation must be verified before a numeric risk score is issued.")}
      </div>
      ${report ? `<details><summary>View extracted report evidence</summary>
        <p class="muted">Generated: ${esc(report.generated_at || "Not available")} · Pages with text: ${esc(report.pages_with_text ?? 0)} / ${esc(report.pages_total ?? 0)}</p>
        <p>${esc(report.extraction_note || "")}</p>
        ${renderFindings(report)}
      </details>` : ""}
    </div>`;
  }).join("");
}

function draw() {
  const query = ($('#search')?.value || "").toLowerCase();
  const selectedStatus = $('#status')?.value || "All";
  const filtered = ipoData.filter((issue) =>
    (issue.name + " " + issue.sector + " " + issue.board).toLowerCase().includes(query) &&
    (selectedStatus === "All" || issue.status === selectedStatus)
  );
  if ($('#homeRows')) {
    $('#homeRows').innerHTML = ipoData.slice(0, 6).map(row).join("") ||
      '<tr><td colspan="5">No IPO records were returned by the source.</td></tr>';
  }
  if ($('#ipoRows')) {
    $('#ipoRows').innerHTML = filtered.map(row).join("") ||
      '<tr><td colspan="5">No matching IPO records.</td></tr>';
  }
  renderAnalyzer();
}

async function loadResearchReports() {
  try {
    const response = await fetch("data/reports.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Report file returned ${response.status}`);
    const payload = await response.json();
    researchReports = Array.isArray(payload.reports) ? payload.reports : [];
    researchFeedStatus = "LOADED";
  } catch (error) {
    researchReports = [];
    researchFeedStatus = "NOT_LOADED";
    console.warn("IPO research reports are not available yet:", error);
  }
  renderAnalyzer();
}

async function loadIPOs() {
  const notice = $('#feedNotice');
  try {
    const response = await fetch(IPO_API, { cache: "no-store" });
    if (!response.ok) throw new Error(`Source returned ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.issues)) throw new Error("Unexpected data format");

    ipoData = payload.issues.map(safeIssue);
    const metadata = payload.meta || {};
    const updated = metadata.updated_at || metadata.updated || "Not provided";

    if ($('#modeBadge')) $('#modeBadge').textContent = "PUBLIC DATA";
    if (notice) notice.innerHTML = `<b>PUBLIC DATA</b> Loaded ${ipoData.length} IPO records. Source updates daily. Confirm details using linked exchange / offer documents.`;
    if ($('#totalCount')) $('#totalCount').textContent = ipoData.length;
    if ($('#openCount')) $('#openCount').textContent = ipoData.filter((issue) => issue.status === "Open").length;
    if ($('#upcomingCount')) $('#upcomingCount').textContent = ipoData.filter((issue) => issue.status === "Upcoming").length;
    if ($('#freshness')) $('#freshness').textContent = updated.includes("T") ? new Date(updated).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : updated.slice(0, 10);
    if ($('#freshnessNote')) $('#freshnessNote').textContent = "Source update timestamp";
    if ($('#homeSource')) $('#homeSource').innerHTML = `Source: <a href="${SOURCE_HOME}" target="_blank" rel="noopener">Rahul Gokhale public IPO dataset</a> · <a href="${IPO_API}" target="_blank" rel="noopener">Raw JSON</a>`;
    if ($('#ipoNotice')) $('#ipoNotice').innerHTML = `<b>VERIFY</b> This third-party dataset says IPO calendar data is sourced from NSE/BSE and filings from SEBI. Always check original documents. <a href="${SOURCE_HOME}" target="_blank" rel="noopener">Source details</a>.`;
    draw();
  } catch (error) {
    if ($('#modeBadge')) $('#modeBadge').textContent = "FEED ERROR";
    if (notice) notice.innerHTML = `<b>FEED UNAVAILABLE</b> Could not load the public IPO feed (${esc(error.message)}). No fictional records will be shown. Refresh later or check the source directly: <a href="${IPO_API}" target="_blank" rel="noopener">open data feed</a>.`;
    if ($('#totalCount')) $('#totalCount').textContent = "0";
    if ($('#openCount')) $('#openCount').textContent = "0";
    if ($('#upcomingCount')) $('#upcomingCount').textContent = "0";
    if ($('#freshness')) $('#freshness').textContent = "N/A";
    if ($('#freshnessNote')) $('#freshnessNote').textContent = "Feed not loaded";
    ipoData = [];
    draw();
  }
}

document.querySelectorAll("nav button").forEach((button) => {
  button.onclick = () => {
    document.querySelectorAll("nav button,.tab").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const tab = $(`#${button.dataset.tab}`);
    if (tab) tab.classList.add("active");
    window.scrollTo(0, 0);
  };
});

if ($('#search')) $('#search').oninput = draw;
if ($('#status')) $('#status').onchange = draw;

draw();
loadIPOs();
loadResearchReports();
