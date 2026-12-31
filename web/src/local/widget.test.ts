import { expect, it } from "vitest";
import type { Motorcycle, Schedule, UserProfile } from "../types";
import { widgetBikes } from "./widget";

const bike = (id: string, currentMileage: number) =>
  ({ id, name: id, currentMileage }) as Motorcycle;
const schedule = (motorcycleId: string, x: Partial<Schedule>) =>
  ({
    id: motorcycleId + x.templateName,
    motorcycleId,
    isActive: true,
    intervalMileage: null,
    intervalDays: null,
    nextDueMileage: null,
    nextDueDate: null,
    ...x,
  }) as Schedule;
const oil = (motorcycleId: string, nextDueMileage: number, isActive = true) =>
  schedule(motorcycleId, {
    templateName: "Oil",
    intervalMileage: 1700,
    nextDueMileage,
    isActive,
  });
const profile = {
  reminderThresholdDays: 7,
  reminderThresholdPercent: 10,
} as UserProfile;
const show = (motorcycles: Motorcycle[], schedules: Schedule[]) =>
  widgetBikes({ motorcycles, schedules, profile }, "2026-12-29").map((b) =>
    [b.id, b.task, b.value, b.unit].filter(Boolean).join(" "),
  );

it("lists the most urgent bike first, and bikes without tasks last", () =>
  expect(
    show(
      [bike("idle", 0), bike("fine", 0), bike("late", 9000)],
      [oil("fine", 1600), oil("late", 8839), oil("idle", 10, false)],
    ),
  ).toEqual(["late Oil 161 km over", "fine Oil 1,600 km left", "idle"]));
it("shows a date for tasks due by date", () =>
  expect(
    show(
      [bike("a", 0)],
      [
        oil("a", 1600),
        schedule("a", {
          templateName: "Registration",
          intervalDays: 365,
          nextDueDate: "2027-01-15",
        }),
      ],
    ),
  ).toEqual([
    "a Registration " +
      new Intl.DateTimeFormat("en-PH", {
        day: "numeric",
        month: "short",
      }).format(new Date("2027-01-15T04:00:00Z")) +
      " 2027",
  ]));
