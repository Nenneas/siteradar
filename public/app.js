let latestResult = null;
let latestLeads = [];
let activeTab = "head";
let activeEventSource = null;
let activeLeadsES = null;
let currentOutreachLead = null;
let outreachLang = "de";

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function switchMode(mode) {
  const isAudit = mode === "audit";
  $("modeAuditBtn").classList.toggle("active", isAudit);
  $("modeLeadsBtn").classList.toggle("active", !isAudit);
  $("auditModeView").classList.toggle("hidden", !isAudit);
  $("leadsModeView").classList.toggle("hidden", isAudit);
}

async function init() {
  try {
    const [healthRes, presetRes] = await Promise.all([
      fetch("/api/health").then((r) => r.json()),
      fetch("/api/presets").then((r) => r.json()),
    ]);

    const pills = [
      ["Grok AI", healthRes.providers?.grok],
      ["Olostep", healthRes.providers?.olostep],
      ["Apify", healthRes.providers?.apify],
      ["Langfuse", healthRes.providers?.langfuse],
    ];
    $("providerPills").innerHTML = pills
      .map(([name, on]) => `<span class="pill ${on ? "on" : ""}">${name}: ${on ? "Live" : "Fallback"}</span>`)
      .join("");

    const presets = presetRes.presets || [];
    $("presetButtons").innerHTML = presets
      .map(
        (p) =>
          `<button type="button" class="btn-preset" data-id="${escapeHtml(p.id)}" title="${escapeHtml(p.subtitle)}">${escapeHtml(p.label)}</button>`
      )
      .join("");

    $("presetButtons").addEventListener("click", (e) => {
      const btn = e.target.closest(".btn-preset");
      if (!btn) return;
      const preset = presets.find((p) => p.id === btn.dataset.id);
      if (!preset) return;
      $("urlInput").value = preset.url;
      $("businessInput").value = preset.businessName || "";
      $("cityInput").value = preset.city || "";
      clearManualMaps();
      startAudit();
    });
  } catch (err) {
    console.error("Init error", err);
  }
}

function clearManualMaps() {
  ["mmName", "mmAddress", "mmPhone", "mmHours", "mmWebsite"].forEach((id) => {
    $(id).value = "";
  });
}

function collectManualMaps() {
  const m = {
    name: $("mmName").value.trim() || undefined,
    address: $("mmAddress").value.trim() || undefined,
    phone: $("mmPhone").value.trim() || undefined,
    hours: $("mmHours").value.trim() || undefined,
    website: $("mmWebsite").value.trim() || undefined,
  };
  return Object.values(m).some(Boolean) ? m : null;
}

function collectPartnerFooter() {
  const p = {
    name: $("partnerName").value.trim() || undefined,
    email: $("partnerEmail").value.trim() || undefined,
    phone: $("partnerPhone").value.trim() || undefined,
  };
  return Object.values(p).some(Boolean) ? p : undefined;
}

function appendStep(listEl, step) {
  const li = document.createElement("li");
  li.className = "step-item";
  li.innerHTML = `
    <span class="step-dot ${escapeHtml(step.status || "running")}"></span>
    <span>${escapeHtml(step.message)}</span>
    ${step.durationMs !== undefined ? `<span class="step-ms">${step.durationMs} ms</span>` : ""}
  `;
  listEl.appendChild(li);
}

