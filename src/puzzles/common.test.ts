import { describe, expect, it } from 'vitest';
import { TaskTracker } from './common';

describe('TaskTracker', () => {
  it('starts the hint ladder again for a new step', () => {
    const t = new TaskTracker(['idea', 'tip']);
    expect(t.wrong()).toEqual({ kind: 'hint', text: 'idea' });
    expect(t.wrong()).toEqual({ kind: 'hint', text: 'tip' });
    t.nextStep();
    expect(t.wrong()).toEqual({ kind: 'hint', text: 'idea' });
    expect(t.ask()).toBe('tip');
    expect(t.wrong()).toEqual({ kind: 'hint', text: 'tip' });
    expect(t.wrong()).toEqual({ kind: 'solution' });
  });

  it('still counts wrong tries of earlier steps for gold', () => {
    const t = new TaskTracker(['idea', 'tip']);
    t.wrong();
    t.nextStep();
    expect(t.solved()).toBe(2);
  });
});
