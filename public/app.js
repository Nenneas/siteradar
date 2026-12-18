let latestResult = null;
let activeTab = "head";
let activeEventSource = null;

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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

function appendStep(step) {
  const li = document.createElement("li");
  li.className = "step-item";
  li.innerHTML = `
    <span class="step-dot ${escapeHtml(step.status)}"></span>
    <span><strong>[${escapeHtml(step.step.toUpperCase())}]</strong> ${escapeHtml(step.message)}</span>
    ${step.durationMs !== undefined ? `<span class="step-ms">${step.durationMs} ms</span>` : ""}
  `;
  $("stepFeed").appendChild(li);
}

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
  $("runStatusBadge").textContent = "Running";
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
    const data = JSON.parse(ev.data);
    appendStep(data);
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
    let msg = "Audit stream failed. Check that the URL is reachable.";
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

function renderResult(data) {
  const { audit, crawl, maps, fixes } = data;
  $("resultsArea").classList.remove("hidden");

  $("overallScoreVal").textContent = audit.overallScore;
  $("scoreRing").style.setProperty("--pct", `${audit.overallScore}%`);
  $("gradeBadge").textContent = `Grade ${audit.grade}`;
  $("crawlMeta").textContent = `${crawl.pages.length} page(s) · ${crawl.provider} · ${crawl.durationMs} ms`;

  $("execSummary").textContent = fixes.executiveSummary;
  $("fixGenBadge").textContent =
    fixes.generator === "grok" ? `Grok (${fixes.model})` : "Deterministic Fix Engine";

  $("categoryBars").innerHTML = audit.categories
    .map(
      (c) => `
      <div class="cat-box">
        <div class="cat-top">
          <span>${escapeHtml(c.label)} (${c.weight}%)</span>
          <span>${c.score}/100</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill ${barClass(c.score)}" style="width:${c.score}%"></div>
        </div>
      </div>
    `
    )
    .join("");

  $("mapsStatusBadge").textContent = `${maps.status} (${maps.provider})`;
  $("mapsNote").textContent =
    maps.note ||
    (maps.rating ? `Rating: ${maps.rating}★ (${maps.reviewCount || 0} reviews) · Query: ${maps.query}` : `Query: ${maps.query}`);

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

  $("issueCountBadge").textContent = `${audit.issues.length} issue(s)`;
  if (audit.issues.length === 0) {
    $("issuesList").innerHTML = `<p class="muted-note">No issues found — great job!</p>`;
  } else {
    $("issuesList").innerHTML = audit.issues
      .map(
        (iss) => `
        <div class="issue-item sev-${escapeHtml(iss.severity)}">
          <div class="issue-head">
            <span class="sev-tag">${escapeHtml(iss.severity)}</span>
            <span class="mini-badge">${escapeHtml(iss.category.toUpperCase())}</span>
            <span class="issue-title">${escapeHtml(iss.title)}</span>
          </div>
          <p class="issue-exp">${escapeHtml(iss.explanation)}</p>
          <p class="issue-impact"><strong>Business impact:</strong> ${escapeHtml(iss.impact)}</p>
        </div>
      `
      )
      .join("");
  }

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

$("auditForm").addEventListener("submit", (e) => {
  e.preventDefault();
  startAudit();
});

$("patchTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  activeTab = btn.dataset.tab;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === btn));
  renderActivePatch();
});

$("copyActivePatchBtn").addEventListener("click", async () => {
  const txt = getActivePatchText();
  if (!txt) return;
  await navigator.clipboard.writeText(txt);
  const btn = $("copyActivePatchBtn");
  const prev = btn.textContent;
  btn.textContent = "Copied!";
  setTimeout(() => { btn.textContent = prev; }, 1400);
});

$("downloadReportBtn").addEventListener("click", () => {
  if (!latestResult) return;
  const blob = new Blob([latestResult.fixes.markdownReport], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const host = new URL(latestResult.url).hostname.replace(/[^a-z0-9.-]/gi, "_");
  a.download = `sme-audit-${host}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
});

init();
