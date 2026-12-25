// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { test, expect } from 'vitest';
import App from '../../src/App.jsx';

test('shows two labeled panes before a document is loaded', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'English PDF' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Chinese PDF' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Translate', exact: true })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Download Chinese PDF' })).toBeDisabled();
});
