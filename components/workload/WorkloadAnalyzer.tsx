'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowRight,
  Copy,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  ExtractedWorkloadDraft,
  ProviderId,
  PublicReportPayload,
  WorkloadInput,
} from '@/types/tokengauge';
import {
  MODEL_CATALOG,
  PROVIDER_LABELS,
  QUALITY_REQUIREMENT_LABELS,
  TASK_TYPE_LABELS,
  getModelsByProvider,
} from '@/lib/models/catalog';
import { workloadInputSchema } from '@/lib/validation/schemas';
import { generateCostReport } from '@/lib/calculations/cost-engine';
import { serializePublicReport } from '@/lib/reports/serialize';
import { ILLUSTRATIVE_SAMPLE_WORKLOADS, NATURAL_LANGUAGE_EXAMPLE } from '@/lib/sample-data';
import { formatPerMillion } from '@/lib/pricing/format';
import { ReportView } from '@/components/reports/ReportView';

const STORAGE_KEY = 'tokengauge_workloads_draft_v1';
const LAST_REPORT_KEY = 'tokengauge_last_report_v1';

const formSchema = z.object({
  workloads: z.array(workloadInputSchema).min(1, 'Add at least one workload.'),
});

type FormValues = z.infer<typeof formSchema>;

function makeDefaultWorkload(index = 1): WorkloadInput {
  return {
    id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `Workload ${index}`,
    provider: 'openai',
    modelId: 'gpt-4o',
    monthlyRequests: 100000,
    avgInputTokens: 1500,
    avgOutputTokens: 300,
    taskType: 'chat',
    qualityRequirement: 'good_enough',
    repeatedPrefixPct: 40,
    batchEligiblePct: 0,
  };
}

export function WorkloadAnalyzer() {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);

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
      workloads: [makeDefaultWorkload(1)],
    },
    mode: 'onBlur',
  });

  const { fields, append, remove, insert } = useFieldArray({
    control: form.control,
    name: 'workloads',
  });

  // Restore unfinished form draft from localStorage once on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as unknown;
        const validated = formSchema.safeParse(parsed);
        if (validated.success) {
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
        // Ignore storage quota issues
      }
    });
    return () => subscription.unsubscribe();
  }, [form, hydrated]);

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
    const provider: ProviderId = extractDraft.provider ?? 'openai';
    const providerModels = getModelsByProvider(provider);
    const modelId =
      extractDraft.modelId && providerModels.some((m) => m.modelId === extractDraft.modelId)
        ? extractDraft.modelId
        : providerModels[0]?.modelId ?? 'gpt-4o';

    // Never silently invent unknown counts — keep explicit numeric fields as extracted or 0 so user reviews them.
    append({
      id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: extractDraft.name || 'Extracted workload (review)',
      provider,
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
    form.reset({ workloads: ILLUSTRATIVE_SAMPLE_WORKLOADS });
    setActiveReport(null);
  }

  function handleReset() {
    form.reset({ workloads: [makeDefaultWorkload(1)] });
    setActiveReport(null);
    setExtractDraft(null);
    setExtractError(null);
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

      // Deterministic local fallback if server request fails
      const localReport = generateCostReport(values.workloads, {
        includeCommittedCapacity: false,
        reportId: 'local-preview',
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
      setSubmitError('Could not contact server, so we calculated your report locally.');
      const localReport = generateCostReport(values.workloads, {
        includeCommittedCapacity: false,
        reportId: 'local-preview',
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
            Enter workloads manually below or extract a draft from plain English. No sign-in required. Changes auto-save in this browser.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942] whitespace-nowrap"
          >
            Load example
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

      {/* Optional natural-language intake */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Option 1: Describe a workload in plain English (optional)
          </h2>
          <button
            type="button"
            onClick={() => setNlText(NATURAL_LANGUAGE_EXAMPLE)}
            className="text-left text-xs font-medium text-[#0F2942] underline underline-offset-2 hover:text-[#173d61]"
          >
            Insert example text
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
          placeholder="Example: We run a support chatbot on GPT-4o with 250k requests/month, ~2,200 input tokens and 350 output tokens..."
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
                Inferred fields (please double-check): {extractDraft.inferredFields.join(', ')}.
              </p>
            )}
            {extractDraft.missingFields.length > 0 && (
              <p className="text-xs text-slate-600">
                Missing fields (set to 0 until you fill them in): {extractDraft.missingFields.join(', ')}.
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
            onClick={() => append(makeDefaultWorkload(fields.length + 1))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2942]"
          >
            <Plus className="h-4 w-4" />
            Add workload
          </button>
        </div>

        <div className="space-y-5">
          {fields.map((field, index) => {
            const watchedProvider = form.watch(`workloads.${index}.provider`);
            const watchedModelId = form.watch(`workloads.${index}.modelId`);
            const providerModels = getModelsByProvider(watchedProvider);
            const selectedModel = MODEL_CATALOG.find(
              (m) => m.provider === watchedProvider && m.modelId === watchedModelId
            );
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
                  <div className="sm:col-span-2 lg:col-span-1">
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

                  {/* Provider */}
                  <div>
                    <label
                      htmlFor={`wl-provider-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Provider
                    </label>
                    <select
                      id={`wl-provider-${index}`}
                      {...form.register(`workloads.${index}.provider`, {
                        onChange: (e) => {
                          const nextProvider = e.target.value as ProviderId;
                          const nextModels = getModelsByProvider(nextProvider);
                          if (nextModels[0]) {
                            form.setValue(`workloads.${index}.modelId`, nextModels[0].modelId);
                          }
                        },
                      })}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    >
                      {(Object.keys(PROVIDER_LABELS) as ProviderId[]).map((p) => (
                        <option key={p} value={p}>
                          {PROVIDER_LABELS[p]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Model */}
                  <div>
                    <label
                      htmlFor={`wl-model-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Model
                    </label>
                    <select
                      id={`wl-model-${index}`}
                      {...form.register(`workloads.${index}.modelId`)}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    >
                      {providerModels.map((m) => (
                        <option key={m.id} value={m.modelId}>
                          {m.displayName}
                        </option>
                      ))}
                    </select>
                    {selectedModel && (
                      <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                        {selectedModel.inputPerMillion !== null
                          ? `${formatPerMillion(selectedModel.inputPerMillion)} in · ${formatPerMillion(selectedModel.outputPerMillion)} out`
                          : selectedModel.availabilityNote ?? 'Pricing unavailable'}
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

                  {/* Task type */}
                  <div>
                    <label
                      htmlFor={`wl-task-${index}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Task type
                    </label>
                    <select
                      id={`wl-task-${index}`}
                      {...form.register(`workloads.${index}.taskType`)}
                      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                    >
                      {Object.entries(TASK_TYPE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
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

        <div className="flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            All cost calculations are deterministic and use our verified local catalog. No email required to see your report.
          </p>
          <button
            type="submit"
            disabled={submitting}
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
