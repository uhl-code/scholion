// A window of the app that can be ended at once, for project-seat.browser.test.ts. Its name is the
// ID of the project.
import { joinProject } from '../project-seat.ts';

const scope = globalThis as unknown as {
  readonly name: string;
  postMessage(message: 'writes' | 'waits'): void;
};

const say = (isWriter: boolean): void => {
  scope.postMessage(isWriter ? 'writes' : 'waits');
};

const joined = await joinProject(scope.name, {
  onWriter: say,
  onNews: () => undefined,
  onRefused: () => undefined,
  handOver: () => Promise.resolve(true),
});
say(joined.ok && joined.value.isWriter);
