/**
 * Values a message fills in for its `{name}` placeholders. A numeric `count`
 * also chooses a plural form unless the lookup is given `plural`.
 */
export type MessageParams = Readonly<Record<string, string | number>>;

/**
 * Text in one message language, by stable key. Back it with a plain catalog
 * (`createMessages` in `@getaster/elements`) or with an existing message
 * library. Interpolation is plain text: the result is never parsed as markup.
 */
export interface Messages {
  /** The BCP 47 language the text is in. */
  readonly language: string;
  /**
   * The text for `key`, with its placeholders filled, or `undefined` when
   * there is none. `plural` is the number that chooses a plural form when
   * `params` carry it as display text, such as a grouped `"1,002"`.
   */
  lookup(key: string, params?: MessageParams, plural?: number): string | undefined;
}

/** Fills `{name}` placeholders; a placeholder with no value is left as written. */
export function fillMessage(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : String(value);
  });
}

/** The text for `key` from `messages`, else `fallback` with its placeholders filled. */
export function messageText(messages: Messages | undefined, key: string, fallback: string, params?: MessageParams, plural?: number): string {
  return messages?.lookup(key, params, plural) ?? fillMessage(fallback, params);
}
