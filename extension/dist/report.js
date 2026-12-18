"use strict";
async function renderReport() {
    const frame = document.getElementById("reportFrame");
    if (!frame)
        return;
    try {
        const data = await chrome.storage.local.get("siteradar.report");
        const report = data["siteradar.report"];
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
    }
    catch (err) {
        console.error("[SiteRadar] report render failed", err);
    }
}
void renderReport();
