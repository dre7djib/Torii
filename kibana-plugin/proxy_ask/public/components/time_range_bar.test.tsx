import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { TimeRangeBar } from './time_range_bar';

it('off by default: no picker, all data', () => {
  render(<TimeRangeBar range={null} onChange={jest.fn()} />);
  expect(screen.queryByTestId('proxyAskRangePicker')).toBeNull();
});

it('turning it on proposes the last 24 hours, off clears it', () => {
  const onChange = jest.fn();
  const { rerender } = render(<TimeRangeBar range={null} onChange={onChange} />);
  fireEvent.click(screen.getByTestId('proxyAskRangeSwitch'));
  expect(onChange).toHaveBeenCalledWith({ from: 'now-24h', to: 'now' });
  rerender(<TimeRangeBar range={{ from: 'now-24h', to: 'now' }} onChange={onChange} />);
  expect(screen.getByTestId('proxyAskRangePicker')).toBeTruthy();
  fireEvent.click(screen.getByTestId('proxyAskRangeSwitch'));
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it('is locked while an answer is in progress', () => {
  render(<TimeRangeBar range={null} onChange={jest.fn()} disabled />);
  expect((screen.getByTestId('proxyAskRangeSwitch') as HTMLInputElement).disabled).toBe(true);
});
