// Fixture: must fail the inline-style rule (2 findings).
export function badge(label) {
  return `<span class="badge" style="padding: 4px">${label}</span>`;
}

export function paint(element) {
  element.setAttribute("style", "opacity: 0.5");
}
