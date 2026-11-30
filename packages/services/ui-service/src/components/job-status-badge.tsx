import { StatusMark } from "@/components/status-mark";
import { describeJobStatus } from "@/lib/submission-readout";

/**
 * A job's status, coloured by what the word means rather than by matching one
 * exact spelling. `describeJobStatus` owns the vocabulary, `StatusMark` owns
 * the paint, and this joins them.
 */
export function JobStatusBadge({
  status,
  className,
}: {
  /** The runner's word for it. Absent means nothing has run yet. */
  status?: string;
  className?: string;
}) {
  const { tone, label, isSettled } = describeJobStatus(status);

  return (
    <StatusMark tone={tone} pulse={!isSettled} className={className}>
      {label}
    </StatusMark>
  );
}
