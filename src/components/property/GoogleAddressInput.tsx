"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import { CellChip, Input, Linky, Select, cx } from "@/components/ds";
import { useAddressAutocomplete, useResolveAddress } from "@/hooks/useApi";
import { lacksHouseNumber, partsFromTypedLine, streetEdit } from "@/lib/typedAddress";
import { US_STATES } from "@/lib/usStates";
import type { AddressParts } from "@/lib/types";

function makeSessionToken() {
  return `qc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function clean(value: string | null | undefined) {
  return (value ?? "").trim();
}

export function formatAddressParts(parts: AddressParts | null | undefined, fallback = ""): string {
  if (!parts) return fallback.trim();
  const full = clean(parts.full);
  if (full) return full;
  const cityLine = [parts.city, parts.state, parts.zip].map(clean).filter(Boolean).join(" ");
  // The unit rides with the street ("12 Sample Street Apt 4B"), so a line
  // rebuilt from the parts never loses it.
  const streetLine = [parts.street, parts.line2].map(clean).filter(Boolean).join(" ");
  return [streetLine, cityLine].filter(Boolean).join(", ").trim() || fallback.trim();
}

function hasSplitAddress(parts: AddressParts | null | undefined) {
  return Boolean(clean(parts?.street) || clean(parts?.city) || clean(parts?.state) || clean(parts?.zip));
}

function normalize(parts: AddressParts | null | undefined): AddressParts {
  return {
    street: clean(parts?.street) || null,
    line2: clean(parts?.line2) || null,
    city: clean(parts?.city) || null,
    state: clean(parts?.state) || null,
    zip: clean(parts?.zip) || null,
    country_code: clean(parts?.country_code) || "US",
    full: clean(parts?.full) || null,
    latitude: parts?.latitude ?? null,
    longitude: parts?.longitude ?? null,
    provider: parts?.provider ?? null,
    provider_place: parts?.provider_place ?? null,
  };
}

/** Where the list of suggestions sits, measured from where a fixed box is placed from. */
type ListPlace = { top: number; left: number; width: number; maxHeight: number };
const OFF_SCREEN: ListPlace = { top: -9999, left: -9999, width: 0, maxHeight: 260 };

function useDebouncedValue(value: string, ms = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

export function AddressInput({
  value,
  onChange,
  onResolved,
  label = "Property address",
  helperText = "Start typing to search verified address data. If the property does not appear, enter the split address manually.",
  disabled = false,
  showZip = true,
  publicAccess = false,
  acceptTyped = false,
  searchPlaceholder = "Start typing property address...",
}: {
  value: AddressParts | null;
  onChange: (next: AddressParts) => void;
  onResolved?: (next: AddressParts, providerPlace: Record<string, unknown> | null) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
  showZip?: boolean;
  publicAccess?: boolean;
  /**
   * How an address that was typed and not picked from the list is kept when
   * the box is left. It is always kept, and emptying the box clears the
   * address: the box never shows an address the form does not hold.
   *
   * With this set the typed line is kept as one unverified line and the split
   * fields stay closed, for a form that stores the address as a single line.
   * Without it the line is split into street, city, state and ZIP where that
   * is certain (otherwise all of it becomes the street) and the split fields
   * open, for a form that stores the parts.
   */
  acceptTyped?: boolean;
  searchPlaceholder?: string;
}) {
  const [query, setQuery] = useState(() => formatAddressParts(value));
  const [localValue, setLocalValue] = useState<AddressParts>(() => normalize(value));
  const [manualOpen, setManualOpen] = useState(() => hasSplitAddress(value));
  const [menuOpen, setMenuOpen] = useState(false);
  const [sessionToken, setSessionToken] = useState(makeSessionToken);
  const debouncedQuery = useDebouncedValue(query);
  const suggestions = useAddressAutocomplete(debouncedQuery, sessionToken, publicAccess);
  const resolveAddress = useResolveAddress(publicAccess);

  const formattedValue = useMemo(() => formatAddressParts(value), [value]);
  const localFormattedValue = formatAddressParts(localValue);

  useEffect(() => {
    if (formattedValue === localFormattedValue) return;
    setLocalValue(normalize(value));
    setQuery(formattedValue);
  }, [formattedValue, localFormattedValue, value]);

  const updatePart = (key: keyof Pick<AddressParts, "street" | "city" | "state" | "zip">, raw: string) => {
    const next = normalize({
      ...localValue,
      [key]: raw,
      full: null,
      latitude: null,
      longitude: null,
      provider: "manual",
      provider_place: null,
    });
    setLocalValue(next);
    onChange(next);
    setQuery(formatAddressParts(next));
  };

  /** The address a typed line stands for, when it is not an edit of the one already in the box. */
  const typedAddress = (line: string): AddressParts =>
    normalize(acceptTyped ? { full: line, provider: "manual" } : { ...partsFromTypedLine(line), full: line, provider: "manual" });

  const keep = (next: AddressParts, openSplit = false) => {
    setLocalValue(next);
    onChange(next);
    if (openSplit) setManualOpen(true);
  };

  // Hands the form what is in the box when it was typed and not picked, so the
  // box never shows an address the form does not hold. A house number added in
  // front of a picked street keeps the rest of that address; any other line is
  // a new, unverified address; an emptied box clears it.
  const commitTyped = () => {
    if (disabled) return;
    const typed = query.trim();
    const current = formatAddressParts(localValue);
    if (typed === current) return;
    if (!typed) return keep(normalize(null));
    const edited = streetEdit(localValue, current, typed);
    if (edited) return keep(normalize(edited));
    keep(typedAddress(typed), !acceptTyped);
  };

  const openManual = () => {
    const next = normalize(localValue);
    if (!next.street && query.trim()) next.street = query.trim();
    setLocalValue(next);
    onChange(next);
    setManualOpen(true);
    setMenuOpen(false);
  };

  const selectSuggestion = async (placeId: string, fallbackText: string) => {
    // What was typed goes along: a lookup that only knows the street answers
    // without the house number, and the number the person typed must not be lost.
    const resolved = await resolveAddress
      .mutateAsync({ place_id: placeId, address: fallbackText, session_token: sessionToken, typed: query.trim() || null })
      .catch(() => null);
    if (!resolved) {
      // The lookup did not answer. The address that was picked is still the
      // person's address: it is kept, unverified, and not dropped.
      setQuery(fallbackText.trim());
      setMenuOpen(false);
      keep(typedAddress(fallbackText.trim()), !acceptTyped);
      return;
    }
    const next = normalize(resolved.address);
    const formatted = formatAddressParts(next, fallbackText);
    const resolvedNext = {
      ...next,
      full: next.full || formatted,
      provider: resolved.provider,
      provider_place: resolved.provider_place,
    };
    setLocalValue(resolvedNext);
    onChange(resolvedNext);
    onResolved?.(resolvedNext, resolved.provider_place);
    setQuery(formatted);
    setManualOpen(true);
    setMenuOpen(false);
    setSessionToken(makeSessionToken());
  };

  const showSuggestions =
    menuOpen &&
    !disabled &&
    debouncedQuery.trim().length >= 2 &&
    Boolean(suggestions.data?.length);
  const showManualFallback =
    menuOpen &&
    !disabled &&
    debouncedQuery.trim().length >= 3 &&
    !suggestions.isFetching &&
    !suggestions.data?.length;

  // The list is placed against the window, not against the box's card: a card
  // clips what hangs out of it (`.panel` hides its overflow), and the box is
  // often the last thing in one, which left most of the list cut off.
  const listOpen = showSuggestions || showManualFallback;
  const anchor = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<ListPlace>(OFF_SCREEN);
  const position = useCallback(() => {
    const box = anchor.current?.getBoundingClientRect();
    const shown = list.current?.getBoundingClientRect();
    if (!box || !shown) return;
    setPlace((current) => {
      // A fixed box is placed from the window, unless an ancestor is transformed
      // (a dialog that slides in): then from that ancestor. Where the list
      // actually landed tells which, and by how much.
      const originX = shown.left - current.left;
      const originY = shown.top - current.top;
      const below = window.innerHeight - box.bottom - 14;
      const above = box.top - 14;
      const up = below < 150 && above > below;
      const maxHeight = Math.round(Math.max(96, Math.min(260, up ? above : below)));
      const height = Math.min(shown.height, maxHeight);
      const next = {
        top: Math.round((up ? box.top - 6 - height : box.bottom + 6) - originY),
        left: Math.round(box.left - originX),
        width: Math.round(box.width),
        maxHeight,
      };
      const same = next.top === current.top && next.left === current.left && next.width === current.width && next.maxHeight === current.maxHeight;
      return same ? current : next;
    });
  }, []);
  // After every render while it is open: the list's height changes with what is
  // suggested, and one that opens upward is placed by its height. Settles in a
  // pass or two, before anything is painted.
  useLayoutEffect(() => {
    if (listOpen) position();
  });
  useEffect(() => {
    if (!listOpen) return;
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [listOpen, position]);
  const listStyle = { position: "fixed", top: place.top, left: place.left, right: "auto", width: place.width, maxHeight: place.maxHeight, overflowY: "auto" } as const;

  const resolvedByProvider = Boolean(localValue.latitude && localValue.longitude);
  // Only an address with a street to it: a city and state on their own are not one yet.
  const missingNumber = Boolean(clean(localValue.street) || clean(localValue.full)) && lacksHouseNumber(localFormattedValue);

  return (
    <div className="grid g8">
      <label className="grid g4">
        <span className="lbl">{label}</span>
        {/* Bespoke: the anchor for the absolutely-positioned suggestion menu. */}
        <div style={{ position: "relative" }}>
          {/* `.field` is the box; the flex row inside it carries a leading
              search icon and a trailing pending spinner, which is why the
              input is not simply an `<Input>` in a `.row`. */}
          <div ref={anchor} className="field" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="search" size={14} className="sub" />
            <input
              className="grow"
              value={query}
              disabled={disabled}
              onFocus={() => setMenuOpen(true)}
              onBlur={() => {
                window.setTimeout(() => setMenuOpen(false), 150);
                commitTyped();
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                setMenuOpen(true);
              }}
              placeholder={searchPlaceholder}
              // Bespoke: a bare input INSIDE a `.field` shell — the shell owns
              // the border, radius, padding and background, so this one must
              // own none of them.
              style={{ border: 0, padding: 0, background: "transparent", color: "inherit", font: "inherit", outline: "none" }}
            />
            {resolveAddress.isPending ? <span className="spinner" aria-label="Resolving address" role="status" /> : null}
          </div>
          {showSuggestions ? (
            // `.popmenu` is right-anchored and min-width 212; this one spans
            // the input, caps its own height and is placed against the window.
            <div ref={list} className="popmenu" style={listStyle}>
              {suggestions.data?.map((s) => (
                <button
                  key={s.place_id}
                  type="button"
                  className="mi"
                  // An address is read to its end: on a phone it wraps instead of running off the list.
                  style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectSuggestion(s.place_id, s.text)}
                >
                  <b>{s.text}</b>
                  {s.secondary_text ? <small>{s.secondary_text}</small> : null}
                </button>
              ))}
              <button type="button" className="mi" onMouseDown={(e) => e.preventDefault()} onClick={openManual}>
                <b>Enter address manually</b>
              </button>
            </div>
          ) : null}
          {showManualFallback ? (
            <div ref={list} className="popmenu" style={listStyle}>
              <button type="button" className="mi" onMouseDown={(e) => e.preventDefault()} onClick={openManual}>
                <b>Enter address manually</b>
                <small>No address match. Use manual entry for this property.</small>
              </button>
            </div>
          ) : null}
        </div>
      </label>
      <div className="row">
        <CellChip tone={resolvedByProvider ? "ok" : "mut"}>
          {resolvedByProvider
            ? "Address resolved"
            : hasSplitAddress(localValue)
              ? "Manual · Unverified"
              : acceptTyped && clean(localValue.full)
                ? "Typed · Unverified"
                : "Search or enter manually"}
        </CellChip>
        {missingNumber ? (
          <CellChip tone="warn" title="This address has no house number. If the property has one, type it in front of the street.">
            No house number
          </CellChip>
        ) : null}
        {!manualOpen ? <Linky onClick={openManual}>Manual entry</Linky> : null}
      </div>
      {helperText ? <div className="sub">{helperText}</div> : null}
      {manualOpen ? (
        // Four across with ZIP, three without — `.fldgrid` collapses both to
        // two columns and then one as the container narrows.
        <div className={cx("fldgrid", showZip ? "four" : "three")}>
          <label className="grid g4">
            <span className="lbl">Street</span>
            <Input value={localValue.street ?? ""} onChange={(e) => updatePart("street", e.target.value)} />
          </label>
          <label className="grid g4">
            <span className="lbl">City</span>
            <Input value={localValue.city ?? ""} onChange={(e) => updatePart("city", e.target.value)} />
          </label>
          <label className="grid g4">
            <span className="lbl">State</span>
            <Select value={localValue.state ?? ""} onChange={(e) => updatePart("state", e.target.value)}>
              <option value="">State</option>
              {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}
            </Select>
          </label>
          {showZip ? (
            <label className="grid g4">
              <span className="lbl">ZIP</span>
              <Input value={localValue.zip ?? ""} onChange={(e) => updatePart("zip", e.target.value)} inputMode="numeric" />
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// Compatibility export while route modules migrate to the provider-neutral name.
export const GoogleAddressInput = AddressInput;
