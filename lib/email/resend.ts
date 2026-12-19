import { formatCurrency } from '@/lib/pricing/format';

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

export async function sendReportEmail(params: {
  to: string;
  shareUrl: string;
  currentMonthlyCost: number;
  optimizedMonthlyCost: number;
  monthlySavings: number;
}): Promise<{ sent: boolean; message: string }> {
  if (!isResendConfigured()) {
    return {
      sent: false,
      message:
        'Email delivery is not configured on this server. You can copy the shareable report link directly.',
    };
  }

  const safeUrl =
    params.shareUrl.startsWith('https://') || params.shareUrl.startsWith('http://')
      ? params.shareUrl
      : '';

  const textBody = [
    'Your TokenGauge LLM Cost Report is ready.',
    '',
    `Current monthly estimate: ${formatCurrency(params.currentMonthlyCost)}`,
    `Optimized monthly estimate: ${formatCurrency(params.optimizedMonthlyCost)}`,
    `Estimated monthly savings: ${formatCurrency(params.monthlySavings)}`,
    '',
    safeUrl ? `View report: ${safeUrl}` : '',
    '',
    'Note: Estimates are based on published token pricing and are not guaranteed savings.',
  ]
    .filter(Boolean)
    .join('\n');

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
        subject: `Your TokenGauge LLM Cost Report (${formatCurrency(params.monthlySavings)}/mo est. savings)`,
        text: textBody,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      return {
        sent: false,
        message: 'Email provider did not confirm delivery. Copy your report link instead.',
      };
    }

    return {
      sent: true,
      message: `Report link sent to ${params.to}.`,
    };
  } catch {
    return {
      sent: false,
      message: 'Could not reach the email provider. Copy your report link instead.',
    };
  }
}
