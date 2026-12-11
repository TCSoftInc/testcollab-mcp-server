// TCV-7234: unlink a test dataset from a test case through the existing POST /testdatasets/unlink.
// Every check runs before the write, so a refused unlink changes nothing.
import { z } from "zod";
import { idSchema } from "../test-plans/schemas.js";
import { handleTool, type ApiRecord } from "../test-plans/shared.js";
import { getDataset, getTestCase, stepParameters } from "./link.js";

export const unlinkTestDatasetSchema = z.object({
  project_id: idSchema.optional().describe("Project ID; falls back to the default project"),
  test_case_id: idSchema.describe("Internal test case ID, not the TC- display number"),
  test_dataset_id: idSchema.describe("ID of the test dataset that is linked to the test case"),
}).strict();

export const unlinkTestDatasetTool = {
  name: "unlink_test_dataset",
  description: `Unlink a test dataset from a test case. The dataset stays in the project, and other test cases keep their link to it.
To replace the dataset of a case, unlink it, then link the other one with link_test_dataset. A dataset that tc sync made from a feature file is refused.
A run that already exists keeps its rows; a later run runs the case once, without rows. warnings lists the {{placeholders}} that the steps still use.`,
};

export async function handleUnlinkTestDataset(args: unknown) {
  return handleTool(unlinkTestDatasetSchema, args, async (input, client, projectId) => {
    const dataset = await getDataset(client, projectId, input.test_dataset_id);
    // tc sync links the datasets of its Scenario Outlines again on the next sync (tc-api api/bdd/services/Bdd.js).
    if (Number(dataset.is_bdd_managed) === 1) {
      throw new Error(`Test dataset ${input.test_dataset_id} comes from a feature file in Git. Only tc sync can change its links: remove the Examples table from the Scenario Outline instead.`);
    }
    const testCase = await getTestCase(client, projectId, input.test_case_id);
    // getLatest also refuses a case in the Trash, as the unlink endpoint does.
    const linked = await client.request<ApiRecord[]>("GET", `/testdatasets/getLatest?project=${projectId}&testcase=${input.test_case_id}`);
    // tc-api answers success when it removes nothing, so a dataset that is not linked is refused here.
    if (!(Array.isArray(linked) ? linked : []).some(row => Number(row?.id) === input.test_dataset_id)) {
      throw new Error(`Test dataset ${input.test_dataset_id} is not linked to test case ${input.test_case_id}. get_test_dataset with test_case_id gives the dataset of the case.`);
    }
    // tc-api matches the links with includes(), so the IDs go as numbers.
    await client.request("POST", "/testdatasets/unlink", { project: projectId, testcase: input.test_case_id, testdataset: [input.test_dataset_id] });
    const parameters = stepParameters(testCase);
    return {
      testCaseId: input.test_case_id,
      unlinkedTestDataset: { id: input.test_dataset_id, name: dataset.name },
      warnings: parameters.length
        ? [`The steps still use ${parameters.map(name => `{{${name}}}`).join(", ")}. Without a dataset, a run shows them as written. Remove them with update_test_case, or link another dataset with link_test_dataset.`]
        : [],
    };
  });
}
