import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';
import { WorkloadAnalyzer } from '@/components/workload/WorkloadAnalyzer';
import { fetchLiveCatalog } from '@/lib/models/live-catalog';

export const revalidate = 3600;

export const metadata = {
  title: 'Analyze LLM Workloads — TokenGauge',
  description: 'Compare live LLM pricing across dozens of AI providers and calculate realistic monthly savings.',
};

export default async function AnalyzePage() {
  const initialCatalog = await fetchLiveCatalog();

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <WorkloadAnalyzer initialCatalog={initialCatalog} />
      </main>
      <Footer />
    </div>
  );
}
