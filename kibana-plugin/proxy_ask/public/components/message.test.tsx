import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Message } from './message';

const failed = (code?: string, extra = {}) => ({
  role: 'assistant' as const,
  content: '',
  error: 'raw proxy text',
  errorCode: code,
  ...extra,
});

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

describe('error codes', () => {
  const callout = () => screen.getByTestId('proxyAskError');

  it('acl_denied: warning, "Outside your scope", no Retry, links to the scope badge', () => {
    const onShowScope = jest.fn();
    render(<Message message={failed('acl_denied')} onRetry={jest.fn()} onShowScope={onShowScope} />);
    expect(callout().textContent).toContain('Outside your scope');
    expect(callout().getAttribute('data-color')).toBe('warning');
    expect(screen.queryByTestId('proxyAskRetry')).toBeNull();
    fireEvent.click(screen.getByTestId('proxyAskShowScope'));
    expect(onShowScope).toHaveBeenCalled();
  });

  it('esql_error: danger, Edit the query instead of Retry', () => {
    const onRetry = jest.fn();
    render(
      <Message
        message={failed('esql_error', { errorQuery: 'FROM a | bad' })}
        onRetry={onRetry}
        onRunQuery={jest.fn()}
      />
    );
    expect(callout().getAttribute('data-color')).toBe('danger');
    expect(screen.queryByTestId('proxyAskRetry')).toBeNull();
    fireEvent.click(screen.getByTestId('proxyAskEditQuery'));
    // The failed query opens in the editor, ready to fix.
    expect((screen.getByTestId('proxyAskQueryEditor') as HTMLTextAreaElement).value).toBe('FROM a | bad');
  });

  it.each(['timeout', 'llm_unavailable'])('%s: danger with Retry', (code) => {
    const onRetry = jest.fn();
    render(<Message message={failed(code)} onRetry={onRetry} />);
    expect(callout().getAttribute('data-color')).toBe('danger');
    fireEvent.click(screen.getByTestId('proxyAskRetry'));
    expect(onRetry).toHaveBeenCalled();
  });

  it.each([
    'budget_tool_calls_turn',
    'budget_tokens_turn',
    'budget_documents_turn',
    'budget_aggregate_first',
    'budget_limit_required',
  ])('%s: warning, no button', (code) => {
    render(<Message message={failed(code)} onRetry={jest.fn()} onNewChat={jest.fn()} />);
    expect(callout().getAttribute('data-color')).toBe('warning');
    expect(screen.queryByTestId('proxyAskRetry')).toBeNull();
    expect(screen.queryByTestId('proxyAskNewConversation')).toBeNull();
  });

  it.each(['budget_tool_calls_conversation', 'budget_tokens_conversation', 'budget_documents_conversation'])(
    '%s: warning with New conversation',
    (code) => {
      const onNewChat = jest.fn();
      render(<Message message={failed(code)} onNewChat={onNewChat} />);
      expect(callout().getAttribute('data-color')).toBe('warning');
      fireEvent.click(screen.getByTestId('proxyAskNewConversation'));
      expect(onNewChat).toHaveBeenCalled();
    }
  );

  it('keeps the raw message in a collapsible detail', () => {
    render(<Message message={failed('timeout')} />);
    expect(screen.getByTestId('proxyAskErrorDetails')).toBeTruthy();
    expect(screen.getByText('raw proxy text')).toBeTruthy();
  });
});

describe('timeline', () => {
  const state = (key: string) => screen.getByTestId(`proxyAskStep-${key}`).getAttribute('data-state');

  it('fills in while the stream runs, keeping aria-busy', () => {
    const { rerender } = render(<Message message={{ role: 'assistant', content: '', steps: [] }} loading />);
    expect(state('schema')).toBe('running');
    expect(state('answer')).toBe('pending');

    rerender(
      <Message
        message={{ role: 'assistant', content: '', steps: [{ esql: 'FROM a', state: 'running' }] }}
        loading
      />
    );
    expect(state('schema')).toBe('done');
    expect(state('query')).toBe('done');
    expect(state('exec')).toBe('running');

    rerender(
      <Message
        message={{ role: 'assistant', content: 'tok', steps: [{ esql: 'FROM a', state: 'done' }] }}
        loading
      />
    );
    expect(state('exec')).toBe('done');
    expect(state('answer')).toBe('running');
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
  });

  it('a failed run is red and the full ES|QL is not repeated in the timeline', () => {
    render(
      <Message
        message={{ role: 'assistant', content: '', steps: [{ esql: 'FROM a | bad', state: 'failed' }], error: 'x', errorCode: 'esql_error' }}
      />
    );
    expect(state('exec')).toBe('failed');
    expect(state('answer')).toBe('failed');
    expect(screen.getByTestId('proxyAskTimeline').textContent).not.toContain('FROM a | bad');
  });
});

describe('time range', () => {
  const q = { esql: 'FROM a | STATS c = COUNT(*)' };
  it('shows the range sent with the question', () => {
    render(<Message message={{ role: 'assistant', content: 'x', queries: [q], range: { from: 'now-15m', to: 'now' } }} />);
    expect(screen.getByTestId('proxyAskRange').textContent).toContain('now-15m → now');
  });
  it('falls back to all data', () => {
    render(<Message message={{ role: 'assistant', content: 'x', queries: [q] }} />);
    expect(screen.getByTestId('proxyAskRange').textContent).toContain('all data');
  });
  it('is absent when no query ran', () => {
    render(<Message message={{ role: 'assistant', content: 'x' }} />);
    expect(screen.queryByTestId('proxyAskRange')).toBeNull();
  });
});
