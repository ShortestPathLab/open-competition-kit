/**
 * Who a rule lets in. Plain functions over an email address, so the whole of
 * the decision can be tested without a database or a config file.
 */
import { z } from "zod";

const lowered = z
  .string()
  .trim()
  .min(1)
  .transform((value) => value.toLowerCase());

export const eligibility = z.object({
  /**
   * Email domains whose holders may enter, e.g. `student.example.edu`. An
   * address on a subdomain of a listed domain does not match: list it too.
   */
  domains: z.array(lowered.transform((domain) => domain.replace(/^@/, ""))).default([]),
  /** Single addresses that may enter whatever their domain. */
  emails: z.array(lowered).default([]),
});

export type Eligibility = z.infer<typeof eligibility>;

/** A rule that lists nobody restricts nobody. */
export const restricts = (rule: Eligibility | undefined): rule is Eligibility =>
  !!rule && (rule.domains.length > 0 || rule.emails.length > 0);

/**
 * Whether an address is let in.
 *
 * Case and surrounding space are ignored, since an address is the same address
 * however somebody typed it. Anything that is not an address is refused by a
 * rule that restricts at all.
 */
export const admits = (rule: Eligibility | undefined, email: string | undefined): boolean => {
  if (!restricts(rule)) return true;
  const address = (email ?? "").trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1) return false;
  return rule.emails.includes(address) || rule.domains.includes(address.slice(at + 1));
};

/** What somebody who is not let in is told. */
export const describe = (rule: Eligibility): string => {
  const domains = rule.domains.map((domain) => `@${domain}`);
  if (!domains.length) return "This is open only to people on the organiser's list.";
  const listed =
    domains.length === 1 ? domains[0]! : `${domains.slice(0, -1).join(", ")} or ${domains.at(-1)}`;
  return rule.emails.length
    ? `This is open to ${listed} addresses, and to people on the organiser's list.`
    : `This is open to ${listed} addresses.`;
};
