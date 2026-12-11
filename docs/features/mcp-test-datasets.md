# MCP test datasets (TCV-7234, TCV-7247, TCV-7248)

An assistant that builds test cases from a written test plan can now add the test
data too. `create_test_dataset` creates a test dataset with its columns and rows and
can link it to a test case in the same call. `link_test_dataset` links an existing
dataset to another test case, and `unlink_test_dataset` removes a dataset from a test
case. `update_test_dataset` (TCV-7247) renames a dataset,
replaces its columns and rows, or both. `get_test_dataset` (TCV-7248) reads a dataset's
columns and rows, by its ID or through the test case it is linked to, and
`list_test_datasets` lists the datasets of a project. The `tc` CLI has the same six
operations (`tc createTestDataset`, `tc linkTestDataset`, `tc unlinkTestDataset`,
`tc updateTestDataset`, `tc getTestDataset`, `tc listTestDatasets`).

## API flow

The tools call existing tc-api endpoints with the caller's API token. No API,
database, permission or UI change was needed.

| Step | Request | Why |
|------|---------|-----|
| Check the case (when a case is given) | `GET /testcases/:id?project=&parse_rs=1` | The case must be in the project and its steps must use a `{{placeholder}}` |
| Check the case's dataset | `GET /testdatasets/getLatest?project=&testcase=` | A case that has another dataset is refused |
| Check the name (create) | `GET /testdatasets?project=&name=&_limit=1` | A name that exists is refused with the ID of its dataset |
| Read the dataset (link) | `GET /testdatasets/:id?project=` | The dataset must be in the project; one of its columns must match a placeholder, and the other placeholders give the warnings |
| Create | `POST /testdatasets` | `testdatasetAdd` permission, `testDataSets` plan feature, `test_datasets` flag |
| Link | `POST /testdatasets/link` | `testdatasetEdit` permission, `testDataSets` plan feature |
| Read the dataset (unlink) | `GET /testdatasets/:id?project=` | The dataset must be in the project and not owned by `tc sync` |
| Check the link (unlink) | `GET /testdatasets/getLatest?project=&testcase=` | The dataset must be linked to the case; tc-api refuses a case in the Trash |
| Unlink | `POST /testdatasets/unlink` | `testdatasetEdit` permission, `testDataSets` plan feature |
| Read the dataset (update) | `GET /testdatasets/:id?project=` | The dataset must be in the project; its stored columns give the column keys |
| Update | `PUT /testdatasets/:id` | `testdatasetEdit` permission, `testDataSets` plan feature |
| Get by ID (TCV-7248) | `GET /testdatasets/:id?project=` | The dataset must be in the project |
| Get through a case (TCV-7248) | `GET /testdatasets/getLatest?project=&testcase=` | tc-api checks that the case is in the project and not in the Trash |
| List (TCV-7248) | `GET /testdatasets?project=&name_contains=&_limit=100&_start=&_sort=id:ASC` | Read page by page until a page has fewer than 100 rows |

The create body uses the web app's format: `parameters` is
`[{key: 1..n, field, deleted: false}]` and each row of `datarows` maps the column
keys to text, for example `{"1": "alice", "2": "secret-1"}`. Numbers, booleans and
null are stored as text (null as an empty string), as the web app stores them.

The update body uses the format of the web app's dataset page (`addNewColumn` and
`removeColumn` in tc-ui-v2 `TestDatasets/common.js`). A column whose name matches a
stored column (case is ignored) keeps its key. A new column takes the next free key.
A stored column that the new table leaves out stays in `parameters` with
`deleted: true`. `datarows` holds the new rows by key. A rename alone sends the stored
`parameters` and `datarows` back, because tc-api refuses an update without them.

## Decisions

- **Columns and rows, not objects.** `columns` holds the names and each row holds
  one value per column, in column order: the shape of a table in a test plan
  document, and the shape `tc sync` uses for Examples tables. A row with the wrong
  number of values, a repeated column name (case is ignored) and a column name
  with braces are refused before any request.
- **The case is checked before the dataset is created.** A refused case leaves no
  dataset behind. When the link fails after the create, the error gives the new
  dataset ID, so the caller can retry with `link_test_dataset` and not make a
  duplicate.
- **A case without a placeholder is refused.** The web app shows the dataset panel
  only for a case whose steps use a parameter, and tc-api removes every dataset
  link from a case that is saved without `{{` in its steps
  (`autoUnlinkStaleDatasets` in `api/testcase/services/Testcase.js`). The check
  reads `steps_parsed`, so placeholders inside reusable steps count.
  `{{secrets.NAME}}` is a project secret, not a column, so it does not count.
