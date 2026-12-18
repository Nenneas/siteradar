/** Renders the Owner / Technician report HTML stored by the side panel. */
interface StoredReport {
  html: string;
  kind: "owner" | "tech";
  host?: string;
  lang?: "de" | "en";
}

async function renderReport(): Promise<void> {
  const frame = document.getElementById("reportFrame") as HTMLIFrameElement | null;
  if (!frame) return;
  try {
    const data = await chrome.storage.local.get("siteradar.report");
    const report = data["siteradar.report"] as StoredReport | undefined;
    if (!report?.html) {
      frame.remove();
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = "Kein Bericht vorhanden. / No report available.";
      document.body.appendChild(p);
      return;
    }
    const label = report.kind === "tech" ? "Techniker-Bericht" : "Inhaber-Bericht";
    document.title = "SiteRadar · " + label + (report.host ? " · " + report.host : "");
    frame.srcdoc = report.html;
  } catch (err) {
    console.error("[SiteRadar] report render failed", err);
  }
}

void renderReport();
