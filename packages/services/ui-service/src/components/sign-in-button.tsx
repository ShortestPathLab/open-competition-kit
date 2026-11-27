import { Button } from "@/components/ui/button";
import { authRequestErrorMessage } from "@/lib/auth-request";
import { providerLabel, startSocialSignIn, useAuthMethods } from "@/lib/sign-in";
import { Link } from "@tanstack/react-router";
import { useState, type ComponentProps } from "react";
import { toast } from "sonner";

type SignInButtonProps = Omit<ComponentProps<typeof Button>, "render" | "onClick" | "children"> & {
  /** What signing in is for, read as "Sign in to {action}". */
  action?: string;
};

/**
 * Every "Sign in" button outside the sign-in page.
 *
 * With one OAuth provider and no password form, the sign-in page has one
 * button on it, so going there costs a click and decides nothing. In that case
 * this button names the provider and starts its flow itself. It only does so
 * when clicked, never on its own. Otherwise it links to the page that offers
 * the choice.
 */
export function SignInButton({ action, ...props }: SignInButtonProps) {
  const { soleProvider } = useAuthMethods();
  const [pending, setPending] = useState(false);
  const purpose = action ? ` to ${action}` : "";

  if (!soleProvider) {
    return (
      <Button {...props} render={<Link to="/sign-in" />}>
        Sign in{purpose}
      </Button>
    );
  }

  const label = providerLabel(soleProvider);

  const signIn = async () => {
    setPending(true);
    try {
      const error = await startSocialSignIn(soleProvider);
      if (error) {
        toast.error(error.message ?? `Couldn't sign in with ${label}. Try again.`);
        setPending(false);
      }
      // On success the browser is on its way to the provider, so the button
      // stays disabled.
    } catch (err) {
      toast.error(authRequestErrorMessage(err));
      setPending(false);
    }
  };

  return (
    <Button {...props} disabled={pending || props.disabled} onClick={signIn}>
      {pending ? `Connecting to ${label}...` : `Sign in with ${label}${purpose}`}
    </Button>
  );
}
