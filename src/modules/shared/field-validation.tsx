"use client";

import { useEffect } from "react";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Texto do erro no lugar do balão do navegador, que no celular cobre o campo de baixo e some sozinho. */
export function validationText(field: Pick<Field, "validity" | "validationMessage"> & { type: string; min?: string; max?: string; minLength?: number }): string {
  const { validity, type } = field;
  if (validity.customError) return field.validationMessage;
  if (validity.valueMissing) {
    if (type === "file") return "Escolha um arquivo.";
    if (type === "date") return "Informe a data.";
    return type === "radio" || type === "select-one" ? "Escolha uma opção." : "Preencha este campo.";
  }
  if (validity.typeMismatch) return type === "email" ? "Informe um e-mail válido." : "Confira este campo.";
  if (validity.tooShort) return `Use pelo menos ${field.minLength} caracteres.`;
  if (type === "number") {
    if (validity.rangeUnderflow) return `O mínimo é ${field.min}.`;
    if (validity.rangeOverflow) return `O máximo é ${field.max}.`;
    if (validity.stepMismatch) return "Use um número inteiro.";
    if (validity.badInput) return "Digite só números.";
  }
  if (type === "date") return validity.rangeOverflow ? "Essa data ainda não chegou." : "Confira a data.";
  return "Confira este campo.";
}

const isField = (target: EventTarget | null): target is Field =>
  target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;

/** Elemento depois do qual o erro entra: fora do invólucro que desenha ícone ou "R$" sobre o campo. */
function anchorOf(field: Field): Element {
  if (field.type === "radio") return field.closest("fieldset")?.lastElementChild ?? field;
  if (field.type === "file") return field.parentElement?.lastElementChild ?? field;
  const wrapper = field.parentElement;
  return wrapper && (wrapper.classList.contains("relative") || wrapper.classList.contains("expense-amount")) ? wrapper : field;
}

/** Um grupo de opções dispara um evento por opção; o erro é um só, no primeiro. */
const ownerOf = (field: Field): Field =>
  field.type === "radio" && field.form ? (field.form.querySelector<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(field.name)}"]`) ?? field) : field;

const errors = new WeakMap<Field, HTMLElement>();
let nextId = 0;

function clear(field: Field) {
  const error = errors.get(field);
  if (!error) return;
  errors.delete(field);
  error.remove();
  field.removeAttribute("aria-invalid");
  const rest = (field.getAttribute("aria-describedby") ?? "").split(" ").filter((id) => id && id !== error.id).join(" ");
  if (rest) field.setAttribute("aria-describedby", rest);
  else field.removeAttribute("aria-describedby");
}

function show(field: Field) {
  clear(field);
  const error = document.createElement("p");
  error.id = `campo-erro-${(nextId += 1)}`;
  error.className = "field-error field-error-native";
  error.textContent = validationText(field);
  anchorOf(field).after(error);
  field.setAttribute("aria-invalid", "true");
  field.setAttribute("aria-describedby", [field.getAttribute("aria-describedby"), error.id].filter(Boolean).join(" "));
  errors.set(field, error);
}

/**
 * Troca o balão de validação do navegador por uma mensagem junto do campo, em todos os formulários.
 * As regras continuam nos atributos (`required`, `min`…) e o servidor continua validando tudo.
 */
export function FieldValidation() {
  useEffect(() => {
    let focusing = false;
    const onInvalid = (event: Event) => {
      if (!isField(event.target)) return;
      event.preventDefault(); // sem o balão, e também sem o foco automático: ele é feito abaixo
      const field = ownerOf(event.target);
      show(field);
      if (focusing) return;
      focusing = true;
      for (let details = field.closest("details"); details; details = details.parentElement?.closest("details") ?? null) details.open = true;
      field.focus({ preventScroll: true });
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      (field.closest(".grid") ?? field).scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
      // os outros campos inválidos do mesmo envio chegam no mesmo instante
      setTimeout(() => { focusing = false; });
    };
    const onEdit = (event: Event) => {
      if (!isField(event.target)) return;
      const field = ownerOf(event.target);
      if (!errors.has(field)) return;
      if (field.validity.valid) clear(field);
      else errors.get(field)!.textContent = validationText(field);
    };
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onEdit, true);
    document.addEventListener("change", onEdit, true);
    return () => {
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onEdit, true);
      document.removeEventListener("change", onEdit, true);
    };
  }, []);
  return null;
}
