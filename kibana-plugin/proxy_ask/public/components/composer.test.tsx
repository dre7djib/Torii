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
