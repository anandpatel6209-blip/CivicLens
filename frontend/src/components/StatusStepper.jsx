import { Check, XCircle } from 'lucide-react';

const WORKFLOW_STEPS = [
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'RESOLVED', label: 'Resolved' },
];

export default function StatusStepper({ status }) {
  if (status === 'REJECTED') {
    return (
      <div className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
        <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
        <span>
          <strong>Official Status: Rejected / Closed</strong> — Review the audit timeline below for
          staff notes or merge details.
        </span>
      </div>
    );
  }

  const currentIdx = Math.max(
    0,
    WORKFLOW_STEPS.findIndex((s) => s.key === status)
  );

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
      <div className="grid grid-cols-5 gap-2">
        {WORKFLOW_STEPS.map((step, idx) => {
          const isDone = idx < currentIdx || status === 'RESOLVED';
          const isCurrent = idx === currentIdx && status !== 'RESOLVED';
          return (
            <div key={step.key} className="relative flex flex-col items-center text-center">
              <div
                className={`z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold transition ${
                  isDone
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : isCurrent
                    ? 'border-[#0B1F3A] bg-[#0B1F3A] text-emerald-300 ring-4 ring-emerald-500/20'
                    : 'border-slate-300 bg-white text-slate-400'
                }`}
              >
                {isDone ? <Check className="h-3.5 w-3.5" /> : idx + 1}
              </div>
              <span
                className={`mt-1.5 text-[11px] font-semibold ${
                  isDone
                    ? 'text-emerald-700'
                    : isCurrent
                    ? 'text-[#0B1F3A]'
                    : 'text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
