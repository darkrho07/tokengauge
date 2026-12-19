import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';
import { fetchLiveCatalog } from '@/lib/models/live-catalog';
import { pickDynamicSampleWorkloads } from '@/lib/models/catalog';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { formatCurrency } from '@/lib/pricing/format';

export const revalidate = 3600;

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

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc]">
      <Navbar variant="landing" />

      <main className="flex-1">
        {/* Clean minimal hero */}
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-2xl">
              {liveCatalog.ok && (
                <p className="text-sm font-medium text-slate-500">
                  {liveCatalog.totalModels} live models · {liveCatalog.totalProviders} providers
                </p>
              )}
              <h1 className="mt-3 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl text-balance">
                Understand your LLM spend. Find where to save.
              </h1>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/analyze"
                  className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#173d61] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] focus-visible:ring-offset-2 whitespace-nowrap"
                >
                  Analyze costs
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/report/preview"
                  className="inline-flex items-center rounded-md border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
                >
                  View sample
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Live sample snapshot */}
        <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold text-slate-900">
              Live sample estimate
            </h2>
            <Link
              href="/report/preview"
              className="text-sm font-medium text-[#0F2942] hover:underline underline-offset-4 whitespace-nowrap"
            >
              Full report
            </Link>
          </div>

          {sampleReport ? (
            <>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-sm text-slate-500">Current / mo</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(sampleReport.totals.currentMonthlyCost)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-sm text-slate-500">Optimized / mo</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#0F2942] tabular-nums">
                    {formatCurrency(sampleReport.totals.optimizedMonthlyCost)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-5">
                  <p className="text-sm text-slate-500">Est. annual savings</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
                    {formatCurrency(sampleReport.totals.annualSavings)}
                  </p>
                </div>
              </div>

              <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full min-w-[540px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-medium">Workload</th>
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
                        <td className="px-4 py-3 text-slate-700">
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
            </>
          ) : (
            <div className="mt-5 rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
              Live pricing feed unavailable right now.
            </div>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
