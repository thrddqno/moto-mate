import {
  Bike,
  CalendarClock,
  CalendarDays,
  Factory,
  Fingerprint,
  Gauge,
  NotebookText,
  RectangleEllipsis,
  Tag,
  type LucideIcon,
} from "lucide-react";
import type { InputHTMLAttributes } from "react";
import { today } from "./format";
import type { Motorcycle } from "./types";

/** Something people can edit. Forms, settings rows and edit sheets are all built from lists of these. */
export type Field = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "password" | "notes";
  icon?: LucideIcon;
  /** Explains the field below its input. */
  hint?: string;
  /** How a settings row shows the value, if not as it is. */
  show?: (value: string) => string;
  /** Takes the full width of a two-column form. */
  wide?: boolean;
} & Pick<
  InputHTMLAttributes<HTMLInputElement>,
  | "required"
  | "min"
  | "max"
  | "step"
  | "maxLength"
  | "placeholder"
  | "inputMode"
  | "autoCapitalize"
  | "autoCorrect"
  | "autoComplete"
>;
export type FieldValue = string | number | null | undefined;
export type FieldValues = Record<string, FieldValue>;

/** Reads the fields back from a submitted form. An empty number is left out. */
export const readFields = (fields: Field[], form: FormData): FieldValues =>
  Object.fromEntries(
    fields.map(({ name, type }) => {
      const text = String(form.get(name) ?? "");
      return [name, type !== "number" ? text : text ? Number(text) : undefined];
    }),
  );

/** What is wrong with an input, in the same words in every browser. */
export function problem(input: HTMLInputElement | HTMLTextAreaElement) {
  const v = input.validity,
    { min, max } = input as HTMLInputElement;
  return v.valueMissing
    ? "This field is required."
    : v.badInput
      ? "Enter a number."
      : v.rangeUnderflow
        ? "Enter " + min + " or more."
        : v.rangeOverflow
          ? input.type === "date"
            ? "Choose today or an earlier date."
            : "Enter " + max + " or less."
          : input.validationMessage;
}

export const bikeFields: Field[] = [
  {
    name: "name",
    label: "Nickname",
    icon: Tag,
    required: true,
    maxLength: 255,
    wide: true,
  },
  { name: "make", label: "Make", icon: Factory, maxLength: 100 },
  { name: "model", label: "Model", icon: Bike, maxLength: 100 },
  {
    name: "year",
    label: "Year",
    type: "number",
    icon: CalendarDays,
    min: 1900,
    max: 2100,
  },
  {
    name: "licensePlate",
    label: "Plate",
    icon: RectangleEllipsis,
    maxLength: 50,
    autoCapitalize: "characters",
  },
  {
    name: "vin",
    label: "VIN",
    icon: Fingerprint,
    maxLength: 50,
    autoCapitalize: "characters",
    autoCorrect: "off",
    wide: true,
  },
  {
    name: "notes",
    label: "Notes",
    type: "notes",
    icon: NotebookText,
    wide: true,
  },
];
/** A bike's details as its forms and the API take them. */
export const bikeValues = (b: Motorcycle): FieldValues => ({
  name: b.name,
  make: b.make ?? "",
  model: b.model ?? "",
  year: b.year ?? undefined,
  licensePlate: b.licensePlate ?? "",
  vin: b.vin ?? "",
  notes: b.notes ?? "",
});
export const newBikeOdometer: Field = {
  name: "currentMileage",
  label: "Odometer (km)",
  type: "number",
  required: true,
  min: 0,
  wide: true,
};
export const reminderFields: Field[] = [
  {
    name: "reminderThresholdDays",
    label: "Days before due",
    type: "number",
    icon: CalendarClock,
    required: true,
    min: 1,
    max: 30,
    hint: "Tasks counted by time are due soon this many days before, from 1 to 30.",
    show: (v) => v + (v === "1" ? " day" : " days"),
  },
  {
    name: "reminderThresholdPercent",
    label: "Distance left",
    type: "number",
    icon: Gauge,
    required: true,
    min: 1,
    max: 50,
    hint: "Tasks counted by distance are due soon when this much of their interval is left, from 1 to 50.",
    show: (v) => v + "%",
  },
];
export const odometerFields: Field[] = [
  {
    name: "mileage",
    label: "Odometer (km)",
    type: "number",
    required: true,
    min: 0,
  },
  {
    name: "dateRead",
    label: "Date",
    type: "date",
    required: true,
    get max() {
      return today();
    },
  },
];
export const fuelFields = {
  mileage: {
    name: "mileage",
    label: "Odometer (km)",
    type: "number",
    required: true,
    min: 0,
  },
  litres: {
    name: "litres",
    label: "Litres",
    type: "number",
    required: true,
    min: 0.001,
    max: 9999,
    step: "0.001",
    inputMode: "decimal",
  },
  paid: {
    name: "paid",
    label: "Paid (₱)",
    type: "number",
    min: 0,
    step: "0.01",
    inputMode: "decimal",
  },
  dateFilled: {
    name: "dateFilled",
    label: "Date",
    type: "date",
    required: true,
    get max() {
      return today();
    },
  },
  notes: { name: "notes", label: "Notes", type: "notes" },
} satisfies Record<string, Field>;
export const visitFields = {
  dateOfService: {
    name: "dateOfService",
    label: "Date",
    type: "date",
    required: true,
    get max() {
      return today();
    },
  },
  mileage: {
    name: "mileage",
    label: "Odometer (km)",
    type: "number",
    required: true,
    min: 0,
  },
  total: {
    name: "total",
    label: "Total cost (₱)",
    type: "number",
    min: 0,
    step: "0.01",
    inputMode: "decimal",
  },
  cost: {
    name: "cost",
    label: "Cost (₱)",
    type: "number",
    min: 0,
    step: "0.01",
    inputMode: "decimal",
  },
  notes: { name: "notes", label: "Notes", type: "notes" },
} satisfies Record<string, Field>;
export const intervalFields = {
  km: {
    name: "intervalMileage",
    label: "Every (km)",
    type: "number",
    required: true,
    min: 1,
  },
  days: {
    name: "intervalDays",
    label: "Every (days)",
    type: "number",
    required: true,
    min: 1,
  },
} satisfies Record<string, Field>;
