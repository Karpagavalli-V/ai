import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';

export function PlaceholderPhaseView({
  icon: Icon,
  phaseLabel,
  title,
  summary,
  plannedCapabilities,
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-700">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                <Clock className="h-3 w-3" />
                {phaseLabel}
              </span>
              <h1 className="mt-1 text-lg font-semibold text-slate-900">{title}</h1>
            </div>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">{summary}</p>

        <div className="mt-6 rounded-md border border-slate-200 bg-slate-50 p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Planned Module Scope
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-700">
            {plannedCapabilities.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-500">
          <span>Phase 1 Foundation provides the underlying MongoDB records and APIs.</span>
          <Link
            to="/batches/HNY-2026-104"
            className="inline-flex items-center gap-1 font-medium text-slate-900 hover:text-indigo-700"
          >
            Inspect Demo Batch HNY-2026-104
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
