'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
} from 'lucide-react';
import type { PublicReportPayload } from '@/types/tokengauge';
import {
  QUALITY_RANK_LABELS,
  QUALITY_REQUIREMENT_LABELS,
  TASK_TYPE_LABELS,
} from '@/lib/models/catalog';
import { formatCurrency, formatPerMillion } from '@/lib/pricing/format';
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
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const displayedOptimized = includeCommitted
    ? report.totals.optimizedWithCommittedMonthlyCost
    : report.totals.optimizedMonthlyCost;
  const displayedMonthlySavings = includeCommitted
    ? report.totals.monthlySavingsWithCommitted
    : report.totals.monthlySavings;
  const displayedAnnualSavings = displayedMonthlySavings * 12;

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
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function toggleWorkload(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs text-slate-500">
            {isIllustrative ? 'Sample' : payload.storageMode === 'supabase' ? `Saved · ${payload.publicId}` : 'Local preview'} · Prices {payload.pricingVersion}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Cost Report
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onEditWorkloads ? (
            <button
              type="button"
              onClick={onEditWorkloads}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Edit workloads
            </button>
          ) : (
            <Link
              href="/analyze"
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Analyze yours
            </Link>
          )}
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2942] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#173d61] whitespace-nowrap"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
      </div>

      {/* Headline KPIs */}
      <section aria-label="Summary metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Current / mo</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(report.totals.currentMonthlyCost)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Optimized / mo</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F2942] tabular-nums">
            {formatCurrency(displayedOptimized)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Est. annual savings</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
            {formatCurrency(displayedAnnualSavings)}
          </p>
        </div>
      </section>

      {/* Savings breakdown + compact committed toggle */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Savings by lever
          </h2>
          <button
            type="button"
            role="switch"
            aria-checked={includeCommitted}
            onClick={() => setIncludeCommitted((v) => !v)}
            className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              includeCommitted
                ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            20% committed: {includeCommitted ? 'On' : 'Off'}
          </button>
        </div>
        <SavingsBreakdownChart
          leverSavings={report.totals.leverSavings}
          includeCommittedCapacity={includeCommitted}
        />
      </section>

      {/* Per-workload table */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Workloads</h2>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-2.5 font-medium">Workload</th>
                <th className="px-4 py-2.5 font-medium">Current</th>
                <th className="px-4 py-2.5 font-medium">Recommended</th>
                <th className="px-4 py-2.5 font-medium text-right">Current/mo</th>
                <th className="px-4 py-2.5 font-medium text-right">Optimized/mo</th>
                <th className="px-4 py-2.5 font-medium text-right">Savings/mo</th>
                <th className="px-4 py-2.5 font-medium text-right"></th>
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
                  <tr key={w.workloadId} className="align-middle hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{w.workloadName}</p>
                      <p className="text-xs text-slate-500">
                        {TASK_TYPE_LABELS[w.taskType]} · {QUALITY_REQUIREMENT_LABELS[w.qualityRequirement]}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{w.currentModelName}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{w.recommendedModelName}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                      {w.pricingAvailable ? formatCurrency(w.currentMonthlyCost) : 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#0F2942] tabular-nums">
                      {w.pricingAvailable ? formatCurrency(optCost) : 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-[#15803D] tabular-nums">
                      {w.pricingAvailable ? formatCurrency(sav) : 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleWorkload(w.workloadId)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#0F2942] hover:bg-slate-100 whitespace-nowrap"
                      >
                        {isOpen ? 'Hide' : 'Trace'}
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

        {/* Expanded trace & alternatives */}
        {report.workloads
          .filter((w) => expandedIds[w.workloadId])
          .map((w) => (
            <div
              key={`${w.workloadId}-details`}
              className="rounded-lg border border-slate-200 bg-white p-5 space-y-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {w.workloadName}
                </h3>
                {w.routingSplitSummary && (
                  <span className="text-xs text-slate-500">{w.routingSplitSummary}</span>
                )}
              </div>

              {w.warnings.length > 0 && (
                <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-700 space-y-0.5">
                  {w.warnings.map((warn, idx) => (
                    <p key={idx}>{warn}</p>
                  ))}
                </div>
              )}

              {w.trace.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Step</th>
                        <th className="py-2 px-3 font-medium text-right">Before</th>
                        <th className="py-2 px-3 font-medium text-right">Savings</th>
                        <th className="py-2 px-3 font-medium text-right">After</th>
                        <th className="py-2 pl-3 font-medium">Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {w.trace.map((step) => (
                        <tr key={step.lever} className="align-top">
                          <td className="py-2 pr-3 font-medium text-slate-800 whitespace-nowrap">
                            {step.label}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-600 tabular-nums">
                            {formatCurrency(step.spendBefore, { exact: true })}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-[#15803D] tabular-nums">
                            {step.savings > 0
                              ? `-${formatCurrency(step.savings, { exact: true })}`
                              : '$0.00'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-900 tabular-nums">
                            {formatCurrency(step.spendAfter, { exact: true })}
                          </td>
                          <td className="py-2 pl-3 text-slate-600">{step.explanation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {w.topAlternatives.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-medium text-slate-500">
                    Top alternatives
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Model</th>
                          <th className="py-2 px-3 font-medium">Tier</th>
                          <th className="py-2 px-3 font-medium">In / Out (1M)</th>
                          <th className="py-2 px-3 font-medium text-right">Est./mo</th>
                          <th className="py-2 pl-3 font-medium">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {w.topAlternatives.map((alt) => (
                          <tr key={alt.catalogId}>
                            <td className="py-2 pr-3 font-medium text-slate-900">
                              {alt.displayName}{' '}
                              <span className="font-normal text-slate-500">({alt.providerName})</span>
                            </td>
                            <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                              {QUALITY_RANK_LABELS[alt.qualityRank]}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                              {formatPerMillion(alt.inputPerMillion)} / {formatPerMillion(alt.outputPerMillion)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                              {formatCurrency(alt.estimatedMonthlyCost)}
                            </td>
                            <td className="py-2 pl-3">
                              <a
                                href={alt.pricingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-[#0F2942] hover:underline underline-offset-2"
                              >
                                Link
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

      {/* Collapsible methodology notes instead of wall of bullets */}
      <details className="rounded-lg border border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-slate-700 select-none">
          Assumptions & notes
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-4 border-t border-slate-100 pt-3 md:grid-cols-2">
          <ul className="space-y-1.5 list-disc pl-4">
            {report.assumptions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
          <ul className="space-y-1.5 list-disc pl-4">
            {report.limitations.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      </details>
    </div>
  );
}
