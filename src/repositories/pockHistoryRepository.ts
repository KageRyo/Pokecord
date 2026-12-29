import path from "node:path";

import type { PockRecord } from "../domain/pockRecord.js";
import { appConfig } from "../config.js";
import { JsonFileStore } from "../utils/jsonFileStore.js";

interface PockHistoryData {
  records: PockRecord[];
}

export class PockHistoryRepository {
  private readonly store: JsonFileStore<PockHistoryData>;

  public constructor(filePath?: string) {
    this.store = new JsonFileStore(
      filePath ?? path.resolve(process.cwd(), "data", "pock-history.json"),
      (value) => {
        const { records } = value as Partial<PockHistoryData>;

        return { records: Array.isArray(records) ? records : [] };
      }
    );
  }

  public async add(record: PockRecord): Promise<void> {
    await this.store.update((data) => {
      data.records.push(record);
      data.records = this.trimToRecentPerGuild(data.records, record.guildId, appConfig.maxPockHistoryPerGuild);
    });
  }

  public async findRecentByGuild(guildId: string, limit: number): Promise<PockRecord[]> {
    const data = await this.store.read();

    return data.records
      .filter((record) => record.guildId === guildId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, limit);
  }

  private trimToRecentPerGuild(records: PockRecord[], guildId: string, limit: number): PockRecord[] {
    const recordsForOtherGuilds = records.filter((record) => record.guildId !== guildId);
    const recentRecordsForGuild = records
      .filter((record) => record.guildId === guildId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, limit);

    return [...recordsForOtherGuilds, ...recentRecordsForGuild];
  }
}
