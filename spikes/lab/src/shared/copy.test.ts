import { describe, expect, it, vi } from 'vitest';
import { copyText } from './copy.ts';

function field() {
  return { focus: vi.fn<() => void>(), select: vi.fn<() => void>() };
}

describe('copying the results', () => {
  it('M00-15a writes the text to the clipboard where the browser allows it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const text = field();
    await expect(copyText('{"lab":1}', text, { writeText })).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('{"lab":1}');
    expect(text.select).not.toHaveBeenCalled();
  });

  it('M00-15a selects the text when the clipboard refuses', async () => {
    const writeText = vi.fn(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
    const text = field();
    await expect(copyText('{"lab":1}', text, { writeText })).resolves.toBe('selected');
    expect(text.focus).toHaveBeenCalled();
    expect(text.select).toHaveBeenCalled();
  });

  it('M00-15a selects the text when there is no clipboard at all', async () => {
    const text = field();
    await expect(copyText('{"lab":1}', text, undefined)).resolves.toBe('selected');
    expect(text.select).toHaveBeenCalled();
  });
});
