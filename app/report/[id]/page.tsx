import Link from 'next/link';
import type { Metadata } from 'next';
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';
import { ReportView } from '@/components/reports/ReportView';
import { getPublicReportFromSupabase, isSupabaseConfigured } from '@/lib/supabase/server';
import { formatCurrency } from '@/lib/pricing/format';

interface ReportPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: ReportPageProps): Promise<Metadata> {
  const { id } = await params;
  const payload = isSupabaseConfigured() ? await getPublicReportFromSupabase(id) : null;
  if (!payload) {
    return {
      title: 'Shared Report — TokenGauge',
      description: 'LLM API cost analysis report generated with TokenGauge.',
    };
  }
  const savings = formatCurrency(payload.report.totals.annualSavings);
  return {
    title: `LLM Cost Report (${savings}/yr est. savings) — TokenGauge`,
    description: `Current ${formatCurrency(payload.report.totals.currentMonthlyCost)}/mo vs optimized ${formatCurrency(payload.report.totals.optimizedMonthlyCost)}/mo.`,
    openGraph: {
      title: `TokenGauge Report — ${savings}/yr est. savings`,
      description: `Compare LLM workloads and sequential cost savings across model selection, caching, batching, and routing.`,
      type: 'article',
    },
    twitter: {
      card: 'summary_large_image',
      title: `TokenGauge Report — ${savings}/yr est. savings`,
      description: `Compare LLM workloads and sequential cost savings.`,
    },
  };
}

export default async function SharedReportPage({ params }: ReportPageProps) {
  const { id } = await params;
  const payload = isSupabaseConfigured() ? await getPublicReportFromSupabase(id) : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        {payload ? (
          <ReportView payload={payload} />
        ) : (
          <div className="mx-auto max-w-xl rounded-lg border border-slate-200 bg-white p-8 text-center">
            <h1 className="text-xl font-semibold text-slate-900">
              Shared report not available
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {isSupabaseConfigured()
                ? 'We could not find a report with that ID. Double-check the link or run a new analysis.'
                : 'Persistent shared links require optional Supabase configuration. You can run your own local analysis without any database setup.'}
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href="/analyze"
                className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d61]"
              >
                Analyze my costs
              </Link>
              <Link
                href="/report/preview"
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                View sample report
              </Link>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
