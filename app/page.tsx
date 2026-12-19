import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { ILLUSTRATIVE_SAMPLE_WORKLOADS } from '@/lib/sample-data';
import { formatCurrency } from '@/lib/pricing/format';
import { PRICING_VERSION } from '@/lib/models/catalog';

const FAQ_ITEMS = [
  {
    q: 'Do I need to create an account or enter an API key?',
    a: 'No. Manual workload entry, cost calculations, model comparisons, and report previews all run with zero sign-in and no API key required.',
  },
  {
    q: 'Does TokenGauge use AI to calculate my costs?',
    a: 'Never. All dollar figures and recommendations come from a deterministic TypeScript calculation engine reading our verified local pricing catalog. Optional AI is only used to draft form fields from plain English.',
  },
  {
    q: 'How do you avoid double-counting savings?',
    a: 'Each optimization lever is applied sequentially to remaining spend: model selection first, then prompt caching on remaining input cost, then batch pricing (respecting non-stacking rules), and finally routing on remaining synchronous spend only.',
  },
  {
    q: 'What is the 20% committed-capacity option?',
    a: 'It is a clearly labelled hypothetical assumption—not a published provider rate. It stays off by default so you can inspect list-price savings separately.',
  },
  {
    q: 'Can I trust the pricing and model tiers?',
    a: `Every pricing entry includes an official source URL and verification date (last checked ${PRICING_VERSION}). Quality tiers are editorial placements; always test candidates against your own prompts before migrating production traffic.`,
  },
];

export default function HomePage() {
  const sampleReport = generateCostReport(ILLUSTRATIVE_SAMPLE_WORKLOADS, {
    includeCommittedCapacity: false,
    reportId: 'illustrative-sample',
  });

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc]">
      <Navbar variant="landing" />

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-sm font-medium text-slate-500">
                Free LLM API cost optimizer · Open-source methodology
              </p>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl text-balance">
                Understand your LLM spend. Find where to save.
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-slate-600 max-w-2xl">
                Compare your current model costs against verified alternatives, prompt caching, batch pricing, and routing—with transparent step-by-step math and zero double-counting.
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
                  View sample report
                </a>
              </div>
              <p className="mt-4 text-xs text-slate-500">
                No login required · Supports OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, and Groq
              </p>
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
                  Add provider, model, monthly request volume, average input and output tokens, and quality needs—manually or by drafting from plain English.
                </p>
              </div>
              <div>
                <p className="font-mono text-sm font-medium text-[#0F2942]">02</p>
                <h3 className="mt-2 text-base font-semibold text-slate-900">
                  Apply levers sequentially
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Our deterministic engine evaluates eligible models, caching, batch discounts, and routing in strict order so savings are never counted twice.
                </p>
              </div>
              <div>
                <p className="font-mono text-sm font-medium text-[#0F2942]">03</p>
                <h3 className="mt-2 text-base font-semibold text-slate-900">
                  Review the full calculation trace
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  See exactly which assumptions produced each dollar figure, inspect top alternatives with trade-offs, and check official provider pricing links.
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
                Every lever respects provider-specific rules and never overrides your quality requirement.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-6">
                <h3 className="text-base font-semibold text-slate-900">Model alternatives</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Matches each workload against lower-cost verified models that meet your task quality tier (frontier, good enough, or cheapest that works). Keeps your current model when no cheaper option qualifies.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-6">
                <h3 className="text-base font-semibold text-slate-900">Prompt caching</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Discounts repeated system prompts and shared context using each provider&apos;s published cache-read and cache-write multipliers, assuming a conservative 85% hit rate.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-6">
                <h3 className="text-base font-semibold text-slate-900">Batch pricing</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Applies 24-hour asynchronous discounts only to the share of traffic that can wait—and enforces non-stacking rules where providers disallow combining batch with caching.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-6">
                <h3 className="text-base font-semibold text-slate-900">Intelligent routing</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Splits routine synchronous queries (10%–40% depending on task type) onto a small-tier model while keeping harder requests on your primary model. Skipped when frontier quality is required.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Clearly labelled illustrative sample report */}
        <section id="sample-report" className="border-b border-slate-200">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Illustrative sample report · Synthetic example workloads
                </p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                  See what a TokenGauge report looks like
                </h2>
              </div>
              <Link
                href="/report/preview"
                className="text-sm font-medium text-[#0F2942] underline underline-offset-4 hover:text-[#173d61] whitespace-nowrap"
              >
                Open full sample report
              </Link>
            </div>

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
                      <td className="px-4 py-3 text-slate-900">{w.recommendedModelName}</td>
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
              Calculated live from the local pricing catalog checked {PRICING_VERSION}. These workloads are illustrative examples only and not real customer data.
            </p>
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
                  Get a transparent breakdown in under two minutes.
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