// =========================================================================
// TAB 1: SINGLE WEBSITE AUDIT
// =========================================================================
function startAudit() {
  const url = $("urlInput").value.trim();
  if (!url) return;

  if (activeEventSource) {
    activeEventSource.close();
    activeEventSource = null;
  }

  $("errorBanner").classList.add("hidden");
  $("resultsArea").classList.add("hidden");
  $("stepsCard").classList.remove("hidden");
  $("stepFeed").innerHTML = "";
  $("runStatusBadge").textContent = "Checking...";
  $("runStatusBadge").className = "status-pill running";
  $("runBtn").disabled = true;

  const params = new URLSearchParams({ url });
  const biz = $("businessInput").value.trim();
  const city = $("cityInput").value.trim();
  if (biz) params.set("businessName", biz);
  if (city) params.set("city", city);

  const manual = collectManualMaps();
  if (manual) params.set("manualMaps", JSON.stringify(manual));

  const es = new EventSource(`/api/audit/stream?${params.toString()}`);
  activeEventSource = es;

  es.addEventListener("step", (ev) => {
    appendStep($("stepFeed"), JSON.parse(ev.data));
  });

  es.addEventListener("result", (ev) => {
    const data = JSON.parse(ev.data);
    latestResult = data;
    es.close();
    activeEventSource = null;
    $("runBtn").disabled = false;
    $("runStatusBadge").textContent = "Complete";
    $("runStatusBadge").className = "status-pill done";
    renderResult(data);
  });

  es.addEventListener("error", (ev) => {
    let msg = "Could not complete check. Make sure the website URL is reachable.";
    if (ev.data) {
      try {
        msg = JSON.parse(ev.data).error || msg;
      } catch {}
    }
    es.close();
    activeEventSource = null;
    $("runBtn").disabled = false;
    $("runStatusBadge").textContent = "Error";
    $("errorBanner").textContent = msg;
    $("errorBanner").classList.remove("hidden");
  });
}

function barClass(score) {
  if (score >= 75) return "bar-good";
  if (score >= 50) return "bar-mid";
  return "bar-bad";
}

function renderIssues() {
  if (!latestResult) return;
  const showTech = $("techDetailsToggle").checked;
  const issues = latestResult.audit.issues;
  $("issueCountBadge").textContent = `${issues.length} item(s)`;
  if (issues.length === 0) {
    $("issuesList").innerHTML = `<p class="muted-note">No issues found — great job!</p>`;
    return;
  }
  $("issuesList").innerHTML = issues
    .map((iss) => {
      const title = showTech ? iss.title : iss.ownerTitle || iss.title;
      const exp = showTech ? iss.explanation : iss.ownerExplanation || iss.explanation;
      return `
        <div class="issue-item sev-${escapeHtml(iss.severity)}">
          <div class="issue-head">
            <span class="sev-tag">${escapeHtml(iss.severity)}</span>
            <span class="issue-title">${escapeHtml(title)}</span>
          </div>
          <p class="issue-exp">${escapeHtml(exp)}</p>
          ${showTech ? `<p class="issue-impact"><strong>Impact:</strong> ${escapeHtml(iss.impact)}</p>` : ""}
        </div>
      `;
    })
    .join("");
}

