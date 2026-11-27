import { SignInButton } from "@/components/sign-in-button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Lock } from "lucide-react";

export function SignedOut() {
  return (
    <Empty className="rounded-xl border border-dashed border-border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Lock />
        </EmptyMedia>
        <EmptyTitle>Sign in to view your dashboard</EmptyTitle>
        <EmptyDescription>Your competition activity is connected to your account.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <SignInButton size="lg" className="h-10 px-5" />
      </EmptyContent>
    </Empty>
  );
}
