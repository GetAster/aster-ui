# Account menu

`AccountMenu` from `@getaster/elements-preview` puts a person's name,
avatar and actions in an app header. Load an Aster theme and the account
menu stylesheet. Set the element's JavaScript properties as shown below.

```ts
import { AccountMenu } from "@getaster/elements-preview";
import "@getaster/elements-preview/styles/account-menu.css";

const account = document.createElement(AccountMenu.tag) as AccountMenu;
account.displayName = "Sam Rivera";
account.context = "Previewing as";
account.items = [
  { label: "Switch preview person", run: openPersonPicker },
  { kind: "link", label: "Authoring", href: authoringUrl },
];
header.append(account);
```

`context` is optional text above the name. Supply `avatarUrl` when you have a
photo. The menu shows initials by default. An empty items array displays the
identity without a button.

Use the same action, link and group entries as [Menu](overlays.md). The app
chooses which entries are available and owns the callbacks, including signing
out or switching the person used for a preview.

For YAML composition, register `compositeElement(AccountMenu)` in the host
registry. Bind `items` to an array supplied by the app's model when it contains
callbacks.
