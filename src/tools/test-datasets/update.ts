// TCV-7247: rename a test dataset and replace its columns and rows through the existing
// PUT /testdatasets/:id, in the format of the web app's dataset page.
import { z } from "zod";
import { idSchema } from "../test-plans/schemas.js";
import { handleTool, type ApiRecord } from "../test-plans/shared.js";
import { MAX_NAME_LENGTH, checkTable, columnSchema, datarow, rowsSchema, type Row } from "./create.js";
import { getDataset, jsonList } from "./link.js";

export const updateTestDatasetSchema = z.object({
  project_id: idSchema.optional().describe("Project ID; falls back to the default project"),
  test_dataset_id: idSchema.describe("Test dataset ID returned by create_test_dataset"),
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH).optional().describe("New dataset name, unique in the project"),
  columns: z.array(columnSchema).min(1).optional().describe("Every column of the new table, given with rows. A column that is left out is removed"),
  rows: rowsSchema.optional().describe("Every row of the new table, one value per column in the order of columns. They replace all stored rows"),
}).strict();

export const updateTestDatasetTool = {
  name: "update_test_dataset",
  // TCV-7248: get_test_dataset returns the table in the shape this tool takes.
  description: `Rename a test dataset, replace its columns and rows, or both.
columns and rows go together and give the whole new table: the rows replace every stored row, and a column that is left out is removed. Give only name to rename the dataset. To change part of the table, read it with get_test_dataset first.
Linked test cases keep the dataset. warnings lists the removed columns: steps that still use one show its {{column}} placeholder as written in a run.`,
};

const nameKey = (name: unknown) => String(name).trim().toLowerCase();

// The format of the web app's dataset page (tc-ui-v2 TestDatasets/common.js): a column keeps
// its key, a new column takes the next free key, and a removed column stays with deleted: true.
function replaceTable(stored: ApiRecord[], columns: string[], rows: Row[]) {
  let lastKey = Math.max(0, ...stored.map(column => Number(column.key) || 0));
  const kept = new Set<ApiRecord>();
  const active: ApiRecord[] = columns.map(field => {
    const column = stored.find(column => nameKey(column.field) === nameKey(field));
    if (!column) return { key: ++lastKey, field, deleted: false };
    kept.add(column);
    return { ...column, field, deleted: false };
  });
  const removed = stored.filter(column => !kept.has(column));
  const keys = active.map(column => column.key);
  const parameters: ApiRecord[] = [...active, ...removed.map(column => ({ ...column, deleted: true }))];
  return {
    parameters,
    datarows: rows.map(row => datarow(row, keys)),
    removed: removed.filter(column => !column.deleted).map(column => String(column.field)),
  };
}

export async function handleUpdateTestDataset(args: unknown) {
  return handleTool(updateTestDatasetSchema, args, async (input, client, projectId) => {
    if (!input.columns !== !input.rows) throw new Error("Give columns and rows together: they replace the whole table");
    if (!input.name && !input.columns) throw new Error("Give a new name, new columns and rows, or both");
    if (input.columns && input.rows) checkTable(input.columns, input.rows);
    const dataset = await getDataset(client, projectId, input.test_dataset_id);
    const name = input.name ?? String(dataset.name);
    // tc-api needs the columns and rows in every update, so a rename sends the stored ones back.
    const table = input.columns && input.rows
      ? replaceTable(jsonList(dataset.parameters), input.columns, input.rows)
      : { parameters: jsonList(dataset.parameters), datarows: jsonList(dataset.datarows), removed: [] };
    // tc-api writes the project of the body to the dataset, so it must stay the dataset's project.
    await client.request("PUT", `/testdatasets/${input.test_dataset_id}`, {
      project: projectId, name, parameters: table.parameters, datarows: table.datarows,
    });
    return {
      testDataset: {
        id: input.test_dataset_id, name,
        columns: table.parameters.filter(column => !column.deleted).map(column => String(column.field)),
        rowCount: table.datarows.length,
      },
      warnings: table.removed.map(field => `Column "${field}" was removed. Steps that still use {{${field}}} show it as written in a run.`),
    };
  });
}
