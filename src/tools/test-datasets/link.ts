// TCV-7234: link a test dataset to a test case through the existing POST /testdatasets/link.
// Every check runs before the write, so a refused link changes nothing.
import { z } from "zod";
import type { TestCollabApiClient } from "../../client/api-client.js";
import { idSchema } from "../test-plans/schemas.js";
import { handleTool, relationId, type ApiRecord } from "../test-plans/shared.js";

// The Run screen replaces {{name}} with the value of the column of that name, ignoring case
// (tc-ui-v2 TestPlans/Run/components/SideTestPanel/Steps.tsx).
const PLACEHOLDER = /\{\{([^}]+)\}\}/g;
// {{secrets.NAME}} names a project secret, not a dataset column (tc-ui-v2 TestDatasets/common.js).
const SECRET_PREFIX = "secrets.";

export const linkTestDatasetSchema = z.object({
  project_id: idSchema.optional().describe("Project ID; falls back to the default project"),
  test_case_id: idSchema.describe("Internal test case ID, not the TC- display number"),
  test_dataset_id: idSchema.describe("Test dataset ID returned by create_test_dataset"),
}).strict();

export const linkTestDatasetTool = {
  name: "link_test_dataset",
  description: `Link an existing test dataset to a test case, for example one dataset that several test cases share.
The test case's steps must use the dataset's columns as {{column}} placeholders. A case whose placeholders match none of the columns is refused. A test case has one dataset, so a case that already has another dataset is refused. To replace it, unlink it with unlink_test_dataset first.
warnings lists placeholders that match no column.`,
};

const key = (name: string) => name.trim().toLowerCase();

// Steps and dataset columns are stored as JSON, sometimes as JSON text.
export function jsonList(raw: unknown): ApiRecord[] {
  let value = raw;
  for (let i = 0; i < 2 && typeof value === "string"; i++) {
    try { value = JSON.parse(value); } catch { return []; }
  }
  return Array.isArray(value) ? value : [];
}

// The {{parameters}} of a case's steps and expected results. steps_parsed holds the steps of
// its reusable steps too.
export function stepParameters(testCase: ApiRecord): string[] {
  const parsed = jsonList(testCase.steps_parsed);
  const names = new Map<string, string>();
  for (const step of parsed.length ? parsed : jsonList(testCase.steps)) {
    for (const text of [step?.step, step?.expected_result ?? step?.expectedResult]) {
      if (typeof text !== "string") continue;
      for (const match of text.matchAll(PLACEHOLDER)) {
        const name = match[1]!.trim();
        if (name && !key(name).startsWith(SECRET_PREFIX) && !names.has(key(name))) names.set(key(name), name);
      }
    }
  }
  return [...names.values()];
}

// tc-api answers 404 for an ID that does not exist or that the caller cannot see.
async function getRecord(client: TestCollabApiClient, path: string, notFound: string): Promise<ApiRecord> {
  try {
    return await client.request<ApiRecord>("GET", path);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("API request failed: 404")) throw new Error(notFound);
    throw error;
  }
}

// TCV-7247: a dataset of another project counts as missing.
export async function getDataset(client: TestCollabApiClient, projectId: number, datasetId: number): Promise<ApiRecord> {
  const notFound = `Test dataset ${datasetId} was not found in project ${projectId}`;
  const dataset = await getRecord(client, `/testdatasets/${datasetId}?project=${projectId}`, notFound);
  if (Number(dataset?.id) !== datasetId || relationId(dataset.project) !== projectId) throw new Error(notFound);
  return dataset;
}

// TCV-7234: a test case of another project counts as missing.
export async function getTestCase(client: TestCollabApiClient, projectId: number, testCaseId: number): Promise<ApiRecord> {
  const notFound = `Test case ${testCaseId} was not found in project ${projectId}`;
  const testCase = await getRecord(client, `/testcases/${testCaseId}?project=${projectId}&parse_rs=1`, notFound);
  if (Number(testCase?.id) !== testCaseId || relationId(testCase.project) !== projectId) throw new Error(notFound);
  return testCase;
}

export function unmatchedWarnings(parameters: string[], columns: string[]): string[] {
  const known = new Set(columns.map(key));
  return parameters.filter(name => !known.has(key(name)))
    .map(name => `The steps use {{${name}}}, but the dataset has no column with that name. A run shows it as written.`);
}

// The web app links a dataset only to a case whose steps use a {{parameter}}, and tc-api
// unlinks every dataset from a case saved without one (autoUnlinkStaleDatasets). The link
// endpoint cannot replace a linked dataset either: it fails while deleting the old link.
// At least one parameter must match one of the dataset's columns. Returns the case's parameters.
export async function checkTestCase(client: TestCollabApiClient, projectId: number, testCaseId: number, columns: string[], datasetId?: number): Promise<string[]> {
  const parameters = stepParameters(await getTestCase(client, projectId, testCaseId));
  if (!parameters.length) {
    throw new Error(`Test case ${testCaseId} has no {{parameter}} in its steps. Write the dataset columns into its steps as placeholders, for example {{username}}, with update_test_case, then link the dataset.`);
  }
  const linked = await client.request<ApiRecord[]>("GET", `/testdatasets/getLatest?project=${projectId}&testcase=${testCaseId}`);
  const other = (Array.isArray(linked) ? linked : []).find(dataset => dataset && Number(dataset.id) !== datasetId);
  if (other) {
    throw new Error(`Test case ${testCaseId} already has test dataset "${other.name}" (ID ${other.id}). A test case has one dataset; unlink that one with unlink_test_dataset first.`);
  }
  // TCV-7246: the web app offers a dataset to a case only when they share a column name
  // (tc-ui-v2 TestDatasets/TestDatasetSelector.js). A run shows a placeholder with no
  // column as written, so a dataset that matches none adds no test data.
  const known = new Set(columns.map(key));
  if (!parameters.some(name => known.has(key(name)))) {
    throw new Error(`Test case ${testCaseId} has no {{parameter}} that matches a dataset column. Its steps use ${parameters.map(name => `{{${name}}}`).join(", ")}, and the dataset has these columns: ${columns.join(", ") || "none"}. Write a dataset column into its steps as a placeholder with update_test_case, or use a dataset whose columns match its placeholders.`);
  }
  return parameters;
}

export async function linkDataset(client: TestCollabApiClient, projectId: number, testCaseId: number, datasetId: number): Promise<void> {
  await client.request("POST", "/testdatasets/link", { project: projectId, testcase: testCaseId, testdataset: [datasetId] });
}

export async function handleLinkTestDataset(args: unknown) {
  return handleTool(linkTestDatasetSchema, args, async (input, client, projectId) => {
    const dataset = await getDataset(client, projectId, input.test_dataset_id);
    const columns = jsonList(dataset.parameters).filter(column => !column.deleted).map(column => String(column.field));
    const parameters = await checkTestCase(client, projectId, input.test_case_id, columns, input.test_dataset_id);
    await linkDataset(client, projectId, input.test_case_id, input.test_dataset_id);
    return {
      testCaseId: input.test_case_id,
      testDataset: { id: input.test_dataset_id, name: dataset.name, columns },
      warnings: unmatchedWarnings(parameters, columns),
    };
  });
}
