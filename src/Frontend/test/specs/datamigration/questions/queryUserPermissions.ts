import { screen } from "@testing-library/vue";

export async function queryPermissionRows(area: string) {
  const table = await screen.findByRole("table");
  const rows = [...table.querySelectorAll("tbody tr")];
  const start = rows.findIndex((row) => row.querySelector(".area-cell")?.textContent?.trim() === area);
  if (start < 0) {
    return null;
  }

  const span = Number(rows[start].querySelector(".area-cell")!.getAttribute("rowspan"));
  return rows.slice(start, start + span).map((row) => ({
    capability: row.querySelector(".cap-col")!.textContent!.trim(),
    allowed: row.querySelector(".status-col svg")?.getAttribute("aria-label") === "Allowed",
  }));
}

export async function queryPermissionAreas() {
  const table = await screen.findByRole("table");
  return [...table.querySelectorAll(".area-cell")].map((cell) => cell.textContent!.trim());
}
