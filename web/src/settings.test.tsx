// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { bikeFields, readFields } from "./fields";
import { backFrom, handleBack } from "./local/back";
import { Preferences } from "./Preferences";
import type { UserProfile } from "./types";

let phone = false;
const saved = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ isApp: false, request: saved }));
beforeEach((test) => {
  phone = test.task.name.includes("sheet");
  vi.stubGlobal("matchMedia", () => ({
    // The phone layout, where each field opens a sheet.
    matches: phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  saved.mockReset().mockResolvedValue({});
  const onTheme = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Preferences
          profile={
            {
              reminderThresholdDays: 7,
              reminderThresholdPercent: 10,
            } as UserProfile
          }
          theme="dark"
          onTheme={onTheme}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function edit(value: string) {
  fireEvent.click(screen.getByRole("button", { name: /Days before due/ }));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}
it("saves one setting and leaves the others as they are", async () => {
  edit("14");
  await waitFor(() => expect(screen.queryByRole("spinbutton")).toBeNull());
  expect(saved).toHaveBeenCalledWith("/users/me/notification-settings", "PUT", {
    reminderThresholdDays: 14,
    reminderThresholdPercent: 10,
  });
});
it("keeps what was typed when saving fails", async () => {
  saved.mockRejectedValue(new Error("Could not save"));
  edit("14");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Could not save",
  );
  expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("14");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
});
it("reads empty text as empty and an empty number as missing", () => {
  const form = new FormData();
  form.set("name", "Click");
  form.set("year", "");
  form.set("vin", "");
  expect(readFields(bikeFields, form)).toMatchObject({
    name: "Click",
    vin: "",
    year: undefined,
  });
});
it("goes back up the pages and then out of the app", () => {
  expect(backFrom("/settings/server")).toBe("/settings");
  expect(backFrom("/bikes/a")).toBe("/bikes");
  expect(backFrom("/history")).toBe("/dashboard");
  expect(backFrom("/dashboard")).toBeNull();
});
it("closes an open sheet before leaving its page", async () => {
  const go = vi.fn();
  handleBack(go);
  const { phoneBack } = window as unknown as { phoneBack: () => boolean };
  fireEvent.click(screen.getByRole("button", { name: /Mileage remaining/ }));
  expect(phoneBack()).toBe(true);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(go).not.toHaveBeenCalled();
});
