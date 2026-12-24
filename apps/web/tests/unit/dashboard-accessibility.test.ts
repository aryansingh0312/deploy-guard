import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import DashboardError from "@/app/(workspace)/dashboard/error";
import DashboardLoading from "@/app/(workspace)/dashboard/loading";
import HistoryLoading from "@/app/(workspace)/dashboard/ci-history/loading";
import PullLoading from "@/app/(workspace)/dashboard/pull-requests/loading";
import RepositoryLoading from "@/app/(workspace)/dashboard/repositories/loading";
import { Pagination } from "@/components/shared/pagination";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/ci-history",
  useSearchParams: () => new URLSearchParams("run=123&attempt=2&page=51"),
}));

it("keeps filtered links and announces the range and compact page position", () => {
  const html = renderToStaticMarkup(createElement(Pagination, {
    page: 51, totalPages: 100, total: 1000, pageSize: 10,
  }));
  expect(html).toContain('role="status"');
  expect(html).toContain("Page 51 of 100");
  expect(html).toContain('aria-label="Page 51"');
  for (const page of [50, 52]) {
    expect(html).toContain("/dashboard/ci-history?run=123&amp;attempt=2&amp;page=" + page);
  }
});

it("provides a named status and motion-aware placeholders while loading", () => {
  for (const Loading of [DashboardLoading, HistoryLoading, PullLoading, RepositoryLoading]) {
    const html = renderToStaticMarkup(createElement(Loading));
    expect(html).toContain('role="status"');
    expect(html).toContain('class="sr-only">Loading ');
    expect(html).toContain("motion-reduce:animate-none");
  }
});

it("offers a retry and a dashboard link without retrying during render", () => {
  const retry = vi.fn();
  const html = renderToStaticMarkup(createElement(DashboardError, { retry }));
  expect(html).toContain('role="alert"');
  expect(html).toContain("Try again</button>");
  expect(html).toContain('href="/dashboard"');
  expect(retry).not.toHaveBeenCalled();
});
