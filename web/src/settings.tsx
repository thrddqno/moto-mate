import {
  useId,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { within } from "./app-context";
import { useMutation } from "@tanstack/react-query";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./components/ui/button";
import { Input, inputClass } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Switch } from "./components/ui/switch";
import {
  problem,
  readFields,
  type Field,
  type FieldValue,
  type FieldValues,
} from "./fields";
import { ErrorState, FieldError, Overlay, Rows } from "./ui";
import { usePhone } from "./use-phone";

/**
 * The parts every settings page is made of. To add
 * - something to edit: a Field in fields.ts, in a list shown by SettingsFields;
 * - an on/off choice: a SettingsToggleRow;
 * - a page or a fact: a SettingsRow, with or without `to`.
 */
export function SettingsSection({
  title,
  page = false,
  note,
  children,
}: {
  title: string;
  /** All there is on its page, whose heading already says this on phones. */
  page?: boolean;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={
        (page ? "" : "mt-7 ") +
        "min-w-0 md:mt-0 md:overflow-hidden md:rounded-lg md:border md:bg-card"
      }
    >
      <h2
        className={
          "mb-2 flex min-h-11 items-center px-1 md:mb-0 md:min-h-13 md:border-b md:px-4 " +
          (page ? "max-md:hidden" : "")
        }
      >
        {title}
      </h2>
      <Rows>{children}</Rows>
      {note && (
        <p className="px-4 text-sm max-md:mt-2 md:border-t md:py-3">{note}</p>
      )}
    </section>
  );
}

type RowProps = {
  icon?: LucideIcon;
  label: string;
  /** A second line below the label. */
  detail?: ReactNode;
};
const rowClass =
  "flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left md:min-h-14 md:py-2 md:transition-colors md:focus-visible:-outline-offset-2";
function RowText({
  icon: Icon,
  label,
  detail,
  detailId,
}: RowProps & { detailId?: string }) {
  return (
    <>
      {Icon && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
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
  editor,
  children,
  ...text
}: RowProps & {
  value?: ReactNode;
  /** The value needs attention. */
  alert?: boolean;
  /** A path in the app, or a web address. */
  to?: string;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  /** Unfolds below the row; null while folded. */
  editor?: ReactNode;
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
          <ChevronRight
            className={
              "-mr-1 size-5 text-muted-foreground transition-transform md:size-4 " +
              (editor ? "rotate-90" : "")
            }
          />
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
        <Link className={className} to={to} state={within}>
          {content}
        </Link>
      ) : onClick ? (
        <button
          type="button"
          className={className}
          aria-expanded={editor === undefined ? undefined : !!editor}
          onClick={onClick}
        >
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
      {editor}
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
      <label
        className={
          rowClass + " cursor-pointer active:bg-accent md:hover:bg-accent/60"
        }
      >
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
    id = useId(),
    [error, setError] = useState("");
  void icon;
  void show;
  const shared = {
    ...input,
    autoFocus,
    defaultValue: value ?? "",
    "aria-describedby":
      [hint && id, error && id + "-error"].filter(Boolean).join(" ") ||
      undefined,
    "aria-invalid": error ? true : undefined,
    onInput: () => setError(""),
    // Replaces the browser's own bubble, and so its focus too.
    onInvalid: (e: FormEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      e.preventDefault();
      const input = e.currentTarget;
      setError(problem(input));
      if (input.form?.querySelector(":invalid") === input) input.focus();
    },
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
            aria-invalid={shared["aria-invalid"]}
            onInput={shared.onInput}
            onInvalid={shared.onInvalid}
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
      {error && <FieldError id={id + "-error"}>{error}</FieldError>}
      {hint && <p id={id}>{hint}</p>}
    </div>
  );
}

type EditProps = {
  title: string;
  fields: Field[];
  values: FieldValues;
  save: (values: FieldValues) => Promise<unknown>;
  action?: string;
  close: () => void;
};
function EditForm({
  title,
  fields,
  values,
  save,
  action = "Save",
  close,
  inline = false,
}: EditProps & {
  /** Unfolded in a row, instead of in a sheet. */ inline?: boolean;
}) {
  const saving = useMutation({ mutationFn: save });
  return (
    <form
      className={inline ? "gap-3 px-4 pt-1 pb-4 sm:pl-16" : ""}
      onKeyDown={(e) => inline && e.key === "Escape" && close()}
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
      <footer className={inline ? "border-t-0 pt-0" : ""}>
        <Button
          type="button"
          variant="outline"
          size={inline ? "sm" : undefined}
          className="max-md:hidden"
          onClick={close}
        >
          Cancel
        </Button>
        <Button size={inline ? "sm" : undefined} disabled={saving.isPending}>
          {saving.isPending ? "Saving…" : action}
        </Button>
      </footer>
    </form>
  );
}

/** Edits one or a few fields without leaving the page. */
export const EditFieldSheet = (props: EditProps) => (
  <Overlay title={props.title} close={props.close}>
    {(close) => <EditForm {...props} close={close} />}
  </Overlay>
);

/** One row per field, edited in place, or in a sheet on phones. */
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
  const phone = usePhone(),
    [editing, edit] = useState<Field | null>(null),
    row = useRef<HTMLElement>(null);
  const props = editing && {
    title: editing.label,
    fields: [editing],
    values,
    save,
    close: () => edit(null),
  };
  return (
    <>
      {fields.map((f) => {
        const value = String(values[f.name] ?? ""),
          shown = value && f.show ? f.show(value) : value,
          open = !phone && editing?.name === f.name;
        return (
          <SettingsRow
            key={f.name}
            icon={f.icon}
            label={f.label}
            {...(f.type === "notes" && value
              ? { detail: value }
              : { value: shown || "Add" })}
            editor={
              phone
                ? undefined
                : open && (
                    <EditForm
                      {...props!}
                      inline
                      close={() => {
                        edit(null);
                        row.current?.focus();
                      }}
                    />
                  )
            }
            onClick={(e) => {
              row.current = e.currentTarget;
              edit(open ? null : f);
            }}
          />
        );
      })}
      {phone && props && <EditFieldSheet {...props} />}
    </>
  );
}
