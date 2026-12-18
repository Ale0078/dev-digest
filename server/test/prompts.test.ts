import { describe, it, expect } from 'vitest';
import { renderTemplate } from '../src/platform/prompts.js';

describe('renderTemplate', () => {
  it('replaces known placeholders, with or without inner spaces', () => {
    expect(renderTemplate('Hi {{name}} / {{ name }}!', { name: 'Ann' })).toBe('Hi Ann / Ann!');
  });

  it('leaves unknown placeholders intact', () => {
    expect(renderTemplate('{{ missing }} and {{other}}', {})).toBe('{{ missing }} and {{other}}');
  });
});
