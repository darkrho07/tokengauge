'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowRight,
  Copy,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ExtractedWorkloadDraft,
  LiveCatalogResponse,
  ModelCatalogEntry,
  ProviderId,
  PublicReportPayload,
  WorkloadInput,
} from '@/types/tokengauge';
import {
  ALL_TASK_TYPES,
  QUALITY_REQUIREMENT_LABELS,
  TASK_TYPE_LABELS,
  pickDynamicSampleWorkloads,
} from '@/lib/models/catalog';
import { workloadInputSchema } from '@/lib/validation/schemas';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { serializePublicReport } from '@/lib/reports/serialize';
import { formatPerMillion } from '@/lib/pricing/format';
import { ReportView } from '@/components/reports/ReportView';

const STORAGE_KEY = 'tokengauge_workloads_draft_v2';
const LAST_REPORT_KEY = 'tokengauge_last_report_v1';

const formSchema = z.object({
  workloads: z.array(workloadInputSchema).min(1, 'Add at least one workload.'),
});

type FormValues = z.infer<typeof formSchema>;

interface WorkloadAnalyzerProps {
  initialCatalog: LiveCatalogResponse;
}

function makeDefaultWorkload(
  catalog: ModelCatalogEntry[],
  index = 1
): WorkloadInput {
  const defaultModel =
    catalog.find((m) => m.provider === 'openai' && m.tier === 'flagship' && !m.isFreeTier) ??
    catalog.find((m) => !m.isFreeTier && (m.inputPerMillion ?? 0) > 0) ??
    catalog[0];

  return {
    id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `Workload ${index}`,
    provider: defaultModel?.provider ?? '',
    modelId: defaultModel?.modelId ?? '',
    monthlyRequests: 100000,
    avgInputTokens: 1500,
    avgOutputTokens: 300,
    taskType: 'chat',
    qualityRequirement: 'good_enough',
    repeatedPrefixPct: 40,
    batchEligiblePct: 0,
  };
}

