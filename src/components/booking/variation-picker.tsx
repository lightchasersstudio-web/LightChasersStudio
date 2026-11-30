"use client";

import { CheckIcon } from "lucide-react";
import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";

import { Field, FieldError } from "@/components/ui/field";
import type { Variation } from "@/lib/booking/variations";
import { cn } from "@/lib/utils";
import { formatPeso } from "@/lib/utils/money";

/** The package's options (variations), each with its price and what's included. */
export function VariationPicker<T extends FieldValues, C, O extends FieldValues>({
  control,
  name,
  packageName,
  variations,
}: {
  control: Control<T, C, O>;
  name: Path<T>;
  packageName: string;
  variations: Variation[];
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid} className="mt-8">
          <fieldset className="space-y-3">
            <legend className="font-heading text-xl font-semibold">
              Pick your {packageName} option
            </legend>
            <div role="radiogroup" aria-label="Options" className="grid gap-3 sm:grid-cols-2">
              {variations.map((v) => {
                const checked = field.value === v.id;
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
                      name={field.name}
                      value={v.id}
                      checked={checked}
                      onChange={() => field.onChange(v.id)}
                      ref={field.ref}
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
                    <span className="text-sm font-bold">{formatPeso(v.price_cents)}</span>
                    {v.description && (
                      <span className="text-sm text-muted-foreground">{v.description}</span>
                    )}
                    {v.inclusions.length > 0 && (
                      <ul className="mt-2 space-y-1 text-sm">
                        {v.inclusions.map((item) => (
                          <li key={item} className="flex gap-2">
                            <CheckIcon
                              className="mt-0.5 size-4 shrink-0 text-primary"
                              aria-hidden
                            />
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
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}
