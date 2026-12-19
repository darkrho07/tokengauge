# Product Metrics (Definitions Only — No Live Telemetry Installed)

TokenGauge intentionally ships without third-party analytics scripts to stay zero-cost and privacy-friendly. If metrics collection is added later, track the following clearly defined events:

| Metric | Definition | Target / Why it matters |
| :--- | :--- | :--- |
| **Report completion rate** | `reports_calculated / analyze_page_visits` | Shows whether the workload form is clear enough to finish. |
| **AI extraction success rate** | `extract_ok / extract_attempts` | Measures reliability and detects quota/schema regressions. |
| **AI fallback completion** | Users who complete a manual report after an AI extraction error | Confirms graceful fallback keeps users unblocked. |
| **Share / copy-link rate** | `copy_link_clicks / reports_viewed` | Signal that teams use reports in internal budget discussions. |
| **High-savings lead opt-in** | `leads_submitted / reports_over_1000_savings` | Measures demand for optional follow-up reviews (only after value is shown). |
| **Catalog freshness** | Days since `PRICING_VERSION` was last verified | Guardrail to keep published rates trustworthy (aim: <= 30 days). |

## Guardrail metrics
- Zero occurrences of lead PII (`email`, `companyName`) in `/api/reports/[id]` responses.
- Zero double-counting failures in CI (`npm test`).
