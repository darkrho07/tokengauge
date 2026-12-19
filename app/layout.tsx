import type { Metadata } from 'next';
import { DM_Sans, Plus_Jakarta_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TokenGauge — Understand your LLM spend. Find where to save.',
  description:
    'Free, explainable LLM API cost calculator and optimizer. Compare verified models, prompt caching, batch pricing, and routing without double-counting.',
  openGraph: {
    title: 'TokenGauge — Understand your LLM spend. Find where to save.',
    description:
      'Analyze LLM workloads and estimate realistic savings from model selection, caching, batching, and routing.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TokenGauge — Understand your LLM spend. Find where to save.',
    description:
      'Analyze LLM workloads and estimate realistic savings from model selection, caching, batching, and routing.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${plusJakarta.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-screen bg-[#f8fafc] text-slate-900 antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