export function WorkloadAnalyzer({ initialCatalog }: WorkloadAnalyzerProps) {
  const router = useRouter();
  const [catalog, setCatalog] = useState<LiveCatalogResponse>(initialCatalog);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [modelSearches, setModelSearches] = useState<Record<string, string>>({});

  // Optional plain-English intake state (collapsed by default)
  const [nlText, setNlText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractDraft, setExtractDraft] = useState<ExtractedWorkloadDraft | null>(null);

  // Submission / active report state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<PublicReportPayload | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Memoized O(1) indexes for fast provider/model lookups across 350+ models
  const { modelsByProvider, modelById } = useMemo(() => {
    const byProvider = new Map<string, ModelCatalogEntry[]>();
    const byId = new Map<string, ModelCatalogEntry>();
    for (const m of catalog.models) {
      byId.set(m.modelId, m);
      const list = byProvider.get(m.provider);
      if (list) list.push(m);
      else byProvider.set(m.provider, [m]);
    }
    return { modelsByProvider: byProvider, modelById: byId };
  }, [catalog.models]);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      workloads: [makeDefaultWorkload(initialCatalog.models, 1)],
    },
    mode: 'onBlur',
  });

  const { fields, append, remove, insert } = useFieldArray({
    control: form.control,
    name: 'workloads',
  });

  // Restore draft once on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as unknown;
        const validated = formSchema.safeParse(parsed);
        if (validated.success && validated.data.workloads.length > 0) {
          form.reset(validated.data);
        }
      }
    } catch {
      // Ignore corrupt localStorage entries
    } finally {
      setHydrated(true);
    }
  }, [form]);

  // Debounced localStorage autosave so typing stays snappy
  useEffect(() => {
    if (!hydrated) return;
    const subscription = form.watch((value) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
        } catch {
          // Ignore quota errors
        }
      }, 300);
    });
    return () => {
      subscription.unsubscribe();
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [form, hydrated]);

  async function handleRefreshCatalog() {
    setRefreshingCatalog(true);
    try {
      const res = await fetch('/api/models?refresh=1');
      const data = (await res.json()) as LiveCatalogResponse;
      if (res.ok && data.ok && data.models.length > 0) {
        setCatalog(data);
        const currentRows = form.getValues('workloads');
        if (currentRows.length === 1 && !currentRows[0].modelId) {
          form.reset({ workloads: [makeDefaultWorkload(data.models, 1)] });
        }
      }
    } catch {
      // Leave current catalog visible
    } finally {
      setRefreshingCatalog(false);
    }
  }

  async function handleExtract() {
    if (!nlText.trim()) {
      setExtractError('Enter a workload description first.');
      return;
    }
    setExtracting(true);
    setExtractError(null);
    setExtractDraft(null);
    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: nlText.trim() }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        draft?: ExtractedWorkloadDraft;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.draft) {
        setExtractError(json.message ?? 'Extraction unavailable. Use the form below.');
      } else {
        setExtractDraft(json.draft);
      }
    } catch {
      setExtractError('Could not reach extraction endpoint.');
    } finally {
      setExtracting(false);
    }
  }

  function applyExtractedDraft() {
    if (!extractDraft) return;
    const matchedModel = extractDraft.modelId
      ? modelById.get(extractDraft.modelId)
      : undefined;
    const fallbackProvider: ProviderId =
      matchedModel?.provider ??
      extractDraft.provider ??
      catalog.providers[0]?.id ??
      'openai';
    const providerModels = modelsByProvider.get(fallbackProvider) ?? [];
    const modelId = matchedModel?.modelId ?? providerModels[0]?.modelId ?? '';

    append({
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: extractDraft.name || 'Extracted workload',
      provider: fallbackProvider,
      modelId,
      monthlyRequests: extractDraft.monthlyRequests ?? 0,
      avgInputTokens: extractDraft.avgInputTokens ?? 0,
      avgOutputTokens: extractDraft.avgOutputTokens ?? 0,
      taskType: extractDraft.taskType ?? 'chat',
      qualityRequirement: extractDraft.qualityRequirement ?? 'good_enough',
      repeatedPrefixPct: extractDraft.repeatedPrefixPct ?? 0,
      batchEligiblePct: extractDraft.batchEligiblePct ?? 0,
    });
    setExtractDraft(null);
    setNlText('');
  }

  function handleDuplicate(index: number) {
    const current = form.getValues(`workloads.${index}`);
    insert(index + 1, {
      ...current,
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${current.name} (Copy)`,
    });
  }

  function handleLoadSample() {
    const liveSample = pickDynamicSampleWorkloads(catalog.models);
    if (liveSample.length > 0) {
      form.reset({ workloads: liveSample });
      setActiveReport(null);
    }
  }

  function handleReset() {
    form.reset({ workloads: [makeDefaultWorkload(catalog.models, 1)] });
    setActiveReport(null);
    setExtractDraft(null);
    setExtractError(null);
    setModelSearches({});
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workloads: values.workloads,
          includeCommittedCapacity: false,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: PublicReportPayload;
        persisted?: boolean;
        message?: string;
      };

      if (res.ok && json.ok && json.data) {
        try {
          window.localStorage.setItem(LAST_REPORT_KEY, JSON.stringify(json.data));
        } catch {
          // Ignore
        }
        if (json.persisted && json.data.publicId !== 'local-preview') {
          router.push(`/report/${json.data.publicId}`);
          return;
        }
        setActiveReport(json.data);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (catalog.models.length === 0) {
        setSubmitError(json.message ?? 'Live pricing unavailable.');
        return;
      }

      const localReport = generateCostReport(values.workloads, catalog.models, {
        includeCommittedCapacity: false,
        reportId: 'local-preview',
        pricingVersion: catalog.fetchedAt.slice(0, 10),
        pricingSourceUrl: catalog.sourceUrl,
      });
      const localPayload = serializePublicReport({
        publicId: 'local-preview',
        createdAt: localReport.generatedAt,
        pricingVersion: localReport.pricingVersion,
        storageMode: 'local_preview',
        report: localReport,
        workloadsInput: values.workloads,
      });
      try {
        window.localStorage.setItem(LAST_REPORT_KEY, JSON.stringify(localPayload));
      } catch {
        // Ignore
      }
      setActiveReport(localPayload);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      if (catalog.models.length === 0) {
        setSubmitError('Live pricing unavailable.');
        return;
      }
      const localReport = generateCostReport(values.workloads, catalog.models, {
        includeCommittedCapacity: false,
        reportId: 'local-preview',
        pricingVersion: catalog.fetchedAt.slice(0, 10),
        pricingSourceUrl: catalog.sourceUrl,
      });
      setActiveReport(
        serializePublicReport({
          publicId: 'local-preview',
          createdAt: localReport.generatedAt,
          pricingVersion: localReport.pricingVersion,
          storageMode: 'local_preview',
          report: localReport,
          workloadsInput: values.workloads,
        })
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (activeReport) {
    return (
      <ReportView
        payload={activeReport}
        onEditWorkloads={() => setActiveReport(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Cost Analyzer
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {catalog.ok
              ? `${catalog.totalModels} models · ${catalog.totalProviders} providers · ${catalog.fetchedAt.slice(0, 10)}`
              : 'Live pricing unavailable'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefreshCatalog}
            disabled={refreshingCatalog}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingCatalog ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={!catalog.ok || catalog.models.length === 0}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            Load example
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {!catalog.ok && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {catalog.error ?? 'Unable to load live model pricing.'}
        </div>
      )}

      {/* Main workload form */}
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        <div className="space-y-4">
          {fields.map((field, index) => {
            const watchedProvider = form.watch(`workloads.${index}.provider`);
            const watchedModelId = form.watch(`workloads.${index}.modelId`);
            const searchQuery = (modelSearches[field.id] ?? '').trim().toLowerCase();

            const providerModels = modelsByProvider.get(watchedProvider) ?? [];
            const filteredModels = searchQuery
              ? providerModels.filter(
                  (m) =>
                    m.displayName.toLowerCase().includes(searchQuery) ||
                    m.modelId.toLowerCase().includes(searchQuery)
                )
              : providerModels;

            const selectedModel = modelById.get(watchedModelId);
            const dropdownModels =
              selectedModel &&
              selectedModel.provider === watchedProvider &&
              !filteredModels.some((m) => m.modelId === selectedModel.modelId)
                ? [selectedModel, ...filteredModels]
                : filteredModels;

            const rowErrors = form.formState.errors.workloads?.[index];

            return (
              <fieldset
                key={field.id}
                className="rounded-lg border border-slate-200 bg-white p-5"
              >
                <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <legend className="text-sm font-semibold text-slate-900">
                    Workload {index + 1}
                  </legend>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDuplicate(index)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Duplicate
                    </button>
                    {fields.length > 1 && (
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label htmlFor={`wl-name-${index}`} className="block text-xs font-medium text-slate-700">
                      Name
                    </label>
                    <input
                      id={`wl-name-${index}`}
                      type="text"
                      {...form.register(`workloads.${index}.name`)}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    />
                    {rowErrors?.name && (
                      <p className="mt-1 text-xs text-red-700">{rowErrors.name.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor={`wl-provider-${index}`} className="block text-xs font-medium text-slate-700">
                      Provider
                    </label>
                    <select
                      id={`wl-provider-${index}`}
                      {...form.register(`workloads.${index}.provider`, {
                        onChange: (e) => {
                          const nextProvider = e.target.value as ProviderId;
                          const nextModels = modelsByProvider.get(nextProvider) ?? [];
                          if (nextModels[0]) {
                            form.setValue(`workloads.${index}.modelId`, nextModels[0].modelId);
                          }
                          setModelSearches((prev) => ({ ...prev, [field.id]: '' }));
                        },
                      })}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    >
                      {catalog.providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor={`wl-model-${index}`} className="block text-xs font-medium text-slate-700">
                      Model
                    </label>
                    {providerModels.length > 10 && (
                      <div className="relative mt-1 mb-1">
                        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={modelSearches[field.id] ?? ''}
                          onChange={(e) =>
                            setModelSearches((prev) => ({
                              ...prev,
                              [field.id]: e.target.value,
                            }))
                          }
                          placeholder="Filter…"
                          aria-label={`Filter models for workload ${index + 1}`}
                          className="block w-full rounded-md border border-slate-200 bg-slate-50 py-1 pl-8 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}
                    <select
                      id={`wl-model-${index}`}
                      {...form.register(`workloads.${index}.modelId`)}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    >
                      {dropdownModels.map((m) => (
                        <option key={m.id} value={m.modelId}>
                          {m.displayName}
                          {m.isFreeTier ? ' (free)' : ''}
                        </option>
                      ))}
                    </select>
                    {selectedModel && (
                      <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatPerMillion(selectedModel.inputPerMillion)} / {formatPerMillion(selectedModel.outputPerMillion)}
                        {selectedModel.contextLength > 0 ? ` · ${Math.round(selectedModel.contextLength / 1000)}K` : ''}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor={`wl-req-${index}`} className="block text-xs font-medium text-slate-700">
                      Requests / mo
                    </label>
                    <input
                      id={`wl-req-${index}`}
                      type="number"
                      min={0}
                      step={1}
                      {...form.register(`workloads.${index}.monthlyRequests`, {
                        valueAsNumber: true,
                      })}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    />
                    {rowErrors?.monthlyRequests && (
                      <p className="mt-1 text-xs text-red-700">{rowErrors.monthlyRequests.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor={`wl-in-${index}`} className="block text-xs font-medium text-slate-700">
                      Input tokens / req
                    </label>
                    <input
                      id={`wl-in-${index}`}
                      type="number"
                      min={0}
                      step={1}
                      {...form.register(`workloads.${index}.avgInputTokens`, {
                        valueAsNumber: true,
                      })}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    />
                    {rowErrors?.avgInputTokens && (
                      <p className="mt-1 text-xs text-red-700">{rowErrors.avgInputTokens.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor={`wl-out-${index}`} className="block text-xs font-medium text-slate-700">
                      Output tokens / req
                    </label>
                    <input
                      id={`wl-out-${index}`}
                      type="number"
                      min={0}
                      step={1}
                      {...form.register(`workloads.${index}.avgOutputTokens`, {
                        valueAsNumber: true,
                      })}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    />
                    {rowErrors?.avgOutputTokens && (
                      <p className="mt-1 text-xs text-red-700">{rowErrors.avgOutputTokens.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor={`wl-task-${index}`} className="block text-xs font-medium text-slate-700">
                      Task
                    </label>
                    <select
                      id={`wl-task-${index}`}
                      {...form.register(`workloads.${index}.taskType`)}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    >
                      {ALL_TASK_TYPES.map((val) => (
                        <option key={val} value={val}>
                          {TASK_TYPE_LABELS[val]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor={`wl-quality-${index}`} className="block text-xs font-medium text-slate-700">
                      Quality bar
                    </label>
                    <select
                      id={`wl-quality-${index}`}
                      {...form.register(`workloads.${index}.qualityRequirement`)}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    >
                      {Object.entries(QUALITY_REQUIREMENT_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor={`wl-prefix-${index}`} className="block text-xs font-medium text-slate-700">
                        Cached (%)
                      </label>
                      <input
                        id={`wl-prefix-${index}`}
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        {...form.register(`workloads.${index}.repeatedPrefixPct`, {
                          valueAsNumber: true,
                        })}
                        className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                      />
                    </div>
                    <div>
                      <label htmlFor={`wl-batch-${index}`} className="block text-xs font-medium text-slate-700">
                        Batch 24h (%)
                      </label>
                      <input
                        id={`wl-batch-${index}`}
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        {...form.register(`workloads.${index}.batchEligiblePct`, {
                          valueAsNumber: true,
                        })}
                        className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                      />
                    </div>
                  </div>
                </div>
              </fieldset>
            );
          })}
        </div>

        {submitError && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {submitError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => append(makeDefaultWorkload(catalog.models, fields.length + 1))}
            disabled={catalog.models.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add workload
          </button>

          <button
            type="submit"
            disabled={submitting || catalog.models.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0F2942] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#173d61] disabled:opacity-60 whitespace-nowrap"
          >
            {submitting ? 'Calculating…' : 'Calculate savings'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Optional AI draft collapsed so the calculator stays clean & fast */}
      <details className="rounded-lg border border-slate-200 bg-white px-5 py-3">
        <summary className="cursor-pointer text-sm font-medium text-slate-700 select-none">
          Quick draft from plain English (optional)
        </summary>
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
          <textarea
            value={nlText}
            onChange={(e) => setNlText(e.target.value)}
            rows={2}
            maxLength={2000}
            placeholder="e.g. Support chat on GPT with 100k req/mo, 1,500 input and 300 output tokens..."
            aria-label="Describe your LLM workload"
            className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
          />
          <button
            type="button"
            onClick={handleExtract}
            disabled={extracting}
            className="rounded-md border border-[#0F2942] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-slate-50 disabled:opacity-60"
          >
            {extracting ? 'Extracting…' : 'Extract draft'}
          </button>
          {extractError && (
            <p role="alert" className="text-xs text-slate-600">{extractError}</p>
          )}
          {extractDraft && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 text-xs">
              <span className="text-slate-700">
                {extractDraft.provider ?? '?'} / {extractDraft.modelId ?? '?'} · {extractDraft.monthlyRequests ?? '?'} req/mo
              </span>
              <button
                type="button"
                onClick={applyExtractedDraft}
                className="rounded bg-[#0F2942] px-2.5 py-1 font-medium text-white hover:bg-[#173d61]"
              >
                Add row
              </button>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
