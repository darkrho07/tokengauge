import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';
import { LocalPreviewClient } from '@/components/reports/LocalPreviewClient';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { serializePublicReport } from '@/lib/reports/serialize';
import { ILLUSTRATIVE_SAMPLE_WORKLOADS } from '@/lib/sample-data';

export const metadata = {
  title: 'Cost Report Preview — TokenGauge',
  description: 'Inspect your local LLM cost optimization report or an illustrative sample report.',
};

export default function ReportPreviewPage() {
  const sampleReport = generateCostReport(ILLUSTRATIVE_SAMPLE_WORKLOADS, {
    includeCommittedCapacity: false,
    reportId: 'local-preview',
  });
  const fallbackPayload = serializePublicReport({
    publicId: 'local-preview',
    createdAt: sampleReport.generatedAt,
    pricingVersion: sampleReport.pricingVersion,
    storageMode: 'local_preview',
    report: sampleReport,
    workloadsInput: ILLUSTRATIVE_SAMPLE_WORKLOADS,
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
