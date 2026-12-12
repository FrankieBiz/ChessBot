// Fixture: must pass every rule.
const style = "compact";
export function show(element) {
  element.style.opacity = "1";
  element.classList.add(style);
  return `<span class="badge">${style}</span>`;
}
