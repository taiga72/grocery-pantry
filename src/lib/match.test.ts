import { describe, expect, it } from 'vitest';
import { bestMatches, matchScore } from './match';

const names = [
  'Chicken breast fillet', 'Chicken thighs or leg quarters', 'Eggs', 'Tofu', 'Broccoli',
  'Pechay or bok choy', 'Tomatoes', 'Bananas (lakatan)', 'Canned tuna in water', 'Plain Greek yogurt',
];

describe('duplicate matching', () => {
  it('finds the mockup case', () => {
    expect(bestMatches('chicken breast', names, (n) => n)[0]).toBe('Chicken breast fillet');
  });
  it('handles plurals, typos and prefixes', () => {
    expect(bestMatches('egg', names, (n) => n)).toEqual(['Eggs']);
    expect(bestMatches('tomato', names, (n) => n)).toEqual(['Tomatoes']);
    expect(bestMatches('brocoli', names, (n) => n)).toEqual(['Broccoli']);
    expect(bestMatches('banana', names, (n) => n)).toEqual(['Bananas (lakatan)']);
    expect(bestMatches('bok choy', names, (n) => n)).toEqual(['Pechay or bok choy']);
    expect(bestMatches('greek yoghurt', names, (n) => n)).toEqual(['Plain Greek yogurt']);
  });
  it('does not flag unrelated items', () => {
    expect(bestMatches('chicken nuggets', names, (n) => n)).toEqual([]);
    expect(bestMatches('tuna', names, (n) => n)).toEqual(['Canned tuna in water']);
    expect(bestMatches('to', names, (n) => n)).toEqual([]);
    expect(matchScore('milk', 'Tofu')).toBe(0);
  });
});
