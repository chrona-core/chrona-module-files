import { expect, test } from 'bun:test';
import { association } from '../associations';

test('[FILES-103] associations are scoped by suffix and mode; reset selects builtin', () => {
  const prefs = { preview: ['.csv=grid/table', '.md=markdown/main'], edit: ['.csv=sheet/editor'] };
  expect(association(prefs, 'preview', '.csv').saved).toBe('grid/table');
  expect(association(prefs, 'edit', '.csv').saved).toBe('sheet/editor');
  expect(association(prefs, 'edit', '.md').saved).toBe('builtin');
  const reset = association(prefs, 'preview', '.csv').change('builtin');
  expect(reset).toEqual({ preview: ['.md=markdown/main', '.csv=builtin'] });
  expect(association(reset, 'preview', '.csv').saved).toBe('builtin');
});

test('[FILES-103] duplicate associations fail closed and replacement repairs only that suffix', () => {
  const value = association({ preview: ['.csv=a/main', '.csv=b/main', '.csvx=c/main'] }, 'preview', '.csv');
  expect(value.saved).toBe('builtin');
  expect(value.change('d/main')).toEqual({ preview: ['.csvx=c/main', '.csv=d/main'] });
});
