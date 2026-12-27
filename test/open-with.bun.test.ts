import { expect, test } from 'bun:test';
import { association } from '../associations';

test('[FILES-103] legacy is read only for an unconfigured suffix and mode; reset shadows old browsers', () => {
  const prefs = { preview: ['.csv=grid/table', '.md=markdown/main'], edit: ['.csv=sheet/editor'] };
  expect(association(prefs, 'preview', '.csv', 'legacy/main').saved).toBe('grid/table');
  expect(association(prefs, 'edit', '.csv', 'legacy/main').saved).toBe('sheet/editor');
  expect(association(prefs, 'edit', '.md', 'legacy/main').saved).toBe('legacy/main');
  const reset = association(prefs, 'preview', '.csv', '').change('builtin');
  expect(reset).toEqual({ preview: ['.md=markdown/main', '.csv=builtin'] });
  expect(association(reset, 'preview', '.csv', 'legacy/main').saved).toBe('builtin');
});

test('[FILES-103] duplicate associations fail closed and replacement repairs only that suffix', () => {
  const value = association({ preview: ['.csv=a/main', '.csv=b/main', '.csvx=c/main'] }, 'preview', '.csv', 'legacy/main');
  expect(value.saved).toBe('builtin');
  expect(value.change('d/main')).toEqual({ preview: ['.csvx=c/main', '.csv=d/main'] });
});
