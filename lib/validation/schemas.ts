import { z } from 'zod';

export const providerIdSchema = z
  .string()
  .trim()
  .min(1, 'Select a provider')
  .max(80);

export const taskTypeSchema = z.enum([
  'chat',
  'classification',
  'extraction',
  'summarization',
  'code_generation',
  'debugging',
  'rag_qa',
  'agentic',
  'reasoning',
  'translation',
  'content_writing',
  'moderation',
  'sql_analytics',
  'research',
  'rewrite_editing',
  'vision_multimodal',
]);

export const qualityRequirementSchema = z.enum([
  'must_stay_frontier',
  'good_enough',
  'cheapest_that_works',
]);

export const workloadInputSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1, 'Give this workload a short name').max(120),
  provider: providerIdSchema,
  modelId: z.string().trim().min(1, 'Select a model').max(160),
  monthlyRequests: z
    .number({ error: 'Enter a valid request count' })
    .finite()
    .min(0, 'Requests cannot be negative')
    .max(1_000_000_000, 'Request count is unexpectedly high'),
  avgInputTokens: z
    .number({ error: 'Enter average input tokens' })
    .finite()
    .min(0, 'Tokens cannot be negative')
    .max(2_000_000, 'Token count exceeds 2M context limit'),
  avgOutputTokens: z
    .number({ error: 'Enter average output tokens' })
    .finite()
    .min(0, 'Tokens cannot be negative')
    .max(200_000, 'Output token count exceeds 200K'),
  taskType: taskTypeSchema,
  qualityRequirement: qualityRequirementSchema,
  repeatedPrefixPct: z
    .number({ error: 'Enter 0 to 100' })
    .finite()
    .min(0, 'Must be between 0% and 100%')
    .max(100, 'Must be between 0% and 100%'),
  batchEligiblePct: z
    .number({ error: 'Enter 0 to 100' })
    .finite()
    .min(0, 'Must be between 0% and 100%')
    .max(100, 'Must be between 0% and 100%'),
});

export const analyzeRequestSchema = z.object({
  workloads: z.array(workloadInputSchema).min(1).max(20),
  includeCommittedCapacity: z.boolean().optional().default(false),
});

export const extractRequestSchema = z.object({
  description: z
    .string()
    .trim()
    .min(10, 'Describe your workload in at least 10 characters.')
    .max(2000, 'Keep descriptions under 2,000 characters.'),
});

export const extractedWorkloadDraftSchema = z.object({
  name: z.string().max(120).nullable().optional(),
  provider: z.string().max(80).nullable().optional(),
  modelId: z.string().max(160).nullable().optional(),
  monthlyRequests: z.number().finite().min(0).max(1_000_000_000).nullable().optional(),
  avgInputTokens: z.number().finite().min(0).max(2_000_000).nullable().optional(),
  avgOutputTokens: z.number().finite().min(0).max(200_000).nullable().optional(),
  taskType: taskTypeSchema.nullable().optional(),
  qualityRequirement: qualityRequirementSchema.nullable().optional(),
  repeatedPrefixPct: z.number().finite().min(0).max(100).nullable().optional(),
  batchEligiblePct: z.number().finite().min(0).max(100).nullable().optional(),
  inferredFields: z.array(z.string().max(60)).max(20).default([]),
  missingFields: z.array(z.string().max(60)).max(20).default([]),
  notes: z.string().max(400).nullable().optional(),
});

export const saveReportRequestSchema = z.object({
  workloads: z.array(workloadInputSchema).min(1).max(20),
  includeCommittedCapacity: z.boolean().optional().default(false),
});

export const leadSubmissionSchema = z.object({
  reportPublicId: z.string().min(6).max(80),
  email: z.string().trim().email('Enter a valid email address').max(200),
  companyName: z.string().trim().max(160).optional().or(z.literal('')),
  role: z.string().trim().max(120).optional().or(z.literal('')),
  spendingBand: z
    .enum(['under_500', '500_to_2500', '2500_to_10000', 'over_10000', ''])
    .optional(),
  includeCommittedCapacity: z.boolean().optional().default(false),
  workloads: z.array(workloadInputSchema).max(20).optional(),
});
