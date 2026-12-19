'use client';

import { formatCurrency } from '@/lib/pricing/format';

interface SavingsBreakdownChartProps {
  leverSavings: {
    modelSelection: number;
    promptCaching: number;
    batchPricing: number;
    intelligentRouting: number;
    committedCapacity: number;
  };
  includeCommittedCapacity: boolean;
}

export function SavingsBreakdownChart({
  leverSavings,
  includeCommittedCapacity,
}: SavingsBreakdownChartProps) {
  const rows = [
    { name: 'Model selection', value: leverSavings.modelSelection, color: 'bg-[#0F2942]' },
    { name: 'Prompt caching', value: leverSavings.promptCaching, color: 'bg-[#1E4E6E]' },
    { name: 'Batch pricing', value: leverSavings.batchPricing, color: 'bg-[#2E6F8E]' },
    { name: 'Routing', value: leverSavings.intelligentRouting, color: 'bg-[#4B8EA8]' },
  ];

  if (includeCommittedCapacity) {
    rows.push({
      name: 'Committed (20%)',
      value: leverSavings.committedCapacity,
      color: 'bg-[#15803D]',
    });
  }

  const maxValue = Math.max(...rows.map((r) => r.value), 0);

  if (maxValue <= 0) {
    return (
      <p className="py-6 text-center text-sm text-slate-500">
        No savings across active levers.
      </p>
    );
  }

  return (
    <div className="space-y-3" role="list" aria-label="Savings breakdown by lever">
      {rows.map((row) => {
        const pct = Math.max(0, Math.min(100, (row.value / maxValue) * 100));
        return (
          <div key={row.name} role="listitem" className="grid grid-cols-[128px_1fr_92px] items-center gap-3 text-sm">
            <span className="text-slate-700 truncate">{row.name}</span>
            <div className="h-3 w-full overflow-hidden rounded-sm bg-slate-100">
              <div
                className={`h-full rounded-sm transition-[width] duration-200 ${row.color}`}
                style={{ width: `${row.value > 0 ? Math.max(pct, 2) : 0}%` }}
              />
            </div>
            <span className="text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
              {formatCurrency(row.value)}/mo
            </span>
          </div>
        );
      })}
    </div>
  );
}
