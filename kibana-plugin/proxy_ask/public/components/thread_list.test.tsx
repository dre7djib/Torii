import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThreadList } from './thread_list';

const threads = [
  { id: 'a', title: 'First', messages: [] },
  { id: 'b', title: 'Second', messages: [] },
];

const setup = (over: Partial<React.ComponentProps<typeof ThreadList>> = {}) => {
  const props = {
    threads,
    activeId: 'a',
    asking: false,
    onOpen: jest.fn(),
    onNew: jest.fn(),
    onRename: jest.fn(),
    onDelete: jest.fn(),
    ...over,
  };
  render(<ThreadList {...props} />);
  return props;
};

// The row menu of the nth thread.
const openMenu = (n = 0) => fireEvent.click(screen.getAllByTestId('proxyAskThreadMenu')[n]);

it('one menu button per row instead of two icon buttons', () => {
  setup();
  expect(screen.getAllByTestId('proxyAskThreadMenu')).toHaveLength(2);
  expect(screen.queryByTestId('proxyAskThreadDelete')).toBeNull();
});

it('delete asks for confirmation before calling onDelete', () => {
  const { onDelete } = setup();
  openMenu();
  fireEvent.click(screen.getByTestId('proxyAskThreadDelete'));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Delete', { selector: 'button *' }));
  expect(onDelete).toHaveBeenCalledWith('a');
});

it('cancel keeps the thread', () => {
  const { onDelete } = setup();
  openMenu();
  fireEvent.click(screen.getByTestId('proxyAskThreadDelete'));
  fireEvent.click(screen.getByText('Cancel'));
  expect(onDelete).not.toHaveBeenCalled();
});

it('rename opens the title dialog', () => {
  setup();
  openMenu();
  fireEvent.click(screen.getByTestId('proxyAskThreadRename'));
  expect(screen.getByText('Rename chat')).toBeTruthy();
});

it('while answering: the active chat cannot be deleted, another one can', () => {
  setup({ asking: true });
  openMenu(0); // active
  expect((screen.getByTestId('proxyAskThreadDelete') as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByTestId('proxyAskThreadRename') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getAllByTestId('proxyAskThreadMenu')[0]); // close
  openMenu(1); // other
  expect((screen.getByTestId('proxyAskThreadDelete') as HTMLButtonElement).disabled).toBe(false);
});
