import type { CostReport } from '@/types/tokengauge';
import { formatCurrency } from '@/lib/pricing/format';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildReportEmailExport(params: {
  report: CostReport;
  includeCommitted: boolean;
  shareUrl?: string;
  recipientEmail?: string;
}) {
  const { report, includeCommitted, shareUrl, recipientEmail } = params;
  const optimized = includeCommitted
    ? report.totals.optimizedWithCommittedMonthlyCost
    : report.totals.optimizedMonthlyCost;
  const monthlySavings = includeCommitted
    ? report.totals.monthlySavingsWithCommitted
    : report.totals.monthlySavings;
  const annualSavings = monthlySavings * 12;

  const subject = `TokenGauge LLM Cost Report (${formatCurrency(monthlySavings)}/mo est. savings)`;

  const plainLines = [
    'TokenGauge — LLM Cost Analysis Report',
    `Live pricing snapshot: ${report.pricingVersion}`,
    `Source: ${report.pricingSourceUrl}`,
    '',
    `Current monthly spend:   ${formatCurrency(report.totals.currentMonthlyCost)}`,
    `Optimized monthly spend: ${formatCurrency(optimized)}`,
    `Estimated monthly save:  ${formatCurrency(monthlySavings)}`,
    `Potential annual save:   ${formatCurrency(annualSavings)}`,
    includeCommitted
      ? '(Includes hypothetical 20% committed-capacity assumption)'
      : '(Published live pricing levers only)',
    '',
    'Per-workload summary:',
    ...report.workloads.map((w) => {
      const opt = includeCommitted
        ? w.optimizedWithCommittedMonthlyCost
        : w.optimizedMonthlyCost;
      const sav = includeCommitted
        ? w.monthlySavingsWithCommitted
        : w.monthlySavings;
      return `- ${w.workloadName}: ${w.currentModelName} (${formatCurrency(w.currentMonthlyCost)}/mo) -> ${w.recommendedModelName} (${formatCurrency(opt)}/mo) | Save ${formatCurrency(sav)}/mo`;
    }),
    '',
    'Sequential lever breakdown:',
    `- Model selection:     ${formatCurrency(report.totals.leverSavings.modelSelection)}/mo`,
    `- Prompt caching:      ${formatCurrency(report.totals.leverSavings.promptCaching)}/mo`,
    `- Batch pricing:       ${formatCurrency(report.totals.leverSavings.batchPricing)}/mo`,
    `- Intelligent routing: ${formatCurrency(report.totals.leverSavings.intelligentRouting)}/mo`,
    ...(includeCommitted
      ? [`- Committed (20% est): ${formatCurrency(report.totals.leverSavings.committedCapacity)}/mo`]
      : []),
    ...(shareUrl ? ['', `View online: ${shareUrl}`] : []),
    '',
    'Note: Estimates are derived from live published token prices and are not guaranteed savings.',
  ];

  const plainText = plainLines.join('\n');

  const safeRows = report.workloads
    .map((w) => {
      const opt = includeCommitted
        ? w.optimizedWithCommittedMonthlyCost
        : w.optimizedMonthlyCost;
      const sav = includeCommitted
        ? w.monthlySavingsWithCommitted
        : w.monthlySavings;
      return `<tr>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(w.workloadName)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(w.currentModelName)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(w.recommendedModelName)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${escapeHtml(formatCurrency(w.currentMonthlyCost))}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${escapeHtml(formatCurrency(opt))}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;color:#15803d;">${escapeHtml(formatCurrency(sav))}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#0f172a;padding:24px;">
    <h1 style="color:#0f2942;margin:0 0 8px;">TokenGauge LLM Cost Report</h1>
    <p style="color:#64748b;margin:0 0 16px;font-size:13px;">Live pricing checked ${escapeHtml(report.pricingVersion)} · ${escapeHtml(report.pricingSourceUrl)}</p>
    <p style="font-size:15px;"><strong>Current:</strong> ${escapeHtml(formatCurrency(report.totals.currentMonthlyCost))}/mo · <strong>Optimized:</strong> ${escapeHtml(formatCurrency(optimized))}/mo · <strong style="color:#15803d;">Annual savings est.: ${escapeHtml(formatCurrency(annualSavings))}</strong></p>
    <table style="border-collapse:collapse;width:100%;font-size:13px;margin-top:16px;">
      <thead><tr style="background:#f8fafc;text-align:left;"><th style="padding:8px;border-bottom:1px solid #cbd5e1;">Workload</th><th style="padding:8px;border-bottom:1px solid #cbd5e1;">Current</th><th style="padding:8px;border-bottom:1px solid #cbd5e1;">Recommended</th><th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Cur/mo</th><th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Opt/mo</th><th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Save/mo</th></tr></thead>
      <tbody>${safeRows}</tbody>
    </table>
    ${shareUrl ? `<p style="margin-top:16px;"><a href="${escapeHtml(shareUrl)}">${escapeHtml(shareUrl)}</a></p>` : ''}
  </body></html>`;

  const boundary = 'tokengauge-report-boundary';
  const eml = [
    `To: ${recipientEmail ? recipientEmail.replace(/[\r\n]/g, '') : ''}`,
    `Subject: ${subject.replace(/[\r\n]/g, '')}`,
    'MIME-Version: 1.0',
    'X-Unsent: 1',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="utf-8"',
    '',
    plainText,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="utf-8"',
    '',
    html,
    '',
    `--${boundary}--`,
  ].join('\r\n');

  const mailtoUrl = `mailto:${encodeURIComponent(recipientEmail ?? '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainText)}`;

  return { subject, plainText, html, eml, mailtoUrl };
}