- **A case that has another dataset is refused.** `POST /testdatasets/link` stores
  one link and cannot replace a link: on Strapi beta.11 its delete of the old link
  fails with "Undefined binding(s) detected", and the old link stays. The tool
  names the linked dataset instead. Linking the same dataset again succeeds.
- **A case whose placeholders match no column is refused (TCV-7246).** The web app
  offers a dataset to a case only when they share a column name
  (`TestDatasetSelector.js` in tc-ui-v2), and a run of such a case would show every
  placeholder as written. The error lists the placeholders and the columns. With
  `test_case_id`, `create_test_dataset` checks its `columns` before the create, so a
  refused call creates no dataset.
- **Unlink checks the link first.** `POST /testdatasets/unlink` answers
  `status: true` ("Datasets unlinked") when it removes nothing, and it finds the links
  with `includes()`, so a dataset ID sent as text removes nothing either. The tool
  refuses a dataset that `getLatest` does not list for the case, and sends the IDs as
  numbers. The dataset itself stays, and the links of other cases stay.
- **Unlink refuses a dataset that `tc sync` owns.** `tc sync` links the dataset of a
  Scenario Outline again on its next run, and deletes a managed dataset that has no
  link (`api/bdd/services/Bdd.js`). The tool tells the caller to change the Examples
  table instead.
- **Unlink warns about the placeholders that remain.** tc-api does not change the
  steps. A run of the case without a dataset shows each `{{placeholder}}` as written,
  so the tool lists them in `warnings`. A run that already exists keeps the rows it
  copied.
- **Unlink, then link, replaces a dataset.** The link endpoint cannot replace a link,
  so the refusal of `link_test_dataset` for a case with another dataset now names
  `unlink_test_dataset`.
- **Other placeholders without a column are warnings.** The Run screen matches
  `{{name}}` to a column without regard to case and shows an unmatched placeholder
  as written. When at least one placeholder matches, the tools return the others in
  `warnings` and still link.
- **The name check runs first.** tc-api refuses a duplicate name per project (it
  renames a duplicate that starts with "Untitled"). The tool looks the name up
  first and returns the ID of the dataset that has it, so an agent can link that
  dataset. Names are limited to 250 characters, because tc-api shortens longer
  names.
- **Server without test datasets.** When the `test_datasets` flag is off, tc-api
  answers `false` to the create. The tool reports that the server did not create
  the dataset.
- **An update replaces the whole table (TCV-7247).** `columns` and `rows` go
  together, as the dataset page saves them: the rows replace every stored row, and
  a column that is left out is removed. Give only `name` to rename.
- **A removed column stays with `deleted: true`.** This is what the dataset page
  does, and it keeps the stored keys 1..n. The test case page relies on that: it
  gives a column that it adds the key `length + 1` (`mergeAndDisableUnusedColumns`).
  The tool returns each removed column in `warnings`, because steps that still use
  it show its placeholder as written.
- **The dataset's project is checked before the write.** tc-api's update does not
  compare the dataset's project with the `project` of the body, and it writes that
  `project` to the dataset. A member of two projects can move a dataset this way
  (checked locally with `curl`). The tool reads the dataset with the project first,
  refuses a dataset of another project as not found, and sends the dataset's own
  project.
