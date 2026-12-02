import { describe, expect, test } from "bun:test";
import { keyOf, refusal, tidy } from "./nickname-rules";

describe("tidy", () => {
  test("trims and collapses spaces", () => {
    expect(tidy("  Sous   Chef ")).toBe("Sous Chef");
  });
});

describe("refusal", () => {
  test("accepts an ordinary nickname", () => {
    expect(refusal("Sous Chef_2")).toBeUndefined();
    expect(refusal("Zoë")).toBeUndefined();
  });

  test("refuses one that is too short or too long", () => {
    expect(refusal("ab")).toContain("at least");
    expect(refusal("a".repeat(25))).toContain("at most");
  });

  test("refuses characters outside the allowed set", () => {
    expect(refusal("<script>")).toContain("only letters");
    expect(refusal("chef | cook")).toContain("only letters");
  });

  test("refuses the name given to competitors without one", () => {
    expect(refusal("anonymous")).toContain("not available");
  });

  test("refuses a nickname somebody else has, whatever its case or spacing", () => {
    expect(refusal("sous  chef", { taken: ["Sous Chef"] })).toContain("taken");
    expect(keyOf("Sous  Chef")).toBe("sous chef");
  });

  test("refuses a nickname that contains a blocked word", () => {
    expect(refusal("TheAdmin", { blocklist: ["admin"] })).toContain("not allowed");
    expect(refusal("TheAdmin", { blocklist: ["", " "] })).toBeUndefined();
  });
});
