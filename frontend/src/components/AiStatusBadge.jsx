import { Sparkles, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { AI_STATUS_META } from '../constants/civic';

export default function AiStatusBadge({ aiStatus, confidence }) {
  const meta = AI_STATUS_META[aiStatus] || AI_STATUS_META.AWAITING_AI;
  const Icon =
    aiStatus === 'ANALYZED'
      ? Sparkles
      : aiStatus === 'MANUAL_OVERRIDE'
      ? CheckCircle2
      : aiStatus === 'FLAGGED_UNCLEAR'
      ? AlertTriangle
      : Clock;

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badge}`}>
      <Icon className="h-3.5 w-3.5" />
      <span>{meta.label}</span>
      {confidence != null && aiStatus !== 'AWAITING_AI' && (
        <span className="opacity-75">({Math.round(Number(confidence) * 100)}%)</span>
      )}
    </span>
  );
}

