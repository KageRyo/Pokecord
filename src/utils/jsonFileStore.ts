import { randomUUID } from "node:crypto";
import { chmod, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { ensureDirectory } from "./ensureDirectory.js";

/**
 * Stores one JSON document. Updates run one at a time, so two commands that
 * arrive together cannot overwrite each other, and each write replaces the
 * file in one step, so a crash cannot leave half a document behind.
 */
export class JsonFileStore<T> {
  private queue: Promise<unknown> = Promise.resolve();

  public constructor(
    private readonly filePath: string,
    private readonly parse: (value: unknown) => T
  ) {}

  /** Returns the parsed document. A missing file is read as an empty object. */
  public async read(): Promise<T> {
    try {
      return this.parse(JSON.parse(await readFile(this.filePath, "utf-8")));
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return this.parse({});
      }

      throw error;
    }
  }

  public update(change: (data: T) => void): Promise<void> {
    const result = this.queue.then(async () => {
      const data = await this.read();

      change(data);

      await this.write(data);
    });

    // A failed update must not block the ones after it.
    this.queue = result.catch(() => undefined);

    return result;
  }

  private async write(data: T): Promise<void> {
    await ensureDirectory(path.dirname(this.filePath));

    const temporaryPath = `${this.filePath}.${randomUUID()}.tmp`;

    try {
      await writeFile(temporaryPath, JSON.stringify(data, null, 2), "utf-8");
      const current = await stat(this.filePath).catch(() => undefined);

      if (current) {
        await chmod(temporaryPath, current.mode);
      }

      await rename(temporaryPath, this.filePath);
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw error;
    }
  }
}
