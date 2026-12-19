# List related names in a grid column

Show a to-many relationship as one grid column: the names of a record's child
records, joined into comma-separated text, such as the holdings of each fund as
`Bond fund, Equity fund`. The service joins the names
in the same request that reads the rows, so the column sorts, filters and pages
on the server like any other, and nothing is written into the shared record
store.

## What you need

- Aster UI 0.6.0 or later.
- An [Aster WebData](https://getaster.now/products/aster-webdata/) service with
  `AsterData.concat` (0.8.2 or later), described in its Request
  calculations guide. The packaged mock (`@getaster/mock`) runs the same
  calculations, so the column also works against it.
- Request calculations enabled for the entity set the grid reads. The service's
  metadata then carries `AsterData.RequestCalculations` on that set; without it
  the service refuses the request with 403 and says which setting to enable.
- A collection navigation from the grid's set to the related records, such as
  `holdings` on `Funds`.

## Declare the column

Add a request calculation to the grid's collection, and show its alias as a
column:

```ts
import { defaultView } from "@getaster/elements";

const funds = ctx.collection({
  set: "Funds",
  compute: [{
    alias: "holdingNames",
    title: "Holdings",
    expression: "AsterData.concat(holdings,name)",
    type: "Edm.String",
  }],
  orderBy: [{ field: "name" }],
});

grid.ctx = ctx;
grid.collection = funds;
grid.view = defaultView(funds.type); // the alias is a column, after the set's fields
```

`AsterData.concat(navigation, property)` joins the property of every related
record, ascending by value. `AsterData.concatDistinct` lists each distinct
value once. An optional third argument keeps only the related records that
meet a condition on their own fields, such as
`AsterData.concat(holdings,name,status eq 'open')`.

The alias belongs to this collection only. Read its values through the
collection (`items`, `recordAt` or `record`); the grid already does. Another
collection over the same set keeps its own results, and edits elsewhere
refresh the column from the server.

## What the service decides

- **Separator.** `, ` by default. A `joinString` on the related property in the
  service's model replaces it, and `joinPrefix` and `joinSuffix` wrap each
  value. There is no per-request separator.
- **Empty and null.** Null values are skipped. A record with no related
  records, or only null values, shows an empty cell.
- **Order.** Ascending by the property's own ordering, so numbers sort as
  numbers. The order can't be chosen per request.
- **Sort, filter and paging.** The column sorts both ways and filters with
  `contains`, `eq` and `ne null` through its alias, with paging and counts.
  The service refuses `concat` written directly inside a filter; filter on
  the alias instead.
- **Size.** Results are never cut short. A result too large for the database,
  or a request over the service's row limit, is refused with an error rather
  than truncated.

## Check it

Open the grid against the service and confirm that:

1. Each row lists its related names, and rows without any are empty.
2. Sorting the column orders by the joined text.
3. A filter on the column narrows the rows on the server, and the total count
   follows.
4. Editing a related record's name updates the column after the refresh.

Edit the column like any computed column: it is read-only, and saving a row
never sends it.

## Related

- [Request-local calculated columns](../reference/#class:Collection) in the
  collections reference.
- [Grid](../reference/#class:Grid) columns and capability policy.
