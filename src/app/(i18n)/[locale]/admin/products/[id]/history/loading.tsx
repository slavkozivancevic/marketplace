import { ProductSubpageLoadingHeader } from "@/features/products/components/ProductDetailsLoadingParts";
import { ProductHistoryTableSkeleton } from "@/features/products/components/ProductHistoryTableSkeleton";

/** The loaded header - see ../edit/loading.tsx. */
export default function ProductHistoryLoadingPage() {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ProductSubpageLoadingHeader area="admin" page="history" />
      <div className="flex-1 flex flex-col min-h-0 px-6 pb-6">
        <ProductHistoryTableSkeleton />
      </div>
    </div>
  );
}