function renderResult(data) {
  const { audit, crawl, maps, fixes } = data;
  $("resultsArea").classList.remove("hidden");

  $("overallScoreVal").textContent = audit.overallScore;
  $("scoreRing").style.setProperty("--pct", `${audit.overallScore}%`);
  $("gradeBadge").textContent = `Grade ${audit.grade}`;
  $("crawlMeta").textContent = `${crawl.pages.length} page(s) checked · ${crawl.durationMs} ms`;

  $("execSummary").textContent = fixes.executiveSummary;
  $("fixGenBadge").textContent =
    fixes.generator === "grok" ? `Grok AI (${fixes.model})` : "LokalCheck Fix Engine";

  $("categoryBars").innerHTML = audit.categories
    .map(
      (c) => `
      <div class="cat-box">
        <div class="cat-top">
          <span>${escapeHtml(c.label)}</span>
          <span>${c.score}/100</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill ${barClass(c.score)}" style="width:${c.score}%"></div>
        </div>
      </div>
    `
    )
    .join("");

  $("mapsStatusBadge").textContent = maps.status === "live" ? "Live Google Maps" : maps.status;
  $("mapsNote").textContent =
    maps.note ||
    (maps.rating ? `Google Rating: ${maps.rating}★ (${maps.reviewCount || 0} reviews)` : `Matched query: ${maps.query}`);

  $("napTableBody").innerHTML = audit.napDiff
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.field)}</strong></td>
        <td>${escapeHtml(r.mapsValue || "—")}</td>
        <td>${escapeHtml(r.websiteValue || "—")}</td>
        <td><span class="diff-badge diff-${escapeHtml(r.status)}">${escapeHtml(r.status.replace(/_/g, " "))}</span></td>
        <td>${escapeHtml(r.detail)}</td>
      </tr>
    `
    )
    .join("");

  renderIssues();
  $("dachDisclaimer").textContent = audit.dachDisclaimer;
  renderActivePatch();
}

function getActivePatchText() {
  if (!latestResult) return "";
  const f = latestResult.fixes;
  if (activeTab === "head") return f.headSeoSnippet;
  if (activeTab === "jsonld") return f.localBusinessJsonLd;
  if (activeTab === "cta") return f.contactCtaHtml;
  return f.dachChecklist.map((d) => `[${d.status.toUpperCase()}] ${d.item}: ${d.detail}`).join("\n");
}

function renderActivePatch() {
  if (!latestResult) return;
  if (activeTab === "dach") {
    $("patchCodeWrap").classList.add("hidden");
    $("dachChecklistWrap").classList.remove("hidden");
    $("dachChecklistWrap").innerHTML = latestResult.fixes.dachChecklist
      .map((d) => {
        const icon = d.status === "ok" ? "✓" : d.status === "missing" ? "✕" : "!";
        return `
          <div class="check-row">
            <span class="check-icon check-${escapeHtml(d.status)}">${icon}</span>
            <div>
              <strong>${escapeHtml(d.item)}</strong>
              <div class="muted-note">${escapeHtml(d.detail)}</div>
            </div>
          </div>
        `;
      })
      .join("");
  } else {
    $("dachChecklistWrap").classList.add("hidden");
    $("patchCodeWrap").classList.remove("hidden");
    $("patchCode").textContent = getActivePatchText();
  }
}

async function getFreshReports() {
  if (!latestResult) return null;
  const partner = collectPartnerFooter();
  if (!partner) return latestResult.reports;
  try {
    const res = await fetch("/api/reports/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        crawl: latestResult.crawl,
        maps: latestResult.maps,
        audit: latestResult.audit,
        fixes: latestResult.fixes,
        partner,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return data.reports;
    }
  } catch {}
  return latestResult.reports;
}

function openPrintableHtml(htmlContent) {
  const win = window.open("", "_blank");
  if (!win) {
    // Fallback to file download if popup blocked
    downloadFile(htmlContent, "lokalcheck-report.html", "text/html;charset=utf-8");
    return;
  }
  win.document.open();
  win.document.write(htmlContent);
  win.document.close();
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// =========================================================================
// TAB 2: LOCAL LEAD FINDER
// =========================================================================
function startLeadDiscovery() {
  const location = $("leadLocationInput").value.trim();
  const branch = $("leadBranchInput").value.trim();
  const limit = $("leadLimitSelect").value;
  if (!location || !branch) return;

  if (activeLeadsES) {
    activeLeadsES.close();
    activeLeadsES = null;
  }

  $("leadsErrorBanner").classList.add("hidden");
  $("leadsResultsSection").classList.add("hidden");
  $("leadsProgressCard").classList.remove("hidden");
  $("leadsProgressFeed").innerHTML = "";
  $("leadsStatusBadge").textContent = "Searching & Auditing...";
  $("leadsStatusBadge").className = "status-pill running";
  $("findLeadsBtn").disabled = true;

  const params = new URLSearchParams({ location, branch, limit });
  const es = new EventSource(`/api/leads/stream?${params.toString()}`);
  activeLeadsES = es;

  es.addEventListener("progress", (ev) => {
    const data = JSON.parse(ev.data);
    appendStep($("leadsProgressFeed"), { status: "running", message: data.message });
  });

  es.addEventListener("result", (ev) => {
    const data = JSON.parse(ev.data);
    latestLeads = data.leads || [];
    es.close();
    activeLeadsES = null;
    $("findLeadsBtn").disabled = false;
    $("leadsStatusBadge").textContent = `Found ${latestLeads.length} leads (${Math.round(data.durationMs / 1000)}s)`;
    $("leadsStatusBadge").className = "status-pill done";
    appendStep($("leadsProgressFeed"), { status: "done", message: `Sorted ${latestLeads.length} local businesses — hottest prospects first.`, durationMs: data.durationMs });
    renderLeads(data);
  });

  es.addEventListener("error", (ev) => {
    let msg = "Lead discovery failed.";
    if (ev.data) {
      try {
        msg = JSON.parse(ev.data).error || msg;
      } catch {}
    }
    es.close();
    activeLeadsES = null;
    $("findLeadsBtn").disabled = false;
    $("leadsStatusBadge").textContent = "Error";
    $("leadsErrorBanner").textContent = msg;
    $("leadsErrorBanner").classList.remove("hidden");
  });
}

function leadScoreClass(score) {
  if (score < 60) return "lead-score-hot";
  if (score < 78) return "lead-score-warm";
  return "lead-score-good";
}

function renderLeads(data) {
  $("leadsResultsSection").classList.remove("hidden");
  $("leadsSourceNote").textContent = data.sourceNote;
  $("leadsCountBadge").textContent = `Source: ${data.source} · ${data.leads.length} lead(s)`;

  $("leadsGrid").innerHTML = data.leads
    .map((lead, idx) => {
      const telHref = lead.phone ? lead.phone.replace(/[^+\d]/g, "") : "";
      return `
        <article class="lead-card">
          <div class="lead-top">
            <div>
              <h3 class="lead-name">${idx + 1}. ${escapeHtml(lead.name)}</h3>
              <div class="lead-branch">${escapeHtml(lead.branch)}${lead.rating ? ` · ${lead.rating}★ (${lead.reviewCount || 0})` : ""}</div>
            </div>
            <span class="lead-score-pill ${leadScoreClass(lead.overallScore)}">${lead.overallScore}/100</span>
          </div>

          <div class="lead-details">
            <div><strong>Address:</strong> ${escapeHtml(lead.address || "Not listed")}</div>
            <div><strong>Phone:</strong> ${lead.phone ? `<a href="tel:${escapeHtml(telHref)}">${escapeHtml(lead.phone)}</a>` : "Not listed"}</div>
            <div><strong>Website:</strong> ${lead.website ? `<a href="${escapeHtml(lead.website)}" target="_blank" rel="noopener">${escapeHtml(lead.website)}</a>` : "None"}</div>
          </div>

          <div class="lead-issues">
            <strong>Top Problems Found:</strong>
            <ul>
              ${lead.topIssues.length
                ? lead.topIssues.map((i) => `<li>${escapeHtml(i.title)}</li>`).join("")
                : "<li>No major issues found.</li>"}
            </ul>
          </div>

          <div class="lead-actions">
            <button type="button" class="btn-primary-sm" data-open-lead="${escapeHtml(lead.id)}" ${lead.fullAudit ? "" : "disabled"}>
              Open Full Audit &amp; Reports
            </button>
            <button type="button" class="btn-secondary" data-outreach-lead="${escapeHtml(lead.id)}">
              Cold Email &amp; Call Script
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

