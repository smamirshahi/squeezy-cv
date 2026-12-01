// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import {
  EDIT_FLUSH_DELAY_MS,
  flushPendingEdits,
  useDebouncedFlush,
  usePendingEdits,
} from "@hooks/use-debounced-flush";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Editor({
  isDirty,
  flush,
}: {
  isDirty: boolean;
  flush: () => void;
}): null {
  useDebouncedFlush(isDirty, flush);
  return null;
}

function Pending({
  onChange,
}: {
  onChange: (isPending: boolean) => void;
}): null {
  onChange(usePendingEdits());
  return null;
}

describe("useDebouncedFlush", () => {
  it("flushes once typing has paused", () => {
    const flush = vi.fn();
    render(<Editor isDirty flush={flush} />);
    act(() => {
      vi.advanceTimersByTime(EDIT_FLUSH_DELAY_MS - 1);
    });
    expect(flush).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("flushes when the editor goes away before the pause is over", () => {
    const flush = vi.fn();
    const view = render(<Editor isDirty flush={flush} />);
    view.unmount();
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("does nothing while there is nothing to flush", () => {
    const flush = vi.fn();
    const view = render(<Editor isDirty={false} flush={flush} />);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    view.unmount();
    expect(flush).not.toHaveBeenCalled();
  });
});

describe("pending edits", () => {
  it("flushPendingEdits flushes every editor at once, without waiting", () => {
    const first = vi.fn();
    const second = vi.fn();
    render(
      <>
        <Editor isDirty flush={first} />
        <Editor isDirty flush={second} />
      </>
    );
    act(() => {
      flushPendingEdits();
    });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("usePendingEdits is true only while an editor holds unflushed text", () => {
    const seen: boolean[] = [];
    const view = render(
      <>
        <Pending onChange={(value) => seen.push(value)} />
        <Editor isDirty={false} flush={vi.fn()} />
      </>
    );
    expect(seen.at(-1)).toBe(false);
    view.rerender(
      <>
        <Pending onChange={(value) => seen.push(value)} />
        <Editor isDirty flush={vi.fn()} />
      </>
    );
    expect(seen.at(-1)).toBe(true);
    view.rerender(
      <>
        <Pending onChange={(value) => seen.push(value)} />
        <Editor isDirty={false} flush={vi.fn()} />
      </>
    );
    expect(seen.at(-1)).toBe(false);
  });
});
