export type EditableOwnerField = "first_name" | "last_name" | "ownership_pct" | "email" | "phone";

export type OwnerFieldValidation = {
  value: string | number | null;
  error: string | null;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type OwnerName = { first_name: string; last_name: string };

// Compare whole values only. Keep the person's spelling, script and punctuation.
const PLACEHOLDERS = new Set([
  "ultraflex", "ultraflexapplicant", "applicant", "borrower", "owner", "businessowner", "business",
  "customer", "client", "signer", "guarantor", "test", "testing", "dummy", "placeholder",
  "unknown", "none", "null", "notprovided", "notavailable", "firstname", "lastname", "fullname",
  "yourname", "name", "solicitante", "prestatario", "propietario", "representante", "desconocido",
  "prueba", "nombre", "apellido", "sinnombre", "sinapellido", "asdf", "asdfgh", "asdfghjkl",
  "qwerty", "qwertyuiop", "abc", "xyz", "loremipsum", "testuser", "firstnamelastname",
]);
const GENERIC_WORDS = new Set([
  ...PLACEHOLDERS, "sample", "loan", "application", "contact", "user", "company", "representative", "primary",
  "secondary", "authorized", "co", "first", "middle", "last", "your", "legal", "new", "main", "street",
  "small", "funding", "commercial", "qualified", "capital", "term", "ez", "ultra", "flex", "missing",
  "pending", "del", "de", "la", "el", "prestamo", "solicitud", "negocio", "empresa", "principal",
  "credito", "aval", "cliente", "sin", "datos",
]);

export function isPlaceholderName(value: string) {
  const text = value.normalize("NFKC").trim().toLowerCase();
  const normalized = text.normalize("NFKD").replace(/\p{M}/gu, "");
  const words = normalized.match(/\p{L}+/gu) ?? [];
  const key = words.join("");
  return !key || /@|:\/\/|www\.|\p{Nd}/u.test(text)
    || /^n\s*\/\s*a$/.test(text) || /^([a-z])\1{2,}$/.test(key)
    || /(?:^|[\s,])(?:llc|inc|corp|ltd|llp)\.?$/.test(text)
    || PLACEHOLDERS.has(key) || words.some((word) => word === "ultraflex" || word === "applicant" || word === "solicitante")
    || (words.length > 1 && words.every((part) => GENERIC_WORDS.has(part)));
}

/** A file label may identify the product while the applicant is still unnamed. */
export function principalName(value?: string | null) {
  return value && !/^ultra[\s-]*flex\s+applicant$/i.test(value.trim()) ? value : "";
}

export function ownerNameErrors(owner: OwnerName) {
  const first = validateOwnerField("first_name", owner.first_name ?? "").error;
  const last = validateOwnerField("last_name", owner.last_name ?? "").error;
  if (!first && !last && isPlaceholderName(owner.first_name.trim() + " " + owner.last_name.trim())) {
    return { first_name: "Enter the owner's first name.", last_name: "Enter the owner's last name." };
  }
  return { first_name: first, last_name: last };
}

export function needsOwnerName(owner: OwnerName) {
  const errors = ownerNameErrors(owner);
  return Boolean(errors.first_name || errors.last_name);
}

// Older records can contain a system label in one or both fields. Never send
// an automatic correction or discard the valid half of an imported name.
export function editableOwnerName(owner: OwnerName): OwnerName {
  const errors = ownerNameErrors(owner);
  return { first_name: errors.first_name ? "" : owner.first_name, last_name: errors.last_name ? "" : owner.last_name };
}

export function validateOwnerField(field: EditableOwnerField, raw: string): OwnerFieldValidation {
  const trimmed = raw.trim();
  if (field === "first_name" || field === "last_name") {
    const label = field === "first_name" ? "First" : "Last";
    if (!trimmed) return { value: null, error: label + " name is required." };
    if (isPlaceholderName(trimmed)) return { value: null, error: "Enter the owner's " + label.toLowerCase() + " name as shown on their ID." };
    return { value: trimmed, error: null };
  }
  if (field === "ownership_pct") {
    if (!trimmed) return { value: null, error: "Ownership percentage is required." };
    const value = Number(trimmed);
    return Number.isFinite(value) && value >= 0 && value <= 100
      ? { value, error: null }
      : { value: null, error: "Ownership percentage must be between 0 and 100." };
  }
  if (field === "email") {
    return !trimmed || EMAIL_PATTERN.test(trimmed)
      ? { value: trimmed || null, error: null }
      : { value: null, error: "Enter a valid personal email address or leave it blank." };
  }
  return { value: trimmed || null, error: null };
}
