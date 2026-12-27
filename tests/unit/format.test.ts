import { describe, expect, it } from "vitest";

import { formatTaskCount, pluralizeRu } from "@/lib/shared/format";

describe("pluralizeRu", () => {
  it.each([
    [0, "задач"],
    [1, "задача"],
    [2, "задачи"],
    [4, "задачи"],
    [5, "задач"],
    [10, "задач"],
    [11, "задач"],
    [12, "задач"],
    [14, "задач"],
    [21, "задача"],
    [22, "задачи"],
    [25, "задач"],
    [101, "задача"],
    [111, "задач"],
    [1_001, "задача"],
  ])("%i → %s", (count, expected) => {
    expect(pluralizeRu(count, "задача", "задачи", "задач")).toBe(expected);
    expect(formatTaskCount(count)).toBe(`${count} ${expected}`);
  });
});
