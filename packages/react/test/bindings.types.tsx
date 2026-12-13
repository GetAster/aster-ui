import { createRef } from "react";
import type { Form as FormElement, Grid as GridElement } from "@getaster/elements";
import { Field, Form, Grid } from "../src/index.ts";

const grid = createRef<GridElement>();
const form = createRef<FormElement>();
<Grid ref={grid} set="Issues" selectable events={{ "selection-change": event => event.detail.keys }} />;
<Form ref={form} events={{ "form-submit": (event, element) => { event.preventDefault(); element.model = event.detail.model; } }} />;
<Field label="Title" value="An issue" events={{ input: (_, element) => element.value }} />;

// @ts-expect-error Grid's selected record is read-only.
<Grid selected={{}} />;
// @ts-expect-error Form accepts a Save feature, not an arbitrary event name.
<Form events={{ submit: () => {} }} />;
