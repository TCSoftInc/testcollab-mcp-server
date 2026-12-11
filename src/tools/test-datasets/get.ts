// TCV-7248: read test datasets through the existing GET /testdatasets/:id,
// GET /testdatasets/getLatest and GET /testdatasets. Nothing is written.
import { z } from "zod";
import type { TestCollabApiClient } from "../../client/api-client.js";
import { idSchema } from "../test-plans/schemas.js";
import { handleTool, listAll, type ApiRecord } from "../test-plans/shared.js";
import { getDataset, jsonList } from "./link.js";

export const getTestDatasetSchema = z.object({
  project_id: idSchema.optional().describe("Project ID; falls back to the default project"),
  test_dataset_id: idSchema.optional().describe("Test dataset ID, as list_test_datasets returns it"),
  test_case_id: idSchema.optional().describe("Internal test case ID: get the dataset linked to this test case instead"),
}).strict();

export const listTestDatasetsSchema = z.object({
  project_id: idSchema.optional().describe("Project ID; falls back to the default project"),
  name_contains: z.string().trim().min(1).optional().describe("Only datasets whose name contains this text; case is ignored"),
}).strict();

export const getTestDatasetTool = {
  name: "get_test_dataset",
  description: `Get a test dataset with its columns and rows: by test_dataset_id, or the dataset linked to a test case by test_case_id.
columns and rows have the shape that create_test_dataset and update_test_dataset take: each row holds one text value per column, in column order. To change the data, edit them and send the whole table to update_test_dataset.
isBddManaged is true for a dataset that tc sync made from a feature file; only tc sync can change it.`,
};

export const listTestDatasetsTool = {
  name: "list_test_datasets",
  description: `List the test datasets of a project with their ID, name, columns and number of rows. Use get_test_dataset to read the rows.
name_contains keeps the datasets whose name contains the text; case is ignored.`,
};

// The columns and rows as the web app's dataset page shows them: a removed column
// (deleted: true) is left out, and a row gives the value of each column key as text.
// Other keys of a row are not columns (tc sync keeps the Examples index there).
export function describeDataset(dataset: ApiRecord) {
  const columns = jsonList(dataset.parameters).filter(column => column && !column.deleted);
  const rows = jsonList(dataset.datarows).map(row => columns.map(column => {
    const value = row?.[column.key];
    return value == null ? "" : String(value);
  }));
  return {
    id: dataset.id,
    name: dataset.name,
    isBddManaged: Number(dataset.is_bdd_managed) === 1,
    columns: columns.map(column => String(column.field)),
    rowCount: rows.length,
    rows,
  };
}

// tc-api answers { status: false } for a case that is missing, in the Trash or in another
// project, and [] when the company plan has no test datasets.
async function getLinkedDataset(client: TestCollabApiClient, projectId: number, testCaseId: number): Promise<ApiRecord> {
  const linked = await client.request<ApiRecord[]>("GET", `/testdatasets/getLatest?project=${projectId}&testcase=${testCaseId}`);
  const datasets = (Array.isArray(linked) ? linked : []).filter(Boolean);
  if (!datasets.length) {
    throw new Error(`Test case ${testCaseId} has no test dataset. Create one with create_test_dataset and test_case_id, or link one with link_test_dataset.`);
  }
  // The link endpoint keeps one dataset per case, but older links can hold more.
  if (datasets.length > 1) {
    throw new Error(`Test case ${testCaseId} has ${datasets.length} test datasets: ${datasets.map(dataset => `"${dataset.name}" (ID ${dataset.id})`).join(", ")}. Get one with test_dataset_id.`);
  }
  return datasets[0]!;
}

export async function handleGetTestDataset(args: unknown) {
  return handleTool(getTestDatasetSchema, args, async (input, client, projectId) => {
    if (!input.test_dataset_id === !input.test_case_id) throw new Error("Give either test_dataset_id or test_case_id");
    const dataset = input.test_dataset_id
      ? await getDataset(client, projectId, input.test_dataset_id)
      : await getLinkedDataset(client, projectId, input.test_case_id!);
    return { testDataset: describeDataset(dataset) };
  });
}

export async function handleListTestDatasets(args: unknown) {
  return handleTool(listTestDatasetsSchema, args, async (input, client, projectId) => {
    const params: Record<string, string | number> = { project: projectId };
    if (input.name_contains) params.name_contains = input.name_contains;
    const datasets = await listAll(client, "/testdatasets", params);
    return {
      testDatasets: datasets.map(dataset => {
        const { id, name, isBddManaged, columns, rowCount } = describeDataset(dataset);
        return { id, name, isBddManaged, columns, rowCount };
      }),
    };
  });
}
