import { useState } from 'react';
import { ChevronDown, ChevronRight, Wrench } from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge.jsx';

export function ToolCallsTrace({ toolCalls = [] }) {
  const [expandedIndex, setExpandedIndex] = useState(null);

  if (!toolCalls || toolCalls.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
        No tool calls were executed during this investigation run.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {toolCalls.map((call, idx) => {
        const isOpen = expandedIndex === idx;
        return (
          <div
            key={call.callId || `${call.toolName}-${idx}`}
            className="overflow-hidden rounded-lg border border-slate-200 bg-white"
          >
            <button
              type="button"
              onClick={() => setExpandedIndex(isOpen ? null : idx)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50"
            >
              <div className="flex flex-wrap items-center gap-2">
                {isOpen ? (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                )}
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                  Iter {call.iteration}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-slate-900">
                  <Wrench className="h-3.5 w-3.5 text-slate-500" />
                  {call.toolName}
                </span>
                <StatusBadge value={call.status} />
                <span className="font-mono text-[11px] text-slate-500">
                  {JSON.stringify(call.arguments || {})}
                </span>
              </div>

              <div className="shrink-0 font-mono text-[11px] text-slate-500">
                {call.durationMs ?? 0}ms
              </div>
            </button>

            {isOpen && (
              <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-4 text-xs">
                {call.evidenceReferences?.length > 0 && (
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Evidence References Returned
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {call.evidenceReferences.map((ref) => (
                        <span
                          key={ref}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-800"
                        >
                          {ref}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {call.error && (
                  <div className="rounded border border-red-200 bg-red-50 p-2.5 text-red-800">
                    <strong>Error:</strong> {call.error}
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Tool Arguments
                  </div>
                  <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800">
                    {JSON.stringify(call.arguments || {}, null, 2)}
                  </pre>
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Tool Result Output
                  </div>
                  <pre className="max-h-80 overflow-auto rounded border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800">
                    {JSON.stringify(call.output, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
