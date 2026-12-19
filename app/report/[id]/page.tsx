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
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {payload ? (
          <ReportView payload={payload} />
        ) : (
          <div className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center">
            <h1 className="text-lg font-semibold text-slate-900">
              Report not found
            </h1>
            <div className="mt-5 flex justify-center gap-3">
              <Link
                href="/analyze"
                className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d61]"
              >
                Analyze costs
              </Link>
              <Link
                href="/report/preview"
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Sample
              </Link>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
