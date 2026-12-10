import { useState } from 'react';
import { ChevronDown, ChevronRight, Wrench } from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge.jsx';

export function ToolCallsTrace({ toolCalls = [] }) {
  const [expandedIndex, setExpandedIndex] = useState(null);

  if (!toolCalls || toolCalls.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground shadow-card">
        No tool calls were executed during this investigation run.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-card">
      <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
        <h3 className="text-sm font-semibold text-foreground">Tool Execution Timeline</h3>
        <span className="text-xs text-muted-foreground">{toolCalls.length} calls</span>
      </div>

      <ol className="relative ml-2.5 space-y-4 border-l border-border">
        {toolCalls.map((call, idx) => {
          const isOpen = expandedIndex === idx;
          return (
            <li key={call.callId || `${call.toolName}-${idx}`} className="ml-5">
              <span className="absolute -left-2.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card">
                <Wrench className="h-3 w-3 text-primary" />
              </span>

              <div className="overflow-hidden rounded-lg border border-border bg-background">
                <button
                  type="button"
                  onClick={() => setExpandedIndex(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                      Iter {call.iteration}
                    </span>
                    <code className="rounded bg-accent px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">
                      {call.toolName}
                    </code>
                    <StatusBadge value={call.status} />
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {JSON.stringify(call.arguments || {})}
                    </span>
                  </div>

                  <div className="shrink-0 font-mono text-[11px] text-muted-foreground">
                    {call.durationMs ?? 0}ms
                  </div>
                </button>

                {isOpen && (
                  <div className="space-y-3 border-t border-border bg-muted/30 p-4 text-xs">
                    {call.evidenceReferences?.length > 0 && (
                      <div>
                        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Evidence References Returned
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {call.evidenceReferences.map((ref) => (
                            <span
                              key={ref}
                              className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-foreground"
                            >
                              {ref}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {call.error && (
                      <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-destructive">
                        <strong>Error:</strong> {call.error}
                      </div>
                    )}

                    <div>
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Tool Arguments
                      </div>
                      <pre className="overflow-x-auto rounded-md border border-border bg-card p-2.5 font-mono text-[11px] text-foreground">
                        {JSON.stringify(call.arguments || {}, null, 2)}
                      </pre>
                    </div>

                    <div>
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Tool Result Output
                      </div>
                      <pre className="max-h-80 overflow-auto rounded-md border border-border bg-card p-2.5 font-mono text-[11px] text-foreground">
                        {JSON.stringify(call.output, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
