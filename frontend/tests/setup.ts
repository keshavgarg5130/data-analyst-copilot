import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { cloneElement, createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, vi } from 'vitest';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverMock;
}

// jsdom has no layout, so ResponsiveContainer would measure 0×0 and render nothing.
// Give charts a fixed size in tests so the real Recharts SVG output is exercised.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      createElement(
        'div',
        { style: { width: 800, height: 400 } },
        isValidElement(children)
          ? cloneElement(children as ReactElement<{ width: number; height: number }>, { width: 800, height: 400 })
          : children,
      ),
  };
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});
