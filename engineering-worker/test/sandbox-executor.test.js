import test from "node:test";
import assert from "node:assert/strict";
import { createSandboxTaskExecutor, SandboxExecutionError } from "../src/sandbox-executor.js";

function adapter(overrides = {}) {
  const calls = [];
  return {
    calls,
    create: async (options) => { calls.push(["create", options]); return { id: "sandbox-1" }; },
    waitUntilRunning: async (id) => calls.push(["wait", id]),
    uploadWorkspace: async (id, files, options) => calls.push(["upload", id, files, options]),
    exec: async (id, options) => { calls.push(["exec", id, options]); return { exitCode: 0, stdout: "ok", stderr: "" }; },
    terminate: async (id) => calls.push(["terminate", id]),
    ...overrides,
  };
}
const files = [{ path: "src/index.js", content: "export default 1;" }];

test("runs only fixed npm test in a deny-all disposable sandbox and always terminates", async () => {
  const sandbox = adapter();
  const execute = createSandboxTaskExecutor({ sandboxAdapter: sandbox });
  const result = await execute({ issueNumber: 42, workspaceFiles: files, assertLeaseCurrent: async () => {} });
  assert.equal(result.status, "checks-passed");
  assert.equal(result.networkPolicy, "deny-all");
  assert.deepEqual(sandbox.calls.find((call) => call[0] === "exec")[2].argv, ["npm", "test"]);
  assert.deepEqual(sandbox.calls.find((call) => call[0] === "create")[1].secrets, []);
  assert.equal(sandbox.calls.at(-1)[0], "terminate");
});

test("rejects unsafe workspace paths before creating a sandbox", async () => {
  const sandbox = adapter();
  const execute = createSandboxTaskExecutor({ sandboxAdapter: sandbox });
  await assert.rejects(execute({
    issueNumber: 42, workspaceFiles: [{ path: "../.env", content: "SECRET=x" },
    ], assertLeaseCurrent: async () => {},
  }), SandboxExecutionError);
  assert.equal(sandbox.calls.length, 0);
});

test("does not execute when lease is stale and still cleans up a created sandbox", async () => {
  const sandbox = adapter();
  const execute = createSandboxTaskExecutor({ sandboxAdapter: sandbox });
  let checks = 0;
  await assert.rejects(execute({
    issueNumber: 42, workspaceFiles: files,
    assertLeaseCurrent: async () => { checks += 1; if (checks === 2) throw new Error("stale lease"); },
  }), /stale lease/);
  assert.equal(sandbox.calls.some((call) => call[0] === "exec"), false);
  assert.equal(sandbox.calls.at(-1)[0], "terminate");
});

test("reports non-zero test exit without publishing or mutating repository", async () => {
  const sandbox = adapter({ exec: async () => ({ exitCode: 1, stdout: "failed", stderr: "" }) });
  const execute = createSandboxTaskExecutor({ sandboxAdapter: sandbox });
  const result = await execute({ issueNumber: 7, workspaceFiles: files, assertLeaseCurrent: async () => {} });
  assert.equal(result.status, "checks-failed");
  assert.equal(result.repositoryChanged, false);
  assert.equal(result.pullRequestCreated, false);
});

test("fails closed when sandbox cleanup cannot be confirmed after success", async () => {
  const sandbox = adapter({ terminate: async () => { throw new Error("unavailable"); } });
  const execute = createSandboxTaskExecutor({ sandboxAdapter: sandbox });
  await assert.rejects(execute({
    issueNumber: 7, workspaceFiles: files, assertLeaseCurrent: async () => {},
  }), /cleanup could not be confirmed/);
});
