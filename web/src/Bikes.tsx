import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bike as BikeIcon, Plus } from "lucide-react";
import { request } from "./api";
import { useApp, useUp, within } from "./app-context";
import { Button } from "./components/ui/button";
import { NewBikeForm } from "./EditForms";
import { bikeFields, bikeValues, type FieldValues } from "./fields";
import { number } from "./format";
import { useRemove } from "./queries";
import { SettingsFields, SettingsRow, SettingsSection } from "./settings";
import { Confirm, Empty, Overlay } from "./ui";
import type { Motorcycle } from "./types";

export function BikeList({ adding }: { adding: boolean }) {
  const { bikes, selectBike } = useApp(),
    up = useUp();
  const add = (
    <Button asChild className="max-md:h-14 max-md:w-full">
      <Link to="/settings/bikes/new" state={within}>
        <Plus />
        Add bike
      </Link>
    </Button>
  );
  return (
    <>
      {bikes.length ? (
        <>
          <SettingsSection page title="Bikes">
            {bikes.map((b) => (
              <SettingsRow
                key={b.id}
                label={b.name}
                detail={
                  [b.year, b.make, b.model].filter(Boolean).join(" ") ||
                  undefined
                }
                value={number(b.currentMileage) + " km"}
                to={"/settings/bikes/" + b.id}
              />
            ))}
          </SettingsSection>
          <div className="mt-4">{add}</div>
        </>
      ) : (
        <Empty icon={BikeIcon} action={add}>
          No bikes yet. Add one to start its maintenance schedule.
        </Empty>
      )}
      {adding && (
        <Overlay title="Add a bike" close={up}>
          {(close) => (
            <NewBikeForm
              added={(bike) => {
                selectBike(bike.id);
                close();
              }}
              close={close}
            />
          )}
        </Overlay>
      )}
    </>
  );
}

export function BikeSettings({ bike }: { bike: Motorcycle }) {
  const qc = useQueryClient(),
    up = useUp(),
    [removing, askRemove] = useState(false);
  const save = async (changed: FieldValues) => {
    await request("/motorcycles/" + bike.id, "PUT", {
      ...bikeValues(bike),
      ...changed,
    });
    await qc.invalidateQueries();
  };
  const remove = useRemove(
    "/motorcycles/" + bike.id,
    "Bike removed. Its history stays in Maintenance.",
    () => {
      askRemove(false);
      up();
    },
  );
  return (
    <>
      <SettingsSection title={bike.name}>
        <SettingsFields
          fields={bikeFields}
          values={bikeValues(bike)}
          save={save}
        />
      </SettingsSection>
      <Button
        variant="ghost"
        className="mt-4 text-destructive max-md:h-12"
        onClick={() => askRemove(true)}
      >
        Remove bike
      </Button>
      <Confirm
        open={removing}
        onOpenChange={askRemove}
        title={"Remove " + bike.name + "?"}
        description="Its schedule and reminders stop. Its history stays in Maintenance, under All bikes."
        action="Remove bike"
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
