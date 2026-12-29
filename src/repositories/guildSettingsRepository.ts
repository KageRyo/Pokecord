import path from "node:path";

import type { AppLocale } from "../i18n/locales.js";
import { defaultLocale, isSupportedLocale } from "../i18n/locales.js";
import { JsonFileStore } from "../utils/jsonFileStore.js";

interface GuildSetting {
  locale: AppLocale;
}

interface GuildSettingsData {
  guilds: Record<string, GuildSetting>;
}

function parseGuildSettings(value: unknown): GuildSettingsData {
  const guilds = (value as Partial<GuildSettingsData>).guilds ?? {};

  return {
    guilds: Object.fromEntries(
      Object.entries(guilds).flatMap(([guildId, setting]) => {
        const locale = setting?.locale;

        if (locale && isSupportedLocale(locale)) {
          return [[guildId, { locale }]];
        }

        return [];
      })
    )
  };
}

export class GuildSettingsRepository {
  private readonly store: JsonFileStore<GuildSettingsData>;

  public constructor(filePath?: string) {
    this.store = new JsonFileStore(
      filePath ?? path.resolve(process.cwd(), "data", "guild-settings.json"),
      parseGuildSettings
    );
  }

  public async getLocale(guildId: string): Promise<AppLocale> {
    const data = await this.store.read();

    return data.guilds[guildId]?.locale ?? defaultLocale;
  }

  public async setLocale(guildId: string, locale: AppLocale): Promise<void> {
    await this.store.update((data) => {
      data.guilds[guildId] = { locale };
    });
  }
}
