// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reloadForNewRelease } from "./stale-page-reload";

describe("reload after a release", () => {
  beforeEach(() => {
    sessionStorage.clear();
    document.body.innerHTML = "";
  });

  it("reloads once and does not loop", () => {
    const reload = vi.fn();
    expect(reloadForNewRelease(reload)).toBe(true);
    expect(reloadForNewRelease(reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not drop what is typed in an open dialog", () => {
    document.body.innerHTML = '<div role="dialog"></div>';
    const reload = vi.fn();
    expect(reloadForNewRelease(reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
