import { redirect } from "next/navigation";
import { reviewHref } from "@/lib/pipelineReviews";

// Keep bookmarks and earlier alerts useful without maintaining another list.
export default function WorkingCapitalRedirect({ searchParams }: { searchParams: { review?: string | string[] } }) {
  const id = typeof searchParams.review === "string" ? searchParams.review : null;
  redirect(reviewHref(id) ?? "/pipeline?working_capital=reviews");
}
