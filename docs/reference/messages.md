# Messages

Aster's own text, such as toolbar buttons, empty states, hints, accessible
names and announcements, can be shown in the language a person chooses. A page
scope carries a [[object:Messages]] lookup. Elements read their text through
it and keep their built-in English for any key it doesn't have. A component's
own `labels` property, set by the host, still wins in every language.

The lookup is one small interface, so it can be backed by an existing message
library such as i18next or FormatJS, or by plain catalogs through
[[staticMethod:createMessages]]. Application text can use the same lookup, so
one language switch covers both.

Messages change words only. Dates and numbers follow
[[attr:PageScope.regional]], which is set independently, so a person can read
English labels with German number formats. Field titles and other metadata
text come from the service and keep its language.

```ts
import { PageScope } from "@getaster/data";
import { createMessages, provideScope } from "@getaster/elements";
import { signal } from "@preact/signals-core";

const language = signal("de");
const text = createMessages({
  language,
  defaultLanguage: "en",
  async load(tag, signal) {
    const response = await fetch(`/messages/${tag}.json`, { signal });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`Could not load ${tag} (${response.status})`);
    return response.json();
  },
});
provideScope(app, new PageScope(undefined, { messages: text.messages }));

language.value = "pl"; // grids, forms and dialogs switch once Polish has loaded
```

Return `undefined` for a catalog you do not ship. Throw on a service failure so the current language stays visible. Call `text.dispose()` when the page no longer needs this lookup.

To translate Aster, start from [[staticMethod:asterMessages]], which returns every
built-in key with its English text.

## object:Messages

Text in one message language, by stable key, from `@getaster/data`.

## attr:Messages.language

The BCP 47 language the text is in.

## method:Messages.lookup

- `key`: a stable message key, such as `aster.grid.sort`.
- `params`: values for `{name}` placeholders. A numeric `count` also chooses a
  plural form.
- `plural`: pass the original number when `count` is formatted for display. For example, `messages.lookup("aster.grid.rows", { count: "1,002" }, 1002)` selects the form for 1002 and displays “1,002”.

Returns the text with its placeholders filled, or `undefined` when there is none,
in which case the caller keeps its own text. Interpolation is plain text and is
never parsed as markup.

```ts
// An adapter for plain text keys without plural forms.
const messages: Messages = {
  language: i18n.language,
  lookup: (key, params) => (i18n.exists(key) ? i18n.t(key, params) : undefined),
};
```

## type:MessageParams

`Readonly<Record<string, string | number>>`: values for a message's `{name}`
placeholders.

## staticMethod:fillMessage

Fills a template's `{name}` placeholders from `params`; a placeholder with no
value is left as written.

```ts
fillMessage("{count} rows", { count: 3 }); // "3 rows"
```

## staticMethod:messageText

The text for `key` from `messages`, else `fallback` with its placeholders filled.
Use this for your own text so it follows the same language switch. As with `lookup`, you can pass the original number after `params` to choose a plural form.

```ts
import { messageText } from "@getaster/data";
import { scopeOf } from "@getaster/elements";

messageText(scopeOf(element)?.messages?.value, "app.files", "{count} files", { count });
```

## staticMethod:createMessages

Message catalogs for a page scope. Returns a [[object:MessageSettings]] whose
`messages` signal is provided as [[attr:PageScope.messages]].

- `options.language`: a signal of the chosen language tag. A change loads that
  language.
- `options.defaultLanguage`: the app's fallback language.
- `options.load(tag, signal)`: the [[type:MessageCatalog]] for one tag, or
  `undefined` when the app has none. It may return a promise; `signal` aborts
  when the language changes first.
- `options.onMissing(key, language)` (optional): called once per key and
  language when no catalog of the chosen language has the key, for development
  diagnostics. For a request for `de-AT`, the callback reports `de` if only the German catalog loaded. If neither loaded, it reports `de-AT`.

For `de-AT` with a default of `en-GB`, each key is looked up in `de-AT`, `de`, `en-GB` and finally `en`. If the key is missing from all four, the element keeps its built-in text.
Plural forms are chosen with `Intl.PluralRules` for the language the text is in.

The page switches once all the catalog requests finish. If you switch again while they load, the page ignores the earlier responses. A failed request leaves the current text in place and sets `error`.

## object:MessageOptions

The options of [[staticMethod:createMessages]].

## object:MessageSettings

- `messages`: a `ReadonlySignal<Messages>`. Its `language` is the most specific
  tag a catalog was found for, such as `de` when `de-AT` was asked for and only
  `de` exists, or the default language.
- `loading`: whether a language is still loading.
- `error`: the last load's failure, until a load succeeds.
- `dispose()`: stops following the language signal and cancels pending loads.

## type:MessageCatalog

One language's text by key: a string with `{name}` placeholders, or a
[[object:PluralMessage]].

```json
{
  "aster.grid.sort": "Sortieren",
  "aster.grid.row": "1 Zeile",
  "aster.grid.rows": { "one": "{count} Zeile", "other": "{count} Zeilen" }
}
```

## object:PluralMessage

Plural forms keyed by `Intl.PluralRules` category: `zero`, `one`, `two`, `few`
and `many` are optional, `other` is required. The catalog that supplies the translation determines the plural rules. For example, if a French page falls back to English for “0 files”, the English rule applies. The lookup uses `plural` first, then `count`. Without either, it uses `other`.

```ts
{ one: "{count} plik", few: "{count} pliki", many: "{count} plików", other: "{count} pliku" }
```

## staticMethod:asterMessages

Every built-in message by key, in English: the source catalog for translating
Aster. Keys start with `aster.` and the component, such as `aster.grid.sort`,
`aster.field.optional` or `aster.dialog.close`. Where English chooses between a
singular and a plural key, such as `aster.grid.row` and `aster.grid.rows`,
translate both keys. The grid uses `aster.grid.row` for exactly one row. Supply the other counts as plural forms of `aster.grid.rows`. The tile grid does the same with `aster.tileGrid.record` and `aster.tileGrid.recordCount`; a grid's own [[attr:TileGrid.labels]] win over both.

## staticMethod:defineMessages

- `prefix`: the keys' prefix, such as `aster.conversation`.
- `defaults`: the English text by key.

Registers a component's text and returns a [[object:MessageTable]] that reads
it from the page's messages. For components built on Aster that should
translate the same way as Aster's own; registered keys appear in
[[staticMethod:asterMessages]].

## object:MessageTable

- `text(element, key, params)`: the text in `element`'s page scope; reading it
  inside a render follows a language change.
- `in(messages, key, params)`: the text from a given lookup.
- `defaults`: the English text by key.

## staticMethod:messagesOf

The [[object:Messages]] of an element's page scope, or `undefined`. Reading it
inside a render follows a language change.

## constant:CRITERIA_MESSAGES

The English text, under `aster.criteria`, that `describeCriteria` uses to
describe a filter in words. Pass a page's messages as its third argument to
describe it in that language.
