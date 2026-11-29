"use client";
import axios from "axios";
import { useTranslations } from "next-intl";


import { useInfiniteVirtualList } from "@/components/infinite/useInfiniteVirtualList";
import { OrderTableRow } from "./OrderTableRow";
// Grid template is owned by the skeleton module so the two can never drift.
import { OrderSkeletonRow, OrderTableHeader } from "./OrderTableSkeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Link } from "@/i18n/navigation";
import type { UserOrderListItem } from "../db/orders";
import { LIST_PAGE_SIZE } from "@/constants/queryConstants";
import type { InfinitePage } from "@/components/infinite/useInfiniteVirtualList";
import type { OrderFilters } from "@/lib/query/searchParams";
import { TableScroll } from "@/components/ui/table-scroll";
import { pressText } from "@/components/ui/pressable";
import { SKELETON_FILL_ROWS } from "@/components/ui/skeleton";

function buildFetcher(filters: OrderFilters) {
  return async ({
    pageParam,
  }: {
    pageParam: string | undefined;
  }): Promise<InfinitePage<UserOrderListItem>> => {
    const params = new URLSearchParams();
    params.set("take", String(LIST_PAGE_SIZE));
    if (pageParam) params.set("cursor", pageParam);
    if (filters.search) params.set("search", filters.search);
    if (filters.sortBy) params.set("sortBy", filters.sortBy);
    if (filters.sortOrder) params.set("sortOrder", filters.sortOrder);
    if (filters.status.length > 0)
      params.set("status", filters.status.join(","));

    const { data } = await axios.get(`/api/dashboard/orders?${params.toString()}`);
    return data;
  };
}

export function OrdersList({
  filters,
  scrollResetToken,
}: {
  filters?: OrderFilters;
  scrollResetToken?: number;
}) {
  const t = useTranslations();

  const defaultFilters: OrderFilters = {
    search: "",
    sortBy: "createdAt",
    sortOrder: "desc",
    status: [],
  };
  const f = filters ?? defaultFilters;

  const { parentRef, virtualizer, items, query, isSentinelIndex, isPlaceholderData } =
    useInfiniteVirtualList<UserOrderListItem>({
      queryKey: ["orders", "user", f],
      queryFn: buildFetcher(f),
      // The seller moves these orders along from another session (or another
      // window), which no invalidation here can hear about; under the global
      // 60s staleTime, soft-navigating back served the old status.
      refetchOnMount: "always",
      estimateSize: 56,
      resetScrollKey: scrollResetToken,
    });

  if (query.status === "pending") {
    return (
      <TableScroll>
        <OrderTableHeader />
        {Array.from({ length: SKELETON_FILL_ROWS }).map((_, i) => (
          <OrderSkeletonRow key={i} />
        ))}
      </TableScroll>
    );
  }

  if (query.status === "error") {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("orders.error")}</AlertTitle>
        <AlertDescription>{query.error.message}</AlertDescription>
      </Alert>
    );
  }

  if (items.length === 0) {
    const hasFilters = f.search || f.status.length > 0;
    return (
      <Alert>
        <AlertTitle>{hasFilters ? t("orders.noOrders") : t("orders.noOrdersYet")}</AlertTitle>
        <AlertDescription>
          {hasFilters ? (
            t("orders.tryAdjusting")
          ) : (
            <>
              {t("orders.noneYetDesc")}{" "}
              <Link href="/products" className={`underline ${pressText}`}>
                {t("orders.browse")}
              </Link>
            </>
          )}
        </AlertDescription>
      </Alert>
    );
  }

  // Small dataset - render rows directly without virtualization.
  if (!query.hasNextPage) {
    return (
      <TableScroll ref={parentRef} locked={isPlaceholderData}>
        <OrderTableHeader />
        {items.map((order) => (
          <OrderTableRow key={order.id} order={order} />
        ))}
      </TableScroll>
    );
  }

  // Large dataset - virtualized scroll container.
  return (
    <TableScroll ref={parentRef} locked={isPlaceholderData}>
      <OrderTableHeader />
      <div
        style={{
          height: virtualizer.getTotalSize(),
          position: "relative",
          width: "100%",
        }}
      >
        {virtualizer.getVirtualItems().map((vRow) => {
          if (isSentinelIndex(vRow.index)) {
            return (
              <div
                key="sentinel"
                ref={virtualizer.measureElement}
                data-index={vRow.index}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${vRow.start}px)`,
                }}
              >
                <OrderSkeletonRow />
              </div>
            );
          }

          const order = items[vRow.index];
          return (
            <div
              key={order.id}
              ref={virtualizer.measureElement}
              data-index={vRow.index}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${vRow.start}px)`,
              }}
            >
              <OrderTableRow order={order} />
            </div>
          );
        })}
      </div>
    </TableScroll>
  );
}