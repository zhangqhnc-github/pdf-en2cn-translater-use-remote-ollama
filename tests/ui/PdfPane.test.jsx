// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { test, expect, vi } from 'vitest';
import PdfPane from '../../src/components/PdfPane.jsx';

test('renders the selected PDF page and cancels obsolete rendering on replacement', async () => {
  let cancelled = false;
  const first = {
    numPages: 2,
    getPage: async () => ({
      getViewport: () => ({ width: 200, height: 300 }),
      render: () => ({ promise: new Promise(() => {}), cancel: () => { cancelled = true; } }),
    }),
  };
  const second = {
    numPages: 1,
    getPage: async () => ({
      getViewport: () => ({ width: 200, height: 300 }),
      render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    }),
  };
  const { rerender, unmount } = render(<PdfPane document={first} label="English PDF" pageNumber={1} onPageChange={vi.fn()} />);
  await waitFor(() => expect(screen.getByLabelText('English PDF page')).toHaveValue(1));
  rerender(<PdfPane document={second} label="English PDF" pageNumber={1} onPageChange={vi.fn()} />);
  await waitFor(() => expect(screen.getByRole('img', { name: 'English PDF page 1' })).toBeVisible());
  expect(cancelled).toBe(true);
  unmount();
});
