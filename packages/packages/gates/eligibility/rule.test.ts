import { describe as suite, expect, it } from "bun:test";
import { admits, describe, eligibility, restricts } from "./rule";

const rule = (block: Record<string, unknown>) => eligibility.parse(block);

suite("eligibility", () => {
  it("lowers case, trims, and takes a domain written with its @", () => {
    expect(rule({ domains: [" @Student.Example.EDU "], emails: ["Ada@Example.org"] })).toEqual({
      domains: ["student.example.edu"],
      emails: ["ada@example.org"],
    });
  });

  it("restricts nobody when it lists nobody", () => {
    expect(restricts(rule({}))).toBe(false);
    expect(restricts(undefined)).toBe(false);
    expect(admits(rule({}), "anyone@anywhere.com")).toBe(true);
    expect(admits(undefined, undefined)).toBe(true);
  });
});

suite("admits", () => {
  const students = rule({ domains: ["student.example.edu"], emails: ["tutor@example.edu"] });

  it("lets in an address on a listed domain, however it is cased", () => {
    expect(admits(students, "ada@student.example.edu")).toBe(true);
    expect(admits(students, " Ada@Student.Example.edu ")).toBe(true);
  });

  it("lets in a listed address on any domain", () => {
    expect(admits(students, "tutor@example.edu")).toBe(true);
  });

  it("refuses everybody else", () => {
    expect(admits(students, "ada@example.edu")).toBe(false);
    expect(admits(students, "ada@gmail.com")).toBe(false);
  });

  it("does not take a subdomain, or a domain that only ends the same way", () => {
    expect(admits(students, "ada@cs.student.example.edu")).toBe(false);
    expect(admits(students, "ada@notstudent.example.edu")).toBe(false);
  });

  it("refuses something that is not an address", () => {
    expect(admits(students, undefined)).toBe(false);
    expect(admits(students, "student.example.edu")).toBe(false);
    expect(admits(students, "@student.example.edu")).toBe(false);
  });

  it("is a list of people alone when no domain is given", () => {
    const listed = rule({ emails: ["ada@student.example.edu"] });
    expect(admits(listed, "ada@student.example.edu")).toBe(true);
    expect(admits(listed, "bo@student.example.edu")).toBe(false);
  });
});

suite("describe", () => {
  it("names the domains and mentions the list only when there is one", () => {
    expect(describe(rule({ domains: ["a.edu"] }))).toBe("This is open to @a.edu addresses.");
    expect(describe(rule({ domains: ["a.edu", "b.edu"], emails: ["x@y.z"] }))).toBe(
      "This is open to @a.edu or @b.edu addresses, and to people on the organiser's list.",
    );
    expect(describe(rule({ emails: ["x@y.z"] }))).toBe(
      "This is open only to people on the organiser's list.",
    );
  });
});