function openOutreachModal(lead) {
  currentOutreachLead = lead;
  $("outreachModalTitle").textContent = `Outreach Draft — ${lead.name} (${lead.overallScore}/100)`;
  renderOutreachContent();
  $("outreachModal").classList.remove("hidden");
}

function renderOutreachContent() {
  if (!currentOutreachLead) return;
  const pack = currentOutreachLead.outreach[outreachLang] || currentOutreachLead.outreach.de;
  $("outreachSubject").textContent = pack.subject;
  $("outreachEmail").textContent = pack.email;
  $("outreachCall").textContent = pack.callScript;
}

async function loadDebugLogs() {
  $("debugLogsPre").textContent = "Loading...";
  try {
    const res = await fetch("/api/debug/logs");
    const data = await res.json();
    if (!data.logs || data.logs.length === 0) {
      $("debugLogsPre").textContent = "No server logs yet.";
      return;
    }
    $("debugLogsPre").textContent = data.logs
      .map((l) => `[${l.timestamp}] [${l.level}] [${l.scope}] ${l.message}`)
      .join("\n");
  } catch (err) {
    $("debugLogsPre").textContent = "Failed to load debug logs: " + err;
  }
}

async function copyText(text, btn) {
  await navigator.clipboard.writeText(text);
  const prev = btn.textContent;
  btn.textContent = "Copied!";
  setTimeout(() => { btn.textContent = prev; }, 1300);
}

