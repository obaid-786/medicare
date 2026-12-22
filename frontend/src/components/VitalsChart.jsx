import { useMemo, useState } from 'react';
import { Activity, Droplets, Footprints, Heart, Moon } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn, formatShortDate } from '../lib/utils';
import { EmptyState } from './ui';

const RANGES = [7, 14];
const DOMAIN = [(min) => Math.floor(min - 10), (max) => Math.ceil(max + 10)];

function toPoint(v) {
  const [sys, dia] = String(v.blood_pressure || '0/0').split('/').map(Number);
  return {
    label: formatShortDate(v.date),
    systolic: v.systolic ?? sys,
    diastolic: v.diastolic ?? dia,
    sugar: v.sugar_level,
    heartRate: v.heart_rate,
    steps: v.steps_walked,
    sleep: v.sleep_hours,
  };
}

function Tile({ icon: Icon, label, value, tone }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
      <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', tone)}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-sm font-semibold text-slate-900">{value}</p>
      </div>
    </div>
  );
}

export default function VitalsChart({ vitals }) {
  const [range, setRange] = useState(14);
  const points = useMemo(
    () =>
      [...vitals]
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(-range)
        .map(toPoint),
    [vitals, range],
  );

  if (points.length === 0) {
    return <EmptyState title="No vitals recorded yet">Readings will appear here once they are added.</EmptyState>;
  }
  const latest = points[points.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-5">
          <Tile icon={Activity} label="Blood pressure" value={`${latest.systolic}/${latest.diastolic}`} tone="bg-red-50 text-red-600" />
          <Tile icon={Droplets} label="Sugar" value={`${latest.sugar} mg/dL`} tone="bg-amber-50 text-amber-600" />
          <Tile icon={Heart} label="Heart rate" value={`${latest.heartRate} bpm`} tone="bg-rose-50 text-rose-600" />
          <Tile icon={Footprints} label="Steps" value={latest.steps.toLocaleString()} tone="bg-teal-50 text-teal-600" />
          <Tile icon={Moon} label="Sleep" value={`${latest.sleep} h`} tone="bg-indigo-50 text-indigo-600" />
        </div>
        <div role="group" aria-label="Date range" className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
          {RANGES.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={range === days}
              onClick={() => setRange(days)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium',
                range === days ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              {days} days
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <figure
          className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"
          role="img"
          aria-label={`Blood pressure over the last ${range} days. Latest reading ${latest.systolic} over ${latest.diastolic}.`}
        >
          <figcaption className="mb-2 text-sm font-semibold text-slate-800">Blood pressure (mmHg)</figcaption>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} domain={DOMAIN} />
              <Tooltip />
              <Legend />
              <ReferenceLine
                y={140}
                stroke="#dc2626"
                strokeDasharray="4 4"
                label={{ value: '140', fontSize: 11, fill: '#dc2626', position: 'insideTopRight' }}
              />
              <Line type="monotone" dataKey="systolic" name="Systolic" stroke="#dc2626" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="diastolic" name="Diastolic" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </figure>

        <figure
          className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"
          role="img"
          aria-label={`Blood sugar over the last ${range} days. Latest reading ${latest.sugar} milligrams per decilitre.`}
        >
          <figcaption className="mb-2 text-sm font-semibold text-slate-800">Sugar level (mg/dL)</figcaption>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} domain={DOMAIN} />
              <Tooltip />
              <Legend />
              <ReferenceLine
                y={180}
                stroke="#d97706"
                strokeDasharray="4 4"
                label={{ value: '180', fontSize: 11, fill: '#d97706', position: 'insideTopRight' }}
              />
              <Line type="monotone" dataKey="sugar" name="Sugar" stroke="#d97706" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </figure>
      </div>
    </div>
  );
}