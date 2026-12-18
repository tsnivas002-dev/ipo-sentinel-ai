const IPO_API="https://rahulgokhale.in/api/v1/ipos/latest.json";
const SOURCE_HOME="https://rahulgokhale.in/api/";
let ipoData=[];
const $=x=>document.querySelector(x);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function dateLabel(v){if(!v)return "Not published";const d=new Date(v+"T00:00:00");return isNaN(d)?v:d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});}
function priceBand(x){if(x?.text)return x.text;if(x?.min!=null&&x?.max!=null)return `₹${x.min}–₹${x.max}`;return "Not announced";}
function statusLabel(x){const s=String(x.status||"").toLowerCase();return ({upcoming:"Upcoming",open:"Open",awaiting:"Awaiting",closed:"Closed",listed:"Listed"})[s]||"Unconfirmed";}
function safeIssue(x){return {name:x.name||"Unnamed issue",sector:x.industry||x.board||"Not classified",status:statusLabel(x),band:priceBand(x.price_band),size:x.issue_size?.text||x.issue_size||x.shares_offered||"Not published",open:x.dates?.open,close:x.dates?.close,board:x.board||"",rhp:x.prospectus?.rhp||x.prospectus?.drhp||"",isin:x.isin||"",url:x.prospectus?.rhp||x.prospectus?.drhp||""};}
function row(x){const link=x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`:esc(x.name);return `<tr><td><b>${link}</b><small>${esc(x.board)}${x.isin?" · "+esc(x.isin):""}</small></td><td>${esc(x.sector)}</td><td><span class="status ${esc(x.status)}">${esc(x.status)}</span></td><td>${esc(x.band)}</td><td>${esc(x.size)}</td></tr>`;}
function draw(){const q=($('#search')?.value||"").toLowerCase(),st=$('#status')?.value||"All";const filtered=ipoData.filter(x=>(x.name+" "+x.sector+" "+x.board).toLowerCase().includes(q)&&(st==="All"||x.status===st));$('#homeRows').innerHTML=ipoData.slice(0,6).map(row).join("")||'<tr><td colspan="5">No IPO records were returned by the source.</td></tr>';$('#ipoRows').innerHTML=filtered.map(row).join("")||'<tr><td colspan="5">No matching IPO records.</td></tr>';}
async function loadIPOs(){const notice=$('#feedNotice');try{const res=await fetch(IPO_API,{cache:"no-store"});if(!res.ok)throw new Error(`Source returned ${res.status}`);const json=await res.json();if(!Array.isArray(json.issues))throw new Error("Unexpected data format");ipoData=json.issues.map(safeIssue);const meta=json.meta||{};const updated=meta.updated_at||meta.updated||"Not provided";$('#modeBadge').textContent="PUBLIC DATA";notice.innerHTML=`<b>PUBLIC DATA</b> Loaded ${ipoData.length} IPO records. Source updates daily. Confirm details using linked exchange / offer documents.`;$('#totalCount').textContent=ipoData.length;$('#openCount').textContent=ipoData.filter(x=>x.status==="Open").length;$('#upcomingCount').textContent=ipoData.filter(x=>x.status==="Upcoming").length;$('#freshness').textContent=updated.includes("T")?new Date(updated).toLocaleDateString("en-IN",{day:"2-digit",month:"short"}):updated.slice(0,10);$('#freshnessNote').textContent="Source update timestamp";$('#homeSource').innerHTML=`Source: <a href="${SOURCE_HOME}" target="_blank" rel="noopener">Rahul Gokhale public IPO dataset</a> · <a href="${IPO_API}" target="_blank" rel="noopener">Raw JSON</a>`;$('#ipoNotice').innerHTML=`<b>VERIFY</b> This third-party dataset says IPO calendar data is sourced from NSE/BSE and filings from SEBI. Always check original documents. <a href="${SOURCE_HOME}" target="_blank" rel="noopener">Source details</a>.`;draw();}catch(e){$('#modeBadge').textContent="FEED ERROR";notice.innerHTML=`<b>FEED UNAVAILABLE</b> Could not load the public IPO feed (${esc(e.message)}). No fictional records will be shown. Refresh later or check the source directly: <a href="${IPO_API}" target="_blank" rel="noopener">open data feed</a>.`;$('#totalCount').textContent="0";$('#openCount').textContent="0";$('#upcomingCount').textContent="0";$('#freshness').textContent="N/A";$('#freshnessNote').textContent="Feed not loaded";ipoData=[];draw();}}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{document.querySelectorAll('nav button,.tab').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('#'+b.dataset.tab).classList.add('active');window.scrollTo(0,0)});$('#search').oninput=draw;$('#status').onchange=draw;
function renderAnalyzer(){
  const openIPOs=ipoData.filter(x=>x.status==="Open");
  $('#analyzerCount').textContent=openIPOs.length;
  $('#analyzerStatus').textContent="DATA LOADED";

  if(!openIPOs.length){
    $('#analyzerList').innerHTML=
      '<div class="panel">No currently open IPOs were returned by the source. Check the IPO tracker for other statuses.</div>';
    return;
  }

  $('#analyzerList').innerHTML=openIPOs.map(x=>`
    <div class="panel">
      <h2>${esc(x.name)}</h2>
      <p class="muted">${esc(x.sector)}</p>
      <div class="line"><span>Status</span><b>OPEN</b></div>
      <div class="line"><span>Price band</span><b>${esc(x.band)}</b></div>
      <div class="line"><span>Issue size</span><b>${esc(x.size)}</b></div>
      <div class="line"><span>Opens</span><b>${esc(dateLabel(x.open))}</b></div>
      <div class="line"><span>Closes</span><b>${esc(dateLabel(x.close))}</b></div>
      ${x.url?`<p><a href="${esc(x.url)}" target="_blank" rel="noopener">View prospectus / RHP</a></p>`:'<p class="muted">Prospectus link unavailable</p>'}
      <div class="warning">
        <b>RESEARCH PENDING</b>
        Financial statements and valuation require verified prospectus data.
      </div>
    </div>
  `).join('');
}

function draw(){
  const q=($('#search')?.value||"").toLowerCase();
  const st=$('#status')?.value||"All";

  const filtered=ipoData.filter(x=>
    (x.name+" "+x.sector+" "+x.board).toLowerCase().includes(q)&&
    (st==="All"||x.status===st)
  );

  $('#homeRows').innerHTML=ipoData.slice(0,6).map(row).join('')||
    '<tr><td colspan="5">No IPO records returned.</td></tr>';

  $('#ipoRows').innerHTML=filtered.map(row).join('')||
    '<tr><td colspan="5">No matching IPO records.</td></tr>';

  renderAnalyzer();
}

draw();
loadIPOs();
