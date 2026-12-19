import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';
import { fetchLiveCatalog } from '@/lib/models/live-catalog';
import { pickDynamicSampleWorkloads } from '@/lib/models/catalog';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { formatCurrency } from '@/lib/pricing/format';

export const revalidate = 3600;

const FAQ_ITEMS = [
  {
    q: 'Where do model prices and capabilities come from?',
    a: 'TokenGauge fetches live pricing, context windows, prompt-cache rates, explicit :batch variants, and capability flags (tools, vision, structured outputs, reasoning) directly from OpenRouter’s public Models API—covering hundreds of real models across dozens of AI providers.',
  },
  {
    q: 'Do I need to create an account or enter an API key?',
    a: 'No. Live catalog browsing, workload entry, cost calculations, report previews, and .eml/mailto email exports all work with zero sign-in and no API key required.',
  },
  {
    q: 'Does TokenGauge use AI to calculate my costs?',
    a: 'Never. All dollar figures and recommendations come from a deterministic TypeScript engine operating on live fetched rates. Optional AI is only used to draft form fields from plain English.',
  },
  {
    q: 'How do you avoid double-counting savings?',
    a: 'Each optimization lever runs sequentially on remaining spend: model selection first, then prompt caching on remaining input cost, then batch pricing (enforcing non-stacking rules where required), and finally routing on remaining synchronous spend only.',
  },
  {
    q: 'How does the email report system work?',
    a: 'Every report includes an Email report panel. When Resend is configured on the server, formatted HTML and plain-text reports are sent directly to your inbox; otherwise you can immediately download a .eml draft, open it in your email app, or copy the formatted text.',
  },
];

