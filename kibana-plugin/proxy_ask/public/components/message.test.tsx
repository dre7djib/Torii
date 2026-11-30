import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Message } from './message';

it('failed answer offers Retry', () => {
  const onRetry = jest.fn();
  render(<Message message={{ role: 'assistant', content: '', error: 'boom' }} onRetry={onRetry} />);
  fireEvent.click(screen.getByTestId('proxyAskRetry'));
  expect(onRetry).toHaveBeenCalled();
});

it('copy shows only on a finished answer', () => {
  const { rerender } = render(<Message message={{ role: 'assistant', content: 'partial' }} loading />);
  expect(screen.queryByTestId('proxyAskCopy')).toBeNull();
  rerender(<Message message={{ role: 'assistant', content: 'done' }} />);
  expect(screen.getByTestId('proxyAskCopy')).toBeTruthy();
});
