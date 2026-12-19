import Link from 'next/link';
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';
import { LocalPreviewClient } from '@/components/reports/LocalPreviewClient';
import { fetchLiveCatalog } from '@/lib/models/live-catalog';
import { pickDynamicSampleWorkloads } from '@/lib/models/catalog';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { serializePublicReport } from '@/lib/reports/serialize';

export const revalidate = 3600;

export const metadata = {
  title: 'Cost Report Preview — TokenGauge',
  description: 'Inspect your local LLM cost optimization report built from live internet pricing.',
};

export default async function ReportPreviewPage() {
  const liveCatalog = await fetchLiveCatalog();
  const sampleWorkloads = liveCatalog.ok
    ? pickDynamicSampleWorkloads(liveCatalog.models)
    : [];

  if (!liveCatalog.ok || sampleWorkloads.length === 0) {
    return (
      <div className="flex min-h-screen flex-col bg-[#f8fafc]">
        <Navbar variant="app" />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-xl rounded-lg border border-slate-200 bg-white p-8 text-center">
            <h1 className="text-xl font-semibold text-slate-900">
              Live pricing unavailable
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {liveCatalog.error ?? 'Could not reach the live pricing feed right now.'}
            </p>
            <div className="mt-6">
              <Link
                href="/analyze"
                className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#173d61]"
              >
                Open analyzer
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const sampleReport = generateCostReport(sampleWorkloads, liveCatalog.models, {
    includeCommittedCapacity: false,
    reportId: 'local-preview',
    pricingVersion: liveCatalog.fetchedAt.slice(0, 10),
    pricingSourceUrl: liveCatalog.sourceUrl,
  });
  const fallbackPayload = serializePublicReport({
    publicId: 'local-preview',
    createdAt: sampleReport.generatedAt,
    pricingVersion: sampleReport.pricingVersion,
    storageMode: 'local_preview',
    report: sampleReport,
    workloadsInput: sampleWorkloads,
  });

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <LocalPreviewClient fallbackPayload={fallbackPayload} />
      </main>
      <Footer />
    </div>
  );
}