export default async function HomePage() {
  const liveCatalog = await fetchLiveCatalog();
  const sampleWorkloads = liveCatalog.ok
    ? pickDynamicSampleWorkloads(liveCatalog.models)
    : [];
  const sampleReport =
    sampleWorkloads.length > 0
      ? generateCostReport(sampleWorkloads, liveCatalog.models, {
          includeCommittedCapacity: false,
          reportId: 'live-sample',
          pricingVersion: liveCatalog.fetchedAt.slice(0, 10),
          pricingSourceUrl: liveCatalog.sourceUrl,
        })
      : null;

  const topProviderNames = liveCatalog.providers
    .slice(0, 10)
    .map((p) => p.name)
    .join(', ');

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc]">
      <Navbar variant="landing" />

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-sm font-medium text-slate-500">
                {liveCatalog.ok
                  ? `${liveCatalog.totalModels} live models · ${liveCatalog.totalProviders} AI providers · 16 task types`
                  : 'Free LLM API cost optimizer · Live multi-provider data'}
              </p>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl text-balance">
                Understand your LLM spend. Find where to save.
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-slate-600 max-w-2xl">
                Compare your current model costs against live pricing across major AI providers, prompt caching, batch discounts, and task-aware routing—with transparent step-by-step math and zero double-counting.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/analyze"
                  className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#173d61] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] focus-visible:ring-offset-2 whitespace-nowrap"
                >
                  Analyze my costs
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#sample-report"
                  className="inline-flex items-center rounded-md border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
                >
                  View live sample
                </a>
              </div>
              {topProviderNames && (
                <p className="mt-4 text-xs text-slate-500">
                  Live feed includes {topProviderNames}, and {Math.max(0, liveCatalog.totalProviders - 10)} more providers.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="border-b border-slate-200">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              How it works
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
              <div>
                <p className="font-mono text-sm font-medium text-[#0F2942]">01</p>
                <h3 className="mt-2 text-base font-semibold text-slate-900">
                  Describe your workloads
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Search any live provider and model, pick from 16 practical task types, and set token counts, repeated prefix share, and 24h batch eligibility.
                </p>
              </div>
              <div>
                <p className="font-mono text-sm font-medium text-[#0F2942]">02</p>
                <h3 className="mt-2 text-base font-semibold text-slate-900">
                  Apply levers sequentially
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Our deterministic engine evaluates capability-matched models, caching, batch discounts, and routing in strict order so savings are never counted twice.
                </p>
              </div>
              <div>
                <p className="font-mono text-sm font-medium text-[#0F2942]">03</p>
                <h3 className="mt-2 text-base font-semibold text-slate-900">
                  Share or email the report
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Inspect the exact calculation trace, copy a shareable link, send a formatted HTML email via Resend, or download a `.eml` draft instantly.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Optimization levers */}
        <section id="levers" className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                Four published savings levers
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Every lever checks live capabilities and respects provider-specific rules.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-6">
                <h3 className="text-base font-semibold text-slate-900">Model alternatives</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Matches each workload against lower-cost live paid models that satisfy context length, task capabilities (tools, structured outputs, vision), and your quality bar.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-6">
                <h3 className="text-base font-semibold text-slate-900">Prompt caching</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Uses live published cache-read and cache-write token rates from the OpenRouter feed, applying a conservative 85% cache-hit assumption.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-6">
                <h3 className="text-base font-semibold text-slate-900">Batch pricing</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Matches real `:batch` pricing variants directly from the live feed (or verified provider policy) and enforces non-stacking rules for Bedrock, Qwen, Groq, and Moonshot.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-6">
                <h3 className="text-base font-semibold text-slate-900">Intelligent routing</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Splits routine synchronous queries (5%–45% across 16 task types) onto a smaller capability-matched model. Skipped when frontier quality is required.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Live-priced illustrative sample report */}
        <section id="sample-report" className="border-b border-slate-200">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Live-priced illustrative scenario · Synthetic request volumes, real internet prices
                </p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                  See what a TokenGauge report looks like
                </h2>
              </div>
              <Link
                href="/report/preview"
                className="text-sm font-medium text-[#0F2942] underline underline-offset-4 hover:text-[#173d61] whitespace-nowrap"
              >
                Open full report
              </Link>
            </div>

            {sampleReport ? (
              <>
                <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-200 bg-white p-6">
                    <p className="text-sm text-slate-500">Current monthly spend</p>
                    <p className="mt-1 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(sampleReport.totals.currentMonthlyCost)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-6">
                    <p className="text-sm text-slate-500">Optimized monthly spend</p>
                    <p className="mt-1 font-mono text-3xl font-semibold text-[#0F2942] tabular-nums">
                      {formatCurrency(sampleReport.totals.optimizedMonthlyCost)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-6">
                    <p className="text-sm text-slate-500">Potential annual savings</p>
                    <p className="mt-1 font-mono text-3xl font-semibold text-[#15803D] tabular-nums">
                      {formatCurrency(sampleReport.totals.annualSavings)}
                    </p>
                  </div>
                </div>

                <div className="mt-6 overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-medium">Sample workload</th>
                        <th className="px-4 py-3 font-medium">Current</th>
                        <th className="px-4 py-3 font-medium">Recommended</th>
                        <th className="px-4 py-3 font-medium text-right">Current/mo</th>
                        <th className="px-4 py-3 font-medium text-right">Optimized/mo</th>
                        <th className="px-4 py-3 font-medium text-right">Savings/mo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sampleReport.workloads.map((w) => (
                        <tr key={w.workloadId}>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {w.workloadName}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{w.currentModelName}</td>
                          <td className="px-4 py-3 text-slate-900">
                            {w.recommendedModelName}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                            {formatCurrency(w.currentMonthlyCost)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[#0F2942] tabular-nums">
                            {formatCurrency(w.optimizedMonthlyCost)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-medium text-[#15803D] tabular-nums">
                            {formatCurrency(w.monthlySavings)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  Prices fetched live on {sampleReport.pricingVersion} from OpenRouter API. Request volumes above are illustrative; open the analyzer to enter your real usage.
                </p>
              </>
            ) : (
              <div className="mt-6 rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
                Live pricing feed could not be reached right now. Open the analyzer to refresh prices once connected.
              </div>
            )}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="bg-white">
          <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
              Frequently asked questions
            </h2>
            <dl className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
              {FAQ_ITEMS.map((item) => (
                <div key={item.q} className="py-5">
                  <dt className="text-base font-medium text-slate-900">{item.q}</dt>
                  <dd className="mt-2 text-sm leading-relaxed text-slate-600">{item.a}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-10 flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-[#f8fafc] p-6">
              <div>
                <p className="text-base font-semibold text-slate-900">
                  Ready to check your own stack?
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  Compare live pricing across every major AI provider in under two minutes.
                </p>
              </div>
              <Link
                href="/analyze"
                className="inline-flex shrink-0 items-center gap-2 rounded-md bg-[#0F2942] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#173d61] whitespace-nowrap"
              >
                Analyze my costs
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