- **tc-api's own refusals are passed on.** A name that another dataset of the
  project has ("Dataset with same name already exists") and a dataset that `tc sync`
  owns ("This test dataset comes from a feature file in Git. Only tc sync can change
  or delete it.") come back as the API's 422 message. Nothing is written.
- **Runs keep their copy.** A test plan run copies the dataset rows when it starts.
  After an update, a run that already exists keeps its rows, and a run that starts
  later uses the new rows. tc-api copies the current rows into an existing execution
  again when its whole result is saved without row results (checked locally with
  `report_test_case_result`), or when the execution moves to a newer case revision
  (`api/executedtestcase/services/Executedtestcase.js`). An edit in the web app has
  the same effect.
- **Reads return the table in the shape the tools take (TCV-7248).** `get_test_dataset`
  returns `columns` and `rows` as `create_test_dataset` and `update_test_dataset` take
  them, so an assistant can read a table, change it and send the whole table back. As
  on the web app's dataset page, a removed column (`deleted: true`) is left out, and a
  row gives the value of each column key. Other keys of a row are not columns: `tc sync`
  keeps the Examples index there (`bdd_example_index`, `bdd_example_name`). Every value
  is text, and an empty cell is an empty string. `isBddManaged` is true for a dataset
  that `tc sync` owns, which `update_test_dataset` cannot change.
- **A dataset of another project counts as not found.** `GET /testdatasets/:id` ignores
  the `project` of the query: it returns a dataset of any project the caller is a
  member of (checked locally). The tool compares the dataset's project, as the update
  does.
- **A test case gives its one dataset.** With `test_case_id`, the tool reads the case's
  links through `getLatest`, as the web app's case page does. A case with no dataset is
  refused with how to add one. The link endpoint keeps one dataset per case, but an
  older link can hold more: such a case is refused with the IDs of its datasets, so the
  caller can get one by ID. tc-api's own refusals are passed on: "Test case not found"
  for a case that is missing, in the Trash or in another project. `getLatest` answers
  no dataset when the company plan has no test datasets.
- **The list has no rows.** `list_test_datasets` returns the ID, name, `isBddManaged`,
  columns and number of rows of each dataset, in ID order; `get_test_dataset` gives the
  rows. It reads every page: the `testdatasets` table is under 2 MB in US production
  (`tc-api/docs/prod-table-sizes.md`). `name_contains` is tc-api's filter, which ignores
  case.
- **Every project member can read.** The read routes have no permission entry, so a
  Viewer can list and get (checked locally). A caller who is not a member of the
  project gets tc-api's 401.

## Files

| File | Role |
|------|------|
| `src/tools/test-datasets/create.ts` | `create_test_dataset`: input checks, name check, create, optional link |
| `src/tools/test-datasets/link.ts` | `link_test_dataset`, the case check, the dataset lookup and the placeholder warnings |
| `src/tools/test-datasets/unlink.ts` | `unlink_test_dataset`: the link check, the `tc sync` check and the write |
| `src/tools/test-datasets/update.ts` | `update_test_dataset`: the column keys, the removed columns and the write |
| `src/tools/test-datasets/get.ts` | `get_test_dataset` and `list_test_datasets` (TCV-7248): the table shape and the case lookup |
| `src/tools/index.ts` | registers the six tools |
| `tests/unit/test-datasets.test.ts` | handler tests against recorded API shapes |
| `tests/integration/test-plan-transports.test.ts` | discovery and the calls through a real stdio client |

## QA

Use a project on a plan with test datasets (Elite or Enterprise).

1. Create a case whose steps use `{{username}}` and `{{password}}`. Call
   `create_test_dataset` with columns `username`, `password`, three rows and the
   case ID. Open the case in the app: the dataset is linked and shows the three
   rows. Open **Test Datasets**: the dataset is listed.
2. Add the case to a test plan and open a run: each row is one iteration, and the
   steps show the row values.
3. Create a second case that uses `{{username}}` and `{{email}}`. Call
   `link_test_dataset` with the dataset ID. Expect one warning for `{{email}}`.
4. Expect refusals with no change for: a dataset name that the project already
   has (the error gives the dataset ID), a case whose steps have no placeholder, a case
   whose placeholders match none of the dataset columns (a case that uses only
   `{{email}}` with this dataset), a case that already has another dataset, a dataset
   or case of another project, a row with too few values, and two columns that differ
   only in case.
5. Call `update_test_dataset` with the dataset ID, columns `username`, `password`,
   `email` and four rows. The dataset page and the case page show three columns and
   four rows. `username` and `password` keep keys 1 and 2; `email` gets key 3.
6. Call it again without `password`. Expect a warning for `password`. The dataset
   page no longer shows the column, and the stored `parameters` keep it with
   `deleted: true`. Add `password` back: it gets key 2 again.
7. Call it with `name` only. The name changes and the table stays the same.
8. Add the case to a test plan, then update the dataset. The run keeps its rows; a
   plan created after the update shows the new rows.
9. Expect a refusal with no change for: a name that another dataset of the project
   has, a dataset of another project, `columns` without `rows`, and a dataset that
   `tc sync` made from a feature file.
10. Call `list_test_datasets` (TCV-7248). Expect the datasets of the project with their
    columns and number of rows, and no dataset of another project. `name_contains`
    with part of a name in other letter case keeps that dataset.
11. Call `get_test_dataset` with the dataset ID, then with the ID of a linked case.
    Both give the columns and rows that the dataset page shows; a removed column is not
    there.
12. Change one row of the result and send `columns` and `rows` to `update_test_dataset`.
    The dataset page shows the change.
13. Expect a refusal for: a case with no dataset (the error says how to add one), an
    unknown case ("Test case not found"), a dataset of another project, and both IDs or
    neither. Nothing is written.
14. Repeat steps 10 and 11 with the token of a Viewer of the project: both work.
15. Call `unlink_test_dataset` with a linked case and its dataset. Expect a warning that
    lists the case's placeholders. The case page shows no dataset; the dataset is still
    on **Test Datasets**, and other cases keep it. A run that already exists keeps its
    rows.
16. Call `link_test_dataset` with another dataset for a case that has one: expect a
    refusal that names `unlink_test_dataset`. Unlink, then link: the case has the new
    dataset.
17. Expect a refusal with no change for: a dataset that is not linked to the case, a
    dataset that `tc sync` made, a case or dataset of another project, and an unknown
    ID.
