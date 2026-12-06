import { Loader2 } from 'lucide-react';

export default function LoadingState({ label = 'Loading civic data...', variant = 'spinner' }) {
  if (variant === 'cards') {
    return (
      <div className="space-y-4">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm animate-pulse"
            >
              <div className="h-44 bg-slate-200" />
              <div className="p-5 space-y-3">
                <div className="flex justify-between">
                  <div className="h-3 w-24 rounded bg-slate-200" />
                  <div className="h-4 w-16 rounded bg-slate-200" />
                </div>
                <div className="h-4 w-3/4 rounded bg-slate-200" />
                <div className="h-3 w-full rounded bg-slate-100" />
                <div className="h-3 w-2/3 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
        <p className="text-center text-xs font-medium text-slate-500">{label}</p>
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div className="space-y-3 p-4 animate-pulse">
        {[1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center justify-between gap-4 rounded-xl bg-slate-100/80 p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-12 rounded-lg bg-slate-200" />
              <div className="space-y-2">
                <div className="h-3 w-28 rounded bg-slate-200" />
                <div className="h-3.5 w-48 rounded bg-slate-200" />
              </div>
            </div>
            <div className="h-5 w-20 rounded-full bg-slate-200" />
          </div>
        ))}
        <p className="text-center text-xs font-medium text-slate-500 pt-1">{label}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white py-16 px-6 text-center shadow-sm">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
      <p className="text-sm font-medium text-slate-700">{label}</p>
    </div>
  );
}
