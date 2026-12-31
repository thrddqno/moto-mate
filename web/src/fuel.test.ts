/// <reference types="node" />
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { average, economy } from "./fuel";
import type { FuelFill } from "./types";

type Case = {
  name: string;
  fills: [string, number, number, string, string?][];
  results: (number | string)[];
  average: number | null;
};
const { fuel } = JSON.parse(
  readFileSync("../backend/src/test/resources/rules-cases.json", "utf8"),
) as { fuel: Case[] };
it.each(fuel)("fuel economy: $name", (c) => {
  const fills = c.fills.map(
    ([dateFilled, mileage, litres, tank, missed], i) =>
      ({
        id: String(i),
        dateFilled,
        mileage,
        litres,
        fullTank: tank === "full",
        missedBefore: !!missed,
        createdAt: new Date(i).toISOString(),
      }) as FuelFill,
  );
  const found = economy(fills.toReversed());
  expect(
    fills
      .map((f) => found.get(f.id)!)
      .map((r) => ("km" in r ? r.kmPerLitre : r.reason)),
  ).toEqual(c.results);
  expect(average(found.values())?.kmPerLitre ?? null).toBe(c.average);
});
