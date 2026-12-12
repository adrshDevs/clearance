import type { Metadata } from "next";
import { Desk } from "@/components/desk";

export const metadata: Metadata = {
  title: "Your release desk",
  description:
    "Sign in with Atlassian to see every unreleased version on your site stamped Clear, Hold or No-go, and waive, sign off and file on the same records Jira shows. Or try a sample company.",
};

export default function DeskPage() {
  return <Desk />;
}
