import { asMessage, type Message, type Text } from "./i18n/message";

/** A rule of the business was broken. The message is written for the person using the app. */
export class RuleError extends Error {
  readonly text: Message;
  constructor(text: Text) {
    const message = asMessage(text);
    super(message.key.replace(/\{(\w+)\}/g, (_, name) => {
      const v = message.params[name];
      return typeof v === "object" ? JSON.stringify(v) : String(v);
    }));
    this.text = message;
  }
}
