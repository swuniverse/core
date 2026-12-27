import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_FALLBACK_MS, notifyLive, setLiveOffline } from '../services/live';
import { useLiveEffect } from './use-live-effect';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useLiveEffect', () => {
  const load = vi.fn();
  const settle = (ms = 300) => act(() => vi.advanceTimersByTime(ms));

  beforeEach(() => {
    vi.useFakeTimers();
    load.mockReset();
  });
  afterEach(() => {
    setHidden(false);
    setLiveOffline(false);
    vi.useRealTimers();
  });

  it('loads in the foreground first and reloads once for a burst of changes', () => {
    renderHook(() => useLiveEffect((background) => load(background), []));
    notifyLive();
    notifyLive();
    settle();
    expect(load.mock.calls).toEqual([[false], [true]]);
  });

  it('loads in the foreground again when the shown object changes', () => {
    const { rerender } = renderHook(
      ({ id }) => useLiveEffect((background) => load(id, background), [id]),
      { initialProps: { id: 1 } },
    );
    notifyLive();
    settle();
    rerender({ id: 2 });
    expect(load).toHaveBeenLastCalledWith(2, false);
  });

  it('reloads by itself after a while and on return to the tab, but not while hidden', () => {
    renderHook(() => useLiveEffect((background) => load(background), []));
    settle(LIVE_FALLBACK_MS + 300);
    expect(load).toHaveBeenCalledTimes(2);
    setHidden(true);
    settle(LIVE_FALLBACK_MS * 3);
    expect(load).toHaveBeenCalledTimes(2);
    setHidden(false);
    settle();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('waits while the connection is down and stops after unmounting', () => {
    const { unmount } = renderHook(() => useLiveEffect((background) => load(background), []));
    setLiveOffline(true);
    settle(LIVE_FALLBACK_MS * 2);
    expect(load).toHaveBeenCalledTimes(1);
    setLiveOffline(false);
    notifyLive();
    unmount();
    settle(LIVE_FALLBACK_MS * 2);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
