import { addStep, applyExec } from './use_chat';

it('exec start then end marks the run, and the later step event is not a duplicate', () => {
  let steps = applyExec([], { phase: 'start', esql: 'FROM a' });
  expect(steps).toEqual([{ esql: 'FROM a', state: 'running' }]);
  steps = applyExec(steps, { phase: 'end', ok: true });
  expect(steps[0].state).toBe('done');
  expect(addStep(steps, { esql: 'FROM a' })).toEqual(steps);
});

it('a failed run is marked failed and a schema step is kept as is', () => {
  let steps = addStep([], { index: 'logs' });
  steps = applyExec(steps, { phase: 'start', esql: 'FROM a | bad' });
  steps = applyExec(steps, { phase: 'end', ok: false });
  expect(steps).toEqual([{ index: 'logs' }, { esql: 'FROM a | bad', state: 'failed' }]);
});

it('a step event with no exec before it is added as done', () => {
  expect(addStep([], { esql: 'FROM a' })).toEqual([{ esql: 'FROM a', state: 'done' }]);
});
