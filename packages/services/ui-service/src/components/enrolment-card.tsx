import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CheckCircle2, Lock, UserPlus } from "lucide-react";
import type { ReactNode } from "react";

interface EnrolmentCardProps {
  isSignedIn: boolean;
  isLoading: boolean;
  isEnrolled: boolean;
  enrolAction?: ReactNode;
  submitAction?: ReactNode;
  signInAction?: ReactNode;
  title?: string;
  description?: string;
}

export function EnrolmentCard({
  isSignedIn,
  isLoading: _isLoading,
  isEnrolled,
  enrolAction,
  submitAction,
  signInAction,
}: EnrolmentCardProps) {
  const status = !isSignedIn
    ? {
        label: "Sign in required",
        tone: "text-muted-foreground",
        icon: <Lock className="h-4 w-4" />,
        summary: "Sign in to participate",
      }
    : isEnrolled
      ? {
          label: "Enrolled",
          tone: "text-foreground",
          icon: <CheckCircle2 className="h-4 w-4" />,
          summary: "Ready to submit",
        }
      : {
          label: "Not enrolled",
          tone: "text-muted-foreground",
          icon: <UserPlus className="h-4 w-4" />,
          summary: "Enrol to participate",
        };

  return (
    <Card className="rounded-lg py-0 bg-muted/30">
      <div className="flex flex-col lg:flex-row">
        <div className="border-b border-border p-inset lg:border-r lg:border-b-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            {status.icon}
            <span>{status.label}</span>
          </div>
        </div>
        <div className="flex flex-col justify-center w-full p-6 flex-3">
          {isSignedIn ? (
            <div className="flex items-center justify-between gap-4">
              <div className="text-sm">{isEnrolled ? "Ready to submit." : "Enrol to submit."}</div>
              <div className="flex  items-start gap-3">
                {isEnrolled ? submitAction : enrolAction}
              </div>
            </div>
          ) : (
            <div className="flex gap-4 justify-between items-center ">
              <p className="text-sm">Sign in to enrol.</p>
              <div className="flex items-center gap-3">
                {signInAction ?? <Button>Sign in</Button>}
              </div>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
