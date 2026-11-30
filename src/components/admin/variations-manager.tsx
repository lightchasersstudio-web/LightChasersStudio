"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckIcon, Layers3Icon, Loader2Icon, PencilIcon, PlusIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { ConfirmDelete } from "@/components/admin/confirm-delete";
import { SwitchField, TextAreaField, TextField } from "@/components/admin/form-fields";
import { handleResult } from "@/components/admin/form-utils";
import { moveItem, ReorderButtons } from "@/components/admin/reorder-buttons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { centsToPesoInput, formatPeso } from "@/lib/utils/money";
import { variationSchema, type VariationFormInput } from "@/lib/validations/variations";
import {
  createVariation,
  deleteVariation,
  reorderVariations,
  setVariationActive,
  updateVariation,
} from "@/server/actions/variations";
import type { AdminVariation } from "@/server/queries/services";

const lines = (v: AdminVariation) =>
  Array.isArray(v.inclusions) ? v.inclusions.filter((i) => typeof i === "string") : [];

/**
 * Smaller/cheaper versions of a package (owner request 2026-11-30). Clients pick one on
 * the package page; its price replaces the package price. Everything else (length,
 * deposit, add-ons, contract) stays the package's.
 */
export function VariationsManager({
  serviceId,
  serviceName,
  packageMinutes,
  variations: initial,
}: {
  serviceId: string;
  serviceName: string;
  /** The package's own length (null = start time only), the default for variations. */
  packageMinutes: number | null;
  variations: AdminVariation[];
}) {
  const [variations, setVariations] = useState(initial);
  const [pending, startTransition] = useTransition();
  // null = closed, "new" = adding, otherwise the variation being edited.
  const [editing, setEditing] = useState<AdminVariation | "new" | null>(null);
  // Re-sync when the server sends a fresh list (after refresh()).
  const [prev, setPrev] = useState(initial);
  if (prev !== initial) {
    setPrev(initial);
    setVariations(initial);
  }
  const live = variations.filter((v) => v.is_active);

  function move(from: number, to: number) {
    const next = moveItem(variations, from, to);
    setVariations(next);
    startTransition(async () => {
      const result = await reorderVariations({ serviceId, ids: next.map((v) => v.id) });
      if (!handleResult(result, "")) setVariations(variations);
    });
  }

  function toggle(variation: AdminVariation, isActive: boolean) {
    setVariations((list) =>
      list.map((v) => (v.id === variation.id ? { ...v, is_active: isActive } : v)),
    );
    startTransition(async () => {
      const result = await setVariationActive({ id: variation.id, isActive });
      if (
        !handleResult(
          result,
          isActive ? `${variation.name} is offered.` : `${variation.name} is hidden.`,
        )
      ) {
        setVariations((list) => list.map((v) => (v.id === variation.id ? variation : v)));
      }
    });
  }

  return (
    <section aria-labelledby="variations" className="mt-12">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="variations" className="text-2xl font-semibold">
            Variations
          </h2>
          <p className="mt-1 max-w-prose text-muted-foreground">
            Smaller or cheaper versions of {serviceName}, each with its own price and what&apos;s
            included. Clients pick one on the package page, which shows &ldquo;Starts at&rdquo; the
            cheapest. Each can have its own length and down payment; add-ons and contract stay the
            package&apos;s.
          </p>
          <p className="mt-2 text-sm font-medium">
            {live.length > 0
              ? `Clients pay the variation's price; the package price above isn't used.`
              : "No variations offered: clients book the package at its own price."}
          </p>
        </div>
        <Button variant="outline" onClick={() => setEditing("new")}>
          <PlusIcon aria-hidden />
          New variation
        </Button>
      </div>

      {variations.length === 0 ? (
        <div className="rounded-3xl border border-dashed bg-card p-8 text-center text-muted-foreground">
          <Layers3Icon className="mx-auto size-8 text-terracotta" aria-hidden />
          <p className="mt-3">No variations yet.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {variations.map((variation, index) => {
            const items = lines(variation);
            return (
              <li
                key={variation.id}
                className={cn(
                  "flex flex-col gap-3 rounded-2xl border bg-card p-4 transition-all duration-200 hover:border-terracotta/40 hover:shadow-md sm:flex-row sm:items-center",
                  !variation.is_active && "bg-muted/50",
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {variation.group_name && (
                      <Badge variant="outline">{variation.group_name}</Badge>
                    )}
                    <h3 className="font-heading text-lg font-semibold">{variation.name}</h3>
                    {!variation.is_active && <Badge variant="secondary">Hidden</Badge>}
                  </div>
                  <p className="text-sm">
                    {variation.regular_price_cents != null &&
                      variation.regular_price_cents > variation.price_cents && (
                        <s className="mr-1.5 text-muted-foreground">
                          {formatPeso(variation.regular_price_cents)}
                        </s>
                      )}
                    <span className="font-semibold">{formatPeso(variation.price_cents)}</span>
                    {variation.duration_minutes != null && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {formatDuration(variation.duration_minutes)}
                      </span>
                    )}
                    {variation.deposit_percent != null && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {variation.deposit_percent}% down payment
                      </span>
                    )}
                    {variation.description && (
                      <span className="text-muted-foreground"> · {variation.description}</span>
                    )}
                  </p>
                  {items.length > 0 && (
                    <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      {items.map((item) => (
                        <span key={item} className="inline-flex items-center gap-1">
                          <CheckIcon className="size-3 text-primary" aria-hidden />
                          {item}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 border-t pt-3 sm:border-0 sm:pt-0">
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <Switch
                      checked={variation.is_active}
                      onCheckedChange={(v) => toggle(variation, v)}
                      disabled={pending}
                      aria-label={`Offer ${variation.name}`}
                    />
                    <span className="sm:sr-only">Offered</span>
                  </label>
                  <div className="flex items-center">
                    <ReorderButtons
                      index={index}
                      count={variations.length}
                      name={variation.name}
                      disabled={pending}
                      onMove={move}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Edit ${variation.name}`}
                      onClick={() => setEditing(variation)}
                    >
                      <PencilIcon aria-hidden />
                    </Button>
                    <ConfirmDelete
                      label={`Delete ${variation.name}`}
                      title={`Delete “${variation.name}”?`}
                      description="Bookings already made with it keep its name and price. To stop offering it for now, switch it off instead."
                      onConfirm={async () =>
                        handleResult(
                          await deleteVariation({ id: variation.id }),
                          "Variation deleted.",
                        )
                      }
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
          {editing !== null && (
            <VariationForm
              key={editing === "new" ? "new" : editing.id}
              serviceId={serviceId}
              packageMinutes={packageMinutes}
              variation={editing === "new" ? undefined : editing}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function VariationForm({
  serviceId,
  packageMinutes,
  variation,
  onDone,
}: {
  serviceId: string;
  packageMinutes: number | null;
  variation?: AdminVariation;
  onDone: () => void;
}) {
  const packageHours = packageMinutes != null ? String(packageMinutes / 60) : null;
  const form = useForm<VariationFormInput, unknown, z.output<typeof variationSchema>>({
    resolver: zodResolver(variationSchema),
    defaultValues: variation
      ? {
          serviceId,
          name: variation.name,
          description: variation.description ?? "",
          price: centsToPesoInput(variation.price_cents),
          regularPrice:
            variation.regular_price_cents != null
              ? centsToPesoInput(variation.regular_price_cents)
              : "",
          lengthHours:
            variation.duration_minutes != null ? String(variation.duration_minutes / 60) : "",
          depositPercent:
            variation.deposit_percent != null ? String(variation.deposit_percent) : "",
          groupName: variation.group_name ?? "",
          inclusions: lines(variation).join("\n"),
          isActive: variation.is_active,
        }
      : {
          serviceId,
          name: "",
          description: "",
          price: "",
          regularPrice: "",
          lengthHours: "",
          depositPercent: "",
          groupName: "",
          inclusions: "",
          isActive: true,
        },
  });

  async function onSubmit() {
    const values = form.getValues();
    const saved = variation
      ? handleResult(await updateVariation(variation.id, values), "Variation saved.", form)
      : handleResult(await createVariation(values), "Variation added.", form);
    if (saved) onDone();
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-5">
      <DialogHeader>
        <DialogTitle>{variation ? "Edit variation" : "New variation"}</DialogTitle>
        <DialogDescription>
          Price changes apply to new bookings only. Existing bookings keep what they were booked at.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <TextField
          control={form.control}
          name="name"
          label="Name"
          maxLength={80}
          placeholder="e.g. Basic, 2 hours, Up to 8 people"
        />
        <TextField
          control={form.control}
          name="groupName"
          label="Group (optional)"
          maxLength={60}
          placeholder="e.g. Photo only, Video only, Photo & Video"
          description="Clients first pick a group, then an option in it. Leave empty if this package has no groups."
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            control={form.control}
            name="price"
            label="Price (before VAT)"
            prefix="₱"
            inputMode="decimal"
          />
          <TextField
            control={form.control}
            name="regularPrice"
            label="Regular price (optional)"
            prefix="₱"
            inputMode="decimal"
            description="For a sale: shown crossed out next to the price."
          />
          <TextField
            control={form.control}
            name="lengthHours"
            label="Length in hours (optional)"
            inputMode="decimal"
            placeholder={packageHours ?? "e.g. 2"}
            description={
              packageHours
                ? `Empty = the package's ${packageHours} h. Sets how long the calendar is blocked.`
                : "Empty = start time only, like the package. Sets how long the calendar is blocked."
            }
          />
          <TextField
            control={form.control}
            name="depositPercent"
            label="Down payment % (optional)"
            inputMode="numeric"
            placeholder="e.g. 20"
            description="Empty = the package's usual down payment."
          />
        </div>
        <TextAreaField
          control={form.control}
          name="description"
          label="Short description (optional)"
          rows={2}
          maxLength={300}
          description="A line on who it's for, shown on its card."
        />
        <TextAreaField
          control={form.control}
          name="inclusions"
          label="What's included"
          rows={5}
          description="One item per line, e.g. “1 photographer”, “80+ edited photos”."
        />
        <SwitchField
          control={form.control}
          name="isActive"
          label="Offer to clients"
          description="Switch off to hide it without deleting it."
        />
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <Loader2Icon className="animate-spin" aria-hidden />}
          {variation ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}