// Event wiring
$("modeAuditBtn").addEventListener("click", () => switchMode("audit"));
$("modeLeadsBtn").addEventListener("click", () => switchMode("leads"));

$("auditForm").addEventListener("submit", (e) => {
  e.preventDefault();
  startAudit();
});

$("leadsForm").addEventListener("submit", (e) => {
  e.preventDefault();
  startLeadDiscovery();
});

$("branchChips").addEventListener("click", (e) => {
  const btn = e.target.closest(".btn-preset");
  if (!btn) return;
  $("leadBranchInput").value = btn.dataset.branch;
});

$("techDetailsToggle").addEventListener("change", renderIssues);

$("patchTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  activeTab = btn.dataset.tab;
  document.querySelectorAll("#patchTabs .tab").forEach((t) => t.classList.toggle("active", t === btn));
  renderActivePatch();
});

$("copyActivePatchBtn").addEventListener("click", () => {
  const txt = getActivePatchText();
  if (txt) void copyText(txt, $("copyActivePatchBtn"));
});

$("openOwnerHtmlBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (r) openPrintableHtml(r.ownerHtml);
});

$("dlOwnerMdBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (!r || !latestResult) return;
  const host = new URL(latestResult.url).hostname.replace(/[^a-z0-9.-]/gi, "_");
  downloadFile(r.ownerMarkdown, `lokalcheck-owner-report-${host}.md`, "text/markdown;charset=utf-8");
});

$("openTechHtmlBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (r) openPrintableHtml(r.technicianHtml);
});

$("dlTechMdBtn").addEventListener("click", async () => {
  const r = await getFreshReports();
  if (!r || !latestResult) return;
  const host = new URL(latestResult.url).hostname.replace(/[^a-z0-9.-]/gi, "_");
  downloadFile(r.technicianMarkdown, `lokalcheck-technician-report-${host}.md`, "text/markdown;charset=utf-8");
});

$("leadsGrid").addEventListener("click", (e) => {
  const openBtn = e.target.closest("[data-open-lead]");
  if (openBtn) {
    const lead = latestLeads.find((l) => l.id === openBtn.dataset.openLead);
    if (lead?.fullAudit) {
      latestResult = lead.fullAudit;
      $("urlInput").value = lead.website || "";
      $("businessInput").value = lead.name || "";
      $("stepsCard").classList.add("hidden");
      switchMode("audit");
      renderResult(lead.fullAudit);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    return;
  }
  const outreachBtn = e.target.closest("[data-outreach-lead]");
  if (outreachBtn) {
    const lead = latestLeads.find((l) => l.id === outreachBtn.dataset.outreachLead);
    if (lead) openOutreachModal(lead);
  }
});

$("outreachLangTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  outreachLang = btn.dataset.lang;
  document.querySelectorAll("#outreachLangTabs .tab").forEach((t) => t.classList.toggle("active", t === btn));
  renderOutreachContent();
});

$("copySubjectBtn").addEventListener("click", () => void copyText($("outreachSubject").textContent, $("copySubjectBtn")));
$("copyEmailBtn").addEventListener("click", () => void copyText($("outreachEmail").textContent, $("copyEmailBtn")));
$("copyCallBtn").addEventListener("click", () => void copyText($("outreachCall").textContent, $("copyCallBtn")));

$("openLogsBtn").addEventListener("click", () => {
  $("logsModal").classList.remove("hidden");
  void loadDebugLogs();
});
$("refreshLogsBtn").addEventListener("click", () => void loadDebugLogs());
$("copyLogsBtn").addEventListener("click", () => void copyText($("debugLogsPre").textContent, $("copyLogsBtn")));

document.addEventListener("click", (e) => {
  const closeTarget = e.target.closest("[data-close]");
  if (closeTarget) {
    $(closeTarget.dataset.close).classList.add("hidden");
  }
});

init();
