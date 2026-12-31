// The app's content security policy forbids `new Function`, and zod uses it unless told not to.
// Nothing here may import zod or a schema before the test does.
import { afterEach, expect, it, vi } from 'vitest';

// The whole package tells zod too, for its own schemas; a build may leave that part out.
vi.mock('@scholion/crypto', () => ({
  success: (value: unknown) => ({ ok: true, value }),
  failure: (error: unknown) => ({ ok: false, error }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

it('STO-02 reading what another window says generates no code', async () => {
  const generate = vi.fn();
  vi.stubGlobal('Function', generate);
  const { joinProject } = await import('./project-seat.ts');
  const onNews = vi.fn();
  const events = { onNews, onRefused: vi.fn(), onWriter: vi.fn(), handOver: vi.fn() };
  const writer = await joinProject('prj-00000000', events);
  const reader = await joinProject('prj-00000000', events);
  if (!writer.ok || !reader.ok) throw new Error('no locks here');
  writer.value.announce();
  await vi.waitFor(() => {
    expect(onNews).toHaveBeenCalledOnce();
  });
  writer.value.leave();
  reader.value.leave();
  expect(generate).not.toHaveBeenCalled();
});
