const MAX_FILES = 2_000;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_OUTPUT_CHARS = 4_000;
const TEST_COMMAND = Object.freeze({
  argv: Object.freeze(["npm", "test"]),
  cwd: "/workspace",
  timeoutMs: 5 * 60_000,
});

export class SandboxExecutionError extends Error {
  constructor(message) {
    super(message);
    this.name = "SandboxExecutionError";
  }
}

function validateWorkspaceFiles(files) {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) {
    throw new SandboxExecutionError("Workspace file list is empty or exceeds the file-count limit.");
  }
  let totalBytes = 0;
  const seen = new Set();
  return files.map((file) => {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string") {
      throw new SandboxExecutionError("Workspace files must contain text paths and contents.");
    }
    const path = file.path.replaceAll("\\", "/");
    if (path.startsWith("/") || path.split("/").some((part) => !part || part === "." || part === "..")
      || /(^|\/)(\.env(?:\.|$)|\.git|node_modules|secrets?)(\/|$)/i.test(path)
      || /(^|\/)(id_rsa|.*\.pem|.*\.key)$/i.test(path)) {
      throw new SandboxExecutionError("Workspace contains a prohibited or unsafe path.");
    }
    if (seen.has(path)) throw new SandboxExecutionError("Workspace contains duplicate paths.");
    seen.add(path);
    const bytes = Buffer.byteLength(file.content, "utf8");
    if (bytes > MAX_FILE_BYTES) throw new SandboxExecutionError("A workspace file exceeds the size limit.");
    totalBytes += bytes;
    if (totalBytes > MAX_TOTAL_BYTES) throw new SandboxExecutionError("Workspace exceeds the total size limit.");
    return Object.freeze({ path, content: file.content });
  });
}

/**
 * Executes only the repository's fixed npm test command inside an injected,
 * disposable sandbox adapter. The adapter must implement a real microVM or
 * equivalent isolation and enforce networkPolicy="deny-all".
 *
 * This module deliberately contains no local-process fallback. Without a
 * sandbox adapter it fails closed; no code is executed on the worker host.
 */
export function createSandboxTaskExecutor({
  sandboxAdapter,
  clock = () => new Date(),
  timeoutMs = TEST_COMMAND.timeoutMs,
} = {}) {
  const required = ["create", "waitUntilRunning", "uploadWorkspace", "exec", "terminate"];
  if (!sandboxAdapter || required.some((name) => typeof sandboxAdapter[name] !== "function")) {
    throw new TypeError("A complete disposable sandbox adapter is required.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 10 * 60_000) {
    throw new TypeError("timeoutMs must be between 1000 and 600000.");
  }

  return async function executeSandboxTask({
    issueNumber,
    workspaceFiles,
    assertLeaseCurrent,
    renewLease,
  } = {}) {
    if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) {
      throw new SandboxExecutionError("A valid issue number is required.");
    }
    if (typeof assertLeaseCurrent !== "function") {
      throw new SandboxExecutionError("A lease freshness assertion is required.");
    }
    const files = validateWorkspaceFiles(workspaceFiles);
    await assertLeaseCurrent();

    let sandbox;
    let primaryError;
    try {
      sandbox = await sandboxAdapter.create({
        networkPolicy: "deny-all",
        timeoutMs,
        secrets: [],
      });
      if (!sandbox || typeof sandbox.id !== "string" || !sandbox.id) {
        throw new SandboxExecutionError("Sandbox adapter returned no usable sandbox ID.");
      }
      await sandboxAdapter.waitUntilRunning(sandbox.id, { timeoutMs: 60_000 });
      await assertLeaseCurrent();
      if (typeof renewLease === "function") await renewLease();

      await sandboxAdapter.uploadWorkspace(sandbox.id, files, { destination: "/workspace" });
      const result = await sandboxAdapter.exec(sandbox.id, {
        argv: [...TEST_COMMAND.argv],
        cwd: TEST_COMMAND.cwd,
        timeoutMs,
        env: { CI: "1", NODE_ENV: "test" },
      });
      if (!result || !Number.isSafeInteger(result.exitCode)
        || result.exitCode < 0 || result.exitCode > 255) {
        throw new SandboxExecutionError("Sandbox execution ended without a valid exit code.");
      }
      await assertLeaseCurrent();
      if (typeof renewLease === "function") await renewLease();
      const timestamp = clock();
      if (!(timestamp instanceof Date) || !Number.isFinite(timestamp.getTime())) {
        throw new SandboxExecutionError("Clock returned an invalid timestamp.");
      }
      return Object.freeze({
        status: result.exitCode === 0 ? "checks-passed" : "checks-failed",
        mode: "isolated-sandbox",
        issueNumber,
        command: TEST_COMMAND.argv.join(" "),
        exitCode: result.exitCode,
        completedAt: timestamp.toISOString(),
        stdout: typeof result.stdout === "string" ? result.stdout.slice(-MAX_OUTPUT_CHARS) : "",
        stderr: typeof result.stderr === "string" ? result.stderr.slice(-MAX_OUTPUT_CHARS) : "",
        workspaceFileCount: files.length,
        networkPolicy: "deny-all",
        repositoryChanged: false,
        pullRequestCreated: false,
      });
    } catch (error) {
      primaryError = error;
      throw error;
    } finally {
      if (sandbox?.id) {
        try {
          await sandboxAdapter.terminate(sandbox.id);
        } catch (cleanupError) {
          if (!primaryError) {
            throw new SandboxExecutionError("Sandbox cleanup could not be confirmed.");
          }
        }
      }
    }
  };
}

export const SANDBOX_TEST_COMMAND = TEST_COMMAND;
