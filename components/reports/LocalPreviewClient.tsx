'use client';

import { useSyncExternalStore } from 'react';
import type { PublicReportPayload } from '@/types/tokengauge';
import { ReportView } from '@/components/reports/ReportView';

const LAST_REPORT_KEY = 'tokengauge_last_report_v1';

interface LocalPreviewClientProps {
  fallbackPayload: PublicReportPayload;
}

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function getSnapshot(): string | null {
  try {
    return window.localStorage.getItem(LAST_REPORT_KEY);
  } catch {
    return null;
  }
}

function getServerSnapshot(): string | null {
  return null;
}

export function LocalPreviewClient({ fallbackPayload }: LocalPreviewClientProps) {
  const rawSaved = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  let payload = fallbackPayload;
  let isIllustrative = true;

  if (rawSaved) {
    try {
      const parsed = JSON.parse(rawSaved) as PublicReportPayload;
      if (parsed?.report?.totals) {
        payload = parsed;
        isIllustrative = false;
      }
    } catch {
      // Keep illustrative sample fallback
    }
  }

  return <ReportView payload={payload} isIllustrative={isIllustrative} />;
}
