import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";

const root = resolve(import.meta.dirname, "..");
const script = join(root, "install.sh");

function runInstall(args: string[], home: string, extraEnv: Record<string, string> = {}): string {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: home,
    ...extraEnv,
  };
  return execFileSync("bash", [script, ...args], {
    cwd: root,
    env,
    encoding: "utf8",
  });
}

describe("install.sh", () => {
  it("passes bash syntax check and prints help", () => {
    execFileSync("bash", ["-n", script], { cwd: root });
    const out = execFileSync("bash", [script, "--help"], { cwd: root, encoding: "utf8" });
    assert.ok(out.includes("--claude"));
    assert.ok(out.includes("--codex"));
    assert.ok(out.includes("--antigravity"));
    assert.ok(out.includes("--copy"));
    assert.ok(out.includes("--uninstall"));
  });

  it("installs into all three tools by default, honors selective flags, --copy, --force, and --uninstall", () => {
    const home = mkdtempSync(join(tmpdir(), "make-no-mistakes-install-test-"));
    try {
      const claude = join(home, ".claude/skills/make-no-mistakes");
      const codex = join(home, ".codex/skills/make-no-mistakes");
      const antigravity = join(home, ".gemini/skills/make-no-mistakes");

      // Default: symlink into all three tool skill directories.
      const outAll = runInstall(["--no-npm"], home);
      assert.ok(outAll.includes("Claude Code"));
      assert.ok(outAll.includes("Codex"));
      assert.ok(outAll.includes("Antigravity"));
      for (const dest of [claude, codex, antigravity]) {
        assert.equal(lstatSync(dest).isSymbolicLink(), true);
        assert.equal(readlinkSync(dest), root);
      }

      // Idempotent second run succeeds cleanly.
      const outAgain = runInstall(["--no-npm"], home);
      assert.ok(outAgain.includes("already linked"));

      // Uninstall only Codex; Claude Code and Antigravity remain.
      runInstall(["--codex", "--uninstall"], home);
      assert.equal(existsSync(codex), false);
      assert.equal(lstatSync(claude).isSymbolicLink(), true);
      assert.equal(lstatSync(antigravity).isSymbolicLink(), true);

      // Uninstall remaining targets.
      runInstall(["--uninstall"], home);
      assert.equal(existsSync(claude), false);
      assert.equal(existsSync(antigravity), false);

      // Refuses to overwrite an existing non-symlink directory without --force.
      mkdirSync(claude, { recursive: true });
      writeFileSync(join(claude, "custom.txt"), "keep", "utf8");
      assert.throws(() => runInstall(["--claude", "--no-npm"], home), /not a symlink/);
      assert.equal(existsSync(join(claude, "custom.txt")), true);

      // Overwrites with --force and --copy, copying SKILL.md and src/server.ts.
      runInstall(["--claude", "--copy", "--force", "--no-npm"], home);
      assert.equal(lstatSync(claude).isSymbolicLink(), false);
      assert.equal(lstatSync(claude).isDirectory(), true);
      assert.equal(existsSync(join(claude, "SKILL.md")), true);
      assert.equal(existsSync(join(claude, "src/server.ts")), true);
      assert.equal(existsSync(join(claude, "custom.txt")), false);

      // Uninstall cleans up copied skill directory cleanly.
      runInstall(["--claude", "--uninstall"], home);
      assert.equal(existsSync(claude), false);

      // Respects custom CLAUDE_CONFIG_DIR / CODEX_HOME / GEMINI_HOME env overrides.
      const customRoot = join(home, "custom-env");
      runInstall(["--no-npm"], home, {
        CLAUDE_CONFIG_DIR: join(customRoot, "claude"),
        CODEX_HOME: join(customRoot, "codex"),
        GEMINI_HOME: join(customRoot, "gemini"),
      });
      assert.equal(readlinkSync(join(customRoot, "claude/skills/make-no-mistakes")), root);
      assert.equal(readlinkSync(join(customRoot, "codex/skills/make-no-mistakes")), root);
      assert.equal(readlinkSync(join(customRoot, "gemini/skills/make-no-mistakes")), root);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
