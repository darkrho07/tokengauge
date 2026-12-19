import type { CostReport } from '@/types/tokengauge';
import { formatCurrency } from '@/lib/pricing/format';

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildFormattedEmailReport(params: {
  shareUrl?: string;
  report: CostReport;
  includeCommittedCapacity?: boolean;
}): { subject: string; text: string; html: string } {
  const { report } = params;
  const includeCommitted = Boolean(
    params.includeCommittedCapacity ?? report.includeCommittedCapacity
  );
  const optimized = includeCommitted
    ? report.totals.optimizedWithCommittedMonthlyCost
    : report.totals.optimizedMonthlyCost;
  const monthlySavings = includeCommitted
    ? report.totals.monthlySavingsWithCommitted
    : report.totals.monthlySavings;
  const annualSavings = monthlySavings * 12;

  const safeUrl =
    params.shareUrl &&
    (params.shareUrl.startsWith('https://') || params.shareUrl.startsWith('http://'))
      ? params.shareUrl
      : '';

  const subject = `TokenGauge LLM Cost Report (${formatCurrency(monthlySavings)}/mo est. savings)`;

  const textLines = [
    'TokenGauge — LLM Cost Analysis Report',
    `Pricing snapshot: ${report.pricingVersion} (${report.pricingSourceUrl})`,
    '',
    `Current monthly spend:   ${formatCurrency(report.totals.currentMonthlyCost)}`,
    `Optimized monthly spend: ${formatCurrency(optimized)}`,
    `Estimated monthly save:  ${formatCurrency(monthlySavings)}`,
    `Potential annual save:   ${formatCurrency(annualSavings)}`,
    includeCommitted ? '(Includes hypothetical 20% committed-capacity assumption)' : '(Published live pricing levers only)',
    '',
    'Per-workload summary:',
    ...report.workloads.map(
      (w) =>
        `- ${w.workloadName}: ${w.currentModelName} (${formatCurrency(w.currentMonthlyCost)}/mo) -> ${w.recommendedModelName} (${formatCurrency(includeCommitted ? w.optimizedWithCommittedMonthlyCost : w.optimizedMonthlyCost)}/mo) | Save ${formatCurrency(includeCommitted ? w.monthlySavingsWithCommitted : w.monthlySavings)}/mo`
    ),
    '',
    'Sequential lever breakdown:',
    `- Model selection:     ${formatCurrency(report.totals.leverSavings.modelSelection)}/mo`,
    `- Prompt caching:      ${formatCurrency(report.totals.leverSavings.promptCaching)}/mo`,
    `- Batch pricing:       ${formatCurrency(report.totals.leverSavings.batchPricing)}/mo`,
    `- Intelligent routing: ${formatCurrency(report.totals.leverSavings.intelligentRouting)}/mo`,
    ...(includeCommitted
      ? [`- Committed (20% est): ${formatCurrency(report.totals.leverSavings.committedCapacity)}/mo`]
      : []),
    '',
    safeUrl ? `View online: ${safeUrl}` : '',
    '',
    'Note: Estimates are based on live published token prices and are not guaranteed savings.',
  ].filter((line) => line !== undefined);

  const rowsHtml = report.workloads
    .map((w) => {
      const optCost = includeCommitted
        ? w.optimizedWithCommittedMonthlyCost
        : w.optimizedMonthlyCost;
      const sav = includeCommitted
        ? w.monthlySavingsWithCommitted
        : w.monthlySavings;
      return `<tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#0f172a;"><strong>${escapeHtml(w.workloadName)}</strong><br/><span style="font-size:12px;color:#64748b;">${escapeHtml(w.reason)}</span></td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(w.currentModelName)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(w.recommendedModelName)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${escapeHtml(formatCurrency(w.currentMonthlyCost))}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${escapeHtml(formatCurrency(optCost))}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;color:#15803d;font-weight:600;">${escapeHtml(formatCurrency(sav))}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:28px;">
      <p style="margin:0;font-size:12px;color:#64748b;">TokenGauge · Live pricing checked ${escapeHtml(report.pricingVersion)}</p>
      <h1 style="margin:6px 0 20px;font-size:22px;color:#0f2942;">LLM Cost Analysis Report</h1>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
        <tr>
          <td style="padding:12px;border:1px solid #e2e8f0;background:#f8fafc;">
            <div style="font-size:12px;color:#64748b;">Current / month</div>
            <div style="font-size:20px;font-weight:600;font-family:monospace;margin-top:4px;">${escapeHtml(formatCurrency(report.totals.currentMonthlyCost))}</div>
          </td>
          <td style="padding:12px;border:1px solid #e2e8f0;background:#f8fafc;">
            <div style="font-size:12px;color:#64748b;">Optimized / month</div>
            <div style="font-size:20px;font-weight:600;font-family:monospace;color:#0f2942;margin-top:4px;">${escapeHtml(formatCurrency(optimized))}</div>
          </td>
          <td style="padding:12px;border:1px solid #e2e8f0;background:#f0fdf4;">
            <div style="font-size:12px;color:#166534;">Annual savings est.</div>
            <div style="font-size:20px;font-weight:600;font-family:monospace;color:#15803d;margin-top:4px;">${escapeHtml(formatCurrency(annualSavings))}</div>
          </td>
        </tr>
      </table>
      <h2 style="font-size:15px;margin:0 0 10px;color:#0f172a;">Per-workload breakdown</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f8fafc;color:#475569;text-align:left;">
            <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Workload</th>
            <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Current</th>
            <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Recommended</th>
            <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Cur/mo</th>
            <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Opt/mo</th>
            <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right;">Save/mo</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${
        safeUrl
          ? `<p style="margin:24px 0 0;"><a href="${escapeHtml(safeUrl)}" style="display:inline-block;background:#0f2942;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:500;">Open report in TokenGauge</a></p>`
          : ''
      }
      <p style="margin:20px 0 0;font-size:12px;color:#64748b;">Source: ${escapeHtml(report.pricingSourceUrl)}. Estimates reflect live published token prices and are not guaranteed savings.</p>
    </div>
  </body>
</html>`;

  return { subject, text: textLines.join('\n'), html };
}

export async function sendReportEmail(params: {
  to: string;
  shareUrl?: string;
  report?: CostReport;
  includeCommittedCapacity?: boolean;
  currentMonthlyCost?: number;
  optimizedMonthlyCost?: number;
  monthlySavings?: number;
}): Promise<{ sent: boolean; message: string }> {
  if (!isResendConfigured()) {
    return {
      sent: false,
      message:
        'Automated email delivery (Resend) is not configured on this server yet. Use "Download .eml", "Open in mail app", or "Copy report" below.',
    };
  }

  let subject = `TokenGauge LLM Cost Report`;
  let text = '';
  let html: string | undefined;

  if (params.report) {
    const built = buildFormattedEmailReport({
      shareUrl: params.shareUrl,
      report: params.report,
      includeCommittedCapacity: params.includeCommittedCapacity,
    });
    subject = built.subject;
    text = built.text;
    html = built.html;
  } else {
    subject = `Your TokenGauge LLM Cost Report (${formatCurrency(params.monthlySavings ?? 0)}/mo est. savings)`;
    text = [
      'Your TokenGauge LLM Cost Report is ready.',
      `Current monthly estimate: ${formatCurrency(params.currentMonthlyCost ?? 0)}`,
      `Optimized monthly estimate: ${formatCurrency(params.optimizedMonthlyCost ?? 0)}`,
      `Estimated monthly savings: ${formatCurrency(params.monthlySavings ?? 0)}`,
      params.shareUrl ? `View report: ${params.shareUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL,
        to: [params.to],
        subject,
        text,
        ...(html ? { html } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return {
        sent: false,
        message: `Email provider rejected the request (${res.status}).${detail ? ' Check sender verification in Resend.' : ''} You can still download the .eml file or copy the report.`,
      };
    }

    return {
      sent: true,
      message: `Formatted report sent to ${params.to}.`,
    };
  } catch {
    return {
      sent: false,
      message: 'Could not reach the email provider. Download the .eml file or copy the report instead.',
    };
  }
}
