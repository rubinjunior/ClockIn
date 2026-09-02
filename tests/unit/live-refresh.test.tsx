import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveRefresh } from "@/components/app-shell/live-refresh";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  refresh.mockReset();
  vi.useFakeTimers();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
});

describe("LiveRefresh", () => {
  it("refreshes after returning to a visible tab, with a cooldown", () => {
    render(<LiveRefresh />);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(15_001));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("refreshes periodically so time-derived balances remain current", () => {
    render(<LiveRefresh />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does not interrupt an open editing dialog", () => {
    render(<LiveRefresh />);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);

    act(() => vi.advanceTimersByTime(60_000));
    expect(refresh).not.toHaveBeenCalled();
    dialog.remove();
  });
});
