import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe.skipIf(process.platform === "win32")("prefer-path", () => {
  let home: string;
  let bin: string;
  let managed: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "setup-bun-"));
    bin = join(home, "runner bin");
    managed = join(home, ".bun", "bin");
    mkdirSync(bin);
    symlinkSync(process.execPath, join(bin, "bun"));
    symlinkSync("bun", join(bin, "bunx"));
    // Keep fallback tests offline and isolate the action's PATH changes.
    mkdirSync(managed, { recursive: true });
    symlinkSync(process.execPath, join(managed, "bun"));
  });

  afterEach(() => rmSync(home, { recursive: true, force: true }));

  function setup(preferPath = true) {
    return execFileSync(
      process.execPath,
      [join(import.meta.dir, "../src/index.ts")],
      {
        cwd: home,
        encoding: "utf8",
        env: {
          HOME: home,
          PATH: bin,
          "INPUT_BUN-VERSION": Bun.version,
          "INPUT_PREFER-PATH": String(preferPath),
          "INPUT_NO-CACHE": "true",
        },
      },
    );
  }

  it("reuses a matching installation without changing PATH or creating bunx", () => {
    const output = setup();
    expect(output).toContain(`name=bun-path::${bin}/bun`);
    expect(output).toContain("name=cache-hit::true");
    expect(output).not.toContain("::add-path::");
    expect(existsSync(join(managed, "bunx"))).toBe(false);
  });

  it("ignores PATH unless enabled", () => {
    expect(setup(false)).toContain(`name=bun-path::${managed}/bun`);
  });

  it("falls back when bunx is missing", () => {
    unlinkSync(join(bin, "bunx"));
    expect(setup()).toContain(`name=bun-path::${managed}/bun`);
    expect(existsSync(join(bin, "bunx"))).toBe(false);
  });

  it("falls back when bunx points to a different executable", () => {
    unlinkSync(join(bin, "bunx"));
    symlinkSync("/bin/sh", join(bin, "bunx"));
    expect(setup()).toContain(`name=bun-path::${managed}/bun`);
  });

  it("falls back when the version differs", () => {
    unlinkSync(join(bin, "bun"));
    writeFileSync(join(bin, "bun"), "#!/bin/sh\necho 0.0.1\n", { mode: 0o755 });
    expect(setup()).toContain(`name=bun-path::${managed}/bun`);
  });
});
