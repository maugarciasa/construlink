"use client";

import { chooseTheme, useThemeChoice, type ThemeChoice as Choice } from "./theme";

const OPTIONS: { value: Choice; label: string }[] = [
  { value: "system", label: "Do aparelho" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
];

export function ThemeChoice() {
  const choice = useThemeChoice();
  return (
    <fieldset>
      <legend className="sr-only">Tema</legend>
      <div className="choice-row">
        {OPTIONS.map(({ value, label }) => (
          <label className="choice-pill" key={value}>
            <input checked={choice === value} className="sr-only" name="theme" onChange={() => chooseTheme(value)} type="radio" value={value} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
