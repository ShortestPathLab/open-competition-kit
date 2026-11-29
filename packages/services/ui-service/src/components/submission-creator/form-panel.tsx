import { FormSkeleton } from "@/components/skeletons";
import { Loader2 } from "lucide-react";
import type { SubmissionCreatorState } from "./use-submission-creator";

type FormPanelProps = Pick<
  SubmissionCreatorState,
  "SubmissionForm" | "formDef" | "formLoading" | "formIsError" | "formError" | "mutation"
> & { trackName: string };

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/** The form itself, plus whatever the last attempt to send it had to say. */
export function FormPanel({
  SubmissionForm,
  formDef,
  formLoading,
  formIsError,
  formError,
  mutation,
  trackName,
}: FormPanelProps) {
  return (
    <div className="space-y-4">
      {formLoading ? <FormSkeleton fields={4} /> : null}

      {formIsError ? (
        <p className="text-sm font-medium text-destructive">
          {messageOf(formError, "The form failed to load.")}
        </p>
      ) : null}

      {formDef ? (
        <SubmissionForm
          def={formDef}
          onSubmit={async (values) => {
            await mutation.mutateAsync(values);
          }}
        />
      ) : null}

      {mutation.isPending ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Submitting
        </div>
      ) : null}

      {mutation.isError ? (
        <p className="text-sm font-medium text-destructive">
          {messageOf(mutation.error, "Submission failed.")}
        </p>
      ) : null}

      {mutation.isSuccess ? (
        <p className="text-sm text-muted-foreground">Submitted to {trackName}.</p>
      ) : null}
    </div>
  );
}
