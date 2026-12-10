import type { Metadata } from "next";
import { Desk } from "@/components/desk";

export const metadata: Metadata = {
  title: "Sample desk",
  description:
    "Try Clearance on two sample companies. Waive, ask, and file against Northwind Payments and Cartwheel Commerce, saved only in your browser.",
};

export default function DeskPage() {
  return <Desk />;
}
