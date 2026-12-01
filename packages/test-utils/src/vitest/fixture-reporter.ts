// Reporter of the nested Vitest runs in the guards' self-tests (fixture-run.ts): for each project,
// how each fixture file and each of its tests ended, with the errors' messages. Vitest's JSON
// reporter names no project, and it reports an error by its stack, which in Firefox leaves the
// message out.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Reporter, SerializedError, TestModule } from 'vitest/node';

/** Environment variable that names the file the report is written to. */
export const FIXTURE_REPORT_ENV = 'SCHOLION_FIXTURE_REPORT';

export default class FixtureReporter implements Reporter {
  onTestRunEnd(
    testModules: readonly TestModule[],
    unhandledErrors: readonly SerializedError[],
  ): void {
    const file = process.env[FIXTURE_REPORT_ENV];
    if (file === undefined || file === '') {
      throw new Error(`${FIXTURE_REPORT_ENV} must name the file for the fixture report.`);
    }
    const report = {
      files: testModules.map((module) => ({
        project: module.project.name,
        file: path.basename(module.moduleId),
        state: module.state(),
        errors: module.errors().map((error) => error.message),
        tests: [...module.children.allTests()].map((test) => {
          const result = test.result();
          return {
            name: test.name,
            state: result.state,
            errors: (result.errors ?? []).map((error) => error.message),
          };
        }),
      })),
      unhandledErrors: unhandledErrors.map((error) => error.message),
    };
    writeFileSync(file, JSON.stringify(report));
  }
}
