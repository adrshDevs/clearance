import React from "react";
import ForgeReconciler, { Box, Spinner, Text, useProductContext } from "@forge/react";
import { ProjectDesk } from "./desk";
import { ReleasesOverview } from "./overview";
import { IssuePanel } from "./panel";
import { AdminPage, ProjectSettings } from "./settings";
import { styles } from "./ui";

type Extension = { issue?: { key?: string }; project?: { key?: string } };

function App() {
  const context = useProductContext();
  if (!context) return <Spinner label="Opening Clearance" />;
  const extension = (context.extension ?? {}) as Extension;
  const projectKey = extension.project?.key;
  switch (context.moduleKey) {
    case "clearance-issue-panel":
      return extension.issue?.key ? <IssuePanel issueKey={extension.issue.key} /> : <Text>Open a work item to see its release.</Text>;
    case "clearance-releases":
      return (
        <Box xcss={styles.page}>
          <ReleasesOverview />
        </Box>
      );
    case "clearance-gadget":
      return <ReleasesOverview compact />;
    case "clearance-admin":
      return (
        <Box xcss={styles.page}>
          <AdminPage />
        </Box>
      );
    case "clearance-project-settings":
      return projectKey ? <ProjectSettings projectKey={projectKey} /> : <Text>Open a project's settings.</Text>;
    default:
      return projectKey ? (
        <Box xcss={styles.page}>
          <ProjectDesk projectKey={projectKey} />
        </Box>
      ) : (
        <ReleasesOverview />
      );
  }
}

ForgeReconciler.render(<App />);
