import { describe, expect, it } from 'vitest';
import { clock, findTimers, parseSteps, shortDuration, stepsToNotes } from './cooking';

describe('parseSteps', () => {
  it('reads the summary line and numbered steps', () => {
    expect(parseSteps('30 min · uses the chicken\n1. Fry garlic.\n2) Add chicken\n3 - Simmer')).toEqual({
      summary: '30 min · uses the chicken',
      steps: ['Fry garlic.', 'Add chicken', 'Simmer'],
    });
  });
  it('joins a wrapped line to the step above', () => {
    expect(parseSteps('1. Boil water\nthen add salt\n2. Cook pasta').steps).toEqual(['Boil water then add salt', 'Cook pasta']);
  });
  it('treats one plain line as a note and several as steps', () => {
    expect(parseSteps('Use the leftover rice')).toEqual({ summary: 'Use the leftover rice', steps: [] });
    expect(parseSteps('Wash rice\nCook rice')).toEqual({ summary: null, steps: ['Wash rice', 'Cook rice'] });
    expect(parseSteps('20 min\nWash rice\nCook rice')).toEqual({ summary: '20 min', steps: ['Wash rice', 'Cook rice'] });
    expect(parseSteps(null)).toEqual({ summary: null, steps: [] });
  });
  it('round-trips through stepsToNotes', () => {
    const notes = stepsToNotes('25 min', ['A', 'B']);
    expect(notes).toBe('25 min\n1. A\n2. B');
    expect(parseSteps(notes)).toEqual({ summary: '25 min', steps: ['A', 'B'] });
  });
});

describe('findTimers', () => {
  it('finds minutes, hours and seconds', () => {
    expect(findTimers('Simmer for 15 minutes until tender.')).toEqual([{ label: '15 minutes', seconds: 900 }]);
    expect(findTimers('Bake 1 hour')).toEqual([{ label: '1 hour', seconds: 3600 }]);
    expect(findTimers('Stir 30 secs')).toEqual([{ label: '30 secs', seconds: 30 }]);
  });
  it('uses the shorter end of a range', () => {
    expect(findTimers('Fry 5-7 min per side')).toEqual([{ label: '5-7 min', seconds: 300 }]);
    expect(findTimers('Cook 3 to 4 minutes')[0].seconds).toBe(180);
  });
  it('joins hours and minutes and keeps separate times apart', () => {
    expect(findTimers('Braise 1 hour and 30 minutes')).toEqual([{ label: '1 hour and 30 minutes', seconds: 5400 }]);
    expect(findTimers('Boil 10 minutes, then simmer 5 minutes').map((t) => t.seconds)).toEqual([600, 300]);
  });
  it('understands words and ignores non-times', () => {
    expect(findTimers('Rest for a minute')[0].seconds).toBe(60);
    expect(findTimers('Simmer half an hour')[0].seconds).toBe(1800);
    expect(findTimers('Add 2 cups water and 1 tbsp soy sauce')).toEqual([]);
    expect(findTimers('Serves 2 people for 5 days')).toEqual([]);
  });
});

describe('clock and shortDuration', () => {
  it('formats', () => {
    expect(clock(600)).toBe('10:00');
    expect(clock(59.2)).toBe('1:00');
    expect(clock(3725)).toBe('1:02:05');
    expect(shortDuration(600)).toBe('10 min');
    expect(shortDuration(5400)).toBe('1 hr 30 min');
    expect(shortDuration(45)).toBe('45 sec');
  });
});
