/** A step that asks the deploy gate before a build ships. CI keeps the gate URL and token in secrets named CLEARANCE_URL and CLEARANCE_TOKEN. */
export type CiSnippet = {
  key: "github" | "gitlab" | "bitbucket" | "jenkins" | "curl";
  label: string;
  where: string;
  language: "yaml" | "groovy" | "bash";
  text: string;
  note: string;
};

export const ACTION_FILES = ["action.yml", "index.mjs", "main.mjs"] as const;

/** `url` is the CI run and `repository` its repository, so the build Clearance shows in Jira links back to them. */
type Build = { build: string; pipeline?: string; sha?: string; url?: string; repository?: string };

/** Each field goes URL-encoded in the query string, so no CI has to quote JSON. The gate takes a POST with no body. */
function curlParts(url: string, project: string, version: string, build: Build): string[] {
  const fields = [`project=${project}`, `version=${version}`, `build=${build.build}`];
  if (build.pipeline) fields.push(`pipeline=${build.pipeline}`);
  if (build.sha) fields.push(`sha=${build.sha}`);
  if (build.url) fields.push(`url=${build.url}`);
  if (build.repository) fields.push(`repository=${build.repository}`);
  fields.push("format=text");
  const parts = [
    `code=$(curl -sS -o clearance.txt -w '%{http_code}' -X POST -G "${url}"`,
    `-H "Authorization: Bearer $CLEARANCE_TOKEN"`,
    ...fields.map((field) => `--data-urlencode "${field}"`),
  ];
  parts[parts.length - 1] += ")";
  return parts;
}

function shellLines(parts: string[], indent: string): string[] {
  return parts.map((part, index) => `${indent}${index === 0 ? "" : "  "}${part}${index < parts.length - 1 ? " \\" : ""}`);
}

/** YAML folds the lines of a >- item into one line, so they need no backslashes, and they must share one indent. */
function foldedItems(parts: string[], indent: string): string[] {
  return [`${indent}- >-`, ...parts.map((part) => `${indent}  ${part}`), `${indent}- cat clearance.txt`, `${indent}- test "$code" = 200`];
}

export function ciSnippets(options: { url?: string; project?: string; version?: string } = {}): CiSnippet[] {
  const project = options.project ?? "PAY";
  const version = options.version ?? "2.4 Filing week";
  const ask = (build: Build, url = "$CLEARANCE_URL") => curlParts(url, project, version, build);
  return [
    {
      key: "github",
      label: "GitHub Actions",
      where: "In the workflow that releases, before the deploy step.",
      language: "yaml",
      text: [
        "- name: Ask Clearance",
        "  uses: ./.github/actions/clearance",
        "  with:",
        "    url: ${{ secrets.CLEARANCE_URL }}",
        "    token: ${{ secrets.CLEARANCE_TOKEN }}",
        `    project: ${project}`,
        `    version: ${version}`,
        "    # fail-on: nogo   # let a Hold through and stop only a No-go",
        "    # check: true     # also post a Clearance check on the pull request",
      ].join("\n"),
      note: "Put the action's three files, action.yml, index.mjs, and main.mjs, in .github/actions/clearance in your repository. The Clearance docs have them under Deploy gate. The step fails on Hold or No-go, writes a job summary with each blocker and its owner, and marks each blocker on the run. A Clearance check on the pull request needs permissions: checks: write.",
    },
    {
      key: "gitlab",
      label: "GitLab CI",
      where: "In .gitlab-ci.yml.",
      language: "yaml",
      text: [
        "clearance:",
        "  stage: test",
        "  image:",
        "    name: curlimages/curl:latest",
        '    entrypoint: [""]',
        "  script:",
        ...foldedItems(
          ask({ build: "$CI_PIPELINE_IID", pipeline: "$CI_PROJECT_PATH", sha: "$CI_COMMIT_SHA", url: "$CI_PIPELINE_URL", repository: "$CI_PROJECT_URL" }),
          "    ",
        ),
      ].join("\n"),
      note: "Add CLEARANCE_URL and CLEARANCE_TOKEN as masked CI/CD variables. Jobs in the deploy stage wait for this one, and its log lists each blocker and its owner.",
    },
    {
      key: "bitbucket",
      label: "Bitbucket Pipelines",
      where: "In bitbucket-pipelines.yml, in the pipeline that deploys.",
      language: "yaml",
      text: [
        "- step:",
        "    name: Ask Clearance",
        "    script:",
        ...foldedItems(
          ask({
            build: "$BITBUCKET_BUILD_NUMBER",
            pipeline: "$BITBUCKET_REPO_SLUG",
            sha: "$BITBUCKET_COMMIT",
            url: "https://bitbucket.org/$BITBUCKET_REPO_FULL_NAME/pipelines/results/$BITBUCKET_BUILD_NUMBER",
            repository: "https://bitbucket.org/$BITBUCKET_REPO_FULL_NAME",
          }),
          "      ",
        ),
      ].join("\n"),
      note: "Add CLEARANCE_URL and CLEARANCE_TOKEN as secured repository variables, and put this step before the one that deploys.",
    },
    {
      key: "jenkins",
      label: "Jenkins",
      where: "In the Jenkinsfile, before the stage that deploys.",
      language: "groovy",
      text: [
        "stage('Ask Clearance') {",
        "  steps {",
        "    withCredentials([",
        "      string(credentialsId: 'clearance-url', variable: 'CLEARANCE_URL'),",
        "      string(credentialsId: 'clearance-token', variable: 'CLEARANCE_TOKEN'),",
        "    ]) {",
        "      sh '''",
        ...shellLines(ask({ build: "$BUILD_NUMBER", pipeline: "$JOB_NAME", sha: "$GIT_COMMIT", url: "$BUILD_URL", repository: "$GIT_URL" }), "        "),
        "        cat clearance.txt",
        '        test "$code" = 200',
        "      '''",
        "    }",
        "  }",
        "}",
      ].join("\n"),
      note: "Add the gate URL and the token as Secret text credentials named clearance-url and clearance-token.",
    },
    {
      key: "curl",
      label: "Any shell",
      where: "In any shell step, or in a terminal to try the gate.",
      language: "bash",
      text: [...shellLines(ask({ build: "$BUILD_NUMBER" }, options.url), ""), "cat clearance.txt", 'test "$code" = 200'].join("\n"),
      note: 'Clear answers 200, Hold 409, and No-go 423. To let a Hold through and stop only a No-go, test "$code" != 423 instead.',
    },
  ];
}
