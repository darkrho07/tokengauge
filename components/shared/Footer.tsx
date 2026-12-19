import Link from 'next/link';
import { OPENROUTER_MODELS_URL } from '@/lib/models/catalog';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6 lg:px-8">
        <span>
          TokenGauge · Live prices:{' '}
          <a
            href={OPENROUTER_MODELS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-slate-700"
          >
            OpenRouter API
          </a>
        </span>
        <div className="flex items-center gap-5">
          <Link href="/analyze" className="hover:text-slate-900 transition-colors">
            Analyzer
          </Link>
          <Link href="/report/preview" className="hover:text-slate-900 transition-colors">
            Sample
          </Link>
        </div>
      </div>
    </footer>
  );
}
