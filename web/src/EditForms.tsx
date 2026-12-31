import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { all, request } from "./api";
import { Button } from "./components/ui/button";
import { Label } from "./components/ui/label";
import {
  bikeFields,
  intervalFields,
  newBikeOdometer,
  readFields,
} from "./fields";
import { FieldInput } from "./settings";
import { ErrorState, FormSelect, Loading } from "./ui";
import type { MaintenanceTemplate, Motorcycle, Schedule } from "./types";

function Form<T>({
  save,
  saved,
  close,
  action,
  children,
}: {
  save: (form: FormData) => Promise<T>;
  saved: (result: T) => void;
  close: () => void;
  action: string;
  children: ReactNode;
}) {
  const qc = useQueryClient(),
    saving = useMutation({
      mutationFn: save,
      onSuccess: async (result) => {
        await qc.invalidateQueries();
        saved(result);
      },
    });
  return (
    <form
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        saving.mutate(new FormData(e.currentTarget));
      }}
    >
      {children}
      {saving.error && (
        <ErrorState
          error={saving.error}
          retry={() => saving.variables && saving.mutate(saving.variables)}
        />
      )}
      <footer>
        <Button
          variant="outline"
          type="button"
          className="max-md:hidden"
          onClick={close}
        >
          Cancel
        </Button>
        <Button disabled={saving.isPending}>
          {saving.isPending ? "Saving…" : action}
        </Button>
      </footer>
    </form>
  );
}

const newBikeFields = bikeFields.flatMap((f) =>
  f.name === "name" ? [f, newBikeOdometer] : [f],
);
export function NewBikeForm({
  added,
  close,
}: {
  added: (bike: Motorcycle) => void;
  close: () => void;
}) {
  return (
    <Form
      save={(form) =>
        request<Motorcycle>(
          "/motorcycles",
          "POST",
          readFields(newBikeFields, form),
        )
      }
      saved={(bike) => {
        toast.success("Bike saved");
        added(bike);
      }}
      close={close}
      action="Save bike"
    >
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {newBikeFields.map((f) => (
          <FieldInput key={f.name} field={f} />
        ))}
      </div>
      <p>New bikes start with a standard maintenance schedule.</p>
    </Form>
  );
}

/** Adds a task to a bike, or changes how often one is due. */
export function TaskForm({
  bikeId,
  task,
  close,
}: {
  bikeId: string;
  task?: Schedule;
  close: () => void;
}) {
  const [type, setType] = useState<string>(task?.intervalType ?? "MILEAGE"),
    templates = useQuery({
      queryKey: ["templates"],
      queryFn: () => all<MaintenanceTemplate>("/templates"),
      enabled: !task,
    });
  return (
    <Form
      save={(form) =>
        request(
          "/motorcycles/" + bikeId + "/schedules" + (task ? "/" + task.id : ""),
          task ? "PUT" : "POST",
          {
            ...(!task && { templateId: String(form.get("templateId")) }),
            intervalType: type,
            intervalMileage:
              type === "DATE" ? null : Number(form.get("intervalMileage")),
            intervalDays:
              type === "MILEAGE" ? null : Number(form.get("intervalDays")),
          },
        )
      }
      saved={() => {
        toast.success(task ? "Task saved" : "Task added");
        close();
      }}
      close={close}
      action={task ? "Save task" : "Add task"}
    >
      {!task &&
        (templates.isPending ? (
          <Loading />
        ) : templates.error ? (
          <ErrorState
            error={new Error("Couldn’t load the list of tasks.")}
            retry={() => templates.refetch()}
          />
        ) : (
          <Label>
            Task
            <FormSelect name="templateId" required>
              <option value="">Choose a task</option>
              {[...new Set(templates.data.map((t) => t.category))].map((c) => (
                <optgroup key={c} label={c[0] + c.slice(1).toLowerCase()}>
                  {templates.data
                    .filter((t) => t.category === c)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </FormSelect>
          </Label>
        ))}
      <Label>
        Counted by
        <FormSelect value={type} onChange={(e) => setType(e.target.value)}>
          <option value="MILEAGE">Distance</option>
          <option value="DATE">Time</option>
          <option value="BOTH">Distance or time, whichever comes first</option>
        </FormSelect>
      </Label>
      {type !== "DATE" && (
        <FieldInput field={intervalFields.km} value={task?.intervalMileage} />
      )}
      {type !== "MILEAGE" && (
        <FieldInput field={intervalFields.days} value={task?.intervalDays} />
      )}
      <p>Check your manual for the interval your bike needs.</p>
    </Form>
  );
}
