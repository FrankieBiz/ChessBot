// Fixture: must fail the inline-style rule (1 finding): setProperty writes a style attribute.
export function fill(element, fraction) {
  element.style.setProperty("--fill", String(fraction));
}
