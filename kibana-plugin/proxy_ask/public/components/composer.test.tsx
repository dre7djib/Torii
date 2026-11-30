import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Composer } from './composer';

it('shows Stop while asking and calls onStop', () => {
  const onStop = jest.fn();
  render(<Composer asking onSend={jest.fn()} onStop={onStop} />);
  fireEvent.click(screen.getByTestId('proxyAskStop'));
  expect(onStop).toHaveBeenCalled();
  expect(screen.queryByTestId('proxyAskSend')).toBeNull();
});

it('sends the typed text', () => {
  const onSend = jest.fn().mockResolvedValue(true);
  render(<Composer asking={false} onSend={onSend} onStop={jest.fn()} />);
  fireEvent.change(screen.getByTestId('proxyAskInput'), { target: { value: 'hi' } });
  fireEvent.click(screen.getByTestId('proxyAskSend'));
  expect(onSend).toHaveBeenCalledWith('hi');
});

it('Enter sends, Shift+Enter does not', () => {
  const onSend = jest.fn().mockResolvedValue(true);
  render(<Composer asking={false} onSend={onSend} onStop={jest.fn()} />);
  const input = screen.getByTestId('proxyAskInput');
  fireEvent.change(input, { target: { value: 'line one' } });
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onSend).toHaveBeenCalledWith('line one');
});
