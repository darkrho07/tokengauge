'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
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
  const data = [
    {
      name: 'Model selection',
      savings: Number(leverSavings.modelSelection.toFixed(2)),
      color: '#0F2942',
    },
    {
      name: 'Prompt caching',
      savings: Number(leverSavings.promptCaching.toFixed(2)),
      color: '#1E4E6E',
    },
    {
      name: 'Batch pricing',
      savings: Number(leverSavings.batchPricing.toFixed(2)),
      color: '#2E6F8E',
    },
    {
      name: 'Routing',
      savings: Number(leverSavings.intelligentRouting.toFixed(2)),
      color: '#4B8EA8',
    },
  ];

  if (includeCommittedCapacity) {
    data.push({
      name: 'Committed (20% est.)',
      savings: Number(leverSavings.committedCapacity.toFixed(2)),
      color: '#15803D',
    });
  }

  const totalDisplayed = data.reduce((sum, item) => sum + item.savings, 0);

  if (totalDisplayed <= 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-6 text-center text-sm text-slate-600">
        No estimated savings across the active optimization levers. Your current setup is already efficient under your quality constraints.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 8, right: 24, left: 16, bottom: 8 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
          <XAxis
            type="number"
            tickFormatter={(v: number) => (v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${v}`)}
            tick={{ fontSize: 12, fill: '#475569' }}
            axisLine={{ stroke: '#CBD5E1' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={136}
            tick={{ fontSize: 13, fill: '#0F172A' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: '#F1F5F9' }}
            formatter={(value: unknown) => [formatCurrency(Number(value) || 0, { exact: true }), 'Monthly savings']}
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#CBD5E1',
              borderRadius: '6px',
              fontSize: '13px',
            }}
          />
          <Bar dataKey="savings" radius={[0, 4, 4, 0]} maxBarSize={32}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
