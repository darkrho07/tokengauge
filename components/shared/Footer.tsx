import Link from 'next/link';
import { OPENROUTER_MODELS_URL } from '@/lib/models/catalog';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div>
          <p className="font-medium text-slate-800">TokenGauge</p>
          <p className="mt-1 text-xs text-slate-500">
            Live pricing sourced from{' '}
            <a
              href={OPENROUTER_MODELS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-slate-700"
            >
              OpenRouter Models API
            </a>
            . Estimates are not guaranteed savings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-6 text-sm">
          <Link href="/analyze" className="hover:text-slate-900 transition-colors">
            Calculator
          </Link>
          <Link href="/report/preview" className="hover:text-slate-900 transition-colors">
            Sample report
          </Link>
          <a href="#faq" className="hover:text-slate-900 transition-colors">
            FAQ
          </a>
        </div>
      </div>
    </footer>
  );
}
