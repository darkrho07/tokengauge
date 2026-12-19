# Landing Copy

This file mirrors the actual copy implemented in `app/page.tsx`.

- **Brand:** TokenGauge
- **Tagline / H1:** Understand your LLM spend. Find where to save.
- **Subheading:** Compare your current model costs against verified alternatives, prompt caching, batch pricing, and routing—with transparent step-by-step math and zero double-counting.
- **Primary CTA:** Analyze my costs
- **Secondary CTA:** View sample report
- **Trust line (no fake social proof):** No login required · Live catalog across 50+ AI providers via OpenRouter Models API

## How it works
1. **Describe your workloads** — Add provider, model, monthly request volume, average input and output tokens, and quality needs—manually or by drafting from plain English.
2. **Apply levers sequentially** — Our deterministic engine evaluates eligible models, caching, batch discounts, and routing in strict order so savings are never counted twice.
3. **Review the full calculation trace** — See exactly which assumptions produced each dollar figure, inspect top alternatives with trade-offs, and check live source pricing links.

## Four published savings levers
- **Model alternatives** — Matches each workload against lower-cost live models that meet your task quality tier and capabilities.
- **Prompt caching** — Discounts repeated system prompts and shared context using live cache multipliers (85% conservative hit assumption).
- **Batch pricing** — Applies 24-hour async discounts from live `:batch` variants or verified provider policies while enforcing non-stacking rules.
- **Intelligent routing** — Splits routine sync queries (5%–45% across 16 task types) onto a small-tier model when frontier quality is not required.
