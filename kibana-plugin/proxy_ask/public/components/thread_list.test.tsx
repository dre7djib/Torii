import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThreadList } from './thread_list';

const threads = [{ id: 'a', title: 'First', messages: [] }];

it('delete asks for confirmation before calling onDelete', () => {
  const onDelete = jest.fn();
  render(
    <ThreadList threads={threads} activeId="a" asking={false} onOpen={jest.fn()} onNew={jest.fn()} onRename={jest.fn()} onDelete={onDelete} />
  );
  fireEvent.click(screen.getByLabelText('Delete'));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Delete', { selector: 'button *' }));
  expect(onDelete).toHaveBeenCalledWith('a');
});

it('cancel keeps the thread', () => {
  const onDelete = jest.fn();
  render(
    <ThreadList threads={threads} activeId="a" asking={false} onOpen={jest.fn()} onNew={jest.fn()} onRename={jest.fn()} onDelete={onDelete} />
  );
  fireEvent.click(screen.getByLabelText('Delete'));
  fireEvent.click(screen.getByText('Cancel'));
  expect(onDelete).not.toHaveBeenCalled();
});
