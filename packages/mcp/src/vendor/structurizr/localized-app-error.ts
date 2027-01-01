import { enMessages } from "@/locales/en";
import { formatMessage } from "@/locales/messages";

/** В Node нет словаря интерфейса: сразу кладёт в message английский текст. */
export class LocalizedAppError extends Error {
  constructor(
    public messageKey: string,
    public messageParams: Record<string, string | number> = {},
  ) {
    super(formatMessage((enMessages as Record<string, string>)[messageKey] ?? messageKey, messageParams));
    this.name = "LocalizedAppError";
  }
}
