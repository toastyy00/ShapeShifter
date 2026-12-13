import type { Bot, Context } from "grammy";

export class Notifier<C extends Context = Context> {
  constructor(
    private bot: Bot<C>,
    private allowedUserIds: number[],
  ) {}

  private targets(): number[] {
    return this.allowedUserIds.filter((id) => Number.isInteger(id) && id > 0);
  }

  async broadcast(text: string): Promise<void> {
    const targets = this.targets();
    for (const chatId of targets) {
      try {
        await this.bot.api.sendMessage(chatId, text, { parse_mode: "HTML" });
      } catch {
        // individual delivery failures must not crash the bot
      }
    }
  }

  async notify(text: string): Promise<void> {
    await this.broadcast(text);
  }
}
