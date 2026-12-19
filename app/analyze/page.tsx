import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';
import { WorkloadAnalyzer } from '@/components/workload/WorkloadAnalyzer';

export const metadata = {
  title: 'Analyze LLM Workloads — TokenGauge',
  description: 'Enter your LLM workloads manually or from plain English to calculate realistic monthly savings.',
};

export default function AnalyzePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <WorkloadAnalyzer />
      </main>
      <Footer />
    </div>
  );
}
