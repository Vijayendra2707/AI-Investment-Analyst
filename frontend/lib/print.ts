/**
 * Print-friendly export of one analysis: hides everything except the target
 * element and switches to the light theme while the print dialog is open.
 */
export function printElement(element: HTMLElement | null) {
  if (!element) {
    window.print();
    return;
  }
  const root = document.documentElement;
  const wasDark = root.classList.contains("dark");

  // Collapsed <details> sections would print without their content.
  const closed = [...element.querySelectorAll("details:not([open])")] as HTMLDetailsElement[];
  closed.forEach((d) => (d.open = true));

  element.classList.add("af-print-target");
  document.body.classList.add("af-printing");
  root.classList.remove("dark");

  const cleanup = () => {
    element.classList.remove("af-print-target");
    document.body.classList.remove("af-printing");
    closed.forEach((d) => (d.open = false));
    if (wasDark) root.classList.add("dark");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}
