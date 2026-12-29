import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./components/ui/button";
import { Input, inputClass } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Switch } from "./components/ui/switch";
import {
  readFields,
  type Field,
  type FieldValue,
  type FieldValues,
} from "./fields";
import { ErrorState, Overlay, Rows, Section } from "./ui";

/**
 * The parts every settings page is made of. To add
 * - something to edit: a Field in fields.ts, in a list shown by SettingsFields;
 * - an on/off choice: a SettingsToggleRow;
 * - a page or a fact: a SettingsRow, with or without `to`.
 */
export function SettingsSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Section title={title}>
      <Rows>{children}</Rows>
      {note && <p className="mt-2 px-4 text-sm">{note}</p>}
    </Section>
  );
}

type RowProps = {
  icon?: LucideIcon;
  label: string;
  /** A second line below the label. */
  detail?: ReactNode;
};
const rowClass = "flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left";
function RowText({
  icon: Icon,
  label,
  detail,
  detailId,
}: RowProps & { detailId?: string }) {
  return (
    <>
      {Icon && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
          <Icon className="size-[18px]" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {detail && (
          <span
            id={detailId}
            className="block break-words text-sm text-muted-foreground"
          >
            {detail}
          </span>
        )}
      </span>
    </>
  );
}

/** Opens a page (`to`) or something else (`onClick`); with neither, it only states a value. */
export function SettingsRow({
  value,
  alert = false,
  to,
  onClick,
  children,
  ...text
}: RowProps & {
  value?: ReactNode;
  /** The value needs attention. */
  alert?: boolean;
  /** A path in the app, or a web address. */
  to?: string;
  onClick?: () => void;
  /** Shown at the end, such as a button. */
  children?: ReactNode;
}) {
  const content = (
      <>
        <RowText {...text} />
        {value != null && (
          <span
            className={
              "max-w-[55%] shrink-0 truncate text-right " +
              (alert ? "font-medium text-destructive" : "text-muted-foreground")
            }
          >
            {value}
          </span>
        )}
        {children}
        {(to || onClick) && (
          <ChevronRight className="-mr-1 size-5 text-muted-foreground" />
        )}
      </>
    ),
    className = rowClass + " hover:bg-accent/60 active:bg-accent";
  return (
    <li className="bg-card">
      {to?.startsWith("https:") ? (
        <a className={className} href={to} target="_blank" rel="noreferrer">
          {content}
        </a>
      ) : to ? (
        <Link className={className} to={to}>
          {content}
        </Link>
      ) : onClick ? (
        <button type="button" className={className} onClick={onClick}>
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
    </li>
  );
}

export function SettingsToggleRow({
  checked,
  onChange,
  disabled,
  ...text
}: RowProps & {
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <li className="bg-card">
      <label className={rowClass + " cursor-pointer active:bg-accent"}>
        <RowText {...text} detailId={id} />
        <Switch
          aria-label={text.label}
          aria-describedby={text.detail ? id : undefined}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onChange}
        />
      </label>
    </li>
  );
}

export function FieldInput({
  field,
  value,
  autoFocus,
  titled,
}: {
  field: Field;
  value?: FieldValue;
  autoFocus?: boolean;
  /** The label is already on screen, as the sheet's title. */
  titled?: boolean;
}) {
  const { label, hint, type = "text", icon, show, wide, ...input } = field,
    id = useId();
  void icon;
  void show;
  const shared = {
    ...input,
    autoFocus,
    defaultValue: value ?? "",
    "aria-describedby": hint ? id : undefined,
  };
  return (
    <div
      className={"grid content-start gap-2 " + (wide ? "col-span-full" : "")}
    >
      <Label>
        <span className={titled ? "sr-only" : ""}>{label}</span>
        {type === "notes" ? (
          // Grows with its text, from the height of any other field.
          <textarea
            name={shared.name}
            autoFocus={autoFocus}
            defaultValue={shared.defaultValue}
            aria-describedby={shared["aria-describedby"]}
            className={
              inputClass +
              " h-auto min-h-9 max-h-48 resize-none field-sizing-content leading-normal max-md:py-2.5 md:py-1.5"
            }
          />
        ) : (
          <Input
            type={type}
            inputMode={type === "number" ? "numeric" : undefined}
            {...shared}
          />
        )}
      </Label>
      {hint && <p id={id}>{hint}</p>}
    </div>
  );
}

/** Edits one or a few fields without leaving the page. */
export function EditFieldSheet({
  title,
  fields,
  values,
  save,
  action = "Save",
  close,
}: {
  title: string;
  fields: Field[];
  values: FieldValues;
  save: (values: FieldValues) => Promise<unknown>;
  action?: string;
  close: () => void;
}) {
  const saving = useMutation({ mutationFn: save });
  return (
    <Overlay title={title} close={close}>
      {(close) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saving.mutate(readFields(fields, new FormData(e.currentTarget)), {
              onSuccess: () => {
                toast.success("Saved");
                close();
              },
            });
          }}
        >
          {fields.map((f, i) => (
            <FieldInput
              key={f.name}
              field={f}
              value={values[f.name]}
              autoFocus={i === 0}
              titled={f.label === title}
            />
          ))}
          {saving.error && (
            <ErrorState
              error={saving.error}
              retry={() => saving.variables && saving.mutate(saving.variables)}
            />
          )}
          <footer>
            <Button disabled={saving.isPending}>
              {saving.isPending ? "Saving…" : action}
            </Button>
          </footer>
        </form>
      )}
    </Overlay>
  );
}

/** One row per field, each opening its own sheet. */
export function SettingsFields({
  fields,
  values,
  save,
}: {
  fields: Field[];
  values: FieldValues;
  /** Receives only the field that was edited. */
  save: (values: FieldValues) => Promise<unknown>;
}) {
  const [editing, edit] = useState<Field | null>(null);
  return (
    <>
      {fields.map((f) => {
        const value = String(values[f.name] ?? ""),
          shown = value && f.show ? f.show(value) : value;
        return (
          <SettingsRow
            key={f.name}
            icon={f.icon}
            label={f.label}
            {...(f.type === "notes" && value
              ? { detail: value }
              : { value: shown || "Add" })}
            onClick={() => edit(f)}
          />
        );
      })}
      {editing && (
        <EditFieldSheet
          title={editing.label}
          fields={[editing]}
          values={values}
          save={save}
          close={() => edit(null)}
        />
      )}
    </>
  );
}
