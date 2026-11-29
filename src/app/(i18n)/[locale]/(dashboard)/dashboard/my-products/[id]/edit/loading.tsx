import { ProductEditFormLoading } from "@/features/products/components/ProductEditFormLoading";
import { ProductSubpageLoadingHeader } from "@/features/products/components/ProductDetailsLoadingParts";

/** The loaded header - see ../../../../../admin/products/[id]/edit/loading.tsx. */
export default function MyProductEditLoadingPage() {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ProductSubpageLoadingHeader area="dashboard" page="edit" />
      <div className="flex-1 flex flex-col min-h-0 px-6">
        <ProductEditFormLoading />
      </div>
    </div>
  );
}
