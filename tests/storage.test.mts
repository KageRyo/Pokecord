import assert from "node:assert/strict";
import { chmod, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

process.env.DISCORD_TOKEN = "test-token";
process.env.DISCORD_CLIENT_ID = "test-client";
process.env.POCK_HISTORY_MAX_PER_GUILD = "50";

const { PockHistoryRepository } = await import("../src/repositories/pockHistoryRepository.js");
const { GuildSettingsRepository } = await import("../src/repositories/guildSettingsRepository.js");
const { PockService } = await import("../src/services/pockService.js");

let directory: string;

before(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "pokecord-test-"));
});

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

function pock(guildId: string, actorUserId: string) {
  return {
    guildId,
    actorUserId,
    actorDisplayName: actorUserId,
    channelId: "channel",
    targetUserId: "target",
    targetDisplayName: "target"
  };
}

test("keeps every pock that arrives at the same time", async () => {
  const filePath = path.join(directory, "concurrent.json");
  await writeFile(filePath, '{"records":[]}');
  const service = new PockService(new PockHistoryRepository(filePath));

  await Promise.all(Array.from({ length: 20 }, (_, index) => service.createPock(pock("guild", `user-${index}`))));

  const saved = JSON.parse(await readFile(filePath, "utf-8")) as { records: { actorUserId: string }[] };
  assert.equal(new Set(saved.records.map((record) => record.actorUserId)).size, 20);
  assert.deepEqual((await readdir(directory)).filter((name) => name.endsWith(".tmp")), []);
});

test("keeps language changes from two servers at the same time", async () => {
  const filePath = path.join(directory, "settings.json");
  await writeFile(filePath, '{"guilds":{}}');
  const repository = new GuildSettingsRepository(filePath);

  await Promise.all([repository.setLocale("one", "ja"), repository.setLocale("two", "zh-TW")]);

  assert.equal(await repository.getLocale("one"), "ja");
  assert.equal(await repository.getLocale("two"), "zh-TW");
});

test("does not share records between two empty stores", async () => {
  const used = new PockService(new PockHistoryRepository(path.join(directory, "used.json")));
  const empty = new PockHistoryRepository(path.join(directory, "empty.json"));

  await used.createPock(pock("guild", "user"));

  assert.deepEqual(await empty.findRecentByGuild("guild", 10), []);
});

test("trims one server without dropping another server's records", async () => {
  const repository = new PockHistoryRepository(path.join(directory, "trim.json"));
  const service = new PockService(repository);

  await service.createPock(pock("quiet", "user"));
  for (let index = 0; index < 51; index += 1) {
    await service.createPock(pock("busy", `user-${index}`));
  }

  assert.equal((await repository.findRecentByGuild("busy", 100)).length, 50);
  assert.equal((await repository.findRecentByGuild("quiet", 100)).length, 1);
});

test("keeps the permissions of an existing file", { skip: process.platform === "win32" }, async () => {
  const filePath = path.join(directory, "private.json");
  await writeFile(filePath, '{"records":[]}');
  await chmod(filePath, 0o600);

  await new PockService(new PockHistoryRepository(filePath)).createPock(pock("guild", "user"));

  assert.equal((await stat(filePath)).mode & 0o777, 0o600);
});

test("leaves an unreadable history file untouched and works again once it is repaired", async () => {
  const filePath = path.join(directory, "broken.json");
  const service = new PockService(new PockHistoryRepository(filePath));
  await writeFile(filePath, '{"records":[{"id"');

  await assert.rejects(service.createPock(pock("guild", "user")), SyntaxError);
  assert.equal(await readFile(filePath, "utf-8"), '{"records":[{"id"');

  await writeFile(filePath, '{"records":[]}');
  await service.createPock(pock("guild", "user"));
});
