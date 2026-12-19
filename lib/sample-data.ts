import type { WorkloadInput } from '@/types/tokengauge';

/**
 * Clearly labelled illustrative sample workloads for demo previewing.
 * Not based on any real customer account.
 */
export const ILLUSTRATIVE_SAMPLE_WORKLOADS: WorkloadInput[] = [
  {
    id: 'sample-support-chat',
    name: 'Support Assistant (Illustrative)',
    provider: 'openai',
    modelId: 'gpt-4o',
    monthlyRequests: 250000,
    avgInputTokens: 2200,
    avgOutputTokens: 350,
    taskType: 'chat',
    qualityRequirement: 'good_enough',
    repeatedPrefixPct: 60,
    batchEligiblePct: 0,
  },
  {
    id: 'sample-ticket-triage',
    name: 'Ticket Triage & Tagging (Illustrative)',
    provider: 'anthropic',
    modelId: 'claude-sonnet-5.5',
    monthlyRequests: 400000,
    avgInputTokens: 900,
    avgOutputTokens: 120,
    taskType: 'classification',
    qualityRequirement: 'cheapest_that_works',
    repeatedPrefixPct: 50,
    batchEligiblePct: 45,
  },
  {
    id: 'sample-nightly-summaries',
    name: 'Nightly Summary Jobs (Illustrative)',
    provider: 'openai',
    modelId: 'gpt-4.1',
    monthlyRequests: 80000,
    avgInputTokens: 4000,
    avgOutputTokens: 500,
    taskType: 'summarization',
    qualityRequirement: 'good_enough',
    repeatedPrefixPct: 30,
    batchEligiblePct: 100,
  },
];

export const NATURAL_LANGUAGE_EXAMPLE =
  'We run a customer support chatbot on OpenAI GPT-4o with about 250,000 requests per month, averaging 2,200 input tokens and 350 output tokens. Roughly 60% of the input is the same system prompt and FAQ context. Good enough quality is fine, and traffic is real-time.';
