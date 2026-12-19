'use client';

import { useEffect, useMemo, useState } from 'react';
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
  TaskType,
  WorkloadInput,
} from '@/types/tokengauge';
import {
  ALL_TASK_TYPES,
  QUALITY_REQUIREMENT_LABELS,
  TASK_TYPE_DESCRIPTIONS,
  TASK_TYPE_LABELS,
  getModelsByProvider,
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

  // Natural-language intake state
  const [nlText, setNlText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractDraft, setExtractDraft] = useState<ExtractedWorkloadDraft | null>(null);

  // Submission / report preview state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<PublicReportPayload | null>(null);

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

  const liveExamplePrompt = useMemo(() => {
    const sample = pickDynamicSampleWorkloads(catalog.models)[0];
    if (!sample) return 'Describe your model, monthly request volume, average input/output tokens, task type, and whether requests can wait 24 hours.';
    const model = catalog.models.find((m) => m.modelId === sample.modelId);
    return `We run a ${TASK_TYPE_LABELS[sample.taskType].toLowerCase()} workload on ${model?.providerName ?? sample.provider} ${model?.displayName ?? sample.modelId} with about ${sample.monthlyRequests.toLocaleString()} requests per month, averaging ${sample.avgInputTokens.toLocaleString()} input tokens and ${sample.avgOutputTokens.toLocaleString()} output tokens. Roughly ${sample.repeatedPrefixPct}% of input is a repeated system prompt. Good enough quality is fine.`;
  }, [catalog.models]);

  // Restore unfinished form draft from localStorage once on mount (only keeping valid live model IDs or letting user review)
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

  // Persist changes to localStorage
  useEffect(() => {
    if (!hydrated) return;
    const subscription = form.watch((value) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      } catch {
        // Ignore quota errors
      }
    });
    return () => subscription.unsubscribe();
  }, [form, hydrated]);

  async function handleRefreshCatalog() {
    setRefreshingCatalog(true);
    try {
      const res = await fetch('/api/models?refresh=1');
      const data = (await res.json()) as LiveCatalogResponse;
      if (res.ok && data.ok && data.models.length > 0) {
        setCatalog(data);
        // If form had empty provider/model because initial fetch failed, seed it cleanly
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
      setExtractError('Paste or type a short description of your LLM workload first.');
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
        setExtractError(
          json.message ??
            'AI extraction is unavailable right now. Continue by filling in the manual form below.'
        );
      } else {
        setExtractDraft(json.draft);
      }
    } catch {
      setExtractError(
        'Could not reach the extraction endpoint. Continue with the manual form below.'
      );
    } finally {
      setExtracting(false);
    }
  }

  function applyExtractedDraft() {
    if (!extractDraft) return;
    const matchedModel = extractDraft.modelId
      ? catalog.models.find((m) => m.modelId === extractDraft.modelId)
      : undefined;
    const fallbackProvider: ProviderId =
      matchedModel?.provider ??
      extractDraft.provider ??
      catalog.providers[0]?.id ??
      'openai';
    const providerModels = getModelsByProvider(catalog.models, fallbackProvider);
    const modelId = matchedModel?.modelId ?? providerModels[0]?.modelId ?? '';

    append({
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: extractDraft.name || 'Extracted workload (review)',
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
        setSubmitError(
          json.message ?? 'Live model pricing is unavailable right now. Retry refreshing prices.'
        );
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
        setSubmitError('Could not load live pricing data. Check your connection and try again.');
        return;
      }
      setSubmitError('Could not contact server, so we calculated your report locally using the live pricing feed.');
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
      <div className="space-y-4">
        {submitError && (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            {submitError}
          </div>
        )}
        <ReportView
          payload={activeReport}
          onEditWorkloads={() => setActiveReport(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Analyze your LLM workloads
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {catalog.ok
              ? `Live catalog loaded: ${catalog.totalModels} models across ${catalog.totalProviders} providers from OpenRouter API (checked ${catalog.fetchedAt.slice(0, 10)}).`
              : 'Live model pricing feed could not be reached right now.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefreshCatalog}
            disabled={refreshingCatalog}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingCatalog ? 'animate-spin' : ''}`} />
            {refreshingCatalog ? 'Refreshing…' : 'Refresh prices'}
          </button>
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={!catalog.ok || catalog.models.length === 0}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
          >
            Load live example
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {!catalog.ok && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {catalog.error ?? 'Unable to fetch live model pricing from the internet.'} Click &ldquo;Refresh prices&rdquo; to retry. We never substitute fabricated hardcoded prices.
        </div>
      )}

      {/* Optional natural-language intake */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Option 1: Describe a workload in plain English (optional)
          </h2>
          <button
            type="button"
            onClick={() => setNlText(liveExamplePrompt)}
            className="text-left text-xs font-medium text-[#0F2942] underline underline-offset-2 hover:text-[#173d61]"
          >
            Insert live example text
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          AI extraction only drafts form fields—always review extracted values before calculating. Unknown numbers stay blank instead of being guessed.
        </p>

        <textarea
          value={nlText}
          onChange={(e) => setNlText(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Example: We run invoice extraction on Claude or GPT with 100k requests/month, 2,000 input tokens and 250 output tokens..."
          aria-label="Describe your LLM workload in plain English"
          className="mt-3 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
        />

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExtract}
            disabled={extracting}
            className="inline-flex items-center justify-center rounded-md border border-[#0F2942] bg-white px-4 py-2 text-sm font-medium text-[#0F2942] hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942]"
          >
            {extracting ? 'Extracting…' : 'Extract workload'}
          </button>
          <span className="text-xs text-slate-500">
            {nlText.length}/2000 characters
          </span>
        </div>

        {extractError && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700"
          >
            {extractError}
          </div>
        )}

        {extractDraft && (
          <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-900">
                Draft extracted — review before adding to the form
              </p>
              <button
                type="button"
                onClick={applyExtractedDraft}
                className="rounded-md bg-[#0F2942] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#173d61]"
              >
                Add to workload form
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div>
                <dt className="text-slate-500">Provider</dt>
                <dd className="font-medium text-slate-900">{extractDraft.provider ?? 'Unknown'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Model</dt>
                <dd className="font-medium text-slate-900">{extractDraft.modelId ?? 'Unknown'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Requests/mo</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {extractDraft.monthlyRequests ?? 'Missing'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">In / Out tokens</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {extractDraft.avgInputTokens ?? '?'} / {extractDraft.avgOutputTokens ?? '?'}
                </dd>
              </div>
            </dl>
            {extractDraft.inferredFields.length > 0 && (
              <p className="text-xs text-slate-600">
                Inferred fields: {extractDraft.inferredFields.join(', ')}.
              </p>
            )}
            {extractDraft.missingFields.length > 0 && (
              <p className="text-xs text-slate-600">
                Missing fields (set to 0 until filled in): {extractDraft.missingFields.join(', ')}.
              </p>
            )}
            {extractDraft.notes && (
              <p className="text-xs text-slate-600">Note: {extractDraft.notes}</p>
            )}
          </div>
        )}
      </section>

      {/* Manual multi-workload form */}
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Option 2: Workload entries ({fields.length})
          </h2>
          <button
            type="button"
            onClick={() => append(makeDefaultWorkload(catalog.models, fields.length + 1))}
            disabled={catalog.models.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942]"
          >
            <Plus className="h-4 w-4" />
            Add workload
          </button>
        </div>

        <div className="space-y-5">
          {fields.map((field, index) => {
            const watchedProvider = form.watch(`workloads.${index}.provider`);
            const watchedModelId = form.watch(`workloads.${index}.modelId`);
            const watchedTask = form.watch(`workloads.${index}.taskType`) as TaskType;
            const searchQuery = (modelSearches[field.id] ?? '').trim().toLowerCase();

            const providerModels = getModelsByProvider(catalog.models, watchedProvider);
            const filteredModels = searchQuery
              ? providerModels.filter(
                  (m) =>
                    m.displayName.toLowerCase().includes(searchQuery) ||
                    m.modelId.toLowerCase().includes(searchQuery)
                )
              : providerModels;

            // Ensure currently selected model stays visible even while filtering
            const selectedModel = catalog.models.find((m) => m.modelId === watchedModelId);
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
                className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <legend className="text-sm font-semibold text-slate-900">
                    Workload {index + 1}
                  </legend>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDuplicate(index)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
                  {/* Name */}
                  <div>
                    <label
                      htmlFor={`wl-name-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Workload name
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

                  {/* Provider (all live providers!) */}
                  <div>
                    <label
                      htmlFor={`wl-provider-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Provider ({catalog.totalProviders})
                    </label>
                    <select
                      id={`wl-provider-${index}`}
                      {...form.register(`workloads.${index}.provider`, {
                        onChange: (e) => {
                          const nextProvider = e.target.value as ProviderId;
                          const nextModels = getModelsByProvider(catalog.models, nextProvider);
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
                          {p.name} ({p.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Model with search */}
                  <div>
                    <label
                      htmlFor={`wl-model-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Model ({providerModels.length})
                    </label>
                    {providerModels.length > 8 && (
                      <div className="relative mt-1 mb-1.5">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={modelSearches[field.id] ?? ''}
                          onChange={(e) =>
                            setModelSearches((prev) => ({
                              ...prev,
                              [field.id]: e.target.value,
                            }))
                          }
                          placeholder="Filter models…"
                          aria-label={`Filter models for workload ${index + 1}`}
                          className="block w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:bg-white focus:outline-none"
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
                      <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                        {formatPerMillion(selectedModel.inputPerMillion)} in · {formatPerMillion(selectedModel.outputPerMillion)} out
                        {selectedModel.contextLength > 0
                          ? ` · ${Math.round(selectedModel.contextLength / 1000)}K ctx`
                          : ''}
                        {selectedModel.caching.supported ? ' · cache' : ''}
                        {selectedModel.batch.supported ? ' · batch' : ''}
                      </p>
                    )}
                  </div>

                  {/* Monthly Requests */}
                  <div>
                    <label
                      htmlFor={`wl-req-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Requests per month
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
                      <p className="mt-1 text-xs text-red-700">
                        {rowErrors.monthlyRequests.message}
                      </p>
                    )}
                  </div>

                  {/* Avg input tokens */}
                  <div>
                    <label
                      htmlFor={`wl-in-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Avg input tokens / request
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
                      <p className="mt-1 text-xs text-red-700">
                        {rowErrors.avgInputTokens.message}
                      </p>
                    )}
                  </div>

                  {/* Avg output tokens */}
                  <div>
                    <label
                      htmlFor={`wl-out-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Avg output tokens / request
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
                      <p className="mt-1 text-xs text-red-700">
                        {rowErrors.avgOutputTokens.message}
                      </p>
                    )}
                  </div>

                  {/* Task type (all 16 options!) */}
                  <div>
                    <label
                      htmlFor={`wl-task-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Task type ({ALL_TASK_TYPES.length} options)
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
                    <p className="mt-1 text-xs text-slate-500">
                      {TASK_TYPE_DESCRIPTIONS[watchedTask]}
                    </p>
                  </div>

                  {/* Quality requirement */}
                  <div>
                    <label
                      htmlFor={`wl-quality-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Quality requirement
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

                  {/* Repeated prefix % */}
                  <div>
                    <label
                      htmlFor={`wl-prefix-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Repeated input prefix (%)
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
                    <p className="mt-1 text-xs text-slate-500">
                      Shared system prompt or context eligible for caching.
                    </p>
                    {rowErrors?.repeatedPrefixPct && (
                      <p className="mt-1 text-xs text-red-700">
                        {rowErrors.repeatedPrefixPct.message}
                      </p>
                    )}
                  </div>

                  {/* Batch eligible % */}
                  <div>
                    <label
                      htmlFor={`wl-batch-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Can wait up to 24h (%)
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
                    <p className="mt-1 text-xs text-slate-500">
                      Share of requests eligible for async Batch API pricing.
                    </p>
                    {rowErrors?.batchEligiblePct && (
                      <p className="mt-1 text-xs text-red-700">
                        {rowErrors.batchEligiblePct.message}
                      </p>
                    )}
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

        <div className="flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            Deterministic math using live OpenRouter pricing. No email required to see your report.
          </p>
          <button
            type="submit"
            disabled={submitting || catalog.models.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#0F2942] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#173d61] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] focus-visible:ring-offset-2 whitespace-nowrap"
          >
            {submitting ? 'Calculating…' : 'Calculate savings'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
