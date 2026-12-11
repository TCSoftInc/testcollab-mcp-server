// TCV-7234: create a test dataset (columns and rows) through the existing POST /testdatasets,
// and optionally link it to a test case.
import { z } from "zod";
import { idSchema } from "../test-plans/schemas.js";
import { handleTool, type ApiRecord } from "../test-plans/shared.js";
import { checkTestCase, linkDataset, unmatchedWarnings } from "./link.js";

// tc-api shortens a longer name (api/testdataset/services/Testdataset.js), so a later
// lookup by the name the caller gave would miss the dataset.
export const MAX_NAME_LENGTH = 250;

export const columnSchema = z.string().trim().min(1)
  .refine(name => !/[{}]/.test(name), "Write a column name without braces: username, not {{username}}");

// TCV-7247: update_test_dataset takes the same table.
export const rowsSchema = z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).min(1);
export type Row = z.infer<typeof rowsSchema>[number];

export const createTestDatasetSchema = z.object({
  project_id: idSchema.optional().describe("Project ID; falls back to the default project"),
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH).describe("Dataset name, unique in the project"),
  columns: z.array(columnSchema).min(1).describe("Column names. A step uses a column as {{name}}; case is ignored"),
  rows: rowsSchema.describe("One array per row, with one value per column in column order"),
  test_case_id: idSchema.optional().describe("Internal test case ID to link the new dataset to; its steps must use the columns as {{column}} placeholders"),
}).strict();

// Refuses a repeated column name (case is ignored) and a row with the wrong number of values.
export function checkTable(columns: string[], rows: Row[]): void {
  const keys = columns.map(column => column.toLowerCase());
  const repeated = columns.find((_column, index) => keys.indexOf(keys[index]!) !== index);
  if (repeated) throw new Error(`Column "${repeated}" appears more than once; column names ignore case`);
  const short = rows.findIndex(row => row.length !== columns.length);
  if (short >= 0) throw new Error(`Each row needs one value per column (${columns.length}); row ${short + 1} has ${rows[short]!.length}`);
}

// The web app's format: a row maps the column keys to its values as text.
export function datarow(row: Row, keys: Array<string | number>): Record<string, string> {
  return Object.fromEntries(row.map((value, index) => [keys[index]!, value === null ? "" : String(value)]));
}

export const createTestDatasetTool = {
  name: "create_test_dataset",
  description: `Create a test dataset (a table of test data) and optionally link it to a test case.
A test case with a dataset runs once per row: each {{column}} placeholder in its steps and expected results shows that row's value. Write the placeholders into the steps first (create_test_case or update_test_case), then create the dataset with test_case_id.
Dataset names are unique in a project, and a test case has one dataset. To give more test cases the same data, link the returned dataset ID with link_test_dataset.
A test case whose placeholders match none of the columns is refused, and no dataset is created.
warnings lists placeholders of the linked case that match no column.`,
};

export async function handleCreateTestDataset(args: unknown) {
  return handleTool(createTestDatasetSchema, args, async (input, client, projectId) => {
    checkTable(input.columns, input.rows);
    // Check the case before the dataset exists, so a refused link leaves nothing behind.
    const parameters = input.test_case_id ? await checkTestCase(client, projectId, input.test_case_id, input.columns) : [];
    const query = new URLSearchParams({ project: String(projectId), name: input.name, _limit: "1" });
    const found = await client.request<ApiRecord[]>("GET", `/testdatasets?${query}`);
    const existing = Array.isArray(found) ? found[0] : undefined;
    if (existing) {
      throw new Error(`Project ${projectId} already has a test dataset named "${existing.name}" (ID ${existing.id}). Link it with link_test_dataset, or use another name.`);
    }
    // The web app's format: each column has a numeric key, and a row maps the keys to text.
    const keys = input.columns.map((_field, index) => index + 1);
    const dataset = await client.request<ApiRecord>("POST", "/testdatasets", {
      project: projectId,
      name: input.name,
      parameters: input.columns.map((field, index) => ({ key: index + 1, field, deleted: false })),
      datarows: input.rows.map(row => datarow(row, keys)),
    });
    // tc-api answers `false` when test datasets are turned off on the server.
    if (!Number(dataset?.id)) throw new Error("TestCollab did not create the test dataset; test datasets may be turned off on this server");
    if (input.test_case_id) {
      try {
        await linkDataset(client, projectId, input.test_case_id, Number(dataset.id));
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Test dataset ${dataset.id} was created, but linking it to test case ${input.test_case_id} failed: ${reason}. Retry with link_test_dataset.`);
      }
    }
    return {
      testDataset: { id: dataset.id, name: dataset.name, columns: input.columns, rowCount: input.rows.length },
      linkedTestCaseId: input.test_case_id ?? null,
      warnings: unmatchedWarnings(parameters, input.columns),
    };
  });
}
