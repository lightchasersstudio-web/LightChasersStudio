"use client";

import { CheckIcon, ClockIcon } from "lucide-react";
import { useState } from "react";
import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";

import { Field, FieldError } from "@/components/ui/field";
import { onSale, variationGroups, type Variation } from "@/lib/booking/variations";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { formatPeso } from "@/lib/utils/money";

/**
 * The package's options (variations), each with its price, length and what's
 * included. When options have groups (e.g. Sports: Photo only / Video only /
 * Photo & Video), clients choose the group first, then an option in it.
 */
export function VariationPicker<T extends FieldValues, C, O extends FieldValues>({
  control,
  name,
  packageName,
  packageMinutes,
  variations,
  onPicked,
}: {
  control: Control<T, C, O>;
  name: Path<T>;
  packageName: string;
  /** The package's own length, shown for options without their own. */
  packageMinutes: number | null;
  variations: Variation[];
  /** Called with the newly picked option, before it's saved in the form. */
  onPicked?: (variation: Variation) => void;
}) {
  const groups = variationGroups(variations);
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid} className="mt-8">
          <Picker
            packageName={packageName}
            packageMinutes={packageMinutes}
            variations={variations}
            groups={groups}
            value={typeof field.value === "string" ? field.value : ""}
            fieldName={field.name}
            inputRef={field.ref}
            onChange={(v) => {
              onPicked?.(v);
              field.onChange(v.id);
            }}
          />
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}

function Picker({
  packageName,
  packageMinutes,
  variations,
  groups,
  value,
  fieldName,
  inputRef,
  onChange,
}: {
  packageName: string;
  packageMinutes: number | null;
  variations: Variation[];
  groups: string[];
  value: string;
  fieldName: string;
  inputRef: (el: HTMLInputElement | null) => void;
  onChange: (v: Variation) => void;
}) {
  // The group shown: the chosen option's, else the first one.
  const chosenGroup = variations.find((v) => v.id === value)?.group_name ?? null;
  const [group, setGroup] = useState<string | null>(chosenGroup ?? groups[0] ?? null);
  // Options without a group always show; grouped ones only under their group.
  const shown = groups.length
    ? variations.filter((v) => v.group_name === null || v.group_name === group)
    : variations;

  return (
    <fieldset className="space-y-4">
      <legend className="font-heading text-xl font-semibold">Pick your {packageName} option</legend>

      {groups.length > 1 && (
        <div role="radiogroup" aria-label="Coverage" className="flex flex-wrap gap-2">
          {groups.map((g) => {
            const checked = g === group;
            return (
              <label
                key={g}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold transition-colors",
                  "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  checked
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card hover:border-primary",
                )}
              >
                <input
                  type="radio"
                  name={`${fieldName}-group`}
                  value={g}
                  checked={checked}
                  onChange={() => setGroup(g)}
                  className="sr-only"
                />
                {g}
              </label>
            );
          })}
        </div>
      )}

      <div role="radiogroup" aria-label="Options" className="grid gap-3 sm:grid-cols-2">
        {shown.map((v, i) => {
          const checked = value === v.id;
          const minutes = v.duration_minutes ?? packageMinutes;
          return (
            <label
              key={v.id}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-2xl border bg-card p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary hover:shadow-md",
                "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                checked && "border-primary bg-accent/50 ring-1 ring-primary",
              )}
            >
              <input
                type="radio"
                name={fieldName}
                value={v.id}
                checked={checked}
                onChange={() => onChange(v)}
                ref={i === 0 ? inputRef : undefined}
                className="sr-only"
              />
              <span className="flex items-start justify-between gap-2">
                <span className="font-heading text-lg font-semibold">{v.name}</span>
                {checked && (
                  <span className="grid size-6 shrink-0 animate-in place-items-center rounded-full bg-primary text-primary-foreground duration-300 zoom-in-50">
                    <CheckIcon className="size-4" aria-hidden />
                  </span>
                )}
              </span>
              <span className="flex flex-wrap items-center gap-x-3 text-sm">
                <span>
                  {onSale(v) && (
                    <s className="mr-1.5 text-muted-foreground">
                      <span className="sr-only">Was </span>
                      {formatPeso(v.regular_price_cents!)}
                    </s>
                  )}
                  <span className={cn("font-bold", onSale(v) && "text-terracotta-ink")}>
                    {onSale(v) && <span className="sr-only">Now </span>}
                    {formatPeso(v.price_cents)}
                  </span>
                </span>
                {minutes != null && (
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <ClockIcon className="size-3.5" aria-hidden />
                    {formatDuration(minutes)}
                  </span>
                )}
              </span>
              {v.description && (
                <span className="text-sm text-muted-foreground">{v.description}</span>
              )}
              {v.inclusions.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {v.inclusions.map((item) => (
                    <li key={item} className="flex gap-2">
                      <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
