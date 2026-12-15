import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown, ExternalLink } from 'lucide-react';
import {
  INDIA_EWASTE_YEARLY_TREND,
  INDIA_STATE_EWASTE_CAPACITY,
  PUBLIC_DATA_SOURCES,
} from '../../data/ewasteIndiaData';

type SortKey = 'processingCapacityMTA' | 'processed2024_25Tonnes' | 'authorizedRecyclers' | 'utilizationPct';

export function EwasteStatsView() {
  const [sortBy, setSortBy] = useState<SortKey>('processed2024_25Tonnes');
  const [sortAsc, setSortAsc] = useState(false);

  const latestYear = INDIA_EWASTE_YEARLY_TREND[INDIA_EWASTE_YEARLY_TREND.length - 1];
  const totalRecyclers = INDIA_STATE_EWASTE_CAPACITY.reduce((s, x) => s + x.authorizedRecyclers, 0);
  const totalCapacityMTA = INDIA_STATE_EWASTE_CAPACITY.reduce(
    (s, x) => s + x.processingCapacityMTA,
    0
  );

  const sortedStates = useMemo(() => {
    return [...INDIA_STATE_EWASTE_CAPACITY].sort((a, b) =>
      sortAsc ? a[sortBy] - b[sortBy] : b[sortBy] - a[sortBy]
    );
  }, [sortBy, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortAsc((v) => !v);
    } else {
      setSortBy(key);
      setSortAsc(false);
    }
  };

  return (
    <div className="max-w-[1380px] mx-auto px-6 py-8 space-y-8">
      <div className="border-b border-slate-800 pb-5">
        <p className="text-xs font-medium text-emerald-400">
          Public Regulatory Intelligence · FY 2016–17 to FY 2024–25
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-50 mt-1">
          India E-Waste Recycling Ecosystem & Processing Capacity
        </h1>
        <p className="text-sm text-slate-400 mt-1 max-w-3xl">
          Environmental context grounded in published Central Pollution Control Board (CPCB) e-waste reporting and Open Government Data (OGD) India / Dataful state-wise compilations.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">FY 2024–25 E-Waste Generated</p>
          <p className="text-2xl font-mono font-semibold text-slate-50 mt-2 tabular-nums">
            {(latestYear.generatedTonnes / 1_000_000).toFixed(2)}M t
          </p>
          <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            {latestYear.generatedTonnes.toLocaleString('en-IN')} metric tonnes
          </p>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Formally Collected & Processed</p>
          <p className="text-2xl font-mono font-semibold text-emerald-400 mt-2 tabular-nums">
            {(latestYear.collectedProcessedTonnes / 1000).toFixed(1)}k t
          </p>
          <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            {latestYear.formalRecyclingPct}% formal recovery share
          </p>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Authorized Facilities (Top 10 States)</p>
          <p className="text-2xl font-mono font-semibold text-slate-50 mt-2 tabular-nums">
            {totalRecyclers}
          </p>
          <p className="text-xs text-slate-400 mt-1">CPCB / SPCB registered recyclers</p>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Installed Processing Capacity</p>
          <p className="text-2xl font-mono font-semibold text-amber-400 mt-2 tabular-nums">
            {(totalCapacityMTA / 1_000_000).toFixed(2)}M MTA
          </p>
          <p className="text-xs text-slate-400 mt-1">Metric Tonnes per Annum</p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              National E-Waste Generation vs Formal Processing (2016–2025)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Annual volume in metric tonnes across India (CPCB / OGD India series)
            </p>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={INDIA_EWASTE_YEARLY_TREND}
                margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                <XAxis dataKey="fiscalYear" stroke="#94A3B8" fontSize={11} />
                <YAxis
                  stroke="#94A3B8"
                  fontSize={11}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090E1A',
                    borderColor: '#1E293B',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(value: unknown) => [
                    `${Number(value).toLocaleString('en-IN')} tonnes`,
                    '',
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="generatedTonnes"
                  name="Generated (Tonnes)"
                  stroke="#F59E0B"
                  fill="#F59E0B"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="collectedProcessedTonnes"
                  name="Collected & Processed (Tonnes)"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              State-Wise Processing Capacity vs FY 2024–25 Output
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Installed MTA capacity compared with reported processed e-waste volume
            </p>
          </div>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={INDIA_STATE_EWASTE_CAPACITY.slice(0, 8)}
                margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
              >
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                <XAxis dataKey="state" stroke="#94A3B8" fontSize={11} />
                <YAxis
                  stroke="#94A3B8"
                  fontSize={11}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090E1A',
                    borderColor: '#1E293B',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(value: unknown) => [
                    `${Number(value).toLocaleString('en-IN')} t`,
                    '',
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="processingCapacityMTA" name="Capacity (MTA)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="processed2024_25Tonnes" name="Processed 2024–25 (t)" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* State-Wise Table */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-100">
            State-Wise Authorized Recyclers & Capacity Utilization
          </h2>
          <span className="text-xs text-slate-400">Click numeric column headers to sort</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0B1120]">
                <th className="py-3 px-6 font-medium">State / UT</th>
                <th className="py-3 px-4 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('authorizedRecyclers')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Authorized Recyclers
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('processingCapacityMTA')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Capacity (MTA)
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('processed2024_25Tonnes')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Processed 2024–25 (t)
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </button>
                </th>
                <th className="py-3 px-6 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('utilizationPct')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Utilization
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sortedStates.map((row) => (
                <tr key={row.state} className="hover:bg-slate-900/50">
                  <td className="py-3 px-6 font-medium text-slate-100">{row.state}</td>
                  <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                    {row.authorizedRecyclers}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                    {row.processingCapacityMTA.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-emerald-400 tabular-nums">
                    {row.processed2024_25Tonnes.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-6 text-right font-mono text-slate-200 tabular-nums">
                    {row.utilizationPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Citations & Methodology */}
      <div className="bg-[#0F172A] border border-slate-800 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-100">
          Public Regulatory Data Sources & Attribution
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PUBLIC_DATA_SOURCES.map((src) => (
            <div key={src.name} className="border border-slate-800 rounded-lg p-4 space-y-1.5 bg-[#090E1A]">
              <p className="text-sm font-semibold text-slate-100">{src.name}</p>
              <p className="text-xs text-slate-400">{src.publisher}</p>
              <p className="text-xs text-slate-400 leading-relaxed pt-1">{src.scope}</p>
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:text-amber-300 pt-1"
              >
                {src.url.replace(/^https?:\/\//, '')}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
