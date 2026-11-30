import { describe, expect, it } from "bun:test";
import { buildOf } from "./build";

describe("buildOf", () => {
  const config = "/competition/competition.config.yaml";

  it("reads a relative context against the config file's directory", () => {
    expect(buildOf({ dockerfile: "FROM x", context: "./template" }, config)).toEqual({
      dockerfile: "FROM x",
      context: "/competition/template",
    });
  });

  it("leaves an absolute context alone", () => {
    expect(buildOf({ context: "/srv/template" }, config).context).toBe("/srv/template");
  });

  it("leaves a recipe with no context as it is", () => {
    const build: { dockerfile: string; context?: string } = { dockerfile: "FROM x" };
    expect(buildOf(build, config)).toBe(build);
  });
});
