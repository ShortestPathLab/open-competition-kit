import { describe, expect, it } from "bun:test";
import { nextAttempt } from "./retry";

describe("nextAttempt", () => {
  it("grants a retry to a job that has never asked", () => {
    expect(nextAttempt(undefined)).toEqual({ retry: true, used: 1 });
    expect(nextAttempt(null)).toEqual({ retry: true, used: 1 });
  });

  it("counts up to the limit and then refuses", () => {
    expect(nextAttempt(1)).toEqual({ retry: true, used: 2 });
    expect(nextAttempt(2)).toEqual({ retry: false, used: 2 });
    expect(nextAttempt(9)).toEqual({ retry: false, used: 9 });
  });

  it("reads anything that is not a count as none", () => {
    expect(nextAttempt("2")).toEqual({ retry: true, used: 1 });
    expect(nextAttempt(-1)).toEqual({ retry: true, used: 1 });
  });

  it("takes a limit of its own", () => {
    expect(nextAttempt(0, 0)).toEqual({ retry: false, used: 0 });
  });
});
