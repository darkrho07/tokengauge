'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Mail,
} from 'lucide-react';
import type { PublicReportPayload } from '@/types/tokengauge';
import {
  QUALITY_RANK_LABELS,
  QUALITY_REQUIREMENT_LABELS,
  TASK_TYPE_LABELS,
} from '@/lib/models/catalog';
import { formatCurrency, formatPerMillion } from '@/lib/pricing/format';
import { buildReportEmailExport } from '@/lib/email/export';
import { SavingsBreakdownChart } from '@/components/charts/SavingsBreakdownChart';

interface ReportViewProps {
  payload: PublicReportPayload;
  isIllustrative?: boolean;
  onEditWorkloads?: () => void;
}

export function ReportView({
  payload,
  isIllustrative = false,
  onEditWorkloads,
}: ReportViewProps) {
  const { report } = payload;
  const [includeCommitted, setIncludeCommitted] = useState(
    report.includeCommittedCapacity
  );
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const first = report.workloads[0]?.workloadId;
    return first ? { [first]: true } : {};
  });

  const [copied, setCopied] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [resendConfigured, setResendConfigured] = useState<boolean | null>(null);

  // Email & optional lead capture state
  const [email, setEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [role, setRole] = useState('');
  const [spendingBand, setSpendingBand] = useState('');
  const [submittingLead, setSubmittingLead] = useState(false);
  const [leadStatus, setLeadStatus] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
    detail?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/email-status')
      .then((r) => r.json())
      .then((d: { resendConfigured?: boolean }) => {
        if (active) setResendConfigured(Boolean(d.resendConfigured));
      })
      .catch(() => {
        if (active) setResendConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const displayedOptimized = includeCommitted
    ? report.totals.optimizedWithCommittedMonthlyCost
    : report.totals.optimizedMonthlyCost;
  const displayedMonthlySavings = includeCommitted
    ? report.totals.monthlySavingsWithCommitted
    : report.totals.monthlySavings;
  const displayedAnnualSavings = displayedMonthlySavings * 12;

  const isHighSavings = displayedMonthlySavings > 1000;
  const isLowSavings =
    report.totals.currentMonthlyCost > 0 && displayedMonthlySavings < 50;

  function getShareUrl(): string {
    if (typeof window === 'undefined') return '';
    return payload.storageMode === 'supabase' && payload.publicId !== 'local-preview'
      ? `${window.location.origin}/report/${payload.publicId}`
      : window.location.href;
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(getShareUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  async function handleCopySummary() {
    try {
      const built = buildReportEmailExport({
        report,
        includeCommitted,
        shareUrl: getShareUrl(),
        recipientEmail: email.trim(),
      });
      await navigator.clipboard.writeText(built.plainText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      setCopiedSummary(false);
    }
  }

  function handleDownloadEml() {
    const built = buildReportEmailExport({
      report,
      includeCommitted,
      shareUrl: getShareUrl(),
      recipientEmail: email.trim(),
    });
    const blob = new Blob([built.eml], { type: 'message/rfc822' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tokengauge-report-${report.pricingVersion}.eml`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleOpenMailClient() {
    const built = buildReportEmailExport({
      report,
      includeCommitted,
      shareUrl: getShareUrl(),
      recipientEmail: email.trim(),
    });
    window.location.href = built.mailtoUrl;
  }

  function toggleWorkload(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleLeadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmittingLead(true);
    setLeadStatus(null);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportPublicId: payload.publicId,
          email: email.trim(),
          companyName: companyName.trim(),
          role: role.trim(),
          spendingBand,
          includeCommittedCapacity: includeCommitted,
          workloads: payload.workloadsInput,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        emailSent?: boolean;
        message?: string;
        storageMessage?: string;
        emailMessage?: string;
      };
      if (!res.ok || !json.ok) {
        setLeadStatus({
          type: 'error',
          message: json.message ?? 'Could not submit your request. Please check your email.',
        });
      } else {
        setLeadStatus({
          type: json.emailSent ? 'success' : 'info',
          message: json.emailMessage ?? 'Request received.',
          detail: json.storageMessage,
        });
        if (json.emailSent) {
          setEmail('');
          setCompanyName('');
          setRole('');
          setSpendingBand('');
        }
      }
    } catch {
      setLeadStatus({
        type: 'error',
        message: 'Network error while submitting. You can download the .eml report or copy the summary below.',
      });
    } finally {
      setSubmittingLead(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header row */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-slate-500">
            {isIllustrative
              ? `Live-priced illustrative scenario · Checked ${payload.pricingVersion}`
              : payload.storageMode === 'supabase'
                ? `Saved report · ID ${payload.publicId} · Live prices ${payload.pricingVersion}`
                : `Local preview · Live prices ${payload.pricingVersion}`}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            LLM Cost Analysis Report
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onEditWorkloads ? (
            <button
              type="button"
              onClick={onEditWorkloads}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
            >
              Edit workloads
            </button>
          ) : (
            <Link
              href="/analyze"
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
            >
              Analyze your own
            </Link>
          )}
          <a
            href="#email-report"
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
          >
            <Mail className="h-4 w-4" />
            Email report
          </a>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d61] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>
      </div>

      {payload.storageMode === 'local_preview' && !isIllustrative && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          Persistent shareable URLs require optional Supabase configuration. Your full report works locally in this browser, and you can email, download, or copy it below.
        </div>
      )}

      {/* Three prominent headline metrics */}
      <section aria-label="Summary metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <p className="text-sm font-medium text-slate-500">Current monthly spend</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(report.totals.currentMonthlyCost)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Baseline from live internet pricing
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <p className="text-sm font-medium text-slate-500">Optimized monthly spend</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#0F2942] tabular-nums">
            {formatCurrency(displayedOptimized)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Est. monthly savings:{' '}
            <span className="font-medium text-[#15803D] tabular-nums">
              {formatCurrency(displayedMonthlySavings)}/mo
            </span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <p className="text-sm font-medium text-slate-500">Potential annual savings</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-[#15803D] tabular-nums">
            {formatCurrency(displayedAnnualSavings)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {includeCommitted
              ? 'Includes hypothetical 20% committed capacity'
              : 'Published live pricing levers only'}
          </p>
        </div>
      </section>

      {/* Optional hypothetical 20% committed capacity toggle */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-900">
            Include hypothetical 20% committed-capacity assumption
          </p>
          <p className="text-xs text-slate-500">
            Applies an extra 20% to remaining spend after published levers. Not a published list price; typically requires annual volume commitments.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={includeCommitted}
          onClick={() => setIncludeCommitted((v) => !v)}
          className={`inline-flex shrink-0 items-center rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap ${
            includeCommitted
              ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {includeCommitted ? 'Included (+' + formatCurrency(report.totals.leverSavings.committedCapacity) + '/mo)' : 'Off (list prices only)'}
        </button>
      </div>

      {/* Contextual honest messaging */}
      {isHighSavings && (
        <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Estimated savings exceed $1,000/month
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                At this monthly volume, negotiating committed capacity or provisioned throughput may be worth exploring alongside model, caching, and batch changes. Run your own quality evaluation set before moving production traffic.
              </p>
            </div>
            <a
              href="#email-report"
              className="inline-flex shrink-0 items-center justify-center rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d61] whitespace-nowrap"
            >
              Request review
            </a>
          </div>
        </div>
      )}

      {isLowSavings && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
          <p className="font-medium text-slate-900">
            Your current setup is already efficient
          </p>
          <p className="mt-1">
            Estimated monthly savings are below $50/month under your quality and capability rules. We do not manufacture extra savings when a defensible lower-cost option does not exist.
          </p>
        </div>
      )}

      {/* Sequential savings breakdown chart */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Where estimated savings come from
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Each lever is applied sequentially to remaining spend so savings are never double-counted.
          </p>
        </div>
        <SavingsBreakdownChart
          leverSavings={report.totals.leverSavings}
          includeCommittedCapacity={includeCommitted}
        />
        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-slate-500">Model selection</p>
            <p className="font-mono font-medium text-slate-900 tabular-nums">
              {formatCurrency(report.totals.leverSavings.modelSelection)}/mo
            </p>
          </div>
          <div>
            <p className="text-slate-500">Prompt caching</p>
            <p className="font-mono font-medium text-slate-900 tabular-nums">
              {formatCurrency(report.totals.leverSavings.promptCaching)}/mo
            </p>
          </div>
          <div>
            <p className="text-slate-500">Batch pricing</p>
            <p className="font-mono font-medium text-slate-900 tabular-nums">
              {formatCurrency(report.totals.leverSavings.batchPricing)}/mo
            </p>
          </div>
          <div>
            <p className="text-slate-500">Intelligent routing</p>
            <p className="font-mono font-medium text-slate-900 tabular-nums">
              {formatCurrency(report.totals.leverSavings.intelligentRouting)}/mo
            </p>
          </div>
        </div>
      </section>

      {/* Per-workload breakdown */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          Per-workload recommendations
        </h2>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Workload</th>
                <th className="px-4 py-3 font-medium">Current</th>
                <th className="px-4 py-3 font-medium">Recommended</th>
                <th className="px-4 py-3 font-medium text-right">Current/mo</th>
                <th className="px-4 py-3 font-medium text-right">Optimized/mo</th>
                <th className="px-4 py-3 font-medium text-right">Savings/mo</th>
                <th className="px-4 py-3 font-medium text-right">Trace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {report.workloads.map((w) => {
                const optCost = includeCommitted
                  ? w.optimizedWithCommittedMonthlyCost
                  : w.optimizedMonthlyCost;
                const sav = includeCommitted
                  ? w.monthlySavingsWithCommitted
                  : w.monthlySavings;
                const isOpen = Boolean(expandedIds[w.workloadId]);

                return (
                  <tr key={w.workloadId} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-900">{w.workloadName}</p>
                      <p className="text-xs text-slate-500">
                        {TASK_TYPE_LABELS[w.taskType]} · {QUALITY_REQUIREMENT_LABELS[w.qualityRequirement]}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">{w.reason}</p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      <p>{w.currentModelName}</p>
                      <p className="text-xs text-slate-500">{w.currentProviderName}</p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      <p className="font-medium text-slate-900">{w.recommendedModelName}</p>
                      <p className="text-xs text-slate-500">{w.recommendedProviderName}</p>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-slate-900 tabular-nums">
                      {w.pricingAvailable ? formatCurrency(w.currentMonthlyCost) : 'N/A'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-[#0F2942] tabular-nums">
                      {w.pricingAvailable ? formatCurrency(optCost) : 'N/A'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-medium text-[#15803D] tabular-nums">
                      {w.pricingAvailable ? formatCurrency(sav) : 'N/A'}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleWorkload(w.workloadId)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#0F2942] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942]"
                      >
                        {isOpen ? 'Hide' : 'Details'}
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Expanded per-workload detail panels */}
        {report.workloads
          .filter((w) => expandedIds[w.workloadId])
          .map((w) => (
            <div
              key={`${w.workloadId}-details`}
              className="rounded-lg border border-slate-200 bg-white p-6 space-y-6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3">
                <h3 className="text-base font-semibold text-slate-900">
                  {w.workloadName} — calculation trace & alternatives
                </h3>
                {w.routingSplitSummary && (
                  <p className="text-xs text-slate-500">
                    Routing split: {w.routingSplitSummary}
                  </p>
                )}
              </div>

              {w.warnings.length > 0 && (
                <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 space-y-1">
                  {w.warnings.map((warn, idx) => (
                    <p key={idx}>Note: {warn}</p>
                  ))}
                </div>
              )}

              {w.trace.length > 0 && (
                <div>
                  <h4 className="mb-2 text-sm font-medium text-slate-700">
                    Sequential calculation trace
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[580px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Step</th>
                          <th className="py-2 px-3 font-medium text-right">Before</th>
                          <th className="py-2 px-3 font-medium text-right">Savings</th>
                          <th className="py-2 px-3 font-medium text-right">After</th>
                          <th className="py-2 pl-3 font-medium">Explanation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {w.trace.map((step) => (
                          <tr key={step.lever} className="align-top">
                            <td className="py-2.5 pr-3 font-medium text-slate-800 whitespace-nowrap">
                              {step.label}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums">
                              {formatCurrency(step.spendBefore, { exact: true })}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#15803D] tabular-nums">
                              {step.savings > 0
                                ? `-${formatCurrency(step.savings, { exact: true })}`
                                : '$0.00'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-900 tabular-nums">
                              {formatCurrency(step.spendAfter, { exact: true })}
                            </td>
                            <td className="py-2.5 pl-3 text-slate-600">
                              {step.explanation}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {w.topAlternatives.length > 0 && (
                <div>
                  <h4 className="mb-2 text-sm font-medium text-slate-700">
                    Top eligible live models (before caching, batch, and routing)
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Model</th>
                          <th className="py-2 px-3 font-medium">Tier</th>
                          <th className="py-2 px-3 font-medium">Price (in / out)</th>
                          <th className="py-2 px-3 font-medium text-right">Est. cost/mo</th>
                          <th className="py-2 pl-3 font-medium">Trade-off & live source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {w.topAlternatives.map((alt) => (
                          <tr key={alt.catalogId} className="align-top">
                            <td className="py-2.5 pr-3">
                              <p className="font-medium text-slate-900">{alt.displayName}</p>
                              <p className="text-slate-500">{alt.providerName}</p>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                              {QUALITY_RANK_LABELS[alt.qualityRank]}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {formatPerMillion(alt.inputPerMillion)} / {formatPerMillion(alt.outputPerMillion)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                              {formatCurrency(alt.estimatedMonthlyCost)}
                            </td>
                            <td className="py-2.5 pl-3 text-slate-600">
                              <span>{alt.tradeOff}</span>{' '}
                              <a
                                href={alt.pricingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-[#0F2942] underline underline-offset-2"
                              >
                                Live page
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ))}
      </section>

      {/* Assumptions & Limitations */}
      <section className="grid grid-cols-1 gap-6 rounded-lg border border-slate-200 bg-white p-6 md:grid-cols-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Assumptions</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc pl-5">
            {report.assumptions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Limitations (estimates, not guarantees)
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc pl-5">
            {report.limitations.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* Full email delivery & export system */}
      <section
        id="email-report"
        className="rounded-lg border border-slate-200 bg-white p-6"
      >
        <div className="max-w-2xl space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Email this report
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {resendConfigured === true
                ? 'Automated delivery is active via Resend. Send a formatted HTML & plain-text copy to your inbox.'
                : 'Send directly when Resend is configured on the server, or instantly open, download (.eml), or copy the formatted report email below.'}
            </p>
          </div>

          {/* Direct zero-setup email actions */}
          <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 pb-5">
            <button
              type="button"
              onClick={handleDownloadEml}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942]"
            >
              <Download className="h-4 w-4" />
              Download .eml draft
            </button>
            <button
              type="button"
              onClick={handleOpenMailClient}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942]"
            >
              <Mail className="h-4 w-4" />
              Open in email app
            </button>
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942]"
            >
              {copiedSummary ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedSummary ? 'Copied text' : 'Copy formatted text'}
            </button>
          </div>

          <form onSubmit={handleLeadSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="lead-email" className="block text-sm font-medium text-slate-700">
                Recipient email <span className="text-slate-400">(required)</span>
              </label>
              <input
                id="lead-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
            </div>

            <div>
              <label htmlFor="lead-company" className="block text-sm font-medium text-slate-700">
                Company <span className="text-slate-400">(optional)</span>
              </label>
              <input
                id="lead-company"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Company name"
                className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
            </div>

            <div>
              <label htmlFor="lead-role" className="block text-sm font-medium text-slate-700">
                Role <span className="text-slate-400">(optional)</span>
              </label>
              <input
                id="lead-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Founder / Staff Engineer"
                className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
            </div>

            <div>
              <label htmlFor="lead-band" className="block text-sm font-medium text-slate-700">
                Monthly LLM spend band <span className="text-slate-400">(optional)</span>
              </label>
              <select
                id="lead-band"
                value={spendingBand}
                onChange={(e) => setSpendingBand(e.target.value)}
                className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              >
                <option value="">Prefer not to say</option>
                <option value="under_500">Under $500/mo</option>
                <option value="500_to_2500">$500 – $2,500/mo</option>
                <option value="2500_to_10000">$2,500 – $10,000/mo</option>
                <option value="over_10000">Over $10,000/mo</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={submittingLead}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d61] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] sm:w-auto"
              >
                <Mail className="h-4 w-4" />
                {submittingLead ? 'Sending…' : 'Send formatted email'}
              </button>
            </div>
          </form>

          <p className="text-xs text-slate-500">
            Email details are stored separately from public report links and are never exposed on shared report pages.
          </p>

          {leadStatus && (
            <div
              role="status"
              className={`rounded-md border px-4 py-3 text-sm ${
                leadStatus.type === 'success'
                  ? 'border-[#15803D]/30 bg-[#F0FDF4] text-[#166534]'
                  : leadStatus.type === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              <p>{leadStatus.message}</p>
              {leadStatus.detail && (
                <p className="mt-1 text-xs opacity-80">{leadStatus.detail}</p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
