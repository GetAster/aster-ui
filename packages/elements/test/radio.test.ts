import { describe, expect, test } from "bun:test";
import { radioOptions, validateRadioChoiceDetails, validateRadioChoices, validateRadioConfig } from "../src/radio/config.ts";

const roles = [{ value: "viewer", label: "Viewer" }, { value: "editor", label: "Editor" }, { value: "owner" }];

describe("radio options", () => {
  test("come from the allowed values, labelled as a select labels them", () => {
    expect(radioOptions("role", roles, false, undefined, undefined)).toEqual([
      { value: "viewer", label: "Viewer" }, { value: "editor", label: "Editor" }, { value: "owner", label: "owner" },
    ]);
  });

  test("details change only the values they name", () => {
    expect(radioOptions("role", roles, false, undefined, { editor: { description: "Changes records." }, owner: { label: "Owner", disabled: true } })).toEqual([
      { value: "viewer", label: "Viewer" },
      { value: "editor", label: "Editor", description: "Changes records." },
      { value: "owner", label: "Owner", disabled: true },
    ]);
  });

  test("a nullable field starts with None, which no detail key reaches", () => {
    const allowed = [{ value: "null", label: "Null text" }, { value: "set", label: "Set" }];
    const options = radioOptions("marker", allowed, true, undefined, { null: { description: "The word null." } });
    expect(options).toEqual([
      { value: null, label: "None", none: true },
      { value: "null", label: "Null text", description: "The word null." },
      { value: "set", label: "Set" },
    ]);
  });

  test("choices replace the allowed values and the None option outright", () => {
    const choices = [{ value: 1, label: "One", description: "Just one" }];
    expect(radioOptions("count", roles, true, choices, undefined)).toBe(choices);
  });

  test("mistakes are refused by name", () => {
    expect(() => radioOptions("role", roles, false, [{ value: "a", label: "A" }], { viewer: {} })).toThrow("role takes choices or choiceDetails, not both");
    expect(() => radioOptions("role", roles, false, undefined, { admin: { description: "x" } })).toThrow('choiceDetails["admin"] matches no option of role');
    expect(() => radioOptions("name", undefined, false, undefined, undefined)).toThrow("name has no allowed values; give the radio group its choices");
  });
});

describe("radio validators", () => {
  test("accept the plain-data forms", () => {
    expect(() => validateRadioConfig({ choiceDetails: { viewer: { label: "Reader", description: "Reads.", disabled: false } }, appearance: "cards" })).not.toThrow();
    expect(() => validateRadioConfig({ choices: [{ value: null, label: "Unset" }, { value: 2, label: "Two", disabled: true }] })).not.toThrow();
  });

  test("reject each mistake with its path", () => {
    const fails = (value: unknown) => { try { validateRadioConfig(value); return ""; } catch (e) { return (e as Error).message; } };
    expect(fails({ choices: [], choiceDetails: {} })).toBe("radio takes choices or choiceDetails, not both");
    expect(fails({ appearance: "tiles" })).toBe('radio.appearance must be "list" or "cards"');
    expect(fails({ columns: 2 })).toBe("radio.columns is not a radio setting; use choices, choiceDetails or appearance");
    expect(fails({ choices: [{ value: Number.NaN, label: "x" }] })).toBe("radio.choices[0].value must be text, a finite number, true, false or null");
    expect(fails({ choices: [{ value: "a" }] })).toBe("radio.choices[0].label must be text");
    expect(fails({ choices: [{ value: "a", label: "A", hint: "h" }] })).toBe("radio.choices[0].hint is not an option setting; use value, label, description or disabled");
    expect(fails({ choiceDetails: { a: { disabled: "yes" } } })).toBe('radio.choiceDetails["a"].disabled must be true or false');
    expect(fails({ choiceDetails: { a: { value: "b" } } })).toBe('radio.choiceDetails["a"].value is not an option detail; use label, description or disabled');
    expect(() => validateRadioChoices("viewer")).toThrow("choices must be a list of options");
    expect(() => validateRadioChoices([{ value: "a", label: "A" }, { value: "b", label: "B" }, { value: "a", label: "Again" }])).toThrow("choices[2].value repeats choices[0].value");
    expect(() => validateRadioChoices([{ value: null, label: "Unset" }, { value: "null", label: "Null text" }])).not.toThrow();
    // eslint-disable-next-line no-sparse-arrays
    expect(() => validateRadioChoices([{ value: "a", label: "A" }, , { value: "b", label: "B" }])).toThrow("choices[1] is missing; a list of options can't have holes");
    expect(() => validateRadioChoiceDetails([])).toThrow("choiceDetails must map raw values to option details");
  });
});
